import os
import socket
import uvicorn


def get_lan_hostname() -> str:
    try:
        return socket.gethostbyname(socket.gethostname())
    except OSError:
        return "localhost"


if __name__ == "__main__":
    host = os.getenv("HOST", "0.0.0.0")  # NOSONAR - configurable server bind address
    port = int(os.getenv("PORT", "8000"))
    lan_addr = get_lan_hostname()

    print("=" * 65)
    print("  OmniStream Turbo 2.1 — Social Video & Playlist Downloader")
    print("=" * 65)
    print(f"  Local Desktop URL : http://localhost:{port}")
    print(f"  Mobile Wi-Fi URL  : http://{lan_addr}:{port}")
    print("  Supported         : YouTube, YT Playlists, Facebook, Instagram,")
    print("                      TikTok, X (Twitter), Threads, Pornhub")
    print("  Qualities         : 480p, 720p, Original Quality, Audio Track")
    print("=" * 65)
    uvicorn.run("backend.main:app", host=host, port=port, reload=False)
