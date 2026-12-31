#!/usr/bin/env python3
"""CSP-enforcing local static HTTP and optional fixed-upstream reverse proxy server.

Implements exact Shenanigans security headers on every response (including errors
and proxied responses), explicit RFC MIME mappings, double-decode/symlink-safe
path-traversal protection, Shenanigans URL parity aliasing, and strict
isolation of ``tests/e2e/_selftest/`` behind ``--selftest``.
"""

from __future__ import annotations

import argparse
import functools
import gzip
import http.client
import http.server
import json
import os
import posixpath
import signal
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path
from typing import Any

MAX_DECOMPRESSED_BYTES = 64 * 1024 * 1024

SHENANIGANS_CSP = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; "
    "worker-src 'self' blob:; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com data:; "
    "img-src 'self' data: blob: https:; "
    "media-src 'self' data: blob:; "
    "connect-src 'self' blob: data: ws: wss:; "
    "frame-src 'self' blob:; "
    "frame-ancestors 'self'; "
    "object-src 'none'; "
    "base-uri 'self'; "
    "form-action 'self'"
)

SECURITY_HEADERS: dict[str, str] = {
    "Content-Security-Policy": SHENANIGANS_CSP,
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Cache-Control": "no-store",
}

MIME_TYPES: dict[str, str] = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".cjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".svgz": "image/svg+xml",
    ".wasm": "application/wasm",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
}

HOP_BY_HOP_AND_OVERRIDDEN_HEADERS = frozenset(
    {
        "transfer-encoding",
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "upgrade",
        "content-encoding",
        "content-length",
        "content-security-policy",
        "content-security-policy-report-only",
        "x-frame-options",
        "x-content-type-options",
        "referrer-policy",
        "cache-control",
    }
)

SHENANIGANS_GAME_PREFIX = "/public/games/family-stick-rpg"


def guess_mime(path: Path | str) -> str:
    ext = Path(str(path)).suffix.lower()
    return MIME_TYPES.get(ext, "application/octet-stream")


def _path_has_bad_control_chars(raw_path: str) -> bool:
    """Return True when raw or single-decoded path contains CR, LF, NUL, or ASCII controls."""
    if any(ord(c) < 0x20 or ord(c) == 0x7F for c in raw_path):
        return True
    low_raw = raw_path.lower()
    if "%00" in low_raw or "%0d" in low_raw or "%0a" in low_raw:
        return True
    pass1 = urllib.parse.unquote(raw_path)
    if any(ord(c) < 0x20 or ord(c) == 0x7F for c in pass1):
        return True
    return False


def _validate_and_normalize_path(raw_path: str) -> str | None:
    """Validate URL path against null bytes, backslashes, double-encoding, and traversal.

    Returns a normalized POSIX relative path (empty string for root) or ``None``
    when the request must be rejected with ``403 Forbidden``.
    """
    if _path_has_bad_control_chars(raw_path) or "\\" in raw_path:
        return None

    low_raw = raw_path.lower()
    if "%5c" in low_raw:
        return None

    pass1 = urllib.parse.unquote(raw_path)
    if "\\" in pass1:
        return None

    low_p1 = pass1.lower()
    if "%2e" in low_p1 or "%2f" in low_p1 or "%5c" in low_p1 or "%00" in low_p1:
        return None

    pass2 = urllib.parse.unquote(pass1)
    if "\x00" in pass2 or "\\" in pass2:
        return None
    if pass2 != pass1:
        return None

    segments = pass1.split("/")
    cleaned: list[str] = []
    for seg in segments:
        if seg in ("", "."):
            continue
        if seg == ".." or ":" in seg:
            return None
        cleaned.append(seg)

    return "/".join(cleaned)


def safe_resolve(root: Path, raw_path: str) -> tuple[str, Path | None]:
    """Resolve ``raw_path`` inside ``root`` safely against traversal and symlink escapes.

    Returns one of:
    - ``("forbidden", None)``
    - ``("not_found", None)``
    - ``("ok", resolved_file_path)``
    """
    rel = _validate_and_normalize_path(raw_path)
    if rel is None:
        return ("forbidden", None)

    posix_rel = rel if rel else "index.html"
    root_resolved = root.resolve(strict=True)
    candidate = (root_resolved / posix_rel).resolve(strict=False)

    if not candidate.is_relative_to(root_resolved):
        return ("forbidden", None)

    if candidate.is_dir():
        candidate = (candidate / "index.html").resolve(strict=False)
        if not candidate.is_relative_to(root_resolved):
            return ("forbidden", None)

    if not candidate.is_file():
        return ("not_found", None)

    return ("ok", candidate)


