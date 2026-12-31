#!/usr/bin/env python3
"""HARNESS SELF-TEST FIXTURE — NOT FAMILY STICK RPG.

Strictly isolated self-test verifying the E2E harness itself.
Filename intentionally avoids ``test_*.py`` so ``unittest discover`` for the
real Family Stick RPG app suites can NEVER discover, run, or count these tests.
"""

from __future__ import annotations

import gzip
import http.server
import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import unittest
import urllib.error
import urllib.request
import zlib
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

E2E_DIR = Path(__file__).resolve().parents[1]
if str(E2E_DIR) not in sys.path:
    sys.path.insert(0, str(E2E_DIR))

from contact_sheet import build_contact_sheet
from helpers.assertions import (
    assert_canvas_frames_differ,
    assert_canvas_non_blank,
    assert_dpr_aspect_ratio,
    assert_no_hollow_unicode_glyphs,
    assert_no_horizontal_overflow,
    assert_no_xss_fired,
    assert_single_raf_loop,
    assert_touch_targets_unobstructed,
    install_raf_probe,
)
from helpers.browser import E2ETestCase
from helpers.contracts import (
    ContractMissingError,
    FORBIDDEN_COSMETIC_KEY_RE,
    SEMVER_RE,
    assert_cosmetics_only_catalog,
    assert_no_player_died,
    is_banned_cosmetic_id,
    require_debug_bridge,
)
from security_guards import SecurityGuard, install_security_guards
from security_scan import scan_file, scan_targets
from server import E2EServer, SHENANIGANS_CSP, _normalize_base_url


class HarnessSelfTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._pw = sync_playwright().start()
        cls._browser = cls._pw.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"],
        )
        cls._selftest_server = E2EServer(selftest=True, port=0).start()
        cls._scratch = E2E_DIR / "artifacts" / "selftest"
        cls._scratch.mkdir(parents=True, exist_ok=True)

    @classmethod
    def tearDownClass(cls) -> None:
        try:
            cls._selftest_server.stop()
        finally:
            try:
                cls._browser.close()
            finally:
                cls._pw.stop()
        if cls._scratch.exists():
            shutil.rmtree(cls._scratch, ignore_errors=True)

    def _open_host(self, *, allow_csp_probe_host: bool = False, extra_query: str = ""):
        ctx = self._browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        guard = install_security_guards(ctx, page, allow_csp_probe_host=allow_csp_probe_host)
        self.addCleanup(lambda: ctx.close())
        suffix = f"&{extra_query}" if extra_query else ""
        url = (
            f"{self._selftest_server.mock_host_url}"
            f"?game=/__e2e__/_selftest/selftest_app.html&coins=100{suffix}"
        )
        page.goto(url, wait_until="load")
        frame = page.locator("#game-frame").element_handle().content_frame()
        frame.wait_for_load_state("load")
        return page, frame, guard

    def test_01_csp_header_and_external_script_eval_block(self) -> None:
        with urllib.request.urlopen(self._selftest_server.url + "/__e2e__/health", timeout=5) as resp:
            self.assertEqual(resp.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)
            self.assertEqual(resp.headers.get("X-Frame-Options"), "SAMEORIGIN")
            self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")

        page, frame, guard = self._open_host(allow_csp_probe_host=True)
        frame.evaluate("() => window.__SELFTEST__.triggerExternalScriptCsp()")
        frame.locator("#btn-eval-csp").click()
        page.wait_for_timeout(120)
        eval_res = frame.evaluate("() => window.__EVAL_CSP_RESULT__")
        self.assertIsInstance(eval_res, dict)
        self.assertTrue(eval_res["blocked"], "eval/new Function must be blocked by Shenanigans CSP")
        page.wait_for_timeout(150)

        violations = guard.collect_csp_violations(page)
        self.assertTrue(
            any("example.invalid" in v.get("blockedURI", "") for v in violations),
            f"Expected CSP block for example.invalid, got: {violations}",
        )
        self.assertTrue(
            any(v.get("blockedURI") == "eval" for v in violations),
            f"Expected CSP block for eval/new Function, got: {violations}",
        )
        self.assertTrue(
            any("script-src" in v.get("effectiveDirective", "") for v in violations),
            f"Expected script-src directive violation, got: {violations}",
        )

        # Verify console-only CSP hit is STILL merged even when DOM violations are non-empty (F-22).
        guard.csp_console_hits.append(
            {"type": "error", "text": "Refused to load font from https://evil.invalid", "url": "https://other-frame.invalid", "ts": 123}
        )
        merged = guard.collect_csp_violations(page)
        self.assertTrue(
            any(m.get("effectiveDirective") == "console-csp" and "evil.invalid" in m.get("sample", "") for m in merged),
            "Console CSP hits must be merged even when DOM violations are non-empty",
        )

    def test_02_path_traversal_and_selftest_isolation(self) -> None:
        bad_paths = (
            "/../../etc/passwd",
            "/%2e%2e/%2e%2e/etc/passwd",
            "/%252e%252e/etc/passwd",
            "/..%5c..%5cetc/passwd",
        )
        for bad in bad_paths:
            req = urllib.request.Request(self._selftest_server.url + bad)
            try:
                with urllib.request.urlopen(req, timeout=5) as resp:
                    self.fail(f"Traversal path {bad} unexpectedly returned HTTP {resp.status}")
            except urllib.error.HTTPError as err:
                self.assertIn(err.code, (400, 403, 404))
                self.assertEqual(err.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)

        dummy_dist = self._scratch / "dummy_dist"
        dummy_dist.mkdir(parents=True, exist_ok=True)
        (dummy_dist / "index.html").write_text("<!doctype html><title>Dummy</title>", encoding="utf-8")
        with E2EServer(dist=dummy_dist, port=0) as dist_srv:
            try:
                with urllib.request.urlopen(
                    dist_srv.url + "/__e2e__/_selftest/selftest_app.html",
                    timeout=5,
                ) as resp:
                    self.fail(f"Selftest fixture leaked in dist mode: HTTP {resp.status}")
            except urllib.error.HTTPError as err:
                self.assertEqual(err.code, 404)
                self.assertEqual(err.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)

    def test_03_player_died_fatal_detector(self) -> None:
        # Must remain visible even when chrome=minimal (F-17).
        page, frame, _ = self._open_host(extra_query="chrome=minimal")
        frame.evaluate("() => window.__SELFTEST__.send({ type: 'playerDied', score: 123 })")
        page.evaluate("() => window.__MOCK_HOST__.waitForMessage('playerDied', 3000)")
        v = page.evaluate("() => window.__MOCK_HOST__.getViolations()")
        self.assertEqual(v["playerDiedCount"], 1)
        self.assertTrue(page.locator("#fatal-banner").is_visible(), "#fatal-banner must stay visible under chrome=minimal")
        self.assertIn("playerDied", page.locator("#fatal-banner").inner_text())

    def test_04_token_rotation_replay_and_cap_warnings(self) -> None:
        page, frame, _ = self._open_host()
        frame.evaluate("() => window.__SELFTEST__.send({ type: 'REQUEST_SESSION' })")
        page.wait_for_timeout(100)
        tok1 = page.evaluate("() => window.__MOCK_HOST__.getCurrentToken()")
        self.assertEqual(tok1, "tok_1")

        frame.evaluate(
            "(t) => window.__SELFTEST__.send({ type: 'earnCoins', amount: 10, session_token: t, reason: 'ok' })",
            tok1,
        )
        page.wait_for_timeout(100)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 110)
        tok2 = page.evaluate("() => window.__MOCK_HOST__.getCurrentToken()")
        self.assertEqual(tok2, "tok_2")

        frame.evaluate("(t) => window.__SELFTEST__.send({ type: 'earnCoins', amount: 50, session_token: t, reason: 'replay' })", tok1)
        frame.evaluate("() => window.__SELFTEST__.send({ type: 'earnCoins', amount: 50, session_token: 'tok_999', reason: 'bogus' })")
        frame.evaluate(
            "(t) => { window.__SELFTEST__.send({ type: 'earnCoins', amount: -5, session_token: t }); "
            "window.__SELFTEST__.send({ type: 'earnCoins', amount: 'bad', session_token: t }); "
            "window.__SELFTEST__.send({ type: 'earnCoins', amount: 1e308, session_token: t }); }",
            tok2,
        )
        page.wait_for_timeout(120)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 110)
        v = page.evaluate("() => window.__MOCK_HOST__.getViolations()")
        self.assertEqual(v["staleTokenCount"], 2)
        self.assertGreaterEqual(v["invalidAmountCount"], 3)

        frame.evaluate("(t) => window.__SELFTEST__.send({ type: 'earnCoins', amount: 150, session_token: t, reason: 'big' })", tok2)
        page.wait_for_timeout(100)
        transcript = page.evaluate("() => window.__MOCK_HOST__.getTranscript()")
        self.assertTrue(any(w["code"] == "earn_per_call_cap_exceeded" for w in transcript["warnings"]))

        tok3 = page.evaluate("() => window.__MOCK_HOST__.getCurrentToken()")
        frame.evaluate("(t) => window.__SELFTEST__.send({ type: 'SUBMIT_SCORE', score: 420, session_token: t })", tok3)
        page.wait_for_timeout(80)
        tok4 = page.evaluate("() => window.__MOCK_HOST__.getCurrentToken()")
        self.assertNotEqual(tok3, tok4)
        frame.evaluate("(t) => window.__SELFTEST__.send({ type: 'SUBMIT_SCORE', score: 999, session_token: t })", tok3)
        page.wait_for_timeout(80)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getViolations().staleTokenCount"), 3)

    def test_05_cosmetics_only_spend_idempotency_and_balance_boundary(self) -> None:
        page, frame, _ = self._open_host()
        banned_ids = (
            "revive",
            "powerup_speed",
            "hat_no_prefix",
            "cosmetic_power_up_hat",
            "cosmetic_second-chance",
            "cosmetic_revive2",
            "cosmetic_autoRevive",
            "cosmetic_powerups",
            "cosmetic_speed_boost",
        )
        for bad_id in banned_ids:
            frame.evaluate(
                "(id) => window.__SELFTEST__.send({ type: 'spendCoins', item_id: id, amount: 20 })",
                bad_id,
            )
        # Snake-case gameplay_effect must also trigger fatal non-cosmetic violation.
        frame.evaluate(
            "() => window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_ok_hat', amount: 20, gameplay_effect: { speed: 5 } })"
        )
        page.wait_for_timeout(120)
        expected_bad = len(banned_ids) + 1
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getViolations().nonCosmeticSpendCount"), expected_bad)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 100)

        # Fractional spend amount rejected as invalidAmountCount.
        frame.evaluate(
            "() => window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_propeller_hat', amount: 0.5 })"
        )
        page.wait_for_timeout(80)
        self.assertGreaterEqual(page.evaluate("() => window.__MOCK_HOST__.getViolations().invalidAmountCount"), 1)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 100)

        # failNextSpend rollback hook refuses without mutating balance or ownedItems or nonCosmeticSpendCount.
        page.evaluate("() => window.__MOCK_HOST__.failNextSpend('simulated_failure')")
        frame.evaluate(
            "() => window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_golden_crown', amount: 20 })"
        )
        page.wait_for_timeout(100)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 100)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getViolations().nonCosmeticSpendCount"), expected_bad)
        rec_fail = [m for m in frame.evaluate("() => window.__SELFTEST__.getReceived()") if m.get("type") == "spendCoinsResult"]
        self.assertTrue(any(m.get("error") == "simulated_failure" and not m.get("success") for m in rec_fail))

        # Lore name with 'skip_zucchini' must NOT false-positive!
        frame.evaluate(
            "() => window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_skip_zucchini_tee', amount: 20 })"
        )
        page.wait_for_timeout(80)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 80)

        # Idempotent spend
        frame.evaluate(
            "() => { window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_propeller_hat', amount: 30, idempotencyKey: 'idem_1' }); "
            "window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_propeller_hat', amount: 30, idempotencyKey: 'idem_1' }); }"
        )
        page.wait_for_timeout(100)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 50)

        # Insufficient balance is normal rejection
        frame.evaluate(
            "() => window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_golden_crown', amount: 99999 })"
        )
        page.wait_for_timeout(80)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 50)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getViolations().nonCosmeticSpendCount"), expected_bad)

        # Quarantined tier must block spendCoins cleanly without mutating balance.
        q_page, q_frame, _ = self._open_host(extra_query="tier=quarantined")
        q_frame.evaluate(
            "() => window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_propeller_hat', amount: 10 })"
        )
        q_page.wait_for_timeout(100)
        q_rec = [m for m in q_frame.evaluate("() => window.__SELFTEST__.getReceived()") if m.get("type") == "spendCoinsResult"]
        self.assertTrue(any(m.get("error") == "quarantined_tier" and not m.get("success") for m in q_rec))
        self.assertEqual(q_page.evaluate("() => window.__MOCK_HOST__.getTranscript().state.ownedItems"), [])

    def test_06_arcade_powerup_trap_and_toggle_audio(self) -> None:
        page, frame, _ = self._open_host()
        page.evaluate(
            "() => { window.__MOCK_HOST__.injectArcadePowerup('revive'); window.__MOCK_HOST__.toggleAudio(true); window.__MOCK_HOST__.toggleAudio(false); }"
        )
        page.wait_for_timeout(100)
        rec = frame.evaluate("() => window.__SELFTEST__.getReceived()")
        types = [m.get("type") for m in rec]
        self.assertIn("arcadePowerup", types)
        self.assertEqual([m.get("muted") for m in rec if m.get("type") == "toggleAudio"], [True, False])

    def test_07_opaque_origin_spoof_rejection(self) -> None:
        page, _, _ = self._open_host()
        probe = page.evaluate("() => window.__MOCK_HOST__.injectSpoofedCrossOriginCheck()")
        self.assertTrue(probe["rejected"], f"Spoof probe was not rejected: {probe}")
        self.assertGreaterEqual(page.evaluate("() => window.__MOCK_HOST__.getViolations().rejectedCrossOriginCount"), 1)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 100)

    def test_08_sdk_context_xss_subpath_notify_spectate_and_overlay(self) -> None:
        page, frame, _ = self._open_host()
        fake_email = "leaked" + "@" + "example.invalid"
        frame.evaluate(
            """(em) => {
              window.__SELFTEST__.send({ type: 'SHENANIGANS_SDK_INIT' });
              window.__SELFTEST__.send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: '/safe/path' });
              window.__SELFTEST__.send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: '../admin' });
              window.__SELFTEST__.send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: 'javascript:alert(1)' });
              window.__SELFTEST__.send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: '<img src=x onerror=window.__XSS__=1>' });
              const obj = { type: 'SHENANIGANS_SEND_NOTIFICATION', title: 'Hi', body: 'Test', sub_path: '/u/' + em, target_user_ids: [em] };
              obj[em] = 'key_leak';
              window.__SELFTEST__.send(obj);
              window.__SELFTEST__.send({ type: 'SHENANIGANS_SPECTATE_FRAME', score: 99, frameDataUrl: 'data:image/png;base64,' + 'A'.repeat(4096) });
              window.__SELFTEST__.send({ type: 'menuOpen' });
              window.__SELFTEST__.send({ type: 'gamePlaying' });
            }""",
            fake_email,
        )
        page.wait_for_timeout(150)
        rec_types = [m.get("type") for m in frame.evaluate("() => window.__SELFTEST__.getReceived()")]
        self.assertIn("SHENANIGANS_SDK_CONTEXT", rec_types)
        self.assertIn("SHENANIGANS_USER_CONTEXT", rec_types)
        self.assertIn("SHENANIGANS_NOTIFICATION_RESULT", rec_types)
        assert_no_xss_fired(page)
        transcript = page.evaluate("() => window.__MOCK_HOST__.getTranscript()")
        self.assertEqual(transcript["state"]["overlayState"], "playing")
        # Warned sub_path values must NOT overwrite safe state.subPath.
        self.assertEqual(transcript["state"]["subPath"], "/safe/path")
        self.assertGreater(transcript["state"]["spectateMeta"][0]["frameByteLength"], 4000)
        t_str = json.dumps(transcript)
        self.assertNotIn("base64,AAAA", t_str)
        self.assertNotIn(fake_email, t_str, "Raw email leaked in mock host transcript!")
        self.assertGreater(transcript["violations"]["piiDetectedCount"], 0)

        # Double-encoded game URL must be rejected cleanly.
        bad_ctx = self._browser.new_context(viewport={"width": 1280, "height": 720})
        bad_page = bad_ctx.new_page()
        self.addCleanup(lambda: bad_ctx.close())
        bad_page.goto(f"{self._selftest_server.mock_host_url}?game=/%252e%252e/etc/passwd", wait_until="load")
        self.assertEqual(bad_page.evaluate("() => window.__MOCK_HOST__.getViolations().badGameUrlCount"), 1)
        self.assertEqual(bad_page.locator("#game-frame").get_attribute("src"), "about:blank")

    def test_09_contact_sheet_generator_desktop_and_mobile(self) -> None:
        d_ctx = self._browser.new_context(viewport={"width": 1440, "height": 900})
        d_page = d_ctx.new_page()
        d_page.goto(self._selftest_server.url + "/__e2e__/_selftest/selftest_app.html")
        d_path = self._scratch / "selftest_desktop.png"
        d_page.screenshot(path=str(d_path))
        d_ctx.close()

        m_ctx = self._browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        m_page = m_ctx.new_page()
        m_page.goto(self._selftest_server.url + "/__e2e__/_selftest/selftest_app.html")
        m_path = self._scratch / "selftest_mobile.png"
        m_page.screenshot(path=str(m_path))
        m_ctx.close()

        wide_path = self._scratch / "selftest_wide.png"
        Image.new("RGB", (5000, 50), (20, 40, 80)).save(wide_path, format="PNG")

        sheet_path = self._scratch / "selftest_sheet.png"
        meta = build_contact_sheet(
            [(d_path, "Desktop\n1440x900"), (m_path, "Mobile\r\n390x844"), (wide_path, "Extreme Wide")],
            sheet_path,
            title="Harness Self-Test\nContact Sheet",
            cols=2,
            tile_width=720,
        )
        self.assertTrue(sheet_path.is_file())
        self.assertGreater(sheet_path.stat().st_size, 0)
        self.assertEqual(len(meta["tiles"]), 3)
        self.assertTrue(all("\n" not in t["label"] and "\r" not in t["label"] for t in meta["tiles"]))

    def test_10_security_scanner_redaction(self) -> None:
        scan_dir = self._scratch / "scan_fixture"
        src_sub = scan_dir / "src" / "content"
        dist_sub = scan_dir / "dist"
        src_sub.mkdir(parents=True, exist_ok=True)
        dist_sub.mkdir(parents=True, exist_ok=True)
        fake_email = "someone" + "@" + "example.org"
        fake_dreamlo = "dre" + "amlo.com/lb/" + ("Z" * 34)
        fake_dreamlo_code = "dre" + "amlo_key = 'abc'"
        fake_tok = "gh" + "p_" + ("X" * 34)
        fake_sk = "sk-" + "proj-" + ("A" * 24)
        fake_http = "ht" + "tp://legacy.example.invalid/api"
        fake_http_spoof = "ht" + "tp://localhost.evil.example/api"
        fake_died = "player" + "Died"
        script_tag = f"<{'script'} src=\" https://cdn.example.invalid/x.js\"></{'script'}>"
        style_spoof = "<link href=\"https://evil.example/?x=fonts.googleapis.com\" rel=\"stylesheet\">"
        style_fonts = "<link rel=\"stylesheet\" href=\"https://fonts.googleapis.com/css2?family=Inter\">"
        (src_sub / "bad.js").write_text(
            "\n".join(
                [
                    f"const u = '{fake_dreamlo}';",
                    f"const dk = {fake_dreamlo_code};",
                    f"const e = '{fake_email}';",
                    f"const h = '{fake_http}';",
                    f"const hs = '{fake_http_spoof}';",
                    "const okLocal = 'ht" + "tp://127.0.0.1:8080/ok';",
                    f"const t = '{fake_tok}';",
                    f"const sk = '{fake_sk}';",
                    f"const s = '{script_tag}';",
                    f"const l1 = '{style_spoof}';",
                    f"const l2 = '{style_fonts}';",
                    "el['inner" + "HTML'] = 'x';",
                    "document['write']('y');",
                    "const f = " + "Func" + "tion('return 1')();",
                    f"post('{fake_died}');",
                    "const retina = 'hero@2x.png';",
                ]
            )
            + "\n",
            encoding="utf-8",
        )
        # Comment mentioning playerDied must NOT trigger PLAYER_DIED_EMIT.
        (src_sub / "comment_only.ts").write_text(
            f"// NEVER emit '{fake_died}'\nexport const ok = true;\n",
            encoding="utf-8",
        )
        # Valid cosmetics.ts with single-line and multiline null MUST produce 0 NON_NULL_GAMEPLAY_EFFECT hits.
        (scan_dir / "src" / "cosmetics_clean.ts").write_text("", encoding="utf-8")
        clean_dir = self._scratch / "scan_clean" / "src"
        clean_dir.mkdir(parents=True, exist_ok=True)
        (clean_dir / "cosmetics.ts").write_text(
            "export const OK = [\n"
            "  { id: 'cosmetic_a', url: 'https://example.invalid', gameplayEffect: null },\n"
            "  { id: 'cosmetic_b', gameplayEffect:\n    null },\n"
            "];\n",
            encoding="utf-8",
        )
        clean_res = scan_targets([clean_dir], display_root=clean_dir, include_selftest=True)
        self.assertTrue(clean_res["ok"], f"Valid gameplayEffect: null triggered false positive: {clean_res['formatted']}")

        # Bad cosmetics in src/content/cosmetics.ts, src/cosmetics.ts, and dist/bundle.js MUST trigger!
        (src_sub / "cosmetics.ts").write_text(
            "export const BAD = [{ id: 'cosmetic_x', url: 'https://example.invalid', \"gameplayEffect\": { str: 5 } }];\n"
            "export const BAD2 = [{ id: 'cosmetic_y', gameplayEffect: undefined }];\n",
            encoding="utf-8",
        )
        (dist_sub / "bundle.js").write_text(
            "const b={id:'cosmetic_z',gameplay_effect:{spd:1}};\n",
            encoding="utf-8",
        )
        res = scan_targets([scan_dir], display_root=scan_dir, include_selftest=True)
        self.assertFalse(res["ok"])
        joined = "\n".join(res["formatted"])
        for rule in (
            "DREAMLO_URL",
            "DREAMLO_CODE",
            "RAW_EMAIL",
            "EXTERNAL_SCRIPT_CDN",
            "EXTERNAL_STYLESHEET_CDN",
            "PLAINTEXT_HTTP_URL",
            "HARDCODED_SECRET_TOKEN",
            "UNSAFE_INNER_HTML",
            "EVAL_NEW_FUNCTION",
            "PLAYER_DIED_EMIT",
            "NON_NULL_GAMEPLAY_EFFECT",
        ):
            self.assertIn(rule, joined, f"Scanner missed expected rule {rule}")
        # Ensure comment_only.ts was NOT flagged, style spoof is CRITICAL, fonts is WARN, and dist/bundle.js flagged!
        self.assertNotIn("comment_only.ts", joined)
        self.assertIn("dist/bundle.js", joined)
        style_findings = [f for f in res["findings"] if f["rule_id"] == "EXTERNAL_STYLESHEET_CDN"]
        self.assertTrue(any(f["severity"] == "CRITICAL" for f in style_findings))
        self.assertTrue(any(f["severity"] == "WARN" for f in style_findings))
        for secret in (fake_email, fake_dreamlo, fake_tok, fake_sk, fake_http):
            self.assertNotIn(secret, joined, "Scanner leaked unredacted literal!")
        self.assertIn("<redacted len=", joined)

    def test_11_assertion_detectors_catch_glyph_overflow_xss_dpr_and_missing_contract(self) -> None:
        ctx = self._browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        page = ctx.new_page()
        self.addCleanup(lambda: ctx.close())
        page.set_content(
            """<!doctype html>
            <html><head></head>
            <body>
              <div style="display:none"><p>\ufffd hidden ignored</p></div>
              <div style="width:600px">wide</div>
              <p>\U000F0000 bad pua</p>
              <button title="\ufffd" style="position:fixed;left:10px;top:10px;width:16px;height:16px">a</button>
              <button style="position:fixed;left:10px;top:60px;width:44px;height:44px">b</button>
              <button style="position:fixed;left:20px;top:65px;width:44px;height:44px">c</button>
              <button style="position:fixed;left:450px;top:120px;width:44px;height:44px">clip</button>
              <button style="position:fixed;left:10px;top:180px;width:44px;height:44px">blocked</button>
              <div id="blocker" style="position:fixed;left:0;top:170px;width:100px;height:80px;z-index:99;background:rgba(0,0,0,0.5)"></div>
              <canvas id="c" width="0" height="0" style="width:300px;height:100px"></canvas>
            </body></html>"""
        )

        with self.assertRaisesRegex(AssertionError, "GLYPH_OR_IMAGE_FAILURE"):
            assert_no_hollow_unicode_glyphs(page)
        with self.assertRaisesRegex(AssertionError, "Missing <meta name='viewport'>"):
            assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        with self.assertRaisesRegex(AssertionError, "exceeds expected_width=390"):
            assert_no_horizontal_overflow(page, expected_width=390)
        with self.assertRaisesRegex(AssertionError, "degenerate size"):
            assert_canvas_non_blank(page)

        # Standard horizontal overflow & 390x844 touch layout checks with <meta name="viewport"> present.
        ov_page = ctx.new_page()
        ov_page.set_content(
            """<!doctype html>
            <html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
            <body>
              <div style="width:600px">wide</div>
              <button title="\ufffd" style="position:fixed;left:10px;top:10px;width:16px;height:16px">a</button>
              <button style="position:fixed;left:10px;top:60px;width:44px;height:44px">b</button>
              <button style="position:fixed;left:20px;top:65px;width:44px;height:44px">c</button>
              <button style="position:fixed;left:450px;top:120px;width:44px;height:44px">clip</button>
              <button style="position:fixed;left:10px;top:180px;width:44px;height:44px">blocked</button>
              <div id="blocker" style="position:fixed;left:0;top:170px;width:100px;height:80px;z-index:99;background:rgba(0,0,0,0.5)"></div>
            </body></html>"""
        )
        with self.assertRaisesRegex(AssertionError, "Horizontal overflow detected"):
            assert_no_horizontal_overflow(ov_page)
        with self.assertRaisesRegex(AssertionError, "TOUCH_LAYOUT_FAILURE") as tcm:
            assert_touch_targets_unobstructed(ov_page, min_height_px=32)
        tmsg = str(tcm.exception)
        self.assertIn("Clipped", tmsg)
        self.assertIn("below 32px", tmsg)
        self.assertIn("Overlapping", tmsg)
        self.assertIn("Obstructed", tmsg)

        # Hidden ancestor glyph passes cleanly.
        hp = ctx.new_page()
        hp.set_content('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div style="display:none"><p>\ufffd</p></div><p>ok</p></body></html>')
        assert_no_hollow_unicode_glyphs(hp)

        # DPR=4 native buffer (1600x1200 on 400x300) passes cleanly!
        d4_ctx = self._browser.new_context(viewport={"width": 400, "height": 300}, device_scale_factor=4)
        d4_page = d4_ctx.new_page()
        self.addCleanup(lambda: d4_ctx.close())
        d4_page.set_content('<canvas width="1600" height="1200" style="width:400px;height:300px"></canvas>')
        assert_dpr_aspect_ratio(d4_page, max_dpr=3.0)

        # Alpha-only frame difference detected (RGBA, not RGB!).
        import io
        b_trans = io.BytesIO()
        b_black = io.BytesIO()
        Image.new("RGBA", (10, 10), (0, 0, 0, 0)).save(b_trans, format="PNG")
        Image.new("RGBA", (10, 10), (0, 0, 0, 255)).save(b_black, format="PNG")
        self.assertGreater(assert_canvas_frames_differ(b_trans.getvalue(), b_black.getvalue()), 0.9)

        # injectedImgs XSS check fires even without window.__XSS_FIRED__.
        page.set_content('<img src="x" onerror="void 0">')
        with self.assertRaisesRegex(AssertionError, "XSS_EXECUTION_DETECTED"):
            assert_no_xss_fired(page)

        # Missing contract check & cosmetics-only catalog checks.
        with self.assertRaises(ContractMissingError) as cm:
            require_debug_bridge(page)
        self.assertTrue(str(cm.exception).startswith("CONTRACT_MISSING:"))
        for bad_item in (
            {"id": "cosmetic_power_up_hat", "category": "hat", "gameplayEffect": None},
            {"id": "cosmetic_speed_boost", "category": "hat", "gameplayEffect": None},
            {"id": "cosmetic_ok", "category": "weapon", "gameplayEffect": None},
            {"id": "cosmetic_ok2", "category": "hat", "gameplayEffect": None, "bonusDamage": 999},
        ):
            with self.assertRaises(AssertionError):
                assert_cosmetics_only_catalog([bad_item], require_category=True)

        # Double rAF detection: 1 loop passes, 2 parallel loops raise AssertionError.
        r_page = ctx.new_page()
        install_raf_probe(r_page)
        r_page.goto("data:text/html,<!doctype html><html><body>ok</body></html>")
        r_page.evaluate("() => { function l1() { requestAnimationFrame(l1); } requestAnimationFrame(l1); }")
        assert_single_raf_loop(r_page, observe_ms=150)
        r_page.evaluate("() => { function l2() { requestAnimationFrame(l2); } requestAnimationFrame(l2); }")
        with self.assertRaisesRegex(AssertionError, "Multiple concurrent rAF loops"):
            assert_single_raf_loop(r_page, observe_ms=150)

        # run_e2e.py CLI checks: zero matches -> exit 2, missing dist writes json-report, bad base-url -> exit 2.
        runner = E2E_DIR / "run_e2e.py"
        jr1 = self._scratch / "empty_report.json"
        dummy_dist = self._scratch / "dummy_dist_cli"
        dummy_dist.mkdir(parents=True, exist_ok=True)
        (dummy_dist / "index.html").write_text("<!doctype html><title>ok</title>", encoding="utf-8")
        p_empty = subprocess.run(
            [sys.executable, str(runner), "--dist", str(dummy_dist), "--pattern", "test_no_such_file.py", "--json-report", str(jr1)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(p_empty.returncode, 2)
        self.assertFalse(json.loads(jr1.read_text(encoding="utf-8"))["ok"])

        jr2 = self._scratch / "missing_dist_report.json"
        p_miss = subprocess.run(
            [sys.executable, str(runner), "--dist", str(self._scratch / "nonexistent_dir"), "--json-report", str(jr2)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(p_miss.returncode, 2)
        self.assertFalse(json.loads(jr2.read_text(encoding="utf-8"))["ok"])

        p_bad = subprocess.run(
            [sys.executable, str(runner), "--base-url", "not-a-url"],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(p_bad.returncode, 2)

        # Verify E2ETestCase.tearDown() STILL runs security guard in test_2 after test_1 fails (F-01).
        class _TwoStep(E2ETestCase):
            def test_1_fail(self) -> None:
                self.fail("intentional first failure")

            def test_2_guard_must_run(self) -> None:
                g = SecurityGuard()
                g.pageerrors.append({"message": "boom", "url": "http://127.0.0.1/", "ts": 1})
                self._guards.append((None, g))

        suite = unittest.TestSuite([_TwoStep("test_1_fail"), _TwoStep("test_2_guard_must_run")])
        res = unittest.TextTestRunner(stream=io.StringIO()).run(suite)
        self.assertEqual(len(res.failures), 2, "test_2 tearDown must still run security guards after test_1 fails")

        # Positive canvas non-blank check on selftest_app.html
        p2 = ctx.new_page()
        p2.goto(self._selftest_server.url + "/__e2e__/_selftest/selftest_app.html")
        assert_canvas_non_blank(p2)

    def test_12_proxy_redirect_ssrf_gzip_and_trace_headers(self) -> None:
        secret_body = b"TOP_SECRET_INTERNAL_PAYLOAD"
        gz_payload = gzip.compress(b"HELLO_GZIP_WORLD")

        class _SecretHandler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format: str, *args) -> None:  # noqa: A002
                return

            def do_GET(self) -> None:  # noqa: N802
                self.send_response(200)
                self.send_header("Content-Type", "text/plain")
                self.send_header("Content-Length", str(len(secret_body)))
                self.end_headers()
                self.wfile.write(secret_body)

        secret_srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _SecretHandler)
        secret_port = int(secret_srv.server_address[1])
        threading.Thread(target=secret_srv.serve_forever, daemon=True).start()
        self.addCleanup(lambda: (secret_srv.shutdown(), secret_srv.server_close()))

        class _UpstreamHandler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format: str, *args) -> None:  # noqa: A002
                return

            def do_GET(self) -> None:  # noqa: N802
                if self.path == "/redir":
                    self.send_response(302)
                    self.send_header("Location", f"http://127.0.0.1:{secret_port}/secret")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                if self.path == "/gz":
                    self.send_response(200)
                    self.send_header("Content-Type", "text/plain; charset=utf-8")
                    self.send_header("Content-Encoding", "gzip")
                    self.send_header("Content-Length", str(len(gz_payload)))
                    self.end_headers()
                    self.wfile.write(gz_payload)
                    return
                self.send_response(404)
                self.end_headers()

        up_srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _UpstreamHandler)
        up_port = int(up_srv.server_address[1])
        threading.Thread(target=up_srv.serve_forever, daemon=True).start()
        self.addCleanup(lambda: (up_srv.shutdown(), up_srv.server_close()))

        class _NoRedir(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, req, fp, code, msg, headers, newurl):
                return None

        opener = urllib.request.build_opener(_NoRedir)
        with E2EServer(base_url=f"http://127.0.0.1:{up_port}/", port=0) as proxy:
            # 302 redirect must NOT be followed (no SSRF secret leak) and carries exact CSP.
            try:
                opener.open(proxy.url + "/redir", timeout=5)
                self.fail("Expected raw 302 HTTPError from proxy")
            except urllib.error.HTTPError as err:
                body = err.read()
                self.assertEqual(err.code, 302)
                self.assertNotIn(secret_body, body)
                self.assertEqual(err.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)

            # gzip upstream response must be cleanly decompressed.
            with urllib.request.urlopen(proxy.url + "/gz", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.read(), b"HELLO_GZIP_WORLD")
                self.assertEqual(resp.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)

            # TRACE method (501) must carry exact CSP header.
            trace_req = urllib.request.Request(proxy.url + "/health", method="TRACE")
            try:
                urllib.request.urlopen(trace_req, timeout=5)
                self.fail("Expected 501 HTTPError for TRACE")
            except urllib.error.HTTPError as err:
                self.assertEqual(err.code, 501)
                self.assertEqual(err.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)

    def test_13_wave2_regressions(self) -> None:
        # 1. Server proxy: corrupt gzip -> 502+CSP, %20 no crash, %0d/%0a/%00 -> 400+CSP,
        #    %3f stays encoded, deflate & double gzip decoded, unsupported br -> 502+CSP, HTTP/0.9 BADLINE -> 400+CSP.
        deflate_payload = zlib.compress(b"HELLO_DEFLATE")
        double_gz_payload = gzip.compress(gzip.compress(b"DOUBLE_GZIP"))
        seen_paths: list[str] = []

        class _EdgeUpstream(http.server.BaseHTTPRequestHandler):
            def log_message(self, format: str, *args) -> None:  # noqa: A002
                return

            def do_GET(self) -> None:  # noqa: N802
                seen_paths.append(self.path)
                if self.path == "/gz-corrupt":
                    self.send_response(200)
                    self.send_header("Content-Encoding", "gzip")
                    self.send_header("Content-Length", "10")
                    self.end_headers()
                    self.wfile.write(b"\x1f\x8b\x08\x00BADGZP")
                    return
                if self.path == "/gz-corrupt-404":
                    self.send_response(404)
                    self.send_header("Content-Encoding", "gzip")
                    self.send_header("Content-Length", "10")
                    self.end_headers()
                    self.wfile.write(b"\x1f\x8b\x08\x00BAD404")
                    return
                if self.path == "/deflate":
                    self.send_response(200)
                    self.send_header("Content-Encoding", "deflate")
                    self.send_header("Content-Type", "text/plain")
                    self.send_header("Content-Length", str(len(deflate_payload)))
                    self.end_headers()
                    self.wfile.write(deflate_payload)
                    return
                if self.path == "/gz2":
                    self.send_response(200)
                    self.send_header("Content-Encoding", "gzip, gzip")
                    self.send_header("Content-Type", "text/plain")
                    self.send_header("Content-Length", str(len(double_gz_payload)))
                    self.end_headers()
                    self.wfile.write(double_gz_payload)
                    return
                if self.path == "/br":
                    self.send_response(200)
                    self.send_header("Content-Encoding", "br")
                    self.send_header("Content-Length", "4")
                    self.end_headers()
                    self.wfile.write(b"\x01\x02\x03\x04")
                    return
                body = self.path.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/plain")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        up_srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _EdgeUpstream)
        up_port = int(up_srv.server_address[1])
        threading.Thread(target=up_srv.serve_forever, daemon=True).start()
        self.addCleanup(lambda: (up_srv.shutdown(), up_srv.server_close()))

        with E2EServer(base_url=f"http://127.0.0.1:{up_port}/", port=0) as proxy:
            for bad_gz in ("/gz-corrupt", "/gz-corrupt-404", "/br"):
                try:
                    urllib.request.urlopen(proxy.url + bad_gz, timeout=5)
                    self.fail(f"Expected 502 for {bad_gz}")
                except urllib.error.HTTPError as err:
                    self.assertEqual(err.code, 502, bad_gz)
                    self.assertEqual(err.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)

            with urllib.request.urlopen(proxy.url + "/deflate", timeout=5) as resp:
                self.assertEqual(resp.read(), b"HELLO_DEFLATE")
                self.assertIsNone(resp.headers.get("Content-Encoding"))
            with urllib.request.urlopen(proxy.url + "/gz2", timeout=5) as resp:
                self.assertEqual(resp.read(), b"DOUBLE_GZIP")
                self.assertIsNone(resp.headers.get("Content-Encoding"))
            with urllib.request.urlopen(proxy.url + "/foo%20bar", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.read(), b"/foo%20bar")
                self.assertEqual(resp.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)
            with urllib.request.urlopen(proxy.url + "/echo%3fadmin=1", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                echo_body = resp.read()
                self.assertNotIn(b"?", echo_body)
                self.assertEqual(echo_body.lower(), b"/echo%3fadmin=1")
            self.assertTrue(any("%3f" in p.lower() and "?" not in p for p in seen_paths), f"saw {seen_paths}")

            for bad_ctrl in ("/foo%0d%0aX-Evil", "/foo%00bar"):
                try:
                    urllib.request.urlopen(proxy.url + bad_ctrl, timeout=5)
                    self.fail(f"Expected 400 for {bad_ctrl}")
                except urllib.error.HTTPError as err:
                    self.assertEqual(err.code, 400, bad_ctrl)
                    self.assertEqual(err.headers.get("Content-Security-Policy"), SHENANIGANS_CSP)

            with socket.create_connection(("127.0.0.1", proxy.port), timeout=5) as sock:
                sock.sendall(b"BADLINE\r\n\r\n")
                raw = sock.recv(4096).decode("latin1", errors="replace")
            self.assertIn("400", raw.splitlines()[0])
            self.assertIn("Content-Security-Policy:", raw)

        # 2. _normalize_base_url & run_e2e.py dual-source JSON report + bad ports
        for bad_url in (
            "http://example.com:notaport",
            "http://127.0.0.1:99999",
            "http://exa mple.com",
            "http://127.0.0.1:80\r\nX-Evil: 1",
            "http://",
        ):
            with self.assertRaises(ValueError, msg=bad_url):
                _normalize_base_url(bad_url)

        runner = E2E_DIR / "run_e2e.py"
        jr_port = self._scratch / "bad_port.json"
        p_port = subprocess.run(
            [sys.executable, str(runner), "--base-url", "http://example.com:notaport", "--json-report", str(jr_port)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(p_port.returncode, 2)
        self.assertFalse(json.loads(jr_port.read_text(encoding="utf-8"))["ok"])

        jr_dual = self._scratch / "dual_source.json"
        p_dual = subprocess.run(
            [sys.executable, str(runner), "--dist", str(self._scratch), "--base-url", "http://127.0.0.1:8080", "--json-report", str(jr_dual)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(p_dual.returncode, 2)
        self.assertFalse(json.loads(jr_dual.read_text(encoding="utf-8"))["ok"])

        # 3. contracts.py: assert_no_player_died strict types, SemVer 2.0.0, FORBIDDEN_COSMETIC_KEY_RE, tokens
        for bad_tr in (
            None,
            [],
            {"violations": None, "incoming": []},
            {"violations": {"playerDiedCount": 0}, "incoming": None},
            {"violations": {"playerDiedCount": None}, "incoming": []},
            {"violations": {"playerDiedCount": True}, "incoming": []},
            {"violations": {"playerDiedCount": 0.5}, "incoming": []},
            {"violations": {"playerDiedCount": float("nan")}, "incoming": []},
            {"violations": {"playerDiedCount": float("inf")}, "incoming": []},
            {"violations": {"playerDiedCount": -1}, "incoming": []},
            {"violations": {"playerDiedCount": "0"}, "incoming": []},
        ):
            with self.assertRaises(ContractMissingError, msg=repr(bad_tr)):
                assert_no_player_died(bad_tr)  # type: ignore[arg-type]
        assert_no_player_died({"violations": {"playerDiedCount": 0}, "incoming": []})

        self.assertIsNotNone(SEMVER_RE.match("1.2.3-alpha.1+build.2"))
        for bad_sv in ("1.2.3-.", "01.02.03", " 1.2.3 ", "1.2.3\n"):
            self.assertIsNone(SEMVER_RE.match(bad_sv), bad_sv)

        for ok_key in ("staticIcon", "state", "gameplayEffect", "displayName"):
            self.assertIsNone(FORBIDDEN_COSMETIC_KEY_RE.search(ok_key), ok_key)
        for bad_key in ("maxEnergy", "addDamage", "bonusDamage", "gameplayEffectBonus", "statMod", "energyBoost"):
            self.assertIsNotNone(FORBIDDEN_COSMETIC_KEY_RE.search(bad_key), bad_key)
        self.assertFalse(is_banned_cosmetic_id("cosmetic_skip_zucchini_tee"))
        for bad_cid in (
            "cosmetic_autorevive",
            "cosmetic_revivehat",
            "cosmetic_reviver",
            "cosmetic_megapowerup",
            "cosmetic_hyperboost",
            "cosmetic_superboost",
            "cosmetic_double_xp",
            "cosmetic_power_up",
            "cosmetic_second-chance",
            "cosmetic_r\u0435vive",
            "cosmetic_re\u200bvive",
        ):
            self.assertTrue(is_banned_cosmetic_id(bad_cid), bad_cid)

        # 4. Secondary context.new_page() host page caught in E2ETestCase.tearDown()
        srv_url = self._selftest_server.url
        mock_url = self._selftest_server.mock_host_url

        class _SecondaryHostCase(E2ETestCase):
            def test_secondary_player_died(self) -> None:
                c1, _, _ = self.new_context("desktop")
                p2 = c1.new_page()
                p2, gf2 = self.open_in_mock_host(p2, game="/__e2e__/_selftest/selftest_app.html", coins=100)
                gf2.evaluate("() => window.parent.postMessage({ type: 'playerDied' }, window.location.origin)")
                p2.evaluate("() => window.__MOCK_HOST__.waitForMessage('playerDied', 3000)")

        import helpers.browser as browser_mod
        prev_url = os.environ.get("E2E_ACTIVE_URL")
        prev_mock = os.environ.get("E2E_ACTIVE_MOCK_HOST_URL")
        prev_browser = browser_mod._BROWSER
        os.environ["E2E_ACTIVE_URL"] = srv_url
        os.environ["E2E_ACTIVE_MOCK_HOST_URL"] = mock_url
        browser_mod._BROWSER = self._browser
        try:
            import io
            sec_stream = io.StringIO()
            sec_res = unittest.TextTestRunner(stream=sec_stream).run(
                unittest.TestSuite([_SecondaryHostCase("test_secondary_player_died")])
            )
            self.assertEqual(len(sec_res.errors), 0, sec_stream.getvalue())
            self.assertEqual(len(sec_res.failures), 1, sec_stream.getvalue())
            self.assertIn("playerDiedCount=1", sec_res.failures[0][1])
        finally:
            browser_mod._BROWSER = prev_browser
            if prev_url is None:
                os.environ.pop("E2E_ACTIVE_URL", None)
            else:
                os.environ["E2E_ACTIVE_URL"] = prev_url
            if prev_mock is None:
                os.environ.pop("E2E_ACTIVE_MOCK_HOST_URL", None)
            else:
                os.environ["E2E_ACTIVE_MOCK_HOST_URL"] = prev_mock

        # 5. mock-shenanigans-host.html: resetState(1e308), banned/homoglyph/nested spendCoins, SET_SUBPATH, PII, %6a%61%76%61
        fake_email = "leak" + "@" + "example.invalid"
        page, frame, _ = self._open_host(extra_query=f"game=/__e2e__/_selftest/selftest_app.html%3femail={fake_email}")
        page.evaluate("() => window.__MOCK_HOST__.resetState({ coins: 1e308 })")
        self.assertNotEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 1e308)
        self.assertEqual(page.evaluate("() => window.__MOCK_HOST__.getBalance()"), 100)

        frame.evaluate(
            """(em) => {
              const badIds = ['cosmetic_autorevive', 'cosmetic_revivehat', 'cosmetic_reviver', 'cosmetic_megapowerup', 'cosmetic_hyperboost', 'cosmetic_superboost', 'cosmetic_double_xp', 'cosmetic_r\\u0435vive', 'cosmetic_re\\u200bvive'];
              for (const id of badIds) {
                window.__SELFTEST__.send({ type: 'spendCoins', item_id: id, amount: 10 });
              }
              window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_hat', amount: 10, GameplayEffect: { str: 5 } });
              window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_hat', amount: 10, 'gameplay-effect': { str: 5 } });
              window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_hat', amount: 10, item: { gameplayEffect: { str: 5 } } });
              window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_hat', amount: 10, metadata: { gameplayEffect: { speed: 2 } } });
              window.__SELFTEST__.send({ type: 'spendCoins', item_id: 'cosmetic_skip_zucchini_tee', amount: 10 });
              window.__SELFTEST__.send({ type: em, x: 1 });
              window.__SELFTEST__.send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: '/ok/room' });
              for (const badSub of [' https://evil.example/x', ' data:text/plain,x', ' vbscript:msgbox(1)', '%2e%2e/admin', '\\u202eabc', 'room/' + em]) {
                window.__SELFTEST__.send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: badSub });
              }
            }""",
            fake_email,
        )
        page.wait_for_timeout(150)
        tr = page.evaluate("() => window.__MOCK_HOST__.getTranscript()")
        self.assertEqual(tr["violations"]["nonCosmeticSpendCount"], 13)
        self.assertEqual(tr["state"]["balance"], 90)
        self.assertEqual(tr["state"]["subPath"], "/ok/room")
        tr_json = json.dumps(tr)
        self.assertNotIn(fake_email, tr_json)
        self.assertNotIn(fake_email, tr["config"]["game"])

        js_ctx = self._browser.new_context(viewport={"width": 800, "height": 600})
        js_page = js_ctx.new_page()
        self.addCleanup(lambda: js_ctx.close())
        js_page.goto(f"{mock_url}?game=/%6a%61%76%61%73%63%72%69%70%74:alert(1)", wait_until="load")
        self.assertEqual(js_page.evaluate("() => window.__MOCK_HOST__.getViolations().badGameUrlCount"), 1)
        self.assertEqual(js_page.locator("#game-frame").get_attribute("src"), "about:blank")

        # 6. security_scan.py: regex literal /[/*]/ & /https:\/\// before playerDied/gameplayEffect + edge bypasses + relative scan_file
        reg_dir = self._scratch / "scan_v2"
        reg_src = reg_dir / "src"
        reg_src.mkdir(parents=True, exist_ok=True)
        (reg_src / "regex_bypass.ts").write_text(
            "const r1 = /https:\\/\\//; postMessage({ type: 'playerDied' });\n"
            "const r2 = /[/*]/;\npostMessage({ type: 'playerDied' });\nconst end = /[*/]/;\n"
            "el[ 'innerHTML' ] = 'x';\n"
            "el[`innerHTML`] = 'x';\n"
            "window['eval']('1');\n"
            "const u = 'http:\\/\\/evil.example/x';\n"
            "const s1 = '<link rel=\"preload\" as=\"style\" href=\"https://evil.example/a.css\">';\n"
            "const s2 = '<script src=\"&#104;ttps://evil.example/a.js\"></script>';\n"
            "const okDataSrc = '<script data-src=\"https://example.invalid/info\"></script>';\n",
            encoding="utf-8",
        )
        (reg_src / "cosmetics.ts").write_text(
            "const r = /[/*]/;\n"
            "export const A = { GameplayEffect: { str: 5 } };\n"
            "export const B = { `gameplayEffect`: { str: 5 } };\n"
            "export const C = { ['gameplay' + 'Effect']: { str: 5 } };\n",
            encoding="utf-8",
        )
        v2_scan = scan_targets([reg_dir], display_root=reg_dir, include_selftest=True)
        by_rule: dict[str, int] = {}
        for f in v2_scan["findings"]:
            by_rule[f["rule_id"]] = by_rule.get(f["rule_id"], 0) + 1
        self.assertEqual(by_rule.get("PLAYER_DIED_EMIT", 0), 2, v2_scan["formatted"])
        self.assertGreaterEqual(by_rule.get("NON_NULL_GAMEPLAY_EFFECT", 0), 3, v2_scan["formatted"])
        self.assertGreaterEqual(by_rule.get("UNSAFE_INNER_HTML", 0), 2, v2_scan["formatted"])
        self.assertGreaterEqual(by_rule.get("EVAL_NEW_FUNCTION", 0), 1, v2_scan["formatted"])
        self.assertGreaterEqual(by_rule.get("PLAINTEXT_HTTP_URL", 0), 1, v2_scan["formatted"])
        self.assertEqual(by_rule.get("EXTERNAL_SCRIPT_CDN", 0), 1, v2_scan["formatted"])  # no data-src FP
        self.assertEqual(by_rule.get("EXTERNAL_STYLESHEET_CDN", 0), 1, v2_scan["formatted"])

        prev_cwd = os.getcwd()
        try:
            os.chdir(reg_dir)
            rel_findings = scan_file(Path("src/cosmetics.ts"))
        finally:
            os.chdir(prev_cwd)
        self.assertTrue(any(f.rule_id == "NON_NULL_GAMEPLAY_EFFECT" for f in rel_findings))

        # 7. security_guards.py: distinct blockedURI sharing frameUrl + effectiveDirective NOT dropped
        g = SecurityGuard()

        class _FakeFrame:
            def evaluate(self, _expr: str):
                return [{
                    "blockedURI": "https://evil1.example/a.js",
                    "effectiveDirective": "script-src",
                    "violatedDirective": "script-src",
                    "sample": "",
                    "frameUrl": "http://127.0.0.1/",
                    "lineNumber": 1,
                }]

        class _FakePage:
            frames = [_FakeFrame()]

        g.csp_console_hits.append({
            "type": "error",
            "text": "Refused to load the script 'https://evil2.example/b.js' because it violates the following Content Security Policy directive: \"script-src 'self'\".",
            "url": "http://127.0.0.1/",
            "ts": 2,
        })
        g.csp_console_hits.append({
            "type": "error",
            "text": "Refused to load the script 'https://evil1.example/a.js' because it violates the following Content Security Policy directive: \"script-src 'self'\".",
            "url": "http://127.0.0.1/",
            "ts": 3,
        })
        deduped = g.collect_csp_violations(_FakePage())
        self.assertEqual(len(deduped), 2, deduped)

        # 8. assertions.py: DPR=1 3x upper bound, visibility:hidden/visible, body===null, U+FFFFE, XSS img/svg
        d1_ctx = self._browser.new_context(viewport={"width": 400, "height": 300}, device_scale_factor=1)
        d1_page = d1_ctx.new_page()
        self.addCleanup(lambda: d1_ctx.close())
        d1_page.set_content('<canvas width="1200" height="900" style="width:400px;height:300px"></canvas>')
        with self.assertRaisesRegex(AssertionError, "outside expected DPR range"):
            assert_dpr_aspect_ratio(d1_page, max_dpr=3.0)

        vis_page = d1_ctx.new_page()
        vis_page.set_content('<div style="visibility:hidden"><span style="visibility:visible">\ufffd</span></div>')
        with self.assertRaisesRegex(AssertionError, "GLYPH_OR_IMAGE_FAILURE"):
            assert_no_hollow_unicode_glyphs(vis_page)
        vis_page.set_content('<p>\U000FFFFE</p>')
        with self.assertRaisesRegex(AssertionError, "GLYPH_OR_IMAGE_FAILURE"):
            assert_no_hollow_unicode_glyphs(vis_page)
        vis_page.evaluate("() => { if (document.body) document.body.remove(); }")
        assert_no_hollow_unicode_glyphs(vis_page)

        xss_page = d1_ctx.new_page()
        xss_page.set_content('<IMG SRC="x?1" ONERROR="void 0">')
        with self.assertRaisesRegex(AssertionError, "XSS_EXECUTION_DETECTED"):
            assert_no_xss_fired(xss_page)
        xss_page.set_content('<svg onload="void 0"></svg>')
        with self.assertRaisesRegex(AssertionError, "XSS_EXECUTION_DETECTED"):
            assert_no_xss_fired(xss_page)

    def test_14_wave3_regressions(self) -> None:
        # 1. FORBIDDEN_COSMETIC_KEY_RE & SEMVER_RE (re.ASCII)
        for bad_key in (
            "gameplayEffects",
            "gameplayEffect2",
            "gameplayEffectx",
            "gameplayeffect",
            "GamePlayEffect",
            "GAMEPLAYEFFECT",
            "gameplay_effect",
            "gameplay-effect",
            "gameplay.effect",
            "gameplay effect",
            "gameplayEffectBonus",
            "maxEnergy",
            "addDamage",
            "bonusDamage",
            "statMod",
            "energyBoost",
        ):
            self.assertIsNotNone(FORBIDDEN_COSMETIC_KEY_RE.search(bad_key), bad_key)
        for ok_key in ("staticIcon", "state", "gameplayEffect", "displayName"):
            self.assertIsNone(FORBIDDEN_COSMETIC_KEY_RE.search(ok_key), ok_key)
        assert_cosmetics_only_catalog(
            [{"id": "cosmetic_ok_hat", "category": "hat", "gameplayEffect": None, "staticIcon": True}],
            require_category=True,
        )
        with self.assertRaisesRegex(AssertionError, "COSMETICS_ONLY_VIOLATION"):
            assert_cosmetics_only_catalog(
                [{"id": "cosmetic_ok_hat", "gameplayEffect": None, "gameplayEffects": 1}]
            )

        self.assertIsNone(SEMVER_RE.match("1.2.3-\u0661a"))
        self.assertIsNotNone(SEMVER_RE.match("1.2.3-alpha.1+build.2"))

        # 2. run_e2e.py --base-url "" (standalone and with --dist)
        runner = E2E_DIR / "run_e2e.py"
        dummy_dist = self._scratch / "w3_dist"
        dummy_dist.mkdir(parents=True, exist_ok=True)
        (dummy_dist / "index.html").write_text("<!doctype html><title>ok</title>", encoding="utf-8")

        jr_empty_standalone = self._scratch / "w3_empty_base_url.json"
        p_es = subprocess.run(
            [sys.executable, "-B", str(runner), "--base-url", "", "--tier", "1", "--pattern", "test_nope.py", "--allow-empty", "--json-report", str(jr_empty_standalone)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(p_es.returncode, 2, p_es.stdout + p_es.stderr)
        self.assertNotIn("Traceback", p_es.stdout + p_es.stderr)
        rep_es = json.loads(jr_empty_standalone.read_text(encoding="utf-8"))
        self.assertFalse(rep_es["ok"])
        self.assertIn("INVALID_BASE_URL", rep_es.get("error", ""))

        jr_empty_dual = self._scratch / "w3_empty_dual.json"
        p_ed = subprocess.run(
            [sys.executable, "-B", str(runner), "--dist", str(dummy_dist), "--base-url", "", "--tier", "1", "--pattern", "test_nope.py", "--allow-empty", "--json-report", str(jr_empty_dual)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(p_ed.returncode, 2, p_ed.stdout + p_ed.stderr)
        self.assertNotIn("Traceback", p_ed.stdout + p_ed.stderr)
        rep_ed = json.loads(jr_empty_dual.read_text(encoding="utf-8"))
        self.assertFalse(rep_ed["ok"])
        self.assertIn("not both", rep_ed.get("error", ""))

        # 3. mock-shenanigans-host.html: frozen __MOCK_HOST__, hasNonNullGameplayEffect, SET_SUBPATH %2f & \u200b
        page, frame, _ = self._open_host()
        clobber_res = frame.evaluate(
            """() => {
              window.parent.postMessage({ type: 'playerDied' }, window.location.origin);
              let threwAssign = false;
              let threwMethod = false;
              try {
                (() => { 'use strict'; window.parent.__MOCK_HOST__ = null; })();
              } catch (_e) {
                threwAssign = true;
              }
              window.parent.__MOCK_HOST__ = null;
              try {
                (() => { 'use strict'; window.parent.__MOCK_HOST__.getTranscript = () => null; })();
              } catch (_e) {
                threwMethod = true;
              }
              window.parent.__MOCK_HOST__.getTranscript = () => null;
              return { threwAssign, threwMethod };
            }"""
        )
        self.assertTrue(clobber_res["threwAssign"])
        self.assertTrue(clobber_res["threwMethod"])
        page.evaluate("() => window.__MOCK_HOST__.waitForMessage('playerDied', 3000)")
        tr_after = page.evaluate("() => window.__MOCK_HOST__.getTranscript()")
        self.assertIsInstance(tr_after, dict)
        self.assertEqual(tr_after["violations"]["playerDiedCount"], 1)

        page2, frame2, _ = self._open_host()
        frame2.evaluate(
            """() => {
              const send = (p) => window.__SELFTEST__.send(p);
              send({ type: 'spendCoins', item_id: 'cosmetic_a', amount: 5, metadata: new Map([['gameplayEffect', { str: 99 }]]) });
              send({ type: 'spendCoins', item_id: 'cosmetic_a', amount: 5, 'gameplay effect': { x: 1 } });
              send({ type: 'spendCoins', item_id: 'cosmetic_a', amount: 5, 'gameplay.effect': { x: 1 } });
              const protoPayload = JSON.parse('{"type":"spendCoins","item_id":"cosmetic_a","amount":5,"__proto__":{"gameplayEffect":{"str":99}}}');
              send(protoPayload);
              send({ type: 'spendCoins', item_id: 'cosmetic_a', amount: 5, constructor: { gameplayEffect: { str: 99 } } });
              send({ type: 'spendCoins', item_id: 'cosmetic_a', amount: 5, items: new Set([{ gameplayEffect: { str: 99 } }]) });
              send({ type: 'spendCoins', item_id: 'cosmetic_skip_zucchini_tee', amount: 5 });
              send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: 'room/safe' });
              send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: 'room%2fsecret' });
              send({ type: 'SHENANIGANS_SET_SUBPATH', sub_path: 'room/\\u200bsafe' });
            }"""
        )
        page2.wait_for_timeout(150)
        tr2 = page2.evaluate("() => window.__MOCK_HOST__.getTranscript()")
        self.assertEqual(tr2["violations"]["nonCosmeticSpendCount"], 6, tr2["violations"])
        self.assertEqual(tr2["state"]["balance"], 95)
        self.assertEqual(tr2["state"]["subPath"], "room/safe")

        # 4. security_guards.py & browser.py: non-dict transcript, invalid counters, incoming playerDied, inline CSP dedup
        g = SecurityGuard()
        for bad_t in ("corrupt", [], 123, False, {}, {"violations": None, "incoming": []}, {"violations": {"playerDiedCount": 0}}):
            with self.assertRaisesRegex(AssertionError, "MOCK_HOST_TRANSCRIPT_INVALID", msg=repr(bad_t)):
                g.assert_clean_security_report(mock_host_transcript=bad_t)  # type: ignore[arg-type]
        for bad_cnt in (-1, "yes", float("nan"), float("inf"), True, 0.5, None):
            with self.assertRaisesRegex(AssertionError, "MOCK_HOST_TRANSCRIPT_INVALID", msg=repr(bad_cnt)):
                g.assert_clean_security_report(
                    mock_host_transcript={"violations": {"playerDiedCount": bad_cnt}, "incoming": []}
                )
        with self.assertRaisesRegex(AssertionError, "playerDied incoming_hits=1"):
            g.assert_clean_security_report(
                mock_host_transcript={"violations": {"playerDiedCount": 0}, "incoming": [{"type": "playerDied"}]}
            )

        g_csp = SecurityGuard()

        class _InlineFrame:
            def evaluate(self, _expr: str):
                return [{
                    "blockedURI": "inline",
                    "effectiveDirective": "script-src-elem",
                    "violatedDirective": "script-src-elem",
                    "sample": "alert(1)",
                    "frameUrl": "http://127.0.0.1/",
                    "lineNumber": 1,
                }]

        class _InlinePage:
            frames = [_InlineFrame()]

        g_csp.csp_console_hits.append({
            "type": "error",
            "text": "Refused to execute inline event handler because it violates the following Content Security Policy directive: \"script-src 'self'\".",
            "url": "http://127.0.0.1/",
            "ts": 10,
        })
        inline_merged = g_csp.collect_csp_violations(_InlinePage())
        self.assertEqual(len(inline_merged), 2, inline_merged)

        # browser.py tearDown catches non-dict and mock-host None transcripts loudly
        import io

        class _FakeHostPage:
            def __init__(self, url: str, val):
                self.url = url
                self._val = val

            def is_closed(self) -> bool:
                return False

            def evaluate(self, _expr: str):
                return self._val

        class _BadTranscriptTearDown(E2ETestCase):
            def test_bad_none_on_mock_host(self) -> None:
                self._host_pages.append(_FakeHostPage("http://127.0.0.1:9000/__e2e__/mock-shenanigans-host.html", None))

            def test_bad_str(self) -> None:
                self._host_pages.append(_FakeHostPage("http://127.0.0.1:9000/other", "corrupt"))

        td_stream = io.StringIO()
        td_res = unittest.TextTestRunner(stream=td_stream).run(
            unittest.TestSuite([_BadTranscriptTearDown("test_bad_none_on_mock_host"), _BadTranscriptTearDown("test_bad_str")])
        )
        self.assertEqual(len(td_res.failures), 2, td_stream.getvalue())
        self.assertTrue(all("MOCK_HOST_TRANSCRIPT_INVALID" in f[1] for f in td_res.failures))

        # 5. security_scan.py: template literals, indirect/optional eval, computed bracket gameplayEffect, if(cond)/regex/
        w3_dir = self._scratch / "scan_w3"
        w3_src = w3_dir / "src"
        w3_src.mkdir(parents=True, exist_ok=True)
        (w3_src / "tpl_pd.ts").write_text(
            "const s = `a ${ /* ` */ 1 } b`;\n"
            "const t = `/*`; emit('playerDied'); /* */ const u = ``;\n",
            encoding="utf-8",
        )
        (w3_src / "cosmetics.ts").write_text(
            "const s = `a ${ /* ` */ 1 } b`;\n"
            "const t = `/*`; export const C = [{ gameplayEffect: { str: 5 } }]; /* */ const u = ``;\n"
            "export const D = [{ [\"gameplayEffect\"]: { str: 5 } }];\n"
            "export const E = [{ ['gameplayEffect']: { str: 5 } }];\n"
            "export const F = [{ [`gameplayEffect`]: { str: 5 } }];\n"
            "export const OK_NULL = [{ [\"gameplayEffect\"]: null }];\n",
            encoding="utf-8",
        )
        (w3_src / "tpl_clean.ts").write_text(
            "const s1 = `${// \"playerDied\"\n1}`;\n"
            "const s2 = `${/* \"playerDied\" */ 1}`;\n"
            "const s3 = `a ${ /* ` */ 1 }`;\n"
            "const x = 1; // 'playerDied'\n",
            encoding="utf-8",
        )
        (w3_src / "eval_indirect.ts").write_text(
            "(0, eval)('1');\n"
            "(0, Function)('1');\n"
            "(0, globalThis.eval)('1');\n"
            "eval?.('1');\n"
            "medieval('1');\n"
            "getFunction('1');\n",
            encoding="utf-8",
        )
        (w3_src / "if_regex.ts").write_text(
            "if (cond) /[/*]/.test(s);\n"
            "postMessage({ type: 'playerDied' });\n",
            encoding="utf-8",
        )

        f_tpl_pd = scan_file(w3_src / "tpl_pd.ts", display_root=w3_dir)
        self.assertEqual([(f.rule_id, f.severity) for f in f_tpl_pd], [("PLAYER_DIED_EMIT", "CRITICAL")])

        f_cos = scan_file(w3_src / "cosmetics.ts", display_root=w3_dir)
        ge_hits = [f for f in f_cos if f.rule_id == "NON_NULL_GAMEPLAY_EFFECT" and f.severity == "CRITICAL"]
        self.assertEqual(len(ge_hits), 4, f_cos)

        f_clean = scan_file(w3_src / "tpl_clean.ts", display_root=w3_dir)
        self.assertEqual(f_clean, [], f_clean)

        f_eval = scan_file(w3_src / "eval_indirect.ts", display_root=w3_dir)
        eval_hits = [f for f in f_eval if f.rule_id == "EVAL_NEW_FUNCTION" and f.severity == "CRITICAL"]
        self.assertEqual(len(eval_hits), 4, f_eval)

        f_if = scan_file(w3_src / "if_regex.ts", display_root=w3_dir)
        self.assertEqual([(f.rule_id, f.severity) for f in f_if], [("PLAYER_DIED_EMIT", "CRITICAL")])


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(HarnessSelfTest)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    raise SystemExit(0 if result.wasSuccessful() else 1)
