"""Playwright runtime security guards for Family Stick RPG E2E tests.

Installs:
- Capture-phase ``securitypolicyviolation`` collector across every frame via
  ``context.add_init_script``.
- Non-localhost HTTP/HTTPS request blocker via ``context.route``.
- Non-localhost WebSocket blocker via ``context.route_web_socket``.
- ``pageerror`` and ``console`` error capture on every page in the context.
- ``assert_clean_security_report`` asserting zero CSP violations, external
  network calls, uncaught pageerrors, console errors, and mock host violations.
"""

from __future__ import annotations

import re
import time
import urllib.parse
from dataclasses import dataclass, field
from typing import Any

DEFAULT_ALLOWED_HOSTS = frozenset({"127.0.0.1", "localhost", "::1", "[::1]"})
ALLOWED_SCHEMES = frozenset({"data", "blob", "about"})
CSP_PROBE_HOSTS = frozenset({"example.invalid"})
_CONSOLE_CSP_URI_RE = re.compile(
    r"Refused to (?:load|connect|frame|create|apply|send|navigate)(?:(?!because).)+?'([^']+)'",
    re.IGNORECASE,
)

CSP_INIT_SCRIPT = r"""
(() => {
  if (window.__CSP_GUARD_INSTALLED__) return;
  window.__CSP_GUARD_INSTALLED__ = true;
  window.__CSP_VIOLATIONS__ = [];
  window.addEventListener('securitypolicyviolation', (e) => {
    window.__CSP_VIOLATIONS__.push({
      blockedURI: e.blockedURI || '',
      effectiveDirective: e.effectiveDirective || '',
      violatedDirective: e.violatedDirective || '',
      originalPolicy: e.originalPolicy || '',
      sourceFile: e.sourceFile || '',
      lineNumber: e.lineNumber || 0,
      columnNumber: e.columnNumber || 0,
      sample: (e.sample || '').slice(0, 120),
      frameUrl: location.href,
      ts: Date.now(),
    });
  }, true);
})();
"""