def _normalize_base_url(base_url: str) -> str:
    if (
        not isinstance(base_url, str)
        or not base_url
        or any(c.isspace() or ord(c) < 0x20 or ord(c) == 0x7F for c in base_url)
    ):
        raise ValueError(
            f"--base-url must not contain whitespace or control characters, got: {base_url!r}"
        )
    parsed = urllib.parse.urlsplit(base_url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(
            f"--base-url must be an absolute http(s) URL with hostname, got: {base_url!r}"
        )
    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError(f"--base-url has invalid port: {base_url!r}") from exc
    if port is not None and not (1 <= port <= 65535):
        raise ValueError(f"--base-url port out of range (1..65535): {base_url!r}")
    path = parsed.path or "/"
    if not path.endswith("/"):
        path = path + "/"
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, path, "", ""))


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> None:
        # Never follow upstream 3xx redirects — prevents cross-origin SSRF.
        return None


_NO_REDIRECT_OPENER = urllib.request.build_opener(_NoRedirectHandler)


def _decompress_gzip_bounded(raw: bytes, max_bytes: int = MAX_DECOMPRESSED_BYTES) -> tuple[bool, bytes]:
    chunks: list[bytes] = []
    total = 0
    remaining = raw
    while remaining:
        decomp = zlib.decompressobj(16 + zlib.MAX_WBITS)
        try:
            chunk = decomp.decompress(remaining, max_bytes - total + 1)
            chunk += decomp.flush()
        except (OSError, zlib.error, EOFError):
            return False, b""
        if not decomp.eof:
            return False, b""
        total += len(chunk)
        if total > max_bytes:
            return False, b""
        chunks.append(chunk)
        remaining = decomp.unused_data
    return True, b"".join(chunks)


def _decompress_deflate_bounded(raw: bytes, max_bytes: int = MAX_DECOMPRESSED_BYTES) -> tuple[bool, bytes]:
    for wbits in (zlib.MAX_WBITS, -zlib.MAX_WBITS):
        decomp = zlib.decompressobj(wbits)
        try:
            out = decomp.decompress(raw, max_bytes + 1)
            out += decomp.flush()
        except (OSError, zlib.error, EOFError):
            continue
        if len(out) > max_bytes or not decomp.eof:
            return False, b""
        return True, out
    return False, b""


def _maybe_decompress_gzip(body: bytes, content_encoding: str | None) -> tuple[bool, bytes]:
    if not content_encoding:
        return True, body
    encodings = [e.strip().lower() for e in content_encoding.split(",") if e.strip()]
    if not encodings:
        return True, body
    if not body:
        return True, b""
    data = body
    for enc in reversed(encodings):
        if enc == "identity":
            continue
        if enc in ("gzip", "x-gzip"):
            ok, data = _decompress_gzip_bounded(data)
            if not ok:
                return False, b""
        elif enc == "deflate":
            ok, data = _decompress_deflate_bounded(data)
            if not ok:
                return False, b""
        else:
            # Never strip an unsupported Content-Encoding blindly.
            return False, b""
    return True, data


class _QuietThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def handle_error(self, request: Any, client_address: Any) -> None:
        exc = sys.exc_info()[1]
        if isinstance(exc, (BrokenPipeError, ConnectionResetError)):
            return
        super().handle_error(request, client_address)


