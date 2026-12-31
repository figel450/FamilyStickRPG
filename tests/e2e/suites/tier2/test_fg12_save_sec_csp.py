"""Tier 2 FG-12 Boundaries: Corrupt/Tampered/Oversized Save, XSS, CSP, Offline, Bundle Scans (T2-SEC-01..08)."""

from __future__ import annotations

import json
import re
from pathlib import Path

from helpers.actions import debug_warp, locate_first, open_drawer, start_sibling
from helpers.assertions import assert_no_xss_fired
from helpers.browser import E2ETestCase
from helpers.contracts import ContractMissingError, get_snapshot
from security_scan import scan_targets


class TestTier2FG12SaveSecCSPBoundaries(E2ETestCase):
    def _upload_json_payload(self, page, payload_bytes: bytes, filename: str) -> None:
        open_drawer(page, "saves")
        imp = locate_first(
            page,
            [("testid:save-import-input", lambda t: t.get_by_test_id("save-import-input")),
             ("css:input[type=file]", lambda t: t.locator("input[type='file']"))],
            "Save import file input",
            must_be_visible=False,
        )
        imp.set_input_files({"name": filename, "mimeType": "application/json", "buffer": payload_bytes})
        page.wait_for_timeout(150)

    def test_T2_SEC_01_corrupt_json_save_import_recovery(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=311")
        s0 = start_sibling(page, "asher")["state"]
        for bad in (b"{broken json", b"", b"null", b"[]", b"{}"):
            self._upload_json_payload(page, bad, "bad.json")
            fb = page.locator('[role="alert"], [data-testid="save-error"], [data-testid="dialog-overlay"], .toast').all_inner_texts()
            self.assertRegex(" ".join(fb), re.compile(r"invalid|corrupt|error|fail|unsupported|rejected|malformed", re.I), f"Missing error feedback for {bad!r}")
            page.keyboard.press("Escape")
        s1 = get_snapshot(page)["state"]
        self.assertEqual(s1["seed"], s0["seed"], "Corrupt import must never wipe active valid save")

    def test_T2_SEC_02_future_schema_and_tampered_stats_rejected(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=312")
        s0 = start_sibling(page, "asher")["state"]
        tampered = {
            "version": 999,
            "state": {
                **s0,
                "dollars": -999,
                "level": -5,
                "energy": 999999,
                "ownedCosmetics": ["non_cosmetic_godmode"],
            },
        }
        self._upload_json_payload(page, json.dumps(tampered).encode("utf-8"), "tampered.json")
        fb = page.locator('[role="alert"], [data-testid="save-error"], [data-testid="dialog-overlay"], .toast').all_inner_texts()
        self.assertRegex(" ".join(fb), re.compile(r"invalid|version|unsupported|reject|error|fail", re.I))
        s1 = get_snapshot(page)["state"]
        self.assertGreaterEqual(float(s1["dollars"]), 0.0)
        self.assertGreaterEqual(int(s1["level"]), 1)
        self.assertLessEqual(float(s1["energy"]), float(s1["maxEnergy"]))
        self.assertNotIn("non_cosmetic_godmode", s1["ownedCosmetics"])

    def test_T2_SEC_03_oversized_json_import_handled_safely(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=313")
        s0 = start_sibling(page, "asher")["state"]
        huge = b'{"junk":"' + (b"A" * (1100 * 1024)) + b'"}'
        self._upload_json_payload(page, huge, "huge.json")
        fb = page.locator('[role="alert"], [data-testid="save-error"], [data-testid="dialog-overlay"], .toast').all_inner_texts()
        self.assertRegex(" ".join(fb), re.compile(r"large|size|limit|reject|invalid|error|fail", re.I))
        self.assertEqual(get_snapshot(page)["state"]["seed"], s0["seed"])

    def test_T2_SEC_04_xss_probe_save_initials_and_host_display_name(self) -> None:
        xss_img = "<img src=x onerror=\"window.__XSS_FIRED__=1\">"
        xss_svg = "<svg onload=\"window.__XSS_FIRED__=1\">"

        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=314&debug=1")
        s0 = start_sibling(page, "asher")["state"]
        bad_save = {"version": s0["version"], "state": {**s0, "playerName": xss_img}}
        self._upload_json_payload(page, json.dumps(bad_save).encode("utf-8"), "xss.json")
        assert_no_xss_fired(page)

        debug_warp(page, "home", "wrapped_finale")
        initials = locate_first(
            page,
            [("testid:wrapped-initials", lambda t: t.get_by_test_id("wrapped-initials")),
             ("css:input", lambda t: t.locator("input[type='text']"))],
            "Wrapped initials input",
        )
        initials.fill(xss_svg)
        page.wait_for_timeout(120)
        assert_no_xss_fired(page)

        # Also probe Shenanigans host SESSION_INFO / SHENANIGANS_USER_CONTEXT displayName XSS.
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, seed=314)
        start_sibling(game_frame, "asher")
        host_page.evaluate(
            """(payload) => {
              const tok = window.__MOCK_HOST__.getCurrentToken();
              window.__MOCK_HOST__.sendRawToGame({
                type: 'SESSION_INFO',
                sessionToken: tok,
                user: { id: 9001, username: 'test_sibling', displayName: payload, coins: 100 },
              });
              window.__MOCK_HOST__.sendRawToGame({
                type: 'SHENANIGANS_USER_CONTEXT',
                id: 9001,
                username: 'test_sibling',
                displayName: payload,
                coins: 100,
              });
            }""",
            xss_img,
        )
        host_page.wait_for_timeout(150)
        assert_no_xss_fired(game_frame)
        assert_no_xss_fired(host_page)

    def test_T2_SEC_05_exact_shenanigans_csp_header_compliance(self) -> None:
        _, page, guard = self.new_context("desktop")
        self.open_app(page, "?seed=315&debug=1")
        start_sibling(page, "asher")
        for drawer in ("quests", "skills", "map", "wardrobe"):
            open_drawer(page, drawer)
            page.keyboard.press("Escape")
        debug_warp(page, "home", "wrapped_finale")
        self.assertEqual(guard.collect_csp_violations(page), [])

    def test_T2_SEC_06_zero_external_network_requests_offline_hermetic(self) -> None:
        _, page, guard = self.new_context("desktop")
        self.open_app(page, "?seed=316")
        start_sibling(page, "elliot")
        for drawer in ("map", "wardrobe", "achievements"):
            open_drawer(page, drawer)
            page.keyboard.press("Escape")
        self.assertEqual(guard.external_requests, [])
        self.assertEqual(guard.external_ws_requests, [])

    def test_T2_SEC_07_static_scan_dist_and_src_zero_secrets_dreamlo_emails(self) -> None:
        if not (self.dist_dir / "index.html").is_file():
            raise ContractMissingError(f"Built dist/index.html missing at {self.dist_dir / 'index.html'}")
        targets = [self.dist_dir]
        src_dir = self.repo_root / "src"
        if src_dir.is_dir():
            targets.append(src_dir)
        res = scan_targets(targets, display_root=self.repo_root)
        self.assertTrue(
            res["ok"],
            "Static security scan found CRITICAL/HIGH issues:\n" + "\n".join(res["formatted"]),
        )

    def test_T2_SEC_08_shenanigans_integration_manifest_hygiene(self) -> None:
        integ = self.repo_root / "shenanigans-integration"
        if not integ.is_dir():
            raise ContractMissingError(f"shenanigans-integration/ missing at {integ}")

        for required in (
            "README.md",
            "arcade-catalog-entry.json",
            "family-stick-rpg-preview.svg",
            "broadcast-update.json",
            "force-notify-elliot.json",
            "mcp-dm-elliot.json",
            "email-announcement.md",
        ):
            p = integ / required
            if not p.is_file():
                raise ContractMissingError(f"Missing integration artifact: {p}")

        catalog = json.loads((integ / "arcade-catalog-entry.json").read_text(encoding="utf-8"))
        self.assertNotIn("quarantine-games", json.dumps(catalog))
        bcast = json.loads((integ / "broadcast-update.json").read_text(encoding="utf-8"))
        self.assertTrue(bcast.get("title") and bcast.get("message"))
        notify = json.loads((integ / "force-notify-elliot.json").read_text(encoding="utf-8"))
        self.assertTrue(notify.get("title") and notify.get("message"))
        svg_text = (integ / "family-stick-rpg-preview.svg").read_text(encoding="utf-8")
        self.assertNotRegex(svg_text, re.compile(r"<script\b", re.I))

        res = scan_targets([integ], display_root=self.repo_root)
        self.assertTrue(res["ok"], "Integration bundle failed scan:\n" + "\n".join(res["formatted"]))
