import sys
import types
import time
import uuid
import shutil
import zipfile
import asyncio
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

# Ensure project root is on sys.path
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

# Provide lightweight stubs if yt_dlp / pydantic / fastapi are not installed in the active Python environment
try:
    import yt_dlp  # noqa: F401
except ModuleNotFoundError:
    yt_dlp_stub = types.ModuleType("yt_dlp")
    yt_dlp_utils = types.ModuleType("yt_dlp.utils")

    class DownloadCancelled(Exception):
        pass

    def download_range_func(chapters, ranges):
        return ("range_func", chapters, ranges)

    class DummyYoutubeDL:
        def __init__(self, opts=None):
            self.opts = opts or {}

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc_val, exc_tb):
            return False

        def extract_info(self, url, download=False):
            return {}

        def prepare_filename(self, info):
            return "video.mp4"

    yt_dlp_utils.DownloadCancelled = DownloadCancelled
    yt_dlp_utils.download_range_func = download_range_func
    yt_dlp_stub.YoutubeDL = DummyYoutubeDL
    yt_dlp_stub.utils = yt_dlp_utils
    sys.modules["yt_dlp"] = yt_dlp_stub
    sys.modules["yt_dlp.utils"] = yt_dlp_utils

try:
    import pydantic  # noqa: F401
except ModuleNotFoundError:
    pydantic_stub = types.ModuleType("pydantic")

    class BaseModel:
        def __init__(self, **kwargs):
            for cls_attr, cls_val in self.__class__.__dict__.items():
                if not cls_attr.startswith("_") and not callable(cls_val):
                    setattr(self, cls_attr, cls_val)
            for k, v in kwargs.items():
                setattr(self, k, v)

    def Field(default=None, default_factory=None):
        return default_factory() if default_factory else default

    pydantic_stub.BaseModel = BaseModel
    pydantic_stub.Field = Field
    sys.modules["pydantic"] = pydantic_stub

try:
    import fastapi  # noqa: F401
except ModuleNotFoundError:
    fastapi_stub = types.ModuleType("fastapi")
    fastapi_cors = types.ModuleType("fastapi.middleware.cors")
    fastapi_responses = types.ModuleType("fastapi.responses")
    fastapi_staticfiles = types.ModuleType("fastapi.staticfiles")

    class HTTPException(Exception):
        def __init__(self, status_code: int, detail: str = "", headers=None):
            super().__init__(detail)
            self.status_code = status_code
            self.detail = detail
            self.headers = headers or {}

    class FastAPI:
        def __init__(self, **kwargs):
            self.title = kwargs.get("title", "")
            self.version = kwargs.get("version", "")

        def add_middleware(self, *args, **kwargs):
            pass

        def middleware(self, *args, **kwargs):
            def decorator(fn):
                return fn
            return decorator

        def get(self, *args, **kwargs):
            def decorator(fn):
                return fn
            return decorator

        def post(self, *args, **kwargs):
            def decorator(fn):
                return fn
            return decorator

        def mount(self, *args, **kwargs):
            pass

    class Request:
        def __init__(self, headers=None, host="127.0.0.1"):
            self.headers = headers or {}
            self.client = types.SimpleNamespace(host=host)

    class Response:
        def __init__(self):
            self.headers = {}

    class FileResponse:
        def __init__(self, path, media_type=None, filename=None, headers=None):
            self.path = path
            self.media_type = media_type
            self.filename = filename
            self.headers = headers or {}

    class StaticFiles:
        def __init__(self, **kwargs):
            pass

    fastapi_stub.FastAPI = FastAPI
    fastapi_stub.HTTPException = HTTPException
    fastapi_stub.Request = Request
    fastapi_stub.Response = Response
    fastapi_cors.CORSMiddleware = object
    fastapi_responses.FileResponse = FileResponse
    fastapi_staticfiles.StaticFiles = StaticFiles

    sys.modules["fastapi"] = fastapi_stub
    sys.modules["fastapi.middleware.cors"] = fastapi_cors
    sys.modules["fastapi.responses"] = fastapi_responses
    sys.modules["fastapi.staticfiles"] = fastapi_staticfiles

