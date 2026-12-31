"""Tier 1 FG-12: Save System, CSP, Security & Shenanigans Bundle Audit (T1-SEC-01 .. T1-SEC-05)."""

from __future__ import annotations

import json
import re
from pathlib import Path

from helpers.actions import debug_warp, hold_move, locate_first, open_drawer, start_sibling
from helpers.browser import E2ETestCase
from helpers.contracts import ContractMissingError, get_snapshot
from security_scan import scan_targets


class TestTier1FG12SaveSecCSP(E2ETestCase):
    def test_T1_SEC_01_autosave_and_page_reload_persistence(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=121&debug=1")
        start_sibling(page, "asher")
        hold_move(page, "d", 300)
        debug_warp(page, "downtown", "arcade")
        before = get_snapshot(page)["state"]

        page.reload(wait_until="domcontentloaded")
        cont = locate_first(
            page,
            [
                ("testid:btn-continue", lambda t: t.get_by_test_id("btn-continue")),
                ("role:button:continue", lambda t: t.get_by_role("button", name=re.compile(r"continue|resume", re.I))),
            ],
            "Continue autosave button after reload",
        )
        cont.click()
        after = get_snapshot(page)["state"]
        self.assertEqual(after["district"], before["district"])
        self.assertEqual(after["day"], before["day"])
        self.assertEqual(after["clockMinutes"], before["clockMinutes"])
        self.assertEqual(after["dollars"], before["dollars"])
        self.assertEqual(after["inventory"], before["inventory"])
        self.assertEqual(after["quests"], before["quests"])
        self.assertEqual(after["ownedCosmetics"], before["ownedCosmetics"])

    def test_T1_SEC_02_three_independent_manual_save_slots(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=122")
        start_sibling(page, "asher")
        open_drawer(page, "saves")
        for idx in (1, 2, 3):
            locate_first(
                page,
                [
                    (f"testid:save-slot-{idx}", lambda t, i=idx: t.get_by_test_id(f"save-slot-{i}")),
                    (f"role:button:slot-{idx}", lambda t, i=idx: t.get_by_role("button", name=re.compile(rf"slot\s*{i}", re.I))),
                ],
                f"Save slot {idx}",
            )
        locate_first(
            page,
            [("testid:save-slot-1", lambda t: t.get_by_test_id("save-slot-1")),
             ("role:button:slot-1", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*1", re.I)))],
            "Save slot 1",
        ).click()
        page.keyboard.press("Escape")
        open_drawer(page, "pause")
        locate_first(
            page,
            [("role:button:title", lambda t: t.get_by_role("button", name=re.compile(r"title|new\s*run", re.I)))],
            "Return to title",
        ).click()
        start_sibling(page, "elliot")
        open_drawer(page, "saves")
        locate_first(
            page,
            [("testid:save-slot-2", lambda t: t.get_by_test_id("save-slot-2")),
             ("role:button:slot-2", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*2", re.I)))],
            "Save slot 2",
        ).click()
        self.assertEqual(get_snapshot(page)["state"]["character"], "elliot")
        # Reload Slot 1 and confirm Asher save survived independently of Slot 2.
        slot1_load = locate_first(
            page,
            [
                ("testid:save-load-1", lambda t: t.get_by_test_id("save-load-1")),
                ("testid:save-slot-1-load", lambda t: t.get_by_test_id("save-slot-1").get_by_role("button", name=re.compile(r"load", re.I))),
                ("testid:save-slot-1", lambda t: t.get_by_test_id("save-slot-1")),
                ("role:button:slot-1", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*1", re.I))),
            ],
            "Reload Slot 1 button",
        )
        slot1_load.click()
        page.wait_for_timeout(120)
        self.assertEqual(get_snapshot(page)["state"]["character"], "asher")

    def test_T1_SEC_03_json_save_export_and_import_round_trip(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=123")
        start_sibling(page, "asher")
        before = get_snapshot(page)["state"]
        open_drawer(page, "saves")
        export_btn = locate_first(
            page,
            [
                ("testid:save-export", lambda t: t.get_by_test_id("save-export")),
                ("role:button:export", lambda t: t.get_by_role("button", name=re.compile(r"export", re.I))),
            ],
            "Save export button",
        )
        with page.expect_download(timeout=4000) as dl_info:
            export_btn.click()
        download = dl_info.value
        dl_path = download.path()
        self.assertIsNotNone(dl_path)
        raw = Path(dl_path).read_text(encoding="utf-8")
        parsed = json.loads(raw)
        self.assertIn("version", parsed)
        self.assertIn("state", parsed)
        self.assertEqual(parsed["state"]["character"], before["character"])

        # Switch to a different sibling & seed before importing Asher's JSON.
        page.keyboard.press("Escape")
        open_drawer(page, "pause")
        locate_first(
            page,
            [("role:button:title", lambda t: t.get_by_role("button", name=re.compile(r"title|new\s*run", re.I)))],
            "Return to title before import",
        ).click()
        start_sibling(page, "elliot")
        open_drawer(page, "saves")

        imp = locate_first(
            page,
            [("testid:save-import-input", lambda t: t.get_by_test_id("save-import-input")),
             ("css:input[type=file]", lambda t: t.locator("input[type='file']"))],
            "Save import file input",
            must_be_visible=False,
        )
        imp.set_input_files(str(dl_path))
        page.wait_for_timeout(150)
        after = get_snapshot(page)["state"]
        self.assertEqual(after["character"], before["character"])
        self.assertEqual(after["seed"], before["seed"])
        self.assertEqual(after["dollars"], before["dollars"])

    def test_T1_SEC_04_clean_slot_delete(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=124")
        start_sibling(page, "asher")
        open_drawer(page, "saves")
        locate_first(
            page,
            [("testid:save-slot-1", lambda t: t.get_by_test_id("save-slot-1")),
             ("role:button:slot-1", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*1", re.I)))],
            "Save slot 1",
        ).click()
        page.keyboard.press("Escape")
        open_drawer(page, "pause")
        locate_first(
            page,
            [("role:button:title", lambda t: t.get_by_role("button", name=re.compile(r"title|new\s*run", re.I)))],
            "Return to title for Slot 2",
        ).click()
        start_sibling(page, "elliot")
        open_drawer(page, "saves")
        locate_first(
            page,
            [("testid:save-slot-2", lambda t: t.get_by_test_id("save-slot-2")),
             ("role:button:slot-2", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*2", re.I)))],
            "Save slot 2",
        ).click()
        page.keyboard.press("Escape")
        open_drawer(page, "pause")
        locate_first(
            page,
            [("role:button:title", lambda t: t.get_by_role("button", name=re.compile(r"title|new\s*run", re.I)))],
            "Return to title for Slot 3",
        ).click()
        start_sibling(page, "elliot")
        open_drawer(page, "saves")
        locate_first(
            page,
            [("testid:save-slot-3", lambda t: t.get_by_test_id("save-slot-3")),
             ("role:button:slot-3", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*3", re.I)))],
            "Save slot 3",
        ).click()

        # Strictly delete Slot 2 (never fall back to global Delete).
        del_btn = locate_first(
            page,
            [
                ("testid:save-delete-2", lambda t: t.get_by_test_id("save-delete-2")),
                ("testid:save-slot-2-delete", lambda t: t.get_by_test_id("save-slot-2").get_by_role("button", name=re.compile(r"delete|clear", re.I))),
            ],
            "Delete slot 2 button",
        )
        del_btn.click()
        page.wait_for_timeout(120)
        slot2_txt = locate_first(
            page,
            [
                ("testid:save-slot-2", lambda t: t.get_by_test_id("save-slot-2")),
                ("role:button:slot-2", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*2", re.I))),
            ],
            "Save slot 2 after delete",
        ).inner_text()
        self.assertRegex(slot2_txt, re.compile(r"empty|unused|no\s*save|new", re.I))
        for i, (idx, expected_char) in enumerate(((1, "asher"), (3, "elliot"))):
            if i > 0:
                open_drawer(page, "saves")
            locate_first(
                page,
                [
                    (f"testid:save-load-{idx}", lambda t, i=idx: t.get_by_test_id(f"save-load-{i}")),
                    (f"testid:save-slot-{idx}-load", lambda t, i=idx: t.get_by_test_id(f"save-slot-{i}").get_by_role("button", name=re.compile(r"load", re.I))),
                    (f"testid:save-slot-{idx}", lambda t, i=idx: t.get_by_test_id(f"save-slot-{i}")),
                ],
                f"Reload Slot {idx}",
            ).click()
            self.assertEqual(get_snapshot(page)["state"]["character"], expected_char)

    def test_T1_SEC_05_built_dist_and_shenanigans_integration_hygiene(self) -> None:
        dist_index = self.dist_dir / "index.html"
        if not dist_index.is_file():
            raise ContractMissingError(f"Built dist/index.html missing at {dist_index}")

        html = dist_index.read_text(encoding="utf-8")
        self.assertNotRegex(
            html,
            r"""(?:src|href)=["']/(?!/)""",
            "dist/index.html must use relative './' URLs (base: './') for Shenanigans & Pages parity",
        )

        integ_dir = self.repo_root / "shenanigans-integration"
        if not integ_dir.is_dir():
            raise ContractMissingError(f"shenanigans-integration/ directory missing at {integ_dir}")

        catalog_path = integ_dir / "arcade-catalog-entry.json"
        if not catalog_path.is_file():
            raise ContractMissingError(f"Missing {catalog_path}")
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        self.assertEqual(catalog.get("id"), "family-stick-rpg")
        self.assertIn("/public/games/family-stick-rpg/", str(catalog.get("url", "")))

        scan = scan_targets([self.dist_dir, integ_dir], display_root=self.repo_root)
        self.assertTrue(
            scan["ok"],
            f"Static security scan failed:\n" + "\n".join(scan["formatted"]),
        )