@dataclass
class SecurityGuard:
    """Tracks runtime CSP, network, console, and pageerror events for a BrowserContext."""

    allowed_hosts: frozenset[str] = DEFAULT_ALLOWED_HOSTS
    allow_csp_probe_host: bool = False
    ignore_console_patterns: tuple[re.Pattern[str], ...] = ()
    external_requests: list[dict[str, Any]] = field(default_factory=list)
    external_ws_requests: list[dict[str, Any]] = field(default_factory=list)
    pageerrors: list[dict[str, Any]] = field(default_factory=list)
    console_errors: list[dict[str, Any]] = field(default_factory=list)
    csp_console_hits: list[dict[str, Any]] = field(default_factory=list)
    request_failures: list[dict[str, Any]] = field(default_factory=list)
    _attached_pages: set[int] = field(default_factory=set, repr=False)

    def _is_allowed_host(self, hostname: str) -> bool:
        host = hostname.lower()
        if host in self.allowed_hosts:
            return True
        if self.allow_csp_probe_host and host in CSP_PROBE_HOSTS:
            return True
        return False

    def attach_page(self, page: Any) -> None:
        pid = id(page)
        if pid in self._attached_pages:
            return
        self._attached_pages.add(pid)

        def _on_pageerror(err: Any) -> None:
            self.pageerrors.append(
                {
                    "message": str(err)[:500],
                    "url": page.url,
                    "ts": int(time.time() * 1000),
                }
            )

        def _on_console(msg: Any) -> None:
            text = ""
            try:
                text = msg.text
            except Exception:
                text = "<unreadable console message>"
            mtype = getattr(msg, "type", "")
            if "Refused to" in text or "Content Security Policy" in text:
                loc_url = ""
                try:
                    loc = getattr(msg, "location", None)
                    if isinstance(loc, dict):
                        loc_url = str(loc.get("url") or "")
                except Exception:
                    loc_url = ""
                self.csp_console_hits.append(
                    {
                        "type": mtype,
                        "text": text[:400],
                        "url": loc_url or page.url,
                        "ts": int(time.time() * 1000),
                    }
                )
            if mtype == "error":
                if any(pat.search(text) for pat in self.ignore_console_patterns):
                    return
                self.console_errors.append(
                    {
                        "text": text[:500],
                        "url": page.url,
                        "ts": int(time.time() * 1000),
                    }
                )

        def _on_requestfailed(req: Any) -> None:
            failure_text = ""
            try:
                failure = req.failure
                failure_text = str(failure) if failure else ""
            except Exception:
                failure_text = ""
            self.request_failures.append(
                {
                    "url": req.url,
                    "resource_type": req.resource_type,
                    "failure": failure_text[:200],
                    "ts": int(time.time() * 1000),
                }
            )

        page.on("pageerror", _on_pageerror)
        page.on("console", _on_console)
        page.on("requestfailed", _on_requestfailed)

    def collect_csp_violations(self, page: Any | None = None) -> list[dict[str, Any]]:
        """Merge ``window.__CSP_VIOLATIONS__`` across all frames plus CSP console hits."""
        merged: list[dict[str, Any]] = []
        seen: set[tuple[str, str, str, int]] = set()

        if page is not None:
            try:
                frames = list(page.frames)
            except Exception:
                frames = []
            for frame in frames:
                try:
                    items = frame.evaluate("() => (window.__CSP_VIOLATIONS__ || []).slice()")
                except Exception:
                    continue
                if not isinstance(items, list):
                    continue
                for item in items:
                    if not isinstance(item, dict):
                        continue
                    key = (
                        str(item.get("blockedURI", "")),
                        str(item.get("effectiveDirective", "")),
                        str(item.get("frameUrl", "")),
                        int(item.get("lineNumber", 0) or 0),
                    )
                    if key not in seen:
                        seen.add(key)
                        merged.append(item)

        for hit in self.csp_console_hits:
            hit_url = str(hit.get("url", ""))
            hit_text = str(hit.get("text", ""))
            uri_m = _CONSOLE_CSP_URI_RE.search(hit_text)
            parsed_uri = uri_m.group(1).strip() if uri_m else ""
            if parsed_uri:
                already_covered = any(
                    str(item.get("frameUrl", "")) == hit_url
                    and (
                        str(item.get("blockedURI", "")) == parsed_uri
                        or (item.get("sample") and str(item.get("sample", "")) == hit_text)
                    )
                    for item in merged
                )
            else:
                already_covered = any(
                    str(item.get("frameUrl", "")) == hit_url
                    and bool(item.get("sample"))
                    and str(item.get("sample", "")) == hit_text
                    for item in merged
                )
            if not already_covered:
                merged.append(
                    {
                        "blockedURI": parsed_uri,
                        "effectiveDirective": "console-csp",
                        "violatedDirective": "console-csp",
                        "sample": hit_text,
                        "frameUrl": hit_url,
                        "ts": hit.get("ts", 0),
                    }
                )
        return merged

    def assert_clean_security_report(
        self,
        page: Any | None = None,
        mock_host_transcript: dict[str, Any] | None = None,
        *,
        allow_console_errors: bool = False,
        allow_pageerrors: bool = False,
        allow_external_hosts: set[str] | frozenset[str] | None = None,
        allow_rejected_cross_origin: bool = False,
        allow_stale_tokens: bool = False,
    ) -> list[dict[str, Any]]:
        """Assert zero security/runtime violations and return non-fatal mock-host warnings."""
        errors: list[str] = []

        csp = self.collect_csp_violations(page)
        if csp:
            errors.append(f"CSP violations ({len(csp)}): {csp[:5]}")

        extra_allowed = {h.lower() for h in (allow_external_hosts or ())}
        bad_ext = [
            req
            for req in self.external_requests
            if (urllib.parse.urlsplit(req.get("url", "")).hostname or "").lower()
            not in extra_allowed
        ]
        if bad_ext:
            errors.append(f"External HTTP requests blocked ({len(bad_ext)}): {bad_ext[:5]}")

        bad_ws = [
            req
            for req in self.external_ws_requests
            if (urllib.parse.urlsplit(req.get("url", "")).hostname or "").lower()
            not in extra_allowed
        ]
        if bad_ws:
            errors.append(f"External WebSocket requests blocked ({len(bad_ws)}): {bad_ws[:5]}")

        if not allow_pageerrors and self.pageerrors:
            errors.append(f"Uncaught pageerrors ({len(self.pageerrors)}): {self.pageerrors[:5]}")

        if not allow_console_errors and self.console_errors:
            errors.append(
                f"Console errors ({len(self.console_errors)}): {self.console_errors[:5]}"
            )

        warnings: list[dict[str, Any]] = []
        if mock_host_transcript is not None:
            if not isinstance(mock_host_transcript, dict):
                errors.append(
                    f"MOCK_HOST_TRANSCRIPT_INVALID: expected dict, got {type(mock_host_transcript).__name__}"
                )
            else:
                raw_warnings = mock_host_transcript.get("warnings")
                if isinstance(raw_warnings, list):
                    warnings = list(raw_warnings)
                violations = mock_host_transcript.get("violations")
                if not isinstance(violations, dict):
                    errors.append(
                        f"MOCK_HOST_TRANSCRIPT_INVALID: violations must be dict, got {type(violations).__name__}"
                    )
                else:
                    checked_keys = (
                        "playerDiedCount",
                        "nonCosmeticSpendCount",
                        "staleTokenCount",
                        "invalidAmountCount",
                        "invalidScoreCount",
                        "rejectedCrossOriginCount",
                        "piiDetectedCount",
                        "badGameUrlCount",
                    )
                    for key in checked_keys:
                        if key == "rejectedCrossOriginCount" and allow_rejected_cross_origin:
                            continue
                        if key == "staleTokenCount" and allow_stale_tokens:
                            continue
                        raw_val = violations.get(key, 0)
                        if type(raw_val) is not int or raw_val < 0:
                            errors.append(
                                f"MOCK_HOST_TRANSCRIPT_INVALID: violations.{key} must be non-negative int, got {raw_val!r}"
                            )
                            continue
                        if raw_val > 0:
                            errors.append(f"Mock host violation {key}={raw_val}")
                incoming = mock_host_transcript.get("incoming")
                if not isinstance(incoming, list):
                    errors.append(
                        f"MOCK_HOST_TRANSCRIPT_INVALID: incoming must be list, got {type(incoming).__name__}"
                    )
                else:
                    died_msgs = [
                        m for m in incoming if isinstance(m, dict) and m.get("type") == "playerDied"
                    ]
                    if died_msgs:
                        errors.append(
                            f"Mock host violation playerDied incoming_hits={len(died_msgs)}"
                        )

        if errors:
            raise AssertionError("SECURITY_GUARD_FAILURE:\n- " + "\n- ".join(errors))
        return warnings