from backend.core.config import settings
from backend.core.security import (
    is_ip_disallowed,
    validate_safe_public_url,
    validate_uuid,
    ensure_safe_download_path,
    SlidingWindowRateLimiter,
)
from backend.core.detector import detect_platform
from backend.models.schemas import (
    DetectRequest,
    AnalyzeRequest,
    DownloadStartRequest,
    BatchProgressRequest,
    ZipBundleRequest,
)
from backend.services.downloader import (
    format_bytes,
    format_duration,
    parse_timestamp_seconds,
    sanitize_filename,
    build_quality_options,
    DownloadManager,
)
import backend.main as main_api


class TestSecurityModule(unittest.TestCase):
    """QA & Unit tests for SSRF prevention, UUID validation, Path Traversal protection, and Rate Limiting."""

    def test_disallowed_ips(self):
        self.assertTrue(is_ip_disallowed("127.0.0.1"))
        self.assertTrue(is_ip_disallowed("10.0.0.1"))
        self.assertTrue(is_ip_disallowed("192.168.1.50"))
        self.assertTrue(is_ip_disallowed("172.16.0.1"))
        self.assertTrue(is_ip_disallowed("169.254.169.254"))  # Cloud metadata IP
        self.assertTrue(is_ip_disallowed("::1"))
        self.assertTrue(is_ip_disallowed("not-an-ip"))
        self.assertFalse(is_ip_disallowed("8.8.8.8"))
        self.assertFalse(is_ip_disallowed("142.250.190.46"))

    def test_validate_safe_public_url_accepts_valid_urls(self):
        url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        self.assertEqual(validate_safe_public_url(url, resolve_dns=False), url)

    def test_validate_safe_public_url_blocks_ssrf_and_invalid_inputs(self):
        blocked_urls = [
            "",
            "ftp://files.example.com/video.mp4",
            "http://localhost:8000/api/health",
            "http://127.0.0.1/secret",
            "http://169.254.169.254/latest/meta-data/",
            "http://192.168.1.1/admin",
            "https://internal.server.local/video",
            "https://user:pass@example.com/video",
            "https://example.com:8443/video",
            "https://invalid_domain_without_tld/video",
        ]
        for bad_url in blocked_urls:
            with self.subTest(bad_url=bad_url):
                with self.assertRaises(ValueError):
                    validate_safe_public_url(bad_url, resolve_dns=False)

    def test_validate_uuid_strict_v4(self):
        valid_id = str(uuid.uuid4())
        self.assertEqual(validate_uuid(valid_id), valid_id)

        for invalid_id in ["", "12345", "../etc/passwd", "not-a-uuid", str(uuid.uuid1())]:
            with self.subTest(invalid_id=invalid_id):
                with self.assertRaises(ValueError):
                    validate_uuid(invalid_id)

    def test_ensure_safe_download_path_prevents_traversal(self):
        inside_path = settings.DOWNLOAD_DIR / "test_job" / "video.mp4"
        resolved = ensure_safe_download_path(inside_path)
        self.assertTrue(str(resolved).startswith(str(settings.DOWNLOAD_DIR.resolve())))

        outside_path = settings.DOWNLOAD_DIR.parent / "secret.txt"
        with self.assertRaises(ValueError):
            ensure_safe_download_path(outside_path)

    def test_sliding_window_rate_limiter(self):
        limiter = SlidingWindowRateLimiter()
        key = "test_ip"
        self.assertEqual(limiter.is_allowed(key, limit=2, window_seconds=60), (True, 0))
        self.assertEqual(limiter.is_allowed(key, limit=2, window_seconds=60), (True, 0))
        allowed, retry_after = limiter.is_allowed(key, limit=2, window_seconds=60)
        self.assertFalse(allowed)
        self.assertGreaterEqual(retry_after, 1)


