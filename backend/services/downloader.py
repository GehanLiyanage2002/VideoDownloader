import os
import re
import time
import uuid
import shutil
import logging
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Dict, Any, Optional, List

import yt_dlp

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
    except ImportError as exc:
        logger.debug("imageio-ffmpeg not installed: %s", exc)
    except OSError as exc:
        logger.debug("Failed to locate ffmpeg binary: %s", exc)
    return shutil.which("ffmpeg")


FFMPEG_PATH = get_ffmpeg_path()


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
        if height <= 720:
            best_720 = max(best_720, total_est)
        if height <= 480:
            best_480 = max(best_480, total_est)

    if duration and duration > 0:
        best_orig = best_orig or int(duration * 450 * 1024)
        best_720 = best_720 or int(duration * 220 * 1024)
        best_480 = best_480 or int(duration * 115 * 1024)
        best_audio = best_audio or int(duration * 20 * 1024)

    return {
        "max_height": max_height,
        "max_fps": max_fps,
        "best_orig": best_orig,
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
    """Builds the 480p, 720p, Original Quality, and Audio Track presets."""
    metrics = _compute_stream_metrics(formats or [], duration)
    max_res_label = _format_resolution_label(metrics["max_height"])
    max_fps = metrics["max_fps"]

    qualities = [
        {
            "id": "original",
            "label": "Original Quality",
            "badge": f"MAX • {max_res_label}",
            "resolution": max_res_label,
            "description": "Uncompressed highest source stream available from platform CDN",
            "ext": "mp4",
            "estimated_size_bytes": metrics["best_orig"] or None,
            "estimated_size_human": format_bytes(metrics["best_orig"]) or "Auto",
            "fps": max_fps,
            "recommended": True,
        },
        {
            "id": "720p",
            "label": "720p HD",
            "badge": "HD • Fast",
            "resolution": "1280×720 (720p)",
            "description": "Balanced high-definition clarity and mobile-friendly file size",
            "ext": "mp4",
            "estimated_size_bytes": metrics["best_720"] or None,
            "estimated_size_human": format_bytes(metrics["best_720"]) or "Auto",
            "fps": min(max_fps, 60) if max_fps else 30,
            "recommended": False,
        },
        {
            "id": "480p",
            "label": "480p Standard",
            "badge": "SD • Data Saver",
            "resolution": "854×480 (480p)",
            "description": "Compact size for ultra-fast downloading and low mobile data usage",
            "ext": "mp4",
            "estimated_size_bytes": metrics["best_480"] or None,
            "estimated_size_human": format_bytes(metrics["best_480"]) or "Auto",
            "fps": 30,
            "recommended": False,
        },
        {
            "id": "audio",
            "label": "Audio Track Only",
            "badge": "HQ Audio",
            "resolution": "High Bitrate M4A/MP3",
            "description": "Extract original audio stream directly without video track",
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
    Manages video analysis, bounded multi-connection download tasks,
    and automatic disk cleanup for public internet deployments.
    """

    def __init__(self) -> None:
        self.jobs: Dict[str, Dict[str, Any]] = {}
        self.lock = threading.Lock()
        self.executor = ThreadPoolExecutor(
            max_workers=settings.MAX_CONCURRENT_DOWNLOAD_JOBS,
            thread_name_prefix="dl_worker",
        )

    def _base_ydl_opts(self) -> Dict[str, Any]:
        opts: Dict[str, Any] = {
            "quiet": True,
            "no_warnings": True,
            # Enforce TLS certificate validation (never disable in production)
            "nocheckcertificate": False,
            "geo_bypass": True,
            "socket_timeout": settings.SOCKET_TIMEOUT,
            "max_filesize": settings.MAX_FILESIZE_BYTES,
            "http_headers": {
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) "
                    "Chrome/131.0.0.0 Safari/537.36"
                ),
                "Accept-Language": "en-US,en;q=0.9",
            },
        }
        if FFMPEG_PATH:
            opts["ffmpeg_location"] = FFMPEG_PATH
        return opts

    def cleanup_expired_files(self) -> None:
        """Deletes temporary downloaded files older than FILE_RETENTION_SECONDS."""
        now = time.time()
        retention = settings.FILE_RETENTION_SECONDS
        expired_ids: List[str] = []

        with self.lock:
            for jid, job in list(self.jobs.items()):
                age = now - job.get("created_at", now)
                if age > retention and job.get("status") in ("completed", "error"):
                    expired_ids.append(jid)
                    self.jobs.pop(jid, None)

        for jid in expired_ids:
            folder = settings.DOWNLOAD_DIR / jid
            if folder.exists():
                shutil.rmtree(folder, ignore_errors=True)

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

        ydl_opts = self._base_ydl_opts()
        ydl_opts["skip_download"] = True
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
            return self._build_playlist_response(info, detection, normalized_url)

        return self._build_single_video_response(info, detection, normalized_url)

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
            "max_resolution": "Original / 720p / 480p",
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
            "480p": "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=480]+bestaudio/best[height<=480]/best",
            "720p": "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=720]+bestaudio/best[height<=720]/best",
            "audio": "bestaudio[ext=m4a]/bestaudio/best",
            "original": "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best",
        }
        selectors_progressive = {
            "480p": "best[height<=480][ext=mp4]/best[height<=480]/best",
            "720p": "best[height<=720][ext=mp4]/best[height<=720]/best",
            "audio": "bestaudio[ext=m4a]/bestaudio/best",
            "original": "best[ext=mp4]/best",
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
    ) -> Dict[str, Any]:
        self.cleanup_expired_files()
        detection = detect_platform(url)
        if not detection["valid"]:
            raise ValueError("Invalid public video URL.")

        safe_url = validate_safe_public_url(detection["normalized_url"], resolve_dns=True)
        job_id = str(uuid.uuid4())
        threads = max(1, min(int(speed_boost_threads or 8), settings.MAX_CONCURRENT_FRAGMENTS))

        job_state: Dict[str, Any] = {
            "job_id": job_id,
            "url": safe_url,
            "title": title or f"{detection['platform_name']} Video",
            "platform_id": platform_id or detection["platform_id"],
            "platform_name": detection["platform_name"],
            "quality": quality,
            "threads": threads,
            "status": "queued",
            "percent": 0.0,
            "speed_bps": 0.0,
            "speed_human": "Queued in Turbo Engine...",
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

        self.executor.submit(self._run_download_worker, job_id)
        return self.get_job_public(job_id) or job_state

    def _update_progress_state(self, job_id: str, hook_data: Dict[str, Any], threads: int) -> None:
        status = hook_data.get("status")
        with self.lock:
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
                current["speed_human"] = f"{format_bytes(speed)}/s" if speed else f"Turbo {threads}x Streams"
                current["eta_seconds"] = int(eta) if eta is not None else None
            elif status == "finished":
                current["status"] = "merging"
                current["percent"] = 99.5
                current["speed_human"] = "Finalizing container..."

    def _locate_output_file(self, prepared_path: Path, job_folder: Path) -> Path:
        if prepared_path.exists():
            return prepared_path
        candidates = list(job_folder.glob("*"))
        if candidates:
            return max(candidates, key=lambda p: p.stat().st_size)
        raise RuntimeError("Download finished but output media file was not found.")

    def _run_download_worker(self, job_id: str) -> None:
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                return
            job["status"] = "downloading"
            job["speed_human"] = "Connecting to CDN..."
            url = job["url"]
            quality = job["quality"]
            threads = job["threads"]

        job_folder = settings.DOWNLOAD_DIR / job_id
        job_folder.mkdir(parents=True, exist_ok=True)
        last_hook_update = [0.0]

        def progress_hook(d: Dict[str, Any]) -> None:
            now = time.monotonic()
            if d.get("status") == "downloading" and (now - last_hook_update[0]) < 0.25:
                return
            last_hook_update[0] = now
            self._update_progress_state(job_id, d, threads)

        ydl_opts = self._base_ydl_opts()
        ydl_opts.update({
            "format": self._build_format_selector(quality),
            "noplaylist": True,
            "outtmpl": str(job_folder / "%(title).100B [%(id)s].%(ext)s"),
            "progress_hooks": [progress_hook],
            "concurrent_fragment_downloads": threads,
            "http_chunk_size": settings.HTTP_CHUNK_SIZE,
            "retries": settings.RETRIES,
            "fragment_retries": settings.FRAGMENT_RETRIES,
            "buffersize": 1024 * 64,
        })
        if FFMPEG_PATH and quality != "audio":
            ydl_opts["merge_output_format"] = "mp4"

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=True)
                prepared_path = Path(ydl.prepare_filename(info))

            final_file = self._locate_output_file(prepared_path, job_folder)
            clean_title = sanitize_filename(info.get("title") or job["title"])
            ext = final_file.suffix.lstrip(".") or ("m4a" if quality == "audio" else "mp4")
            quality_tag = "ORIGINAL" if quality == "original" else quality.upper()
            download_filename = f"{clean_title} [{quality_tag}].{ext}"
            file_size = final_file.stat().st_size

            with self.lock:
                current = self.jobs.get(job_id)
                if current:
                    current["title"] = info.get("title") or current["title"]
                    current["status"] = "completed"
                    current["percent"] = 100.0
                    current["downloaded_bytes"] = file_size
                    current["total_bytes"] = file_size
                    current["speed_human"] = "Ready to Save"
                    current["file_path"] = str(final_file)
                    current["filename"] = download_filename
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
            return {k: v for k, v in job.items() if k != "file_path"}

    def get_jobs_batch(self, job_ids: List[str]) -> List[Dict[str, Any]]:
        with self.lock:
            results = []
            for jid in job_ids[:30]:
                job = self.jobs.get(jid)
                if job:
                    results.append({k: v for k, v in job.items() if k != "file_path"})
            return results

    def get_job_internal(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self.lock:
            job = self.jobs.get(job_id)
            return dict(job) if job else None


download_manager = DownloadManager()