def install_security_guards(
    context: Any,
    page: Any | None = None,
    *,
    allowed_hosts: set[str] | frozenset[str] | None = None,
    allow_csp_probe_host: bool = False,
    ignore_console_patterns: list[str] | tuple[str, ...] | None = None,
) -> SecurityGuard:
    """Install CSP init script, HTTP/WS blockers, and page error listeners on a context."""
    hosts = frozenset(h.lower() for h in (allowed_hosts or DEFAULT_ALLOWED_HOSTS))
    compiled_ignores = tuple(re.compile(p) for p in (ignore_console_patterns or ()))
    guard = SecurityGuard(
        allowed_hosts=hosts,
        allow_csp_probe_host=allow_csp_probe_host,
        ignore_console_patterns=compiled_ignores,
    )

    context.add_init_script(CSP_INIT_SCRIPT)

    def _route_handler(route: Any) -> None:
        req = route.request
        parsed = urllib.parse.urlsplit(req.url)
        scheme = parsed.scheme.lower()
        if scheme in ALLOWED_SCHEMES:
            route.continue_()
            return
        hostname = (parsed.hostname or "").lower()
        if scheme in ("http", "https") and guard._is_allowed_host(hostname):
            route.continue_()
            return
        guard.external_requests.append(
            {
                "url": req.url,
                "resource_type": req.resource_type,
                "method": req.method,
                "frame_url": req.frame.url if req.frame else "",
                "ts": int(time.time() * 1000),
            }
        )
        route.abort("blockedbyclient")

    context.route("**/*", _route_handler)

    if hasattr(context, "route_web_socket"):
        def _ws_handler(ws: Any) -> None:
            parsed = urllib.parse.urlsplit(ws.url)
            hostname = (parsed.hostname or "").lower()
            if guard._is_allowed_host(hostname):
                ws.connect_to_server()
                return
            guard.external_ws_requests.append(
                {
                    "url": ws.url,
                    "ts": int(time.time() * 1000),
                }
            )
            ws.close(code=1008, reason="external_ws_blocked")

        context.route_web_socket("**/*", _ws_handler)

    context.on("page", lambda p: guard.attach_page(p))
    if page is not None:
        guard.attach_page(page)

    return guard
