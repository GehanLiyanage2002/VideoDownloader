from backend.core.detector import detect_platform
from backend.core.security import (
    validate_safe_public_url,
    validate_uuid,
    SlidingWindowRateLimiter,
)


def test_all_platforms():
    cases = [
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", False),
        ("https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf", "youtube_playlist", True),
        ("https://www.facebook.com/watch/?v=123456789", "facebook", False),
        ("https://www.instagram.com/reel/C123456789/", "instagram", False),
        ("https://www.tiktok.com/@creator/video/71234567890123", "tiktok", False),
        ("https://vt.tiktok.com/ZSsytN2DV/", "tiktok", False),
        ("https://x.com/user/status/1800000000000", "x", False),
        ("https://www.threads.net/@user/post/C987654321", "threads", False),
        ("https://www.pornhub.com/view_video.php?viewkey=ph123456789", "pornhub", False),
    ]

    for url, expected_id, expected_playlist in cases:
        res = detect_platform(url)
        assert res["valid"] is True, f"Expected valid for {url}"
        assert res["platform_id"] == expected_id, f"Expected {expected_id}, got {res['platform_id']} for {url}"
        assert res["is_playlist"] == expected_playlist, f"Playlist mismatch for {url}"
        print(f"[PASS] {res['platform_name']} ({res['media_subtype']}) <- {url}")


def test_ssrf_and_security_controls():
    blocked_urls = [
        "http://localhost:8000/api/health",
        "http://127.0.0.1/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://192.168.1.1/router",
        "http://10.0.0.5/internal",
        "file:///etc/passwd",
        "https://user:pass@example.com/video",
        "https://example.com:8080/video",
    ]
    for bad_url in blocked_urls:
        res = detect_platform(bad_url)
        assert res["valid"] is False, f"SSRF check failed to block {bad_url}"
        print(f"[PASS] Blocked unsafe URL: {bad_url}")

    # Test rate limiter
    limiter = SlidingWindowRateLimiter()
    assert limiter.is_allowed("test_ip", limit=2)[0] is True
    assert limiter.is_allowed("test_ip", limit=2)[0] is True
    assert limiter.is_allowed("test_ip", limit=2)[0] is False
    print("[PASS] Sliding window rate limiter verified")

    # Test UUID validation
    try:
        validate_uuid("../../etc/passwd")
        raise AssertionError("Should have rejected path traversal UUID")
    except ValueError:
        print("[PASS] Strict UUID path traversal guard verified")


if __name__ == "__main__":
    test_all_platforms()
    test_ssrf_and_security_controls()
    print("All platform detection and security tests passed!")
