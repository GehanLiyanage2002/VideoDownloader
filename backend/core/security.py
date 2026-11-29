import re
import time
import uuid
import socket
import ipaddress
import threading
from urllib.parse import urlparse
from typing import Dict, List, Tuple
from pathlib import Path

from backend.core.config import settings

INVISIBLE_CHARS_RE = re.compile(
    r"[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]+"
)

BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata",
}


def is_ip_disallowed(ip_str: str) -> bool:
    """Checks if an IP address is private, loopback, link-local, reserved, or multicast."""
    try:
        ip_obj = ipaddress.ip_address(ip_str)
        return (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        )
    except ValueError:
        return True


def sanitize_raw_url(url: str) -> str:
    """Strips invisible Unicode control/formatting characters and extracts URL from share text if present."""
    cleaned = INVISIBLE_CHARS_RE.sub("", url or "").strip()
    if not cleaned:
        return ""
    if any(ch.isspace() for ch in cleaned):
        match = re.search(r"https?://[^\s\"'<>]+", cleaned, re.IGNORECASE)
        if match:
            return match.group(0).rstrip(".,;!?)+")
    return cleaned


def validate_safe_public_url(url: str, resolve_dns: bool = False) -> str:
    """
    Validates a user-supplied URL to prevent SSRF (Server-Side Request Forgery)
    against internal networks, localhost, or cloud metadata endpoints.
    """
    cleaned = sanitize_raw_url(url)
    if not cleaned:
        raise ValueError("URL cannot be empty.")
    if len(cleaned) > settings.MAX_URL_LENGTH:
        raise ValueError("URL exceeds maximum allowed length.")
    if any(ch.isspace() for ch in cleaned):
        raise ValueError("URL must not contain spaces.")

    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ("http", "https"):
        raise ValueError("Only HTTP and HTTPS URLs are permitted.")
    if parsed.username or parsed.password:
        raise ValueError("URLs containing embedded credentials are not allowed.")

    hostname = (parsed.hostname or "").lower().strip(".")
    if not hostname or "." not in hostname:
        raise ValueError("Invalid domain name in URL.")
    if hostname in BLOCKED_HOSTNAMES or hostname.endswith((".local", ".internal", ".lan")):
        raise ValueError("Access to internal or local hostnames is forbidden.")

    if parsed.port is not None and parsed.port not in (80, 443):
        raise ValueError("Non-standard network ports are not permitted.")

    # Direct IP literal check
    try:
        ipaddress.ip_address(hostname)
        if is_ip_disallowed(hostname):
            raise ValueError("Access to private or reserved IP ranges is forbidden.")
    except ValueError as exc:
        if "forbidden" in str(exc):
            raise

    # Optional DNS resolution check before connecting externally
    if resolve_dns:
        try:
            addr_info = socket.getaddrinfo(hostname, None)
            for item in addr_info:
                resolved_ip = item[4][0]
                if is_ip_disallowed(resolved_ip):
                    raise ValueError("Target domain resolves to a restricted internal IP address.")
        except socket.gaierror:
            # Let extractor handle unreachable public hosts cleanly
            pass

    return cleaned


def validate_uuid(val: str) -> str:
    """Ensures job_id is a strict UUIDv4 to prevent path injection."""
    try:
        parsed = uuid.UUID(str(val))
        if parsed.version != 4:
            raise ValueError("Only UUIDv4 identifiers are allowed.")
        return str(parsed)
    except (ValueError, TypeError) as exc:
        raise ValueError("Invalid job identifier format.") from exc


def ensure_safe_download_path(file_path: Path) -> Path:
    """Prevents Path Traversal (CWE-22) by verifying path containment inside DOWNLOAD_DIR."""
    resolved_base = settings.DOWNLOAD_DIR.resolve()
    resolved_target = file_path.resolve()
    if not resolved_target.is_relative_to(resolved_base):
        raise ValueError("Invalid file path access outside download directory.")
    return resolved_target


class SlidingWindowRateLimiter:
    """Thread-safe per-IP sliding window rate limiter for public API protection."""

    def __init__(self) -> None:
        self._hits: Dict[str, List[float]] = {}
        self._lock = threading.Lock()

    def is_allowed(self, key: str, limit: int, window_seconds: int = 60) -> Tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            timestamps = [t for t in self._hits.get(key, []) if t > cutoff]
            if len(timestamps) >= limit:
                retry_after = max(1, int(window_seconds - (now - timestamps[0])))
                self._hits[key] = timestamps
                return False, retry_after
            timestamps.append(now)
            self._hits[key] = timestamps
            # Periodic cleanup when dictionary grows
            if len(self._hits) > 2000:
                expired_keys = [
                    k for k, v in self._hits.items()
                    if not v or v[-1] <= cutoff
                ]
                for k in expired_keys:
                    self._hits.pop(k, None)
            return True, 0


rate_limiter = SlidingWindowRateLimiter()