class _E2ERequestHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(
        self,
        *args: Any,
        mode: str,
        dist_dir: Path | None,
        base_url: str | None,
        e2e_dir: Path,
        selftest: bool,
        verbose: bool,
        **kwargs: Any,
    ) -> None:
        self._mode = mode
        self._dist_dir = dist_dir
        self._base_url = base_url
        self._e2e_dir = e2e_dir
        self._selftest = selftest
        self._verbose = verbose
        super().__init__(*args, **kwargs)

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        if self._verbose:
            sys.stderr.write(f"[e2e-server] {self.address_string()} - {format % args}\n")

    def _send_bytes(
        self,
        status: int,
        body: bytes,
        content_type: str,
        *,
        head_only: bool = False,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for k, v in SECURITY_HEADERS.items():
            self.send_header(k, v)
        if extra_headers:
            for k, v in extra_headers.items():
                if k.lower() not in HOP_BY_HOP_AND_OVERRIDDEN_HEADERS:
                    self.send_header(k, v)
        self.send_header("Connection", "close")
        self.end_headers()
        if not head_only and body:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def _send_error_json(self, status: int, message: str, *, head_only: bool = False) -> None:
        payload = json.dumps({"error": message, "status": status}).encode("utf-8")
        self._send_bytes(status, payload, "application/json; charset=utf-8", head_only=head_only)

    def send_error(self, code: int, message: str | None = None, explain: str | None = None) -> None:
        if getattr(self, "request_version", None) == "HTTP/0.9":
            self.request_version = "HTTP/1.1"
        self._send_error_json(
            int(code),
            message or "error",
            head_only=(getattr(self, "command", None) == "HEAD"),
        )

    def _serve_file(self, file_path: Path, *, head_only: bool = False) -> None:
        try:
            body = file_path.read_bytes()
        except OSError:
            self._send_error_json(404, "not_found", head_only=head_only)
            return
        self._send_bytes(200, body, guess_mime(file_path), head_only=head_only)

    def _serve_from_root(self, root: Path, raw_path: str, *, head_only: bool = False) -> None:
        verdict, resolved = safe_resolve(root, raw_path)
        if verdict == "forbidden":
            self._send_error_json(403, "forbidden", head_only=head_only)
            return
        if verdict != "ok" or resolved is None:
            self._send_error_json(404, "not_found", head_only=head_only)
            return
        self._serve_file(resolved, head_only=head_only)

    def _proxy_upstream(self, raw_path: str, query: str, *, head_only: bool = False) -> None:
        assert self._base_url is not None
        if _path_has_bad_control_chars(raw_path):
            self._send_error_json(400, "bad_request", head_only=head_only)
            return
        rel = _validate_and_normalize_path(raw_path)
        if rel is None:
            self._send_error_json(403, "forbidden", head_only=head_only)
            return

        if rel:
            # Re-encode each segment so spaces (%20) stay valid and %3f/%23 cannot split into query/fragment.
            quoted_rel = "/".join(
                urllib.parse.quote(seg, safe="!$&'()*+,;=@-._~") for seg in rel.split("/")
            )
            target_rel = quoted_rel
        else:
            target_rel = "index.html"
        upstream_url = urllib.parse.urljoin(self._base_url, target_rel)
        if query:
            upstream_url = f"{upstream_url}?{query}"

        # Enforce fixed upstream origin — zero open proxy / SSRF.
        base_parts = urllib.parse.urlsplit(self._base_url)
        target_parts = urllib.parse.urlsplit(upstream_url)
        if (target_parts.scheme, target_parts.netloc) != (base_parts.scheme, base_parts.netloc):
            self._send_error_json(403, "forbidden", head_only=head_only)
            return

        req = urllib.request.Request(
            upstream_url,
            method="GET",
            headers={
                "User-Agent": "FamilyStickRPG-E2E-Proxy/1.0",
                "Accept": self.headers.get("Accept", "*/*"),
                "Accept-Encoding": "identity",
            },
        )
        try:
            with _NO_REDIRECT_OPENER.open(req, timeout=15) as resp:
                status = int(resp.status)
                raw_body = resp.read()
                ok_gz, body = _maybe_decompress_gzip(raw_body, resp.headers.get("Content-Encoding"))
                if not ok_gz:
                    self._send_error_json(502, "upstream_bad_gzip", head_only=head_only)
                    return
                content_type = resp.headers.get("Content-Type") or guess_mime(target_rel)
                self._send_bytes(status, body, content_type, head_only=head_only)
        except urllib.error.HTTPError as err:
            try:
                raw_body = err.read()
            except OSError:
                raw_body = b""
            enc = err.headers.get("Content-Encoding") if err.headers else None
            ok_gz, body = _maybe_decompress_gzip(raw_body, enc)
            if not ok_gz:
                self._send_error_json(502, "upstream_bad_gzip", head_only=head_only)
                return
            content_type = err.headers.get("Content-Type") if err.headers else None
            self._send_bytes(
                int(err.code),
                body,
                content_type or "text/plain; charset=utf-8",
                head_only=head_only,
            )
        except http.client.InvalidURL:
            self._send_error_json(400, "invalid_url", head_only=head_only)
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError, ValueError):
            self._send_error_json(502, "upstream_unreachable", head_only=head_only)

    def _dispatch(self, *, head_only: bool) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        raw_path = parsed.path or "/"
        query = parsed.query

        # Reject CR/LF/NUL/control chars with 400 + CSP before traversal checks.
        if _path_has_bad_control_chars(raw_path):
            self._send_error_json(400, "bad_request", head_only=head_only)
            return
        # Early check on raw path for backslash/double-encoding/traversal.
        if _validate_and_normalize_path(raw_path) is None:
            self._send_error_json(403, "forbidden", head_only=head_only)
            return

        if raw_path == "/__e2e__/health":
            payload = json.dumps(
                {
                    "status": "ok",
                    "mode": self._mode,
                    "csp": "exact_shenanigans",
                }
            ).encode("utf-8")
            self._send_bytes(200, payload, "application/json; charset=utf-8", head_only=head_only)
            return

        if raw_path == "/__e2e__/mock-shenanigans-host.html":
            self._serve_file(self._e2e_dir / "mock-shenanigans-host.html", head_only=head_only)
            return

        if raw_path == "/__e2e__/spoof-sender.html":
            self._serve_file(self._e2e_dir / "spoof-sender.html", head_only=head_only)
            return

        if raw_path == "/__e2e__/_selftest" or raw_path.startswith("/__e2e__/_selftest/"):
            if not self._selftest:
                self._send_error_json(404, "not_found", head_only=head_only)
                return
            sub = raw_path[len("/__e2e__/_selftest") :]
            selftest_root = self._e2e_dir / "_selftest"
            if not sub or sub == "/":
                sub = "/selftest_app.html"
            self._serve_from_root(selftest_root, sub, head_only=head_only)
            return

        if raw_path.startswith("/__e2e__/"):
            self._send_error_json(404, "not_found", head_only=head_only)
            return

        game_path = raw_path
        if raw_path == SHENANIGANS_GAME_PREFIX or raw_path == SHENANIGANS_GAME_PREFIX + "/":
            game_path = "/index.html"
        elif raw_path.startswith(SHENANIGANS_GAME_PREFIX + "/"):
            game_path = raw_path[len(SHENANIGANS_GAME_PREFIX) :]

        if self._mode == "selftest":
            selftest_root = self._e2e_dir / "_selftest"
            if game_path in ("", "/", "/index.html"):
                self._serve_from_root(selftest_root, "/selftest_app.html", head_only=head_only)
            else:
                self._serve_from_root(selftest_root, game_path, head_only=head_only)
            return

        if self._mode == "proxy":
            self._proxy_upstream(game_path, query, head_only=head_only)
            return

        assert self._dist_dir is not None
        self._serve_from_root(self._dist_dir, game_path, head_only=head_only)

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch(head_only=False)

    def do_HEAD(self) -> None:  # noqa: N802
        self._dispatch(head_only=True)

    def _method_not_allowed(self) -> None:
        self._send_error_json(405, "method_not_allowed", head_only=False)

    def do_POST(self) -> None:  # noqa: N802
        self._method_not_allowed()

    def do_PUT(self) -> None:  # noqa: N802
        self._method_not_allowed()

    def do_DELETE(self) -> None:  # noqa: N802
        self._method_not_allowed()

    def do_PATCH(self) -> None:  # noqa: N802
        self._method_not_allowed()

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._method_not_allowed()


