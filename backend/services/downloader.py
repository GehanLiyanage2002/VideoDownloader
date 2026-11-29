import base64
import os
import re
import sys
import time
import urllib.request
import uuid
import shutil
import zipfile
import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Dict, Any, Optional, List, Tuple

import yt_dlp
from yt_dlp.utils import DownloadCancelled, download_range_func

from backend.core.config import settings
from backend.core.detector import detect_platform
from backend.core.security import validate_safe_public_url

logger = logging.getLogger(__name__)


def get_ffmpeg_path() -> Optional[str]:
    """Resolves bundled static ffmpeg binary via imageio-ffmpeg or system PATH."""
    try:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.exists(exe):
            return exe
    except Exception as exc:
        logger.debug("imageio-ffmpeg unavailable: %s", exc)
    return shutil.which("ffmpeg")


FFMPEG_PATH = get_ffmpeg_path()
_QJS_LINUX_URL = "https://github.com/quickjs-ng/quickjs/releases/download/v0.9.0/qjs-linux-x86_64"


def _resolve_js_runtimes() -> Dict[str, Dict[str, Any]]:
    """
    Configures yt-dlp JS runtimes (deno, node, bun, quickjs) required for solving
    YouTube EJS n/signature challenges. On Linux serverless containers without a
    pre-installed JS engine, caches a 2 MB static QuickJS-NG binary in DOWNLOAD_DIR.
    """
    runtimes: Dict[str, Dict[str, Any]] = {
        "deno": {},
        "node": {},
        "bun": {},
        "quickjs": {},
    }
    if any(shutil.which(cmd) for cmd in ("deno", "node", "bun", "qjs")):
        return runtimes

    if sys.platform.startswith("linux"):
        qjs_bin = settings.DOWNLOAD_DIR / ".qjs_bin"
        try:
            if not qjs_bin.exists() or qjs_bin.stat().st_size < 100_000:
                urllib.request.urlretrieve(_QJS_LINUX_URL, str(qjs_bin))
                os.chmod(qjs_bin, 0o755)
            if qjs_bin.exists():
                runtimes["quickjs"] = {"path": str(qjs_bin)}
        except Exception as exc:
            logger.debug("QuickJS runtime bootstrap skipped: %s", exc)

    return runtimes


def format_bytes(size: Optional[float]) -> Optional[str]:
    if not size or size <= 0:
        return None
    units = ["B", "KB", "MB", "GB"]
    idx = 0
    val = float(size)
    while val >= 1024 and idx < len(units) - 1:
        val /= 1024.0
        idx += 1
    return f"{val:.1f} {units[idx]}"


def format_duration(seconds: Optional[float]) -> str:
    if seconds is None or seconds < 0:
        return "--:--"
    total_sec = int(seconds)
    hrs = total_sec // 3600
    mins = (total_sec % 3600) // 60
    secs = total_sec % 60
    if hrs > 0:
        return f"{hrs}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def parse_timestamp_seconds(raw: Optional[str]) -> Optional[float]:
    """Parses 'MM:SS', 'HH:MM:SS', or numeric seconds string into float seconds."""
    if not raw or not str(raw).strip():
        return None
    cleaned = str(raw).strip()
    if not re.match(r"^\d+(:\d{1,2}){0,2}(\.\d+)?$", cleaned):
        raise ValueError(f"Invalid timestamp '{cleaned}'. Use MM:SS or HH:MM:SS.")
    parts = [float(p) for p in cleaned.split(":")]
    if len(parts) == 1:
        return parts[0]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    return parts[0] * 3600 + parts[1] * 60 + parts[2]


def sanitize_filename(name: str) -> str:
    cleaned = re.sub(r'[\\/*?:"<>|]+', "", name or "video")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:110] or "video"


def _extract_best_audio_size(formats: List[Dict[str, Any]]) -> int:
    best_size = 0
    for fmt in formats:
        has_audio = fmt.get("acodec") not in (None, "none")
        no_video = fmt.get("vcodec") in (None, "none")
        if has_audio and no_video:
            sz = int(fmt.get("filesize") or fmt.get("filesize_approx") or 0)
            best_size = max(best_size, sz)
    return best_size


