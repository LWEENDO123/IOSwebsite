"""Local frontend and /_api reverse-proxy server for beta testing."""

from contextlib import asynccontextmanager
import os
from typing import Iterable

from fastapi import FastAPI, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
import httpx
from starlette.middleware.base import BaseHTTPMiddleware

BACKEND_BASE_URL = os.getenv("KLENO_BACKEND_URL", "http://127.0.0.1:8000").rstrip("/")
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

PROXY_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]
REQ_HOP_HEADERS = {"host", "content-length", "connection", "accept-encoding"}
RESP_HOP_HEADERS = {"transfer-encoding", "content-encoding", "connection", "content-length"}
NO_CACHE_EXTS = (".html", ".js", ".css")


def _filter_headers(headers: Iterable[tuple[str, str]], excluded: set[str]) -> dict[str, str]:
    return {k: v for k, v in headers if k.lower() not in excluded}


class NoCacheAssetsMiddleware(BaseHTTPMiddleware):
    """Revalidate HTML pages while caching versioned assets and icons for beta testers."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        path = request.url.path.lower()
        if path == "/" or path.endswith(".html"):
            response.headers["Cache-Control"] = "no-cache"
        elif path.endswith((".js", ".css")) and "v=" in request.url.query:
            response.headers["Cache-Control"] = "public, max-age=86400"
        elif path.startswith("/static/assets/"):
            response.headers["Cache-Control"] = "public, max-age=86400"
        elif path.endswith(NO_CACHE_EXTS):
            response.headers["Cache-Control"] = "no-cache"
        return response


@asynccontextmanager
async def lifespan(fastapi_app: FastAPI):
    client = httpx.AsyncClient(
        base_url=BACKEND_BASE_URL,
        follow_redirects=False,
        timeout=60.0,
    )
    fastapi_app.state.http_client = client
    try:
        yield
    finally:
        await client.aclose()


app = FastAPI(title="Kleno Local Web + API Proxy", lifespan=lifespan)
app.add_middleware(NoCacheAssetsMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=500)


async def _forward_to_backend(request: Request, target_path: str) -> Response:
    normalized = target_path if target_path.startswith("/") else f"/{target_path}"
    if request.url.query:
        normalized = f"{normalized}?{request.url.query}"

    body = await request.body()
    headers = _filter_headers(request.headers.items(), REQ_HOP_HEADERS)
    if "x-forwarded-proto" not in {k.lower() for k in headers}:
        headers["x-forwarded-proto"] = request.url.scheme
    if "x-forwarded-host" not in {k.lower() for k in headers} and request.headers.get("host"):
        headers["x-forwarded-host"] = request.headers["host"]

    client: httpx.AsyncClient = request.app.state.http_client
    upstream = await client.request(
        method=request.method,
        url=normalized,
        content=body,
        headers=headers,
    )

    resp_headers = _filter_headers(upstream.headers.items(), RESP_HOP_HEADERS)
    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        headers=resp_headers,
        media_type=upstream.headers.get("content-type"),
    )


@app.api_route("/_api/{path:path}", methods=PROXY_METHODS)
async def proxy_api(path: str, request: Request):
    return await _forward_to_backend(request, f"/{path}")


@app.api_route("/media/{path:path}", methods=PROXY_METHODS)
async def proxy_media(path: str, request: Request):
    return await _forward_to_backend(request, f"/media/{path}")


@app.api_route("/r/{token}", methods=["GET", "HEAD"])
async def proxy_redirect_token(token: str, request: Request):
    return await _forward_to_backend(request, f"/r/{token}")


app.mount("/", StaticFiles(directory=BASE_DIR, html=True), name="static_root")
