import os
import tempfile
from pathlib import Path
from typing import List

BASE_DIR = Path(__file__).resolve().parent.parent.parent


def _load_dotenv() -> None:
    env_path = BASE_DIR / ".env"
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, val = line.partition("=")
            key = key.strip()
            val = val.strip().strip("'\"")
            if key:
                os.environ.setdefault(key, val)
    except OSError:
        pass


_load_dotenv()

IS_SERVERLESS = bool(
    os.getenv("VERCEL")
    or os.getenv("AWS_LAMBDA_FUNCTION_NAME")
    or os.getenv("SERVERLESS")
)


def _resolve_download_dir() -> Path:
    fallback = Path(tempfile.gettempdir()) / "omnistream_downloads"
    if IS_SERVERLESS:
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback
    try:
        target = BASE_DIR / "downloads"
        target.mkdir(parents=True, exist_ok=True)
        probe = target / ".write_probe"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return target
    except OSError:
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


DOWNLOAD_DIR = _resolve_download_dir()


def _parse_origins() -> List[str]:
    raw = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:8000,http://127.0.0.1:8000,http://localhost:5173,http://127.0.0.1:5173",
    )
    origins = [o.strip() for o in raw.split(",") if o.strip()]
    for env_key in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        val = os.getenv(env_key, "").strip()
        if val:
            origin = val if val.startswith("http") else f"https://{val}"
            if origin not in origins:
                origins.append(origin)
    return origins


class Settings:
    PROJECT_NAME: str = "OmniStream Video Downloader"
    VERSION: str = "2.2.0"
    API_PREFIX: str = "/api"
    IS_SERVERLESS: bool = IS_SERVERLESS
    DOWNLOAD_DIR: Path = DOWNLOAD_DIR
    ALLOWED_ORIGINS: List[str] = _parse_origins()

    # Concurrency & Speed configuration
    DEFAULT_CONCURRENT_FRAGMENTS: int = int(os.getenv("DEFAULT_THREADS", "8"))
    MAX_CONCURRENT_FRAGMENTS: int = int(os.getenv("MAX_THREADS", "16"))
    MAX_CONCURRENT_DOWNLOAD_JOBS: int = int(os.getenv("MAX_DOWNLOAD_WORKERS", "3"))
    HTTP_CHUNK_SIZE: int = 10 * 1024 * 1024  # 10 MB dynamic chunking
    SOCKET_TIMEOUT: int = 25
    RETRIES: int = 5
    FRAGMENT_RETRIES: int = 5

    # Cache, Optional Cookies & Proxy
    ANALYZE_CACHE_TTL_SECONDS: int = int(os.getenv("ANALYZE_CACHE_TTL", "300"))
    COOKIES_FILE: str = os.getenv("COOKIES_FILE", "").strip()
    COOKIES_CONTENT: str = os.getenv("COOKIES_CONTENT", "").strip()
    COOKIES_BASE64: str = os.getenv("COOKIES_BASE64", "").strip()
    PROXY_URL: str = os.getenv("PROXY_URL", "").strip()

    # Security & Resource protection limits for public internet deployment
    MAX_URL_LENGTH: int = 2048
    MAX_FILESIZE_BYTES: int = int(os.getenv("MAX_FILESIZE_MB", "1500")) * 1024 * 1024
    FILE_RETENTION_SECONDS: int = int(os.getenv("FILE_RETENTION_SECONDS", "1800"))
    RATE_LIMIT_ANALYZE_PER_MIN: int = int(os.getenv("RATE_LIMIT_ANALYZE", "30"))
    RATE_LIMIT_DOWNLOAD_PER_MIN: int = int(os.getenv("RATE_LIMIT_DOWNLOAD", "12"))


settings = Settings()