class TestPlatformDetector(unittest.TestCase):
    """QA & Unit tests for server-side URL normalization and platform detection."""

    def test_detect_youtube_variants(self):
        res = detect_platform("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        self.assertTrue(res["valid"])
        self.assertEqual(res["platform_id"], "youtube")
        self.assertEqual(res["media_subtype"], "Video")
        self.assertFalse(res["is_playlist"])

        res_short = detect_platform("youtu.be/dQw4w9WgXcQ")
        self.assertTrue(res_short["valid"])
        self.assertEqual(res_short["platform_id"], "youtube")
        self.assertTrue(res_short["normalized_url"].startswith("https://"))

        res_shorts = detect_platform("https://www.youtube.com/shorts/abc123xyz")
        self.assertEqual(res_shorts["media_subtype"], "YouTube Short")

        res_pl = detect_platform("https://www.youtube.com/playlist?list=PL123456789")
        self.assertTrue(res_pl["is_playlist"])
        self.assertEqual(res_pl["platform_id"], "youtube_playlist")

        res_both = detect_platform("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123456")
        self.assertFalse(res_both["is_playlist"])
        self.assertTrue(res_both["has_playlist_param"])
        self.assertEqual(res_both["media_subtype"], "Video in Playlist")

    def test_detect_all_social_platforms(self):
        cases = [
            ("https://www.instagram.com/reel/C12345/", "instagram", "Instagram Reel"),
            ("https://www.instagram.com/stories/user/123/", "instagram", "Instagram Story"),
            ("https://www.facebook.com/watch/?v=12345", "facebook", "Facebook Watch"),
            ("https://www.facebook.com/reel/12345", "facebook", "Facebook Reel"),
            ("https://www.tiktok.com/@creator/video/123456789", "tiktok", "TikTok Video"),
            ("https://www.tiktok.com/@creator/photo/123456789", "tiktok", "TikTok Photo / Audio"),
            ("https://vt.tiktok.com/ZSsytN2DV/", "tiktok", "TikTok Video"),
            ("\u200bhttps://vt.tiktok.com/ZSsytN2DV/\u200f", "tiktok", "TikTok Video"),
            ("Check out this video! https://vt.tiktok.com/ZSsytN2DV/ #fyp", "tiktok", "TikTok Video"),
            ("vt.tiktok.com/ZSsytN2DV/", "tiktok", "TikTok Video"),
            ("https://x.com/user/status/123456789", "x", "X Post Video"),
            ("https://twitter.com/user/status/123456789", "x", "X Post Video"),
            ("https://www.threads.net/@user/post/ABC123", "threads", "Threads Video"),
            ("https://www.pornhub.com/view_video.php?viewkey=ph12345", "pornhub", "Pornhub Video"),
            ("https://vimeo.com/123456789", "universal", "Direct Stream"),
        ]
        for url, expected_id, expected_subtype in cases:
            with self.subTest(url=url):
                res = detect_platform(url)
                self.assertTrue(res["valid"])
                self.assertEqual(res["platform_id"], expected_id)
                self.assertEqual(res["media_subtype"], expected_subtype)

    def test_detect_invalid_urls(self):
        self.assertFalse(detect_platform("")["valid"])
        self.assertFalse(detect_platform("http://localhost:8000/video")["valid"])
        self.assertFalse(detect_platform("not a valid url")["valid"])


class TestDownloaderHelpersAndEngine(unittest.TestCase):
    """QA & Unit tests for formatting, timestamp parsing, quality generation, caching, cancellation, and ZIP bundling."""

    def test_format_bytes(self):
        self.assertIsNone(format_bytes(None))
        self.assertIsNone(format_bytes(0))
        self.assertEqual(format_bytes(512), "512.0 B")
        self.assertEqual(format_bytes(1024 * 1024 * 5), "5.0 MB")

    def test_format_duration(self):
        self.assertEqual(format_duration(None), "--:--")
        self.assertEqual(format_duration(-5), "--:--")
        self.assertEqual(format_duration(65), "01:05")
        self.assertEqual(format_duration(3661), "1:01:01")

    def test_parse_timestamp_seconds(self):
        self.assertIsNone(parse_timestamp_seconds(None))
        self.assertIsNone(parse_timestamp_seconds("   "))
        self.assertEqual(parse_timestamp_seconds("45"), 45.0)
        self.assertEqual(parse_timestamp_seconds("01:30"), 90.0)
        self.assertEqual(parse_timestamp_seconds("01:02:03"), 3723.0)

        with self.assertRaises(ValueError):
            parse_timestamp_seconds("invalid-time")
        with self.assertRaises(ValueError):
            parse_timestamp_seconds("1:2:3:4")

    def test_sanitize_filename(self):
        self.assertEqual(sanitize_filename('My: "Video" / *Test*?<>|'), "My Video Test")
        self.assertEqual(sanitize_filename(""), "video")

    def test_build_quality_options_includes_all_5_tiers(self):
        sample_formats = [
            {"vcodec": "avc1", "acodec": "none", "height": 2160, "fps": 60, "filesize": 100_000_000},
            {"vcodec": "avc1", "acodec": "none", "height": 1080, "fps": 60, "filesize": 40_000_000},
            {"vcodec": "avc1", "acodec": "none", "height": 720, "fps": 30, "filesize": 20_000_000},
            {"vcodec": "avc1", "acodec": "none", "height": 480, "fps": 30, "filesize": 10_000_000},
            {"vcodec": "none", "acodec": "mp4a", "filesize": 5_000_000},
        ]
        meta = build_quality_options(sample_formats, duration=120.0)
        self.assertIn("4K UHD", meta["max_resolution"])
        ids = [q["id"] for q in meta["qualities"]]
        self.assertEqual(ids, ["original", "1080p", "720p", "480p", "audio"])

    @patch("backend.services.downloader.validate_safe_public_url", side_effect=lambda u, resolve_dns=True: u)
    @patch("backend.services.downloader.yt_dlp.YoutubeDL")
    def test_analyze_url_and_ttl_cache(self, mock_ydl_cls, _mock_dns):
        mock_instance = MagicMock()
        mock_instance.extract_info.return_value = {
            "id": "abc123",
            "title": "Sample Calm Video",
            "uploader": "Test Channel",
            "duration": 95,
            "thumbnail": "https://img.example.com/thumb.jpg",
            "webpage_url": "https://www.youtube.com/watch?v=abc123",
            "formats": [{"vcodec": "avc1", "acodec": "mp4a", "height": 1080, "filesize": 15_000_000}],
        }
        mock_ydl_cls.return_value.__enter__.return_value = mock_instance

        mgr = DownloadManager()
        url = "https://www.youtube.com/watch?v=abc123"

        res1 = mgr.analyze_url(url)
        self.assertEqual(res1["title"], "Sample Calm Video")
        self.assertFalse(res1["is_playlist"])
        self.assertEqual(mock_instance.extract_info.call_count, 1)

        # Second call within TTL hits in-memory cache without invoking yt_dlp again
        res2 = mgr.analyze_url(url)
        self.assertEqual(res2["title"], "Sample Calm Video")
        self.assertEqual(mock_instance.extract_info.call_count, 1)

    @patch("backend.services.downloader.validate_safe_public_url", side_effect=lambda u, resolve_dns=True: u)
    def test_clip_trim_validation_and_job_cancellation(self, _mock_dns):
        mgr = DownloadManager()
        mgr.executor = MagicMock()

        with self.assertRaises(ValueError):
            mgr.start_download(
                url="https://www.youtube.com/watch?v=abc123",
                quality="720p",
                clip_start="02:00",
                clip_end="01:00",
            )

        with patch("backend.services.downloader.FFMPEG_PATH", "/usr/bin/ffmpeg"):
            job = mgr.start_download(
                url="https://www.youtube.com/watch?v=abc123",
                quality="1080p",
                clip_start="00:15",
                clip_end="00:45",
                subtitles=True,
                audio_format="mp3",
            )
            job_id = job["job_id"]
            self.assertEqual(job["status"], "queued")
            self.assertEqual(job["clip_start"], "00:15")
            self.assertEqual(job["clip_end"], "00:45")
            self.assertTrue(job["subtitles"])
            self.assertEqual(job["audio_format"], "mp3")

            cancelled = mgr.cancel_job(job_id)
            self.assertEqual(cancelled["status"], "cancelled")
            self.assertIn(job_id, mgr.cancelled_jobs)

    def test_create_zip_bundle_and_cleanup(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp_dir:
            temp_dl_dir = Path(tmp_dir)
            with patch.object(settings, "DOWNLOAD_DIR", temp_dl_dir):
                mgr = DownloadManager()
                j1 = str(uuid.uuid4())
                j2 = str(uuid.uuid4())
                dir1 = temp_dl_dir / j1
                dir2 = temp_dl_dir / j2
                dir1.mkdir(parents=True, exist_ok=True)
                dir2.mkdir(parents=True, exist_ok=True)

                f1 = dir1 / "video1.mp4"
                f2 = dir2 / "video2.mp4"
                f1.write_bytes(b"dummy video 1 content")
                f2.write_bytes(b"dummy video 2 content")

                mgr.jobs[j1] = {
                    "job_id": j1,
                    "status": "completed",
                    "file_path": str(f1),
                    "filename": "First Video [1080P].mp4",
                    "created_at": time.time() - 99999,
                }
                mgr.jobs[j2] = {
                    "job_id": j2,
                    "status": "completed",
                    "file_path": str(f2),
                    "filename": "Second Video [720P].mp4",
                    "created_at": time.time() - 99999,
                }

                zip_path = mgr.create_zip_bundle([j1, j2])
                self.assertTrue(zip_path.exists())
                with zipfile.ZipFile(zip_path, "r") as zf:
                    names = zf.namelist()
                    self.assertIn("First Video [1080P].mp4", names)
                    self.assertIn("Second Video [720P].mp4", names)

                mgr.cleanup_expired_files()
                self.assertNotIn(j1, mgr.jobs)
                self.assertNotIn(j2, mgr.jobs)
                self.assertFalse(dir1.exists())
                self.assertFalse(dir2.exists())


class TestFastAPIEndpoints(unittest.TestCase):
    """Integration & QA tests for FastAPI route handlers and security middleware."""

    def test_health_check_endpoint(self):
        res = main_api.health_check()
        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["version"], "2.2.0")
        self.assertTrue(isinstance(res["supported_platforms"], list))

    def test_detect_endpoint(self):
        payload = DetectRequest(url="https://www.tiktok.com/@user/video/123")
        res = main_api.detect_url_platform(payload)
        self.assertTrue(res["valid"])
        self.assertEqual(res["platform_id"], "tiktok")

    def test_security_headers_middleware(self):
        async def dummy_call_next(_req):
            resp = MagicMock()
            resp.headers = {}
            return resp

        req = MagicMock()
        resp = asyncio.run(main_api.add_security_headers(req, dummy_call_next))
        self.assertEqual(resp.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(resp.headers["X-Frame-Options"], "DENY")
        self.assertEqual(resp.headers["Referrer-Policy"], "no-referrer")

    def test_progress_and_cancel_endpoints_error_handling(self):
        with self.assertRaises(main_api.HTTPException) as ctx:
            main_api.get_download_progress("invalid-uuid")
        self.assertEqual(ctx.exception.status_code, 400)

        missing_uuid = str(uuid.uuid4())
        with self.assertRaises(main_api.HTTPException) as ctx404:
            main_api.get_download_progress(missing_uuid)
        self.assertEqual(ctx404.exception.status_code, 404)

        with self.assertRaises(main_api.HTTPException) as ctx_cancel:
            main_api.cancel_download("invalid-uuid")
        self.assertEqual(ctx_cancel.exception.status_code, 400)

    def test_batch_progress_filters_invalid_uuids(self):
        res = main_api.get_batch_download_progress(
            BatchProgressRequest(job_ids=["not-a-uuid", str(uuid.uuid4())])
        )
        self.assertEqual(res, {"jobs": []})

    def test_vercel_serverless_entrypoint_and_cors(self):
        import io
        import json
        import os
        from http.server import BaseHTTPRequestHandler
        import api.index as vercel_api
        from backend.core.config import _parse_origins

        self.assertTrue(issubclass(vercel_api.handler, BaseHTTPRequestHandler))
        self.assertEqual(vercel_api._normalize_api_path("/api/health"), "/health")
        self.assertEqual(vercel_api._normalize_api_path("/api/analyze?foo=1"), "/analyze")
        with patch.dict(os.environ, {"VERCEL_PROJECT_PRODUCTION_URL": "example.vercel.app"}):
            parsed = _parse_origins()
            self.assertIn("https://example.vercel.app", parsed)

        # Verify handler.do_GET("/api/health") end-to-end
        dummy_handler = vercel_api.handler.__new__(vercel_api.handler)
        dummy_handler.path = "/api/health"
        dummy_handler.headers = {}
        dummy_handler.client_address = ("127.0.0.1", 8000)
        dummy_handler.wfile = io.BytesIO()
        status_Holder = []
        dummy_handler.send_response = lambda code: status_Holder.append(code)
        dummy_handler.send_header = lambda k, v: None
        dummy_handler.end_headers = lambda: None
        dummy_handler.do_GET()

        self.assertEqual(status_Holder, [200])
        payload = json.loads(dummy_handler.wfile.getvalue().decode("utf-8"))
        self.assertEqual(payload["status"], "ok")


if __name__ == "__main__":
    unittest.main(verbosity=2)
