# OmniStream Turbo 2.0 — Universal Social Media Video & Playlist Downloader

A full-stack, mobile-responsive web application for downloading videos and playlists directly in the browser without installing any third-party client software.

## Supported Platforms (Real-Time Auto-Detection)
- **YouTube** (Videos, Shorts, Live Streams, 1080p/4K)
- **YouTube Playlists** (Full playlist inspection, multi-select, per-video or batch download)
- **Facebook** (Watch, Reels, Public Videos)
- **Instagram** (Reels, Posts, IGTV, Stories)
- **TikTok** (HD Video Streams)
- **X (Twitter)** (Video Posts & Clips)
- **Threads** (Threads Video Posts)
- **Pornhub** (Multi-Quality MP4 Video Streams)

## Key Features & Methodologies
1. **Zero-Latency Platform Auto-Detection**: Client-side and server-side regex & URL parsers immediately detect the platform and media subtype (`Reel`, `Short`, `Playlist`, `Watch`, `Video`) as soon as a URL is pasted.
2. **Flexible Quality Selection**:
   - **Original Quality**: Uncompressed highest available source resolution (up to 4K/8K).
   - **720p HD**: Balanced HD quality (`1280×720`) with fast transfer speed.
   - **480p Standard**: Data-saver SD quality (`854×480`) for mobile networks.
   - **Audio Only**: High-bitrate `M4A/MP3` audio track extraction.
3. **Turbo Multi-Thread Speed Booster**:
   - Configurable **4x Fast**, **8x Turbo**, and **16x Ultra** concurrent fragment download engine (`concurrent_fragment_downloads`) paired with **10 MB dynamic HTTP chunking** (`http_chunk_size`) to prevent CDN bandwidth throttling.
   - Bundled static FFmpeg support via `imageio-ffmpeg` for zero-reencode container remuxing.
4. **Mobile-First Responsive Design**:
   - Adaptive dark glassmorphism interface built with **React + Vite + Tailwind CSS v4**.
   - Touch-optimized controls, one-tap clipboard paste, and automatic browser file saving (`Content-Disposition: attachment`).

---

## Quick Start

### 1. Install Dependencies
```bash
pip install -r requirements.txt
npm install
```

### 2. Build Frontend & Run Unified Server
```bash
npm run build
python run.py
```
Then open **`http://localhost:8000`** on your desktop or **`http://<your-local-ip>:8000`** on your mobile device.

### Development Mode (Hot Reload)
Run the FastAPI backend and Vite dev server separately:
```bash
# Terminal 1 (Backend on port 8000)
python run.py

# Terminal 2 (Frontend dev server on port 5173)
npm run dev
```