class E2EServer:
    """Context-managed local HTTP server enforcing verbatim Shenanigans CSP headers."""

    def __init__(
        self,
        *,
        dist: str | Path | None = None,
        base_url: str | None = None,
        selftest: bool = False,
        e2e_dir: str | Path | None = None,
        host: str = "127.0.0.1",
        port: int = 0,
        verbose: bool = False,
    ) -> None:
        selected = int(dist is not None) + int(base_url is not None) + int(bool(selftest))
        if selected != 1:
            raise ValueError("Specify exactly one of dist=, base_url=, or selftest=True")

        self.e2e_dir = Path(e2e_dir).resolve() if e2e_dir else Path(__file__).resolve().parent
        self.host = host
        self.requested_port = port
        self.selftest = bool(selftest)
        self.verbose = verbose

        if self.selftest:
            self.mode = "selftest"
            self.dist_dir: Path | None = None
            self.base_url: str | None = None
            if not (self.e2e_dir / "_selftest" / "selftest_app.html").is_file():
                raise FileNotFoundError(
                    f"Missing selftest fixture under {self.e2e_dir / '_selftest'}"
                )
        elif base_url is not None:
            self.mode = "proxy"
            self.dist_dir = None
            self.base_url = _normalize_base_url(base_url)
        else:
            assert dist is not None
            self.mode = "dist"
            self.dist_dir = Path(dist).resolve()
            self.base_url = None
            if not (self.dist_dir / "index.html").is_file():
                raise FileNotFoundError(
                    f"--dist directory does not contain index.html: {self.dist_dir}"
                )

        self._httpd: _QuietThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None
        self.port: int = 0

    @property
    def url(self) -> str:
        return f"http://{self.host}:{self.port}"

    @property
    def mock_host_url(self) -> str:
        return f"{self.url}/__e2e__/mock-shenanigans-host.html"

    @property
    def spoof_sender_url(self) -> str:
        return f"{self.url}/__e2e__/spoof-sender.html"

    def ready_payload(self) -> dict[str, Any]:
        return {
            "url": self.url,
            "host": self.host,
            "port": self.port,
            "mock_host_url": self.mock_host_url,
            "mode": self.mode,
            "csp": "exact_shenanigans",
        }

    def start(self) -> E2EServer:
        if self._httpd is not None:
            return self
        handler_cls = functools.partial(
            _E2ERequestHandler,
            mode=self.mode,
            dist_dir=self.dist_dir,
            base_url=self.base_url,
            e2e_dir=self.e2e_dir,
            selftest=self.selftest,
            verbose=self.verbose,
        )
        self._httpd = _QuietThreadingHTTPServer((self.host, self.requested_port), handler_cls)
        self.port = int(self._httpd.server_address[1])
        self._thread = threading.Thread(
            target=self._httpd.serve_forever,
            name="family-rpg-e2e-server",
            daemon=True,
        )
        self._thread.start()
        return self

    def stop(self) -> None:
        if self._httpd is not None:
            try:
                self._httpd.shutdown()
            finally:
                self._httpd.server_close()
            self._httpd = None
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None

    def __enter__(self) -> E2EServer:
        return self.start()

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.stop()


