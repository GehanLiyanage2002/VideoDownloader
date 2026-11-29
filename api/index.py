import json
import re
import shutil
import sys
import traceback
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))


def _normalize_api_path(raw_path: str) -> str:
    parsed = urlparse(raw_path or "/")
    path = parsed.path or "/"
    if path.startswith("/api/"):
        path = path[4:]
    elif path == "/api":
        path = "/"
    return path.rstrip("/") or "/"


class handler(BaseHTTPRequestHandler):  # NOSONAR - Vercel requires lowercase 'handler' class name
    """
    Native Vercel Python Serverless Function handler using standard library BaseHTTPRequestHandler.
    Avoids @vercel/python ASGI event-loop initialization crashes while serving all /api/* routes.
    """

    def log_message(self, format_str: str, *args) -> None:
        # Suppress default stderr logging noise in serverless logs
        pass

    def _get_client_ip(self) -> str:
        forwarded = self.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
        return self.client_address[0] if self.client_address else "unknown"

    def _write_common_headers(self, extra_headers=None) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "geolocation=(), microphone=(), camera=()")

        origin = self.headers.get("origin")
        if origin:
            try:
                from backend.core.config import settings
                if origin in settings.ALLOWED_ORIGINS:
                    self.send_header("Access-Control-Allow-Origin", origin)
            except Exception:
                pass
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Accept")

        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, str(v))

    def _send_json(self, status_code: int, payload: dict, extra_headers=None) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._write_common_headers(extra_headers)
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        length_str = self.headers.get("content-length") or "0"
        try:
            length = max(0, int(length_str))
        except ValueError:
            length = 0
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._write_common_headers()
        self.end_headers()

    def do_GET(self) -> None:
        try:
            parsed_url = urlparse(self.path or "/")
            route = _normalize_api_path(self.path)
            query = parse_qs(parsed_url.query)

            from backend.core.config import settings
            from backend.core.detector import PLATFORM_CONFIGS
            from backend.core.security import validate_uuid, ensure_safe_download_path
            from backend.services.downloader import download_manager, FFMPEG_PATH

            if route in ("/health", "/index.py", "/"):
                self._send_json(
                    200,
                    {
                        "status": "ok",
                        "project": settings.PROJECT_NAME,
                        "version": settings.VERSION,
                        "ffmpeg_enabled": bool(FFMPEG_PATH),
                        "default_threads": settings.DEFAULT_CONCURRENT_FRAGMENTS,
                        "max_threads": settings.MAX_CONCURRENT_FRAGMENTS,
                        "supported_platforms": [
                            {
                                "id": cfg["id"],
                                "name": cfg["name"],
                                "short_name": cfg["short_name"],
                                "color": cfg["color"],
                                "supports_playlist": cfg["supports_playlist"],
                            }
                            for cfg in PLATFORM_CONFIGS.values()
                        ],
                    },
                )
                return

            if route.startswith("/progress/"):
                raw_job_id = route.split("/progress/", 1)[1].strip("/")
                try:
                    safe_id = validate_uuid(raw_job_id)
                except ValueError as exc:
                    self._send_json(400, {"detail": str(exc)})
                    return

                job = download_manager.get_job_public(safe_id)
                if not job:
                    self._send_json(404, {"detail": "Download task not found."})
                    return
                self._send_json(200, job)
                return

            if route.startswith("/file/"):
                raw_job_id = route.split("/file/", 1)[1].strip("/")
                try:
                    safe_id = validate_uuid(raw_job_id)
                except ValueError as exc:
                    self._send_json(400, {"detail": str(exc)})
                    return

                job = download_manager.get_job_internal(safe_id)
                fallback_url = (query.get("url") or [None])[0]

                if (not job or not job.get("file_path") or not Path(job["file_path"]).exists()) and fallback_url:
                    try:
                        job = download_manager.download_on_demand(
                            job_id=safe_id,
                            url=fallback_url,
                            quality=(query.get("quality") or ["original"])[0],
                            title=(query.get("title") or [None])[0],
                            clip_start=(query.get("clip_start") or [None])[0],
                            clip_end=(query.get("clip_end") or [None])[0],
                            subtitles=((query.get("subtitles") or ["false"])[0].lower() == "true"),
                            audio_format=(query.get("audio_format") or ["m4a"])[0],
                        )
                    except ValueError as exc:
                        self._send_json(400, {"detail": str(exc)})
                        return
                    except Exception as exc:
                        self._send_json(422, {"detail": str(exc)})
                        return

                if not job:
                    self._send_json(404, {"detail": "Download job not found."})
                    return
                if job.get("status") == "error":
                    self._send_json(422, {"detail": job.get("error") or "Download failed."})
                    return
                if job.get("status") != "completed" or not job.get("file_path"):
                    self._send_json(400, {"detail": "File is not ready for download yet."})
                    return

                try:
                    safe_file_path = ensure_safe_download_path(Path(job["file_path"]))
                except ValueError as exc:
                    self._send_json(403, {"detail": str(exc)})
                    return

                if not safe_file_path.exists():
                    self._send_json(404, {"detail": "File expired or missing on server."})
                    return

                filename = job.get("filename") or safe_file_path.name
                suffix = safe_file_path.suffix.lower()
                if suffix == ".mp3":
                    media_type = "audio/mpeg"
                elif suffix == ".m4a":
                    media_type = "audio/mp4"
                else:
                    media_type = "video/mp4"

                encoded_filename = quote(filename)
                ascii_fallback = (
                    re.sub(r"[^\x20-\x7E]+", "", filename).replace('"', "").replace("\\", "").strip()
                    or f"video{suffix or '.mp4'}"
                )
                file_size = safe_file_path.stat().st_size

                self.send_response(200)
                self.send_header("Content-Type", media_type)
                self.send_header("Content-Length", str(file_size))
                self._write_common_headers(
                    {
                        "Content-Disposition": f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{encoded_filename}',
                        "Cache-Control": "no-store",
                    }
                )
                self.end_headers()
                with safe_file_path.open("rb") as f:
                    shutil.copyfileobj(f, self.wfile, length=64 * 1024)
                return

            self._send_json(404, {"detail": f"API endpoint not found: {route}"})
        except Exception as exc:
            self._send_json(
                500,
                {
                    "detail": f"Server error: {str(exc)}",
                    "traceback": traceback.format_exc(),
                },
            )

    def do_POST(self) -> None:
        try:
            route = _normalize_api_path(self.path)
            payload = self._read_json_body()
            client_ip = self._get_client_ip()

            from backend.core.config import settings
            from backend.core.detector import detect_platform
            from backend.core.security import (
                rate_limiter,
                validate_uuid,
                ensure_safe_download_path,
            )
            from backend.services.downloader import download_manager

            if route == "/detect":
                self._send_json(200, detect_platform(str(payload.get("url") or "")))
                return

            if route == "/analyze":
                allowed, retry_after = rate_limiter.is_allowed(
                    f"analyze:{client_ip}",
                    limit=settings.RATE_LIMIT_ANALYZE_PER_MIN,
                )
                if not allowed:
                    self._send_json(
                        429,
                        {"detail": f"Rate limit exceeded. Please wait {retry_after}s before analyzing another URL."},
                        extra_headers={"Retry-After": str(retry_after)},
                    )
                    return

                try:
                    result = download_manager.analyze_url(
                        str(payload.get("url") or ""),
                        payload.get("extract_playlist"),
                    )
                    self._send_json(200, result)
                except ValueError as exc:
                    self._send_json(400, {"detail": str(exc)})
                except Exception as exc:
                    self._send_json(422, {"detail": f"Could not extract media stream: {str(exc)}"})
                return

            if route == "/download":
                allowed, retry_after = rate_limiter.is_allowed(
                    f"download:{client_ip}",
                    limit=settings.RATE_LIMIT_DOWNLOAD_PER_MIN,
                )
                if not allowed:
                    self._send_json(
                        429,
                        {"detail": f"Too many active download requests. Please retry in {retry_after}s."},
                        extra_headers={"Retry-After": str(retry_after)},
                    )
                    return

                try:
                    result = download_manager.start_download(
                        url=str(payload.get("url") or ""),
                        quality=str(payload.get("quality") or "original"),
                        speed_boost_threads=int(payload.get("speed_boost_threads") or 8),
                        title=payload.get("title"),
                        platform_id=payload.get("platform_id"),
                        clip_start=payload.get("clip_start"),
                        clip_end=payload.get("clip_end"),
                        subtitles=bool(payload.get("subtitles", False)),
                        audio_format=str(payload.get("audio_format") or "m4a"),
                    )
                    self._send_json(200, result)
                except ValueError as exc:
                    self._send_json(400, {"detail": str(exc)})
                except Exception as exc:
                    self._send_json(500, {"detail": str(exc)})
                return

            if route == "/progress/batch":
                raw_ids = payload.get("job_ids") or []
                valid_ids = []
                for raw_id in raw_ids[:30]:
                    try:
                        valid_ids.append(validate_uuid(raw_id))
                    except ValueError:
                        continue
                self._send_json(200, {"jobs": download_manager.get_jobs_batch(valid_ids)})
                return

            if route.startswith("/cancel/"):
                raw_job_id = route.split("/cancel/", 1)[1].strip("/")
                try:
                    safe_id = validate_uuid(raw_job_id)
                    self._send_json(200, download_manager.cancel_job(safe_id))
                except ValueError as exc:
                    self._send_json(400, {"detail": str(exc)})
                return

            if route == "/zip":
                raw_ids = payload.get("job_ids") or []
                valid_ids = []
                for raw_id in raw_ids[:25]:
                    try:
                        valid_ids.append(validate_uuid(raw_id))
                    except ValueError:
                        continue
                try:
                    zip_path = download_manager.create_zip_bundle(valid_ids)
                    safe_zip = ensure_safe_download_path(zip_path)
                except ValueError as exc:
                    self._send_json(400, {"detail": str(exc)})
                    return

                zip_size = safe_zip.stat().st_size
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(zip_size))
                self._write_common_headers(
                    {
                        "Content-Disposition": 'attachment; filename="OmniStream_Downloads.zip"',
                        "Cache-Control": "no-store",
                    }
                )
                self.end_headers()
                with safe_zip.open("rb") as f:
                    shutil.copyfileobj(f, self.wfile, length=64 * 1024)
                return

            self._send_json(404, {"detail": f"API endpoint not found: {route}"})
        except Exception as exc:
            self._send_json(
                500,
                {
                    "detail": f"Server error: {str(exc)}",
                    "traceback": traceback.format_exc(),
                },
            )
