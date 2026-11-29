import re
from urllib.parse import urlparse, parse_qs
from typing import Dict, Any, Optional

from backend.core.security import sanitize_raw_url, validate_safe_public_url

PLATFORM_CONFIGS: Dict[str, Dict[str, Any]] = {
    "youtube_playlist": {
        "id": "youtube_playlist",
        "name": "YouTube Playlist",
        "short_name": "YT Playlist",
        "color": "#FF0033",
        "gradient": "from-red-600 via-rose-500 to-orange-500",
        "icon": "ListVideo",
        "supports_playlist": True,
    },
    "youtube": {
        "id": "youtube",
        "name": "YouTube",
        "short_name": "YouTube",
        "color": "#FF0000",
        "gradient": "from-red-600 to-rose-600",
        "icon": "Youtube",
        "supports_playlist": True,
    },
    "facebook": {
        "id": "facebook",
        "name": "Facebook",
        "short_name": "Facebook",
        "color": "#1877F2",
        "gradient": "from-blue-600 to-indigo-600",
        "icon": "Facebook",
        "supports_playlist": False,
    },
    "instagram": {
        "id": "instagram",
        "name": "Instagram",
        "short_name": "Instagram",
        "color": "#E1306C",
        "gradient": "from-pink-500 via-purple-500 to-amber-500",
        "icon": "Instagram",
        "supports_playlist": False,
    },
    "tiktok": {
        "id": "tiktok",
        "name": "TikTok",
        "short_name": "TikTok",
        "color": "#00F2FE",
        "gradient": "from-cyan-400 via-slate-900 to-rose-500",
        "icon": "Music2",
        "supports_playlist": False,
    },
    "x": {
        "id": "x",
        "name": "X (Twitter)",
        "short_name": "X",
        "color": "#1DA1F2",
        "gradient": "from-neutral-700 via-slate-800 to-sky-500",
        "icon": "Twitter",
        "supports_playlist": False,
    },
    "threads": {
        "id": "threads",
        "name": "Threads",
        "short_name": "Threads",
        "color": "#FFFFFF",
        "gradient": "from-zinc-700 via-neutral-800 to-purple-600",
        "icon": "AtSign",
        "supports_playlist": False,
    },
    "pornhub": {
        "id": "pornhub",
        "name": "Pornhub",
        "short_name": "Pornhub",
        "color": "#FF9000",
        "gradient": "from-amber-500 to-orange-600",
        "icon": "Flame",
        "supports_playlist": False,
    },
}


def _invalid_response(url: str, label: str = "Invalid URL") -> Dict[str, Any]:
    return {
        "valid": False,
        "platform_id": "unknown",
        "platform_name": label,
        "media_subtype": "Invalid",
        "is_playlist": False,
        "has_playlist_param": False,
        "playlist_id": None,
        "color": "#EF4444",
        "gradient": "from-red-600 to-rose-700",
        "icon": "AlertCircle",
        "normalized_url": url,
    }


def _match_host_platform(host: str) -> Optional[str]:
    if host.endswith(("youtube.com", "youtu.be")):
        return "youtube"
    if host.endswith(("facebook.com", "fb.watch", "fb.com")):
        return "facebook"
    if host.endswith(("instagram.com", "instagr.am")):
        return "instagram"
    if host.endswith("tiktok.com"):
        return "tiktok"
    if host in ("x.com", "twitter.com", "t.co") or host.endswith((".x.com", ".twitter.com")):
        return "x"
    if host.endswith(("threads.net", "threads.com")):
        return "threads"
    if host.endswith(("pornhub.com", "pornhub.org")):
        return "pornhub"
    return None


def _resolve_youtube_subtype(path_lower: str, has_video: bool, playlist_id: Optional[str]) -> tuple[str, bool]:
    if path_lower.startswith("/playlist") or (playlist_id and not has_video):
        return "Full Playlist", True
    if "/shorts/" in path_lower:
        return "YouTube Short", False
    if "/live/" in path_lower:
        return "YouTube Live", False
    if playlist_id and has_video:
        return "Video in Playlist", False
    return "Video", False


