import asyncio
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.core.config import settings, BASE_DIR
from backend.core.detector import detect_platform, PLATFORM_CONFIGS
from backend.core.security import (
    rate_limiter,
    validate_uuid,
    ensure_safe_download_path,
)
from backend.models.schemas import (
    DetectRequest,
    AnalyzeRequest,
    DownloadStartRequest,
    BatchProgressRequest,
    ZipBundleRequest,
)
from backend.services.downloader import download_manager, FFMPEG_PATH


@asynccontextmanager
async def lifespan(_app: FastAPI):
    stop_event = asyncio.Event()

    async def periodic_cleanup():
        while not stop_event.is_set():
            try:
                await asyncio.to_thread(download_manager.cleanup_expired_files)
            except Exception:
                pass
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=180.0)
            except asyncio.TimeoutError:
                continue

    cleanup_task = asyncio.create_task(periodic_cleanup())
    try:
        yield
    finally:
        stop_event.set()
        cleanup_task.cancel()
        try:
            await cleanup_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Multi-platform video & playlist downloader API",
    lifespan=None if settings.IS_SERVERLESS else lifespan,
)

# Strict CORS policy configured via ALLOWED_ORIGINS environment variable (SonarQube S5122 compliant)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Accept"],
)


_API_SHORT_PATHS = ("/health", "/detect", "/analyze", "/download", "/zip", "/progress/batch")
_API_SHORT_PREFIXES = ("/cancel/", "/progress/", "/file/")


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    path = getattr(getattr(request, "url", None), "path", "") or ""
    if hasattr(request, "scope") and isinstance(request.scope, dict):
        if path in _API_SHORT_PATHS or path.startswith(_API_SHORT_PREFIXES):
            request.scope["path"] = f"/api{path}"
    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    return response


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@app.get("/api/health")
def health_check():
    return {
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
    }


@app.post("/api/detect")
def detect_url_platform(payload: DetectRequest):
    return detect_platform(payload.url)


@app.post("/api/analyze")
async def analyze_media(payload: AnalyzeRequest, request: Request):
    client_ip = _get_client_ip(request)
    allowed, retry_after = rate_limiter.is_allowed(
        f"analyze:{client_ip}",
        limit=settings.RATE_LIMIT_ANALYZE_PER_MIN,
    )
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded. Please wait {retry_after}s before analyzing another URL.",
            headers={"Retry-After": str(retry_after)},
        )

    try:
        return await asyncio.to_thread(
            download_manager.analyze_url,
            payload.url,
            payload.extract_playlist,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail=f"Could not extract media stream: {str(exc)}",
        ) from exc


@app.post("/api/download")
def start_download(payload: DownloadStartRequest, request: Request):
    client_ip = _get_client_ip(request)
    allowed, retry_after = rate_limiter.is_allowed(
        f"download:{client_ip}",
        limit=settings.RATE_LIMIT_DOWNLOAD_PER_MIN,
    )
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Too many active download requests. Please retry in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )

    try:
        return download_manager.start_download(
            url=payload.url,
            quality=payload.quality,
            speed_boost_threads=payload.speed_boost_threads,
            title=payload.title,
            platform_id=payload.platform_id,
            clip_start=payload.clip_start,
            clip_end=payload.clip_end,
            subtitles=payload.subtitles,
            audio_format=payload.audio_format,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/cancel/{job_id}")
def cancel_download(job_id: str):
    try:
        safe_id = validate_uuid(job_id)
        return download_manager.cancel_job(safe_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/zip")
def download_zip_bundle(payload: ZipBundleRequest):
    valid_ids = []
    for raw_id in payload.job_ids[:25]:
        try:
            valid_ids.append(validate_uuid(raw_id))
        except ValueError:
            continue

    try:
        zip_path = download_manager.create_zip_bundle(valid_ids)
        safe_zip = ensure_safe_download_path(zip_path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return FileResponse(
        path=str(safe_zip),
        media_type="application/zip",
        filename="OmniStream_Downloads.zip",
        headers={
            "Content-Disposition": "attachment; filename=\"OmniStream_Downloads.zip\"",
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/progress/{job_id}")
def get_download_progress(job_id: str):
    try:
        safe_id = validate_uuid(job_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    job = download_manager.get_job_public(safe_id)
    if not job:
        raise HTTPException(status_code=404, detail="Download task not found.")
    return job


@app.post("/api/progress/batch")
def get_batch_download_progress(payload: BatchProgressRequest):
    valid_ids = []
    for raw_id in payload.job_ids[:30]:
        try:
            valid_ids.append(validate_uuid(raw_id))
        except ValueError:
            continue
    return {"jobs": download_manager.get_jobs_batch(valid_ids)}


@app.get("/api/file/{job_id}")
def download_completed_file(
    job_id: str,
    url: Optional[str] = None,
    quality: str = "original",
    title: Optional[str] = None,
    clip_start: Optional[str] = None,
    clip_end: Optional[str] = None,
    subtitles: bool = False,
    audio_format: str = "m4a",
):
    try:
        safe_id = validate_uuid(job_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    job = download_manager.get_job_internal(safe_id)
    if (not job or not job.get("file_path") or not Path(job["file_path"]).exists()) and url:
        try:
            job = download_manager.download_on_demand(
                job_id=safe_id,
                url=url,
                quality=quality,
                title=title,
                clip_start=clip_start,
                clip_end=clip_end,
                subtitles=subtitles,
                audio_format=audio_format,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    if not job:
        raise HTTPException(status_code=404, detail="Download job not found.")
    if job["status"] == "error":
        raise HTTPException(status_code=422, detail=job.get("error") or "Download failed.")
    if job["status"] != "completed" or not job.get("file_path"):
        raise HTTPException(status_code=400, detail="File is not ready for download yet.")

    try:
        safe_file_path = ensure_safe_download_path(Path(job["file_path"]))
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    if not safe_file_path.exists():
        raise HTTPException(status_code=404, detail="File expired or missing on server.")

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

    return FileResponse(
        path=str(safe_file_path),
        media_type=media_type,
        filename=filename,
        headers={
            "Content-Disposition": f"attachment; filename=\"{ascii_fallback}\"; filename*=UTF-8''{encoded_filename}",
            "Cache-Control": "no-store",
        },
    )


# Mount built frontend if available for single-port production deployment
DIST_DIR = BASE_DIR / "dist"
if not settings.IS_SERVERLESS and DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="frontend")