def _write_ready_file(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="CSP-enforcing local static HTTP / reverse-proxy server for Family Stick RPG E2E"
    )
    parser.add_argument("--dist", type=Path, help="Built game directory containing index.html")
    parser.add_argument("--base-url", type=str, help="Fixed upstream http(s) URL to reverse-proxy")
    parser.add_argument(
        "--selftest",
        action="store_true",
        help="Serve tests/e2e/_selftest/ fixture and enable /__e2e__/_selftest/*",
    )
    parser.add_argument("--e2e-dir", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--host", type=str, default="127.0.0.1")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--ready-file", type=Path, help="Optional atomic JSON readiness file path")
    parser.add_argument("--verbose", action="store_true")

    args = parser.parse_args(argv)
    if args.host not in ("127.0.0.1", "localhost", "::1"):
        sys.stderr.write(
            f"[e2e-server] WARNING: binding non-loopback host {args.host!r}\n"
        )

    try:
        srv = E2EServer(
            dist=args.dist,
            base_url=args.base_url,
            selftest=args.selftest,
            e2e_dir=args.e2e_dir,
            host=args.host,
            port=args.port,
            verbose=args.verbose,
        )
        srv.start()
    except (ValueError, FileNotFoundError, OSError) as exc:
        sys.stderr.write(f"[e2e-server] ERROR: {exc}\n")
        return 2

    payload = srv.ready_payload()
    if args.ready_file:
        _write_ready_file(args.ready_file, payload)

    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()

    stop_event = threading.Event()

    def _handle_sig(_signum: int, _frame: Any) -> None:
        stop_event.set()

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)

    try:
        while not stop_event.is_set():
            stop_event.wait(0.25)
    finally:
        srv.stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
