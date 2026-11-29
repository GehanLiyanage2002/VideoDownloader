FROM python:3.12-slim

WORKDIR /app

# Create non-root user and prepare writable download directory
RUN useradd -m -u 10001 appuser \
    && mkdir -p /app/downloads \
    && chown -R appuser:appuser /app

# Install Python dependencies (includes static FFmpeg via imageio-ffmpeg)
COPY --chown=appuser:appuser requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt "fastapi>=0.115.0" "uvicorn>=0.30.0" "pydantic>=2.8.0"

# Copy backend application and pre-built production frontend assets
COPY --chown=appuser:appuser backend ./backend
COPY --chown=appuser:appuser dist ./dist
COPY --chown=appuser:appuser run.py ./

USER appuser

EXPOSE 8000
ENV HOST=0.0.0.0
ENV PORT=8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"]

CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--proxy-headers"]
