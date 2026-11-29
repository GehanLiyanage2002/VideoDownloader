<div align="center">

# OmniStream

**A calm, minimal, and fast web application for saving videos and playlists from your favorite platforms.**

[![React 18](https://img.shields.io/badge/React-18.3-2d6a5e?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4.0-38bdf8?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.10+-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![yt-dlp](https://img.shields.io/badge/Engine-yt--dlp-ff6b35?style=flat-square)](https://github.com/yt-dlp/yt-dlp)
[![Docker Ready](https://img.shields.io/badge/Docker-Ready-2496ed?style=flat-square&logo=docker&logoColor=white)](./Dockerfile)

</div>

---

## ✨ Highlights

- **Calm & Focused UI/UX** — Designed with a soft sage & warm stone color system, adaptive light/dark themes, and zero visual clutter.
- **Instant Link Recognition** — Automatically identifies the platform and detects whether a link is a single video, short, reel, or full playlist on paste.
- **Simple Quality Picker** — One-click selection between **Original** (up to 4K), **1080p Full HD**, **720p HD**, **480p Standard**, and **Audio Only (MP3 / M4A)**.
- **Subtle Advanced Options** — Optional collapsible drawer for **Clip Trimming** (`start` to `end` timestamps), **Subtitle Embedding (CC)**, and **MP3 / M4A audio switching**.
- **Playlist Batching & ZIP Export** — Browse, filter, and download entire YouTube playlists or bundle multiple completed downloads into a single `.zip` archive.
- **Persistent & Cancellable** — Active downloads can be cancelled mid-stream, and recent jobs & preferences persist across browser refreshes via `localStorage`.
- **Multi-Thread Acceleration** — Configurable concurrency (`Normal 4x`, `Fast 8x`, `Max 16x`) with 5-minute metadata TTL caching and bundled FFmpeg container remuxing.
- **Self-Cleaning & Secure** — Built-in rate limiting, configurable file size caps, and automatic background cleanup of temporary media files.

---

## 🌐 Supported Platforms

| Platform | Supported Media | Output Formats |
| :--- | :--- | :--- |
| **YouTube** | Videos, Shorts, Live Streams | `Original (1080p/4K)`, `720p`, `480p`, `M4A Audio` |
| **YouTube Playlists** | Full Playlists (Search, Filter & Batch Download) | `Original`, `720p`, `480p`, `M4A Audio` |
| **Instagram** | Reels, Posts, Stories, IGTV | `Original`, `720p`, `480p`, `M4A Audio` |
| **TikTok** | Original HD Video Streams | `Original`, `720p`, `480p`, `M4A Audio` |
| **Facebook** | Watch, Reels, Public Videos | `Original`, `720p`, `480p`, `M4A Audio` |
| **X (Twitter)** | Video Posts & Clips | `Original`, `720p`, `480p`, `M4A Audio` |
| **Threads** | Video Posts | `Original`, `720p`, `480p`, `M4A Audio` |
| **Pornhub** | Direct Multi-Quality Videos | `Original`, `720p`, `480p`, `M4A Audio` |

---

## 🚀 Quick Start

### Option 1: Local Unified Server (Recommended)

**1. Install Python & Node dependencies**
```bash
pip install -r requirements.txt
npm install
```

**2. Build the frontend & start the server**
```bash
npm run build
python run.py
```

Open **[http://localhost:8000](http://localhost:8000)** in your browser (or `http://<your-lan-ip>:8000` on mobile devices connected to the same Wi-Fi).

---

### Option 2: Development Mode (Hot Reload)

Run the FastAPI backend and Vite development server in two terminals:

```bash
# Terminal 1 — FastAPI Backend (port 8000)
python run.py

# Terminal 2 — Vite Frontend with HMR (port 5173)
npm run dev
```

Open **[http://localhost:5173](http://localhost:5173)** in your browser. Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000`.

---

### Option 3: Docker & Docker Compose

Run the entire stack in an isolated container with FFmpeg pre-installed:

```bash
docker compose up -d --build
```

The application will be available at **[http://localhost:8000](http://localhost:8000)**.

---

## ⚙️ Configuration

Copy `.env.example` to `.env` to customize server limits and concurrency:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `HOST` | `0.0.0.0` | Server bind address |
| `PORT` | `8000` | Server port |
| `ALLOWED_ORIGINS` | `http://localhost:8000,...` | Comma-separated CORS origins |
| `DEFAULT_THREADS` | `8` | Default concurrent fragment threads per download |
| `MAX_THREADS` | `16` | Maximum allowed fragment threads |
| `MAX_DOWNLOAD_WORKERS` | `3` | Concurrent download jobs in the worker pool |
| `MAX_FILESIZE_MB` | `1500` | Maximum allowed media size in MB |
| `FILE_RETENTION_SECONDS` | `1800` | Time (in seconds) before completed temp files are purged |
| `RATE_LIMIT_ANALYZE` | `30` | Max `/api/analyze` requests per IP per minute |
| `RATE_LIMIT_DOWNLOAD` | `12` | Max `/api/download` requests per IP per minute |

---

## 🗂️ Project Structure

```text
VideoDownloader/
├── backend/
│   ├── core/                # Config, platform detection & security rate-limiting
│   ├── models/              # Pydantic request & response schemas
│   ├── services/            # Multi-threaded yt-dlp extraction & job manager
│   └── main.py              # FastAPI endpoints & static SPA serving
├── src/
│   ├── components/
│   │   ├── Navbar.jsx          # Minimal header with speed & theme controls
│   │   ├── UrlInputHero.jsx    # Clean link input with auto-paste & playlist switch
│   │   ├── VideoResultCard.jsx # Single video preview & quality selector
│   │   ├── PlaylistView.jsx    # Filterable playlist view with batch selection
│   │   ├── DownloadQueue.jsx   # Live progress tracker & device save actions
│   │   └── PlatformGrid.jsx    # Quiet supported platforms strip & 3-step guide
│   ├── utils/
│   │   └── platformDetector.js # Instant client-side URL detection
│   ├── App.jsx                 # Core state & batch progress polling
│   └── index.css               # Calm sage/stone CSS theme tokens (Light & Dark)
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
└── run.py                   # Unified production launcher
```

---

## 🔌 API Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Check backend engine status and FFmpeg availability |
| `POST` | `/api/analyze` | Inspect a video or playlist URL and return available qualities |
| `POST` | `/api/download` | Queue a new download job (supports quality, clip trim, subtitles, MP3/M4A) |
| `POST` | `/api/cancel/{job_id}` | Cancel an active download job and clean up partial files |
| `POST` | `/api/zip` | Bundle multiple completed downloads into a single `.zip` archive |
| `POST` | `/api/progress/batch` | Poll real-time progress for multiple active job IDs |
| `GET` | `/api/file/{job_id}` | Stream completed media file with `Content-Disposition: attachment` |

---

<div align="center">
  <sub>Built for personal and authorized media archiving.</sub>
</div>
