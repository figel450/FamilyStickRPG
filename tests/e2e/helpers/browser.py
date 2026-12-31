"""Shared Playwright browser lifecycle and unittest base class for E2E suites.

Launches Chromium once per Python process (cleaned up cleanly via ``atexit``)
while creating a fresh, airtight ``BrowserContext`` per test with runtime CSP,
network, WebSocket, console, and ``pageerror`` guards automatically installed.
"""

from __future__ import annotations

import atexit
import os
import sys
import unittest
import urllib.parse
from pathlib import Path
from typing import Any

from playwright.sync_api import sync_playwright

E2E_DIR = Path(__file__).resolve().parents[1]
if str(E2E_DIR) not in sys.path:
    sys.path.insert(0, str(E2E_DIR))

from helpers.contracts import ContractMissingError, find_repo_root, get_game_frame, require_mock_host
from security_guards import SecurityGuard, install_security_guards
from server import E2EServer

DESKTOP_VIEWPORT = {"width": 1440, "height": 900}
MOBILE_VIEWPORT = {"width": 390, "height": 844}

_PW_HANDLE: Any = None
_BROWSER: Any = None
_OWNED_SERVER: E2EServer | None = None


def _shutdown_globals() -> None:
    global _PW_HANDLE, _BROWSER, _OWNED_SERVER
    if _BROWSER is not None:
        try:
            _BROWSER.close()
        except Exception:
            pass
        _BROWSER = None
    if _PW_HANDLE is not None:
        try:
            _PW_HANDLE.stop()
        except Exception:
            pass
        _PW_HANDLE = None
    if _OWNED_SERVER is not None:
        try:
            _OWNED_SERVER.stop()
        except Exception:
            pass
        _OWNED_SERVER = None


atexit.register(_shutdown_globals)


def get_shared_browser() -> Any:
    global _PW_HANDLE, _BROWSER
    if _BROWSER is not None:
        return _BROWSER
    _PW_HANDLE = sync_playwright().start()
    headless = os.environ.get("E2E_HEADLESS", "1") != "0"
    launch_kwargs: dict[str, Any] = {
        "headless": headless,
        "args": ["--no-sandbox", "--disable-dev-shm-usage"],
    }
    chrome_exec = os.environ.get("E2E_CHROME_EXECUTABLE")
    if chrome_exec:
        launch_kwargs["executable_path"] = chrome_exec
    _BROWSER = _PW_HANDLE.chromium.launch(**launch_kwargs)
    return _BROWSER


def resolve_server_urls() -> tuple[str, str]:
    """Return ``(server_url, mock_host_url)``, reusing runner server when active."""
    active_url = os.environ.get("E2E_ACTIVE_URL")
    active_mock = os.environ.get("E2E_ACTIVE_MOCK_HOST_URL")
    if active_url:
        mock_url = active_mock or f"{active_url.rstrip('/')}/__e2e__/mock-shenanigans-host.html"
        return active_url.rstrip("/"), mock_url

    global _OWNED_SERVER
    if _OWNED_SERVER is None:
        base_url = os.environ.get("E2E_BASE_URL")
        dist_env = os.environ.get("E2E_DIST_DIR")
        if base_url:
            _OWNED_SERVER = E2EServer(base_url=base_url, port=0).start()
        else:
            dist_path = Path(dist_env) if dist_env else find_repo_root() / "dist"
            if not (dist_path / "index.html").is_file():
                raise ContractMissingError(
                    f"Built app not found at {dist_path / 'index.html'}. "
                    "Pass --dist PATH or --base-url URL (or set E2E_DIST_DIR / E2E_BASE_URL)."
                )
            _OWNED_SERVER = E2EServer(dist=dist_path, port=0).start()
    return _OWNED_SERVER.url, _OWNED_SERVER.mock_host_url


def get_out_dir() -> Path:
    env_dir = os.environ.get("E2E_OUT_DIR")
    path = Path(env_dir) if env_dir else find_repo_root() / "tests" / "e2e" / "artifacts"
    path.mkdir(parents=True, exist_ok=True)
    return path


def get_dist_dir() -> Path:
    env_dir = os.environ.get("E2E_DIST_DIR")
    return Path(env_dir) if env_dir else find_repo_root() / "dist"