def _compute_stream_metrics(
    formats: List[Dict[str, Any]],
    duration: Optional[float],
) -> Dict[str, int]:
    best_audio = _extract_best_audio_size(formats)
    max_height = 0
    max_fps = 30
    best_orig = 0
    best_1080 = 0
    best_720 = 0
    best_480 = 0

    for fmt in formats:
        if fmt.get("vcodec") in (None, "none"):
            continue
        height = int(fmt.get("height") or 0)
        fps = int(fmt.get("fps") or 0)
        raw_size = int(fmt.get("filesize") or fmt.get("filesize_approx") or 0)
        has_muxed_audio = fmt.get("acodec") not in (None, "none")
        total_est = raw_size + (0 if has_muxed_audio else best_audio)

        max_height = max(max_height, height)
        max_fps = max(max_fps, fps)
        best_orig = max(best_orig, total_est)
        if height <= 1080:
            best_1080 = max(best_1080, total_est)
        if height <= 720:
            best_720 = max(best_720, total_est)
        if height <= 480:
            best_480 = max(best_480, total_est)

    if duration and duration > 0:
        best_orig = best_orig or int(duration * 450 * 1024)
        best_1080 = best_1080 or int(duration * 340 * 1024)
        best_720 = best_720 or int(duration * 220 * 1024)
        best_480 = best_480 or int(duration * 115 * 1024)
        best_audio = best_audio or int(duration * 20 * 1024)

    return {
        "max_height": max_height,
        "max_fps": max_fps,
        "best_orig": best_orig,
        "best_1080": best_1080,
        "best_720": best_720,
        "best_480": best_480,
        "best_audio": best_audio,
    }


def _format_resolution_label(max_height: int) -> str:
    if max_height >= 2160:
        return f"4K UHD ({max_height}p)"
    if max_height >= 1440:
        return f"2K QHD ({max_height}p)"
    if max_height >= 1080:
        return "1080p Full HD"
    if max_height > 0:
        return f"{max_height}p"
    return "Original HD"


def build_quality_options(
    formats: List[Dict[str, Any]],
    duration: Optional[float],
) -> Dict[str, Any]:
    """Builds Original, 1080p, 720p, 480p, and Audio presets."""
    metrics = _compute_stream_metrics(formats or [], duration)
    max_res_label = _format_resolution_label(metrics["max_height"])
    max_fps = metrics["max_fps"]

    qualities = [
        {
            "id": "original",
            "label": "Original",
            "badge": f"MAX • {max_res_label}",
            "resolution": max_res_label,
            "description": "Highest native stream from source",
            "ext": "mp4",
            "estimated_size_bytes": metrics["best_orig"] or None,
            "estimated_size_human": format_bytes(metrics["best_orig"]) or "Auto",
            "fps": max_fps,
            "recommended": True,
        },
        {
            "id": "1080p",
            "label": "1080p",
            "badge": "Full HD",
            "resolution": "1920×1080",
            "description": "Full HD clarity",
            "ext": "mp4",
            "estimated_size_bytes": metrics["best_1080"] or None,
            "estimated_size_human": format_bytes(metrics["best_1080"]) or "Auto",
            "fps": min(max_fps, 60) if max_fps else 30,
            "recommended": False,
        },
        {
            "id": "720p",
            "label": "720p",
            "badge": "HD",
            "resolution": "1280×720",
            "description": "Balanced HD and file size",
            "ext": "mp4",
            "estimated_size_bytes": metrics["best_720"] or None,
            "estimated_size_human": format_bytes(metrics["best_720"]) or "Auto",
            "fps": min(max_fps, 60) if max_fps else 30,
            "recommended": False,
        },
        {
            "id": "480p",
            "label": "480p",
            "badge": "Standard",
            "resolution": "854×480",
            "description": "Compact size for quick saving",
            "ext": "mp4",
            "estimated_size_bytes": metrics["best_480"] or None,
            "estimated_size_human": format_bytes(metrics["best_480"]) or "Auto",
            "fps": 30,
            "recommended": False,
        },
        {
            "id": "audio",
            "label": "Audio",
            "badge": "Audio Only",
            "resolution": "M4A / MP3",
            "description": "Direct audio track extraction",
            "ext": "m4a",
            "estimated_size_bytes": metrics["best_audio"] or None,
            "estimated_size_human": format_bytes(metrics["best_audio"]) or "Auto",
            "fps": None,
            "recommended": False,
        },
    ]

    return {
        "max_resolution": max_res_label,
        "qualities": qualities,
    }


