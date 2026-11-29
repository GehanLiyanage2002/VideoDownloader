from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class DetectRequest(BaseModel):
    url: str


class AnalyzeRequest(BaseModel):
    url: str
    extract_playlist: Optional[bool] = None  # If None, auto-decide based on URL


class QualityOption(BaseModel):
    id: str  # "480p", "720p", "1080p", "original", "audio"
    label: str
    badge: str
    resolution: str
    description: str
    ext: str = "mp4"
    estimated_size_bytes: Optional[int] = None
    estimated_size_human: Optional[str] = None
    fps: Optional[float] = None
    has_hdr: bool = False


class PlaylistItem(BaseModel):
    index: int
    id: str
    title: str
    url: str
    duration: Optional[float] = None
    duration_string: str = "--:--"
    thumbnail: Optional[str] = None
    uploader: Optional[str] = None


class MediaAnalysisResponse(BaseModel):
    detection: Dict[str, Any]
    is_playlist: bool
    title: str
    uploader: Optional[str] = None
    duration: Optional[float] = None
    duration_string: str = "--:--"
    thumbnail: Optional[str] = None
    view_count: Optional[int] = None
    webpage_url: str
    max_resolution: Optional[str] = None
    qualities: List[Dict[str, Any]] = Field(default_factory=list)
    playlist_count: int = 0
    playlist_items: List[PlaylistItem] = Field(default_factory=list)


class DownloadStartRequest(BaseModel):
    url: str
    quality: str = "original"  # "480p", "720p", "1080p", "original", "audio"
    speed_boost_threads: int = 8  # 1, 4, 8, 16 concurrent fragment threads
    title: Optional[str] = None
    platform_id: Optional[str] = None
    clip_start: Optional[str] = None  # Optional MM:SS or HH:MM:SS trim start
    clip_end: Optional[str] = None    # Optional MM:SS or HH:MM:SS trim end
    subtitles: bool = False           # Embed subtitles when available
    audio_format: str = "m4a"         # "m4a" or "mp3"


class BatchProgressRequest(BaseModel):
    job_ids: List[str] = Field(default_factory=list)


class ZipBundleRequest(BaseModel):
    job_ids: List[str] = Field(default_factory=list)