def _resolve_social_subtype(platform_key: str, host: str, path_lower: str) -> str:
    if platform_key == "instagram":
        if "/reel" in path_lower:
            return "Instagram Reel"
        if "/stories/" in path_lower:
            return "Instagram Story"
        if "/p/" in path_lower:
            return "Instagram Post"
        return "Instagram Video"
    if platform_key == "facebook":
        if "/reel" in path_lower:
            return "Facebook Reel"
        if "fb.watch" in host or "/watch" in path_lower:
            return "Facebook Watch"
        return "Facebook Video"
    if platform_key == "tiktok" and "/photo/" in path_lower:
        return "TikTok Photo / Audio"
    subtypes = {
        "tiktok": "TikTok Video",
        "x": "X Post Video",
        "threads": "Threads Video",
        "pornhub": "Pornhub Video",
    }
    return subtypes.get(platform_key, "Video")


def detect_platform(url: str) -> Dict[str, Any]:
    """
    Auto-detects the social media platform, media sub-type (Video, Short, Reel, Playlist),
    and playlist parameters from a raw user URL while enforcing SSRF safety.
    """
    cleaned_url = sanitize_raw_url(url)
    if not cleaned_url:
        return _invalid_response("", "Unknown")

    if not re.match(r"^https?://", cleaned_url, re.IGNORECASE):
        cleaned_url = "https://" + cleaned_url

    try:
        cleaned_url = validate_safe_public_url(cleaned_url, resolve_dns=False)
        parsed = urlparse(cleaned_url)
        query_params = parse_qs(parsed.query)
    except ValueError:
        return _invalid_response(cleaned_url)

    host = (parsed.hostname or "").lower()
    path_lower = (parsed.path or "").lower()
    playlist_id = query_params.get("list", [None])[0]
    has_video = bool(query_params.get("v")) or host.endswith("youtu.be")

    platform_key = _match_host_platform(host)

    if platform_key == "youtube":
        subtype, is_playlist = _resolve_youtube_subtype(path_lower, has_video, playlist_id)
        cfg_key = "youtube_playlist" if is_playlist else "youtube"
        cfg = PLATFORM_CONFIGS[cfg_key]
        return {
            "valid": True,
            "platform_id": cfg["id"],
            "platform_name": cfg["name"],
            "media_subtype": subtype,
            "is_playlist": is_playlist,
            "has_playlist_param": bool(playlist_id),
            "playlist_id": playlist_id,
            "color": cfg["color"],
            "gradient": cfg["gradient"],
            "icon": cfg["icon"],
            "normalized_url": cleaned_url,
        }

    if platform_key and platform_key in PLATFORM_CONFIGS:
        cfg = PLATFORM_CONFIGS[platform_key]
        subtype = _resolve_social_subtype(platform_key, host, path_lower)
        return {
            "valid": True,
            "platform_id": cfg["id"],
            "platform_name": cfg["name"],
            "media_subtype": subtype,
            "is_playlist": False,
            "has_playlist_param": False,
            "playlist_id": None,
            "color": cfg["color"],
            "gradient": cfg["gradient"],
            "icon": cfg["icon"],
            "normalized_url": cleaned_url,
        }

    host_display = host.removeprefix("www.")
    return {
        "valid": True,
        "platform_id": "universal",
        "platform_name": f"Web Media ({host_display})",
        "media_subtype": "Direct Stream",
        "is_playlist": False,
        "has_playlist_param": bool(playlist_id),
        "playlist_id": playlist_id,
        "color": "#8B5CF6",
        "gradient": "from-violet-600 to-indigo-600",
        "icon": "Globe",
        "normalized_url": cleaned_url,
    }