def _format_playlist_entry(idx: int, entry: Dict[str, Any], default_uploader: Optional[str]) -> Dict[str, Any]:
    vid_id = str(entry.get("id") or idx)
    raw_url = entry.get("url") or entry.get("webpage_url") or ""
    if raw_url and not raw_url.startswith("http"):
        entry_url = f"https://www.youtube.com/watch?v={vid_id}"
    elif not raw_url and vid_id:
        entry_url = f"https://www.youtube.com/watch?v={vid_id}"
    else:
        entry_url = raw_url

    thumbs = entry.get("thumbnails") or []
    fallback_thumb = f"https://i.ytimg.com/vi/{vid_id}/mqdefault.jpg" if len(vid_id) == 11 else None
    thumb_url = (
        entry.get("thumbnail")
        or (thumbs[-1].get("url") if thumbs else None)
        or fallback_thumb
    )
    dur = entry.get("duration")
    return {
        "index": idx,
        "id": vid_id,
        "title": entry.get("title") or f"Playlist Video #{idx}",
        "url": entry_url,
        "duration": dur,
        "duration_string": format_duration(dur),
        "thumbnail": thumb_url,
        "uploader": entry.get("uploader") or entry.get("channel") or default_uploader,
    }


class DownloadManager:
    """
    Manages video analysis with TTL caching, bounded multi-connection download tasks,
    clip trimming, job cancellation, ZIP bundling, and automatic disk cleanup.
    """

    def __init__(self) -> None:
        self.jobs: Dict[str, Dict[str, Any]] = {}
        self.cancelled_jobs: set[str] = set()
        self._analyze_cache: Dict[Tuple[str, bool], Tuple[float, Dict[str, Any]]] = {}
        self.lock = threading.Lock()
        self.executor = ThreadPoolExecutor(
            max_workers=settings.MAX_CONCURRENT_DOWNLOAD_JOBS,
            thread_name_prefix="dl_worker",
        )

    def _resolve_writable_cookiefile(self) -> Optional[str]:
        """
        Prepares a writable Netscape cookies.txt file in DOWNLOAD_DIR (/tmp on serverless)
        from COOKIES_BASE64, COOKIES_CONTENT, or COOKIES_FILE so yt-dlp can authenticate
        and update the cookie jar without failing on read-only serverless filesystems.
        """
        target_cookie = settings.DOWNLOAD_DIR / ".runtime_cookies.txt"
        try:
            if settings.COOKIES_BASE64:
                decoded = base64.b64decode(settings.COOKIES_BASE64).decode("utf-8", errors="ignore")
                if decoded.strip():
                    target_cookie.write_text(decoded, encoding="utf-8")
                    return str(target_cookie)

            if settings.COOKIES_CONTENT:
                raw_text = settings.COOKIES_CONTENT.replace("\\n", "\n")
                if raw_text.strip():
                    target_cookie.write_text(raw_text, encoding="utf-8")
                    return str(target_cookie)

            if settings.COOKIES_FILE and os.path.isfile(settings.COOKIES_FILE):
                shutil.copyfile(settings.COOKIES_FILE, target_cookie)
                return str(target_cookie)
        except Exception as exc:
            logger.debug("Failed to prepare runtime cookiefile: %s", exc)
        return None

    def _base_ydl_opts(self) -> Dict[str, Any]:
        opts: Dict[str, Any] = {
            "quiet": True,
            "no_warnings": True,
            "nocheckcertificate": False,
            "geo_bypass": True,
            "cachedir": False,
            "socket_timeout": settings.SOCKET_TIMEOUT,
            "max_filesize": settings.MAX_FILESIZE_BYTES,
            "js_runtimes": _resolve_js_runtimes(),
            "remote_components": ["ejs:github", "ejs:npm"],
            "extractor_args": {
                "youtube": {
                    "player_client": [
                        "default",
                        "tv_samsung",
                        "web_embedded",
                        "web_safari",
                        "mweb",
                        "visionos",
                        "ios",
                    ],
                },
            },
        }
        if FFMPEG_PATH:
            opts["ffmpeg_location"] = FFMPEG_PATH
        cookie_path = self._resolve_writable_cookiefile()
        if cookie_path:
            opts["cookiefile"] = cookie_path
        if settings.PROXY_URL:
            opts["proxy"] = settings.PROXY_URL
        return opts

    def cleanup_expired_files(self) -> None:
        """Deletes temporary downloaded files and ZIP bundles older than FILE_RETENTION_SECONDS."""
        now = time.time()
        retention = settings.FILE_RETENTION_SECONDS
        expired_ids: List[str] = []

        with self.lock:
            for jid, job in list(self.jobs.items()):
                age = now - job.get("created_at", now)
                if age > retention and job.get("status") in ("completed", "error", "cancelled"):
                    expired_ids.append(jid)
                    self.jobs.pop(jid, None)
                    self.cancelled_jobs.discard(jid)

            # Prune expired analyze cache entries
            cache_ttl = settings.ANALYZE_CACHE_TTL_SECONDS
            for key, (ts, _) in list(self._analyze_cache.items()):
                if now - ts > cache_ttl:
                    self._analyze_cache.pop(key, None)

        for jid in expired_ids:
            folder = settings.DOWNLOAD_DIR / jid
            if folder.exists():
                shutil.rmtree(folder, ignore_errors=True)

        # Also clean up expired zip bundles
        for zip_path in settings.DOWNLOAD_DIR.glob("bundle_*.zip"):
            try:
                if now - zip_path.stat().st_mtime > retention:
                    zip_path.unlink(missing_ok=True)
            except OSError:
                pass

    def analyze_url(self, url: str, extract_playlist: Optional[bool] = None) -> Dict[str, Any]:
        detection = detect_platform(url)
        if not detection["valid"]:
            raise ValueError("Please enter a valid public video or playlist URL.")

        normalized_url = validate_safe_public_url(detection["normalized_url"], resolve_dns=True)
        should_extract_playlist = (
            extract_playlist
            if extract_playlist is not None
            else bool(detection["is_playlist"])
        )

        cache_key = (normalized_url, should_extract_playlist)
        now = time.time()
        with self.lock:
            cached = self._analyze_cache.get(cache_key)
            if cached and (now - cached[0]) < settings.ANALYZE_CACHE_TTL_SECONDS:
                return cached[1]

        ydl_opts = self._base_ydl_opts()
        ydl_opts["skip_download"] = True
        ydl_opts["format"] = "bestvideo*+bestaudio/best/best*"
        if should_extract_playlist:
            ydl_opts["extract_flat"] = "in_playlist"
            ydl_opts["noplaylist"] = False
            ydl_opts["playlistend"] = 100
        else:
            ydl_opts["noplaylist"] = True

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(normalized_url, download=False)

        if not info:
            raise ValueError("Unable to extract media information from the provided URL.")

        is_playlist_info = info.get("_type") == "playlist" or (
            "entries" in info and should_extract_playlist
        )
        if is_playlist_info:
            result = self._build_playlist_response(info, detection, normalized_url)
        else:
            result = self._build_single_video_response(info, detection, normalized_url)

        with self.lock:
            if len(self._analyze_cache) > 128:
                oldest_key = min(self._analyze_cache, key=lambda k: self._analyze_cache[k][0])
                self._analyze_cache.pop(oldest_key, None)
            self._analyze_cache[cache_key] = (now, result)

        return result

    def _build_playlist_response(
        self,
        info: Dict[str, Any],
        detection: Dict[str, Any],
        normalized_url: str,
    ) -> Dict[str, Any]:
        raw_entries = [e for e in (info.get("entries") or []) if e][:100]
        default_uploader = info.get("uploader") or info.get("channel")
        playlist_items = [
            _format_playlist_entry(idx, entry, default_uploader)
            for idx, entry in enumerate(raw_entries, start=1)
        ]

        first_thumb = playlist_items[0]["thumbnail"] if playlist_items else info.get("thumbnail")
        quality_meta = build_quality_options([], None)
        detection["is_playlist"] = True
        detection["platform_id"] = "youtube_playlist"
        detection["platform_name"] = "YouTube Playlist"

        return {
            "detection": detection,
            "is_playlist": True,
            "title": info.get("title") or "YouTube Playlist",
            "uploader": default_uploader or "YouTube Creator",
            "duration": None,
            "duration_string": f"{len(playlist_items)} videos",
            "thumbnail": first_thumb,
            "view_count": info.get("view_count"),
            "webpage_url": info.get("webpage_url") or normalized_url,
            "max_resolution": "Original / 1080p / 720p / 480p",
            "qualities": quality_meta["qualities"],
            "playlist_count": len(playlist_items),
            "playlist_items": playlist_items,
        }

    def _build_single_video_response(
        self,
        info: Dict[str, Any],
        detection: Dict[str, Any],
        normalized_url: str,
    ) -> Dict[str, Any]:
        duration = info.get("duration")
        formats = info.get("formats") or []
        quality_meta = build_quality_options(formats, duration)
        thumbs = info.get("thumbnails") or []
        thumbnail = info.get("thumbnail") or (thumbs[-1].get("url") if thumbs else None)
        uploader = (
            info.get("uploader")
            or info.get("channel")
            or info.get("creator")
            or detection["platform_name"]
        )

        return {
            "detection": detection,
            "is_playlist": False,
            "title": info.get("title") or f"{detection['platform_name']} Video",
            "uploader": uploader,
            "duration": duration,
            "duration_string": format_duration(duration),
            "thumbnail": thumbnail,
            "view_count": info.get("view_count") or info.get("like_count"),
            "webpage_url": info.get("webpage_url") or normalized_url,
            "max_resolution": quality_meta["max_resolution"],
            "qualities": quality_meta["qualities"],
            "playlist_count": 0,
            "playlist_items": [],
        }

    def _build_format_selector(self, quality: str) -> str:
        has_ffmpeg = bool(FFMPEG_PATH)
        selectors_ffmpeg = {
            "480p": "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/bestvideo*[height<=480]+bestaudio/best[height<=480]/best*[height<=480]/bestvideo*+bestaudio/best*",
            "720p": "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/bestvideo*[height<=720]+bestaudio/best[height<=720]/best*[height<=720]/bestvideo*+bestaudio/best*",
            "1080p": "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo*[height<=1080]+bestaudio/best[height<=1080]/best*[height<=1080]/bestvideo*+bestaudio/best*",
            "audio": "bestaudio[ext=m4a]/bestaudio/best*",
            "original": "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo*+bestaudio/best/best*",
        }
        selectors_progressive = {
            "480p": "best[height<=480][ext=mp4]/best*[height<=480]/best/best*",
            "720p": "best[height<=720][ext=mp4]/best*[height<=720]/best/best*",
            "1080p": "best[height<=1080][ext=mp4]/best*[height<=1080]/best/best*",
            "audio": "bestaudio[ext=m4a]/bestaudio/best*",
            "original": "best[ext=mp4]/best/best*",
        }
        table = selectors_ffmpeg if has_ffmpeg else selectors_progressive
        return table.get(quality, table["original"])

    def start_download(
        self,
        url: str,
        quality: str = "original",
        speed_boost_threads: int = 8,
        title: Optional[str] = None,
        platform_id: Optional[str] = None,
        clip_start: Optional[str] = None,
        clip_end: Optional[str] = None,
        subtitles: bool = False,
        audio_format: str = "m4a",
    ) -> Dict[str, Any]:
        self.cleanup_expired_files()
        detection = detect_platform(url)
        if not detection["valid"]:
            raise ValueError("Invalid public video URL.")

        start_sec = parse_timestamp_seconds(clip_start)
        end_sec = parse_timestamp_seconds(clip_end)
        if start_sec is not None and end_sec is not None and end_sec <= start_sec:
            raise ValueError("Clip end time must be greater than start time.")
        if (start_sec is not None or end_sec is not None) and not FFMPEG_PATH:
            raise ValueError("FFmpeg is required for clip trimming.")

        safe_url = validate_safe_public_url(detection["normalized_url"], resolve_dns=True)
        job_id = str(uuid.uuid4())
        threads = max(1, min(int(speed_boost_threads or 8), settings.MAX_CONCURRENT_FRAGMENTS))
        clean_audio_fmt = "mp3" if audio_format == "mp3" and FFMPEG_PATH else "m4a"

        job_state: Dict[str, Any] = {
            "job_id": job_id,
            "url": safe_url,
            "title": title or f"{detection['platform_name']} Video",
            "platform_id": platform_id or detection["platform_id"],
            "platform_name": detection["platform_name"],
            "quality": quality,
            "threads": threads,
            "clip_start": clip_start if start_sec is not None else None,
            "clip_end": clip_end if end_sec is not None else None,
            "start_sec": start_sec,
            "end_sec": end_sec,
            "subtitles": bool(subtitles),
            "audio_format": clean_audio_fmt,
            "status": "queued",
            "percent": 0.0,
            "speed_bps": 0.0,
            "speed_human": "Queued...",
            "downloaded_bytes": 0,
            "total_bytes": 0,
            "eta_seconds": None,
            "filename": None,
            "file_path": None,
            "error": None,
            "created_at": time.time(),
        }

        with self.lock:
            self.jobs[job_id] = job_state

        if settings.IS_SERVERLESS:
            self._run_download_worker(job_id)
        else:
            self.executor.submit(self._run_download_worker, job_id)
        return self.get_job_public(job_id) or job_state

    def download_on_demand(
        self,
        job_id: str,
        url: str,
        quality: str = "original",
        title: Optional[str] = None,
        clip_start: Optional[str] = None,
        clip_end: Optional[str] = None,
        subtitles: bool = False,
        audio_format: str = "m4a",
    ) -> Optional[Dict[str, Any]]:
        """Synchronous fallback download when a serverless file request lands on a cold instance."""
        detection = detect_platform(url)
        if not detection["valid"]:
            raise ValueError("Invalid public video URL.")

        start_sec = parse_timestamp_seconds(clip_start)
        end_sec = parse_timestamp_seconds(clip_end)
        if start_sec is not None and end_sec is not None and end_sec <= start_sec:
            raise ValueError("Clip end time must be greater than start time.")

        safe_url = validate_safe_public_url(detection["normalized_url"], resolve_dns=True)
        clean_audio_fmt = "mp3" if audio_format == "mp3" and FFMPEG_PATH else "m4a"

        job_state: Dict[str, Any] = {
            "job_id": job_id,
            "url": safe_url,
            "title": title or f"{detection['platform_name']} Video",
            "platform_id": detection["platform_id"],
            "platform_name": detection["platform_name"],
            "quality": quality,
            "threads": settings.DEFAULT_CONCURRENT_FRAGMENTS,
            "clip_start": clip_start if start_sec is not None else None,
            "clip_end": clip_end if end_sec is not None else None,
            "start_sec": start_sec,
            "end_sec": end_sec,
            "subtitles": bool(subtitles),
            "audio_format": clean_audio_fmt,
            "status": "queued",
            "percent": 0.0,
            "speed_bps": 0.0,
            "speed_human": "Queued...",
            "downloaded_bytes": 0,
            "total_bytes": 0,
            "eta_seconds": None,
            "filename": None,
            "file_path": None,
            "error": None,
            "created_at": time.time(),
        }

        with self.lock:
            self.jobs[job_id] = job_state

        self._run_download_worker(job_id)
        return self.get_job_internal(job_id)

    def cancel_job(self, job_id: str) -> Dict[str, Any]:
        """Requests cancellation of an active or queued download job."""
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                raise ValueError("Download job not found.")
            self.cancelled_jobs.add(job_id)
            if job["status"] in ("queued", "downloading", "merging"):
                job["status"] = "cancelled"
                job["speed_human"] = "Cancelled"
                job["error"] = "Cancelled by user."
        return self.get_job_public(job_id) or {}

    def create_zip_bundle(self, job_ids: List[str]) -> Path:
        """Bundles multiple completed download files into a single ZIP archive."""
        files_to_pack: List[Tuple[Path, str]] = []
        used_names: set[str] = set()

        with self.lock:
            for jid in job_ids[:25]:
                job = self.jobs.get(jid)
                if not job or job.get("status") != "completed" or not job.get("file_path"):
                    continue
                fpath = Path(job["file_path"])
                if fpath.exists():
                    arcname = job.get("filename") or fpath.name
                    if arcname in used_names:
                        arcname = f"{fpath.stem}_{jid[:6]}{fpath.suffix}"
                    used_names.add(arcname)
                    files_to_pack.append((fpath, arcname))

        if not files_to_pack:
            raise ValueError("No completed files available to bundle into ZIP.")

        bundle_id = uuid.uuid4().hex[:10]
        zip_path = settings.DOWNLOAD_DIR / f"bundle_{bundle_id}.zip"
        with zipfile.ZipFile(zip_path, mode="w", compression=zipfile.ZIP_STORED) as zf:
            for fpath, arcname in files_to_pack:
                zf.write(fpath, arcname=arcname)

        return zip_path

    def _update_progress_state(self, job_id: str, hook_data: Dict[str, Any], threads: int) -> None:
        status = hook_data.get("status")
        with self.lock:
            if job_id in self.cancelled_jobs:
                raise DownloadCancelled("Cancelled by user.")
            current = self.jobs.get(job_id)
            if not current:
                return
            if status == "downloading":
                downloaded = int(hook_data.get("downloaded_bytes") or 0)
                total = int(hook_data.get("total_bytes") or hook_data.get("total_bytes_estimate") or 0)
                speed = float(hook_data.get("speed") or 0.0)
                eta = hook_data.get("eta")

                pct = (downloaded / total * 100.0) if total > 0 else current.get("percent", 5.0)
                current["status"] = "downloading"
                current["percent"] = round(min(pct, 99.0), 1)
                current["downloaded_bytes"] = downloaded
                current["total_bytes"] = total
                current["speed_bps"] = speed
                current["speed_human"] = f"{format_bytes(speed)}/s" if speed else f"{threads}x streams"
                current["eta_seconds"] = int(eta) if eta is not None else None
            elif status == "finished":
                current["status"] = "merging"
                current["percent"] = 99.5
                current["speed_human"] = "Finalizing..."

    def _locate_output_file(self, prepared_path: Path, job_folder: Path) -> Path:
        if prepared_path.exists():
            return prepared_path
        candidates = [p for p in job_folder.glob("*") if p.is_file() and not p.name.endswith(".part")]
        if candidates:
            return max(candidates, key=lambda p: p.stat().st_size)
        raise RuntimeError("Download finished but output media file was not found.")

    def _configure_worker_ydl_opts(
        self,
        job: Dict[str, Any],
        job_folder: Path,
        progress_hook: Any,
    ) -> Dict[str, Any]:
        quality = job["quality"]
        threads = job["threads"]
        start_sec = job.get("start_sec")
        end_sec = job.get("end_sec")
        subtitles = job.get("subtitles", False)
        audio_format = job.get("audio_format", "m4a")

        ydl_opts = self._base_ydl_opts()
        ydl_opts.update({
            "format": self._build_format_selector(quality),
            "noplaylist": True,
            "windowsfilenames": True,
            "outtmpl": str(job_folder / "%(title).100B [%(id)s].%(ext)s"),
            "progress_hooks": [progress_hook],
            "concurrent_fragment_downloads": threads,
            "http_chunk_size": settings.HTTP_CHUNK_SIZE,
            "retries": settings.RETRIES,
            "fragment_retries": settings.FRAGMENT_RETRIES,
            "buffersize": 1024 * 64,
        })

        postprocessors: List[Dict[str, Any]] = []

        if FFMPEG_PATH:
            if quality == "audio" and audio_format == "mp3":
                postprocessors.append({
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                })
                postprocessors.append({"key": "FFmpegMetadata", "add_metadata": True})
            elif quality != "audio":
                ydl_opts["merge_output_format"] = "mp4"

            if start_sec is not None or end_sec is not None:
                s_val = start_sec if start_sec is not None else 0.0
                e_val = end_sec if end_sec is not None else float("inf")
                ydl_opts["download_ranges"] = download_range_func(None, [(s_val, e_val)])
                ydl_opts["force_keyframes_at_cuts"] = True

            if subtitles and quality != "audio":
                ydl_opts["writesubtitles"] = True
                ydl_opts["writeautomaticsub"] = True
                ydl_opts["subtitleslangs"] = ["en.*", "en"]
                postprocessors.append({"key": "FFmpegEmbedSubtitle"})

        if postprocessors:
            ydl_opts["postprocessors"] = postprocessors

        return ydl_opts

    def _run_download_worker(self, job_id: str) -> None:
        with self.lock:
            job = self.jobs.get(job_id)
            if not job or job_id in self.cancelled_jobs:
                return
            job["status"] = "downloading"
            job["speed_human"] = "Connecting..."
            url = job["url"]
            quality = job["quality"]
            threads = job["threads"]
            job_snapshot = dict(job)

        job_folder = settings.DOWNLOAD_DIR / job_id
        job_folder.mkdir(parents=True, exist_ok=True)
        last_hook_update = [0.0]

        def progress_hook(d: Dict[str, Any]) -> None:
            if job_id in self.cancelled_jobs:
                raise DownloadCancelled("Cancelled by user.")
            now = time.monotonic()
            if d.get("status") == "downloading" and (now - last_hook_update[0]) < 0.25:
                return
            last_hook_update[0] = now
            self._update_progress_state(job_id, d, threads)

        ydl_opts = self._configure_worker_ydl_opts(job_snapshot, job_folder, progress_hook)

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=True)
                prepared_path = Path(ydl.prepare_filename(info))

            if job_id in self.cancelled_jobs:
                raise DownloadCancelled("Cancelled by user.")

            final_file = self._locate_output_file(prepared_path, job_folder)
            clean_title = sanitize_filename(info.get("title") or job["title"])
            ext = final_file.suffix.lstrip(".") or ("m4a" if quality == "audio" else "mp4")
            quality_tag = "ORIGINAL" if quality == "original" else quality.upper()
            clip_suffix = ""
            if job_snapshot.get("clip_start") or job_snapshot.get("clip_end"):
                clip_suffix = " [Clip]"
            download_filename = f"{clean_title}{clip_suffix} [{quality_tag}].{ext}"
            file_size = final_file.stat().st_size

            with self.lock:
                current = self.jobs.get(job_id)
                if current:
                    current["title"] = info.get("title") or current["title"]
                    current["status"] = "completed"
                    current["percent"] = 100.0
                    current["downloaded_bytes"] = file_size
                    current["total_bytes"] = file_size
                    current["speed_human"] = "Ready"
                    current["file_path"] = str(final_file)
                    current["filename"] = download_filename
        except DownloadCancelled:
            shutil.rmtree(job_folder, ignore_errors=True)
            with self.lock:
                current = self.jobs.get(job_id)
                if current:
                    current["status"] = "cancelled"
                    current["error"] = "Cancelled by user."
                    current["speed_human"] = "Cancelled"
        except Exception as exc:
            err_msg = re.sub(r"\x1b\[[0-9;]*m", "", str(exc))
            with self.lock:
                current = self.jobs.get(job_id)
                if current:
                    current["status"] = "error"
                    current["error"] = err_msg
                    current["speed_human"] = "Failed"

    def get_job_public(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                return None
            return {k: v for k, v in job.items() if k not in ("file_path", "start_sec", "end_sec")}

    def get_jobs_batch(self, job_ids: List[str]) -> List[Dict[str, Any]]:
        with self.lock:
            results = []
            for jid in job_ids[:30]:
                job = self.jobs.get(jid)
                if job:
                    results.append(
                        {k: v for k, v in job.items() if k not in ("file_path", "start_sec", "end_sec")}
                    )
            return results

    def get_job_internal(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self.lock:
            job = self.jobs.get(job_id)
            return dict(job) if job else None


download_manager = DownloadManager()
