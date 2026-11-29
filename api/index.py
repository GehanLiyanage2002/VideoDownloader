import sys
import traceback
from pathlib import Path
from fastapi import FastAPI

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

try:
    from backend.main import app  # noqa: E402, F401
except Exception as boot_exc:
    from fastapi.responses import JSONResponse

    boot_trace = traceback.format_exc()
    app = FastAPI(title="OmniStream Boot Diagnostic")

    @app.api_route("/{path_name:path}", methods=["GET", "POST", "OPTIONS"])
    async def boot_error_handler(path_name: str):
        return JSONResponse(
            status_code=500,
            content={
                "detail": f"Serverless boot error: {str(boot_exc)}",
                "traceback": boot_trace,
                "path": path_name,
            },
        )
