import os
from pathlib import Path
from typing import List

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DOWNLOAD_DIR = BASE_DIR / "downloads"
DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _parse_origins() -> List[str]:
    raw = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:8000,http://127.0.0.1:8000,http://localhost:5173,http://127.0.0.1:5173",
    )
    return [o.strip() for o in raw.split(",") if o.strip()]


class Settings:
    PROJECT_NAME: str = "OmniStream Video Downloader"
    VERSION: str = "2.2.0"
    API_PREFIX: str = "/api"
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

    # Cache & Optional Cookies
    ANALYZE_CACHE_TTL_SECONDS: int = int(os.getenv("ANALYZE_CACHE_TTL", "300"))
    COOKIES_FILE: str = os.getenv("COOKIES_FILE", "").strip()

    # Security & Resource protection limits for public internet deployment
    MAX_URL_LENGTH: int = 2048
    MAX_FILESIZE_BYTES: int = int(os.getenv("MAX_FILESIZE_MB", "1500")) * 1024 * 1024
    FILE_RETENTION_SECONDS: int = int(os.getenv("FILE_RETENTION_SECONDS", "1800"))
    RATE_LIMIT_ANALYZE_PER_MIN: int = int(os.getenv("RATE_LIMIT_ANALYZE", "30"))
    RATE_LIMIT_DOWNLOAD_PER_MIN: int = int(os.getenv("RATE_LIMIT_DOWNLOAD", "12"))


settings = Settings()