class E2ETestCase(unittest.TestCase):
    """Base unittest case managing isolated Playwright contexts and security guards."""

    default_viewport: str = "desktop"

    def setUp(self) -> None:
        super().setUp()
        self.viewport_mode = os.environ.get("E2E_VIEWPORT", self.default_viewport)
        if self.viewport_mode not in ("desktop", "mobile"):
            self.viewport_mode = "desktop"
        self.out_dir = get_out_dir()
        self.repo_root = find_repo_root()
        self.dist_dir = get_dist_dir()
        self._guards: list[tuple[Any, SecurityGuard]] = []
        self._skip_auto_security_assert = False
        self._allow_console_errors = False
        self._allow_pageerrors = False
        self._allow_rejected_cross_origin = False
        self._allow_stale_tokens = False
        self._host_pages: list[Any] = []
        self._outcome_errors_at_start = self._current_failure_count()

    def _current_failure_count(self) -> int:
        outcome = getattr(self, "_outcome", None)
        if outcome is None:
            return 0
        result = getattr(outcome, "result", None)
        if result is None:
            return 0
        return len(getattr(result, "failures", ())) + len(getattr(result, "errors", ()))

    def new_context(
        self,
        viewport: str | None = None,
        *,
        width: int | None = None,
        height: int | None = None,
        dpr: float = 1,
        allow_csp_probe_host: bool = False,
        ignore_console_patterns: list[str] | tuple[str, ...] | None = None,
        offline: bool = False,
    ) -> tuple[Any, Any, SecurityGuard]:
        mode = viewport or self.viewport_mode
        if width is not None and height is not None:
            vp = {"width": width, "height": height}
            is_mobile = width <= 500
            has_touch = is_mobile
        elif mode == "mobile":
            vp = dict(MOBILE_VIEWPORT)
            is_mobile = True
            has_touch = True
        else:
            vp = dict(DESKTOP_VIEWPORT)
            is_mobile = False
            has_touch = False

        browser = get_shared_browser()
        context = browser.new_context(
            viewport=vp,
            device_scale_factor=dpr,
            is_mobile=is_mobile,
            has_touch=has_touch,
            offline=offline,
        )
        page = context.new_page()
        page.set_default_timeout(10000)
        guard = install_security_guards(
            context,
            page,
            allow_csp_probe_host=allow_csp_probe_host,
            ignore_console_patterns=ignore_console_patterns,
        )
        self._guards.append((page, guard))

        def _cleanup() -> None:
            try:
                context.close()
            except Exception:
                pass

        self.addCleanup(_cleanup)
        return context, page, guard

    def open_app(
        self,
        page: Any,
        query: str = "",
        *,
        path: str = "/index.html",
        wait_until: str = "domcontentloaded",
    ) -> str:
        server_url, _ = resolve_server_urls()
        q = query if not query or query.startswith("?") else f"?{query}"
        url = f"{server_url}{path}{q}"
        resp = page.goto(url, wait_until=wait_until)
        if resp is not None and resp.status >= 400:
            raise ContractMissingError(f"App URL {url} returned HTTP {resp.status}")
        return url

    def open_in_mock_host(
        self,
        page: Any,
        *,
        game: str = "/index.html",
        coins: int = 100,
        user: str = "test_sibling",
        tier: str = "official",
        seed: int | None = None,
        debug: bool = False,
        per_call_cap: int | None = None,
        daily_cap: int | None = None,
        strict_caps: bool = False,
        chrome: str = "minimal",
    ) -> tuple[Any, Any]:
        _, mock_host_url = resolve_server_urls()
        params: dict[str, str] = {
            "game": game,
            "coins": str(coins),
            "user": user,
            "tier": tier,
            "chrome": chrome,
        }
        if seed is not None:
            params["seed"] = str(seed)
        if debug:
            params["debug"] = "1"
        if per_call_cap is not None:
            params["perCallCap"] = str(per_call_cap)
        if daily_cap is not None:
            params["dailyCap"] = str(daily_cap)
        if strict_caps:
            params["strictCaps"] = "1"
        url = f"{mock_host_url}?{urllib.parse.urlencode(params)}"
        resp = page.goto(url, wait_until="load")
        if resp is not None and resp.status >= 400:
            raise ContractMissingError(f"Mock host URL {url} returned HTTP {resp.status}")
        require_mock_host(page)
        game_frame = get_game_frame(page)
        game_frame.wait_for_load_state("domcontentloaded", timeout=10000)
        self._host_pages.append(page)
        return page, game_frame

    def tearDown(self) -> None:
        try:
            # Only skip auto security report when THIS test already failed/errored.
            if (
                not self._skip_auto_security_assert
                and self._current_failure_count() == self._outcome_errors_at_start
            ):
                host_transcripts: dict[int, Any] = {}
                transcript_errors: list[str] = []
                for hp in self._host_pages:
                    try:
                        if hasattr(hp, "is_closed") and hp.is_closed():
                            continue
                        transcript = hp.evaluate(
                            "() => window.__MOCK_HOST__ && window.__MOCK_HOST__.getTranscript()"
                        )
                        hp_url = str(getattr(hp, "url", "") or "")
                        if not isinstance(transcript, dict):
                            if "mock-shenanigans-host.html" in hp_url or transcript is not None:
                                transcript_errors.append(
                                    f"MOCK_HOST_TRANSCRIPT_INVALID: expected dict from {hp_url or '<unknown>'}, got {type(transcript).__name__}"
                                )
                            continue
                        host_transcripts[id(hp)] = transcript
                    except Exception as exc:
                        transcript_errors.append(f"Failed to read mock host transcript: {exc}")
                paired_ids: set[int] = set()
                guard_errors: list[str] = []
                for page, guard in self._guards:
                    pid = id(page)
                    paired_ids.add(pid)
                    try:
                        guard.assert_clean_security_report(
                            page=page,
                            mock_host_transcript=host_transcripts.get(pid),
                            allow_console_errors=self._allow_console_errors,
                            allow_pageerrors=self._allow_pageerrors,
                            allow_rejected_cross_origin=self._allow_rejected_cross_origin,
                            allow_stale_tokens=self._allow_stale_tokens,
                        )
                    except AssertionError as exc:
                        guard_errors.append(str(exc))
                for hp_id, transcript in host_transcripts.items():
                    if hp_id in paired_ids:
                        continue
                    try:
                        SecurityGuard().assert_clean_security_report(
                            page=None,
                            mock_host_transcript=transcript,
                            allow_console_errors=self._allow_console_errors,
                            allow_pageerrors=self._allow_pageerrors,
                            allow_rejected_cross_origin=self._allow_rejected_cross_origin,
                            allow_stale_tokens=self._allow_stale_tokens,
                        )
                    except AssertionError as exc:
                        guard_errors.append(str(exc))
                if transcript_errors:
                    guard_errors.append("MOCK_HOST_TRANSCRIPT_ERROR:\n- " + "\n- ".join(transcript_errors))
                if guard_errors:
                    raise AssertionError("\n".join(guard_errors))
        finally:
            super().tearDown()
