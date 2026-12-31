"""Tier 1 FG-02: Core Engine, Movement, Time, Sleep & Stats (T1-CORE-01 .. T1-CORE-06)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_fast_forward,
    debug_warp,
    get_overlay_panel,
    hold_move,
    interact,
    locate_first,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot, require_snapshot_fields


class TestTier1FG02CoreEngine(E2ETestCase):
    def test_T1_CORE_01_cardinal_movement_wasd_and_arrows(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=21")
        s0 = start_sibling(page, "asher")["state"]
        x0, y0 = float(s0["x"]), float(s0["y"])

        hold_move(page, "d", 320)
        s1 = get_snapshot(page)["state"]
        self.assertGreater(float(s1["x"]), x0, "Holding D must increase x")

        hold_move(page, "ArrowLeft", 320)
        s2 = get_snapshot(page)["state"]
        self.assertLess(float(s2["x"]), float(s1["x"]), "Holding ArrowLeft must decrease x")

        hold_move(page, "s", 320)
        s3 = get_snapshot(page)["state"]
        self.assertGreater(float(s3["y"]), float(s2["y"]), "Holding S must increase y")

        hold_move(page, "ArrowUp", 320)
        s4 = get_snapshot(page)["state"]
        self.assertLess(float(s4["y"]), float(s3["y"]), "Holding ArrowUp must decrease y")

        page.wait_for_timeout(120)
        s_after_a = get_snapshot(page)["state"]
        page.wait_for_timeout(150)
        s_after_b = get_snapshot(page)["state"]
        self.assertAlmostEqual(float(s_after_a["x"]), float(s_after_b["x"]), delta=0.5)
        self.assertAlmostEqual(float(s_after_a["y"]), float(s_after_b["y"]), delta=0.5)

    def test_T1_CORE_02_action_clock_minutes_formatting(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=22&debug=1")
        snap = start_sibling(page, "asher")
        st = require_snapshot_fields(snap, ("day", "clockMinutes"))
        self.assertGreaterEqual(int(st["day"]), 1)

        hud_text = get_overlay_panel(page, kind="hud").inner_text()
        self.assertRegex(
            hud_text,
            r"\b(?:1[0-2]|0?[1-9]):[0-5]\d\s*(?:AM|PM)\b",
            "Clock HUD must format hours AND minutes (HH:MM AM/PM)",
        )

        before_min = int(st["clockMinutes"])
        after = debug_fast_forward(page, 120)["state"]
        expected = (before_min + 120) % 1440
        self.assertEqual(int(after["clockMinutes"]) % 1440, expected)

    def test_T1_CORE_03_sleep_window_and_fall_creek_duration_parity(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=23&debug=1")
        snap = start_sibling(page, "asher")
        start_day = int(snap["state"]["day"])

        # Advance to evening sleep window (~20:00) and sleep in Bedroom.
        cur = get_snapshot(page)["state"]
        delta_to_evening = (1200 - int(cur["clockMinutes"])) % 1440
        if delta_to_evening > 0:
            debug_fast_forward(page, delta_to_evening)
        debug_warp(page, "home", "bedroom")
        interact(page)
        sleep_btn = locate_first(
            page,
            [("role:button:sleep", lambda t: t.get_by_role("button", name=re.compile(r"sleep|bed|rest", re.I)))],
            "Bedroom Sleep action",
        )
        sleep_btn.click()
        advance_dialog_queue(page, page=page, max_steps=6)

        after_sleep = get_snapshot(page)["state"]
        self.assertEqual(int(after_sleep["day"]), start_day + 1)
        self.assertGreater(float(after_sleep["energy"]), 50)

        # Verify Fall Creek Falls hike label agrees with actual clock delta (720m for 12h, Bug #13).
        debug_warp(page, "wilderness", "fall_creek_falls")
        before_hike = get_snapshot(page)["state"]
        interact(page)
        hike_btn = locate_first(
            page,
            [("role:button:hike", lambda t: t.get_by_role("button", name=re.compile(r"hike.*12|12.*hour|fall creek", re.I)))],
            "Fall Creek Falls 12-hour hike option",
        )
        hike_label = hike_btn.inner_text()
        self.assertRegex(hike_label, r"12\s*(?:h|hr|hour)", "Expected 12-hour hike label")
        hike_btn.click()
        advance_dialog_queue(page, page=page, max_steps=6)
        after_hike = get_snapshot(page)["state"]
        elapsed = (int(after_hike["day"]) - int(before_hike["day"])) * 1440 + (
            int(after_hike["clockMinutes"]) - int(before_hike["clockMinutes"])
        )
        self.assertEqual(elapsed, 720, f"12h hike must advance clock by 720m (got {elapsed}m)")

    def test_T1_CORE_04_day_of_week_schedule_awareness(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=24&debug=1")
        start_sibling(page, "elliot")
        text_day1 = get_overlay_panel(page, kind="hud").inner_text()
        self.assertRegex(
            text_day1,
            r"\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:day|nesday|sday|rsday|iday|urday)?\b",
            "HUD must display day-of-week schedule indicator",
        )

        # Advance 6 full days to observe weekend vs weekday schedule text shift.
        debug_fast_forward(page, 6 * 1440)
        text_later = get_overlay_panel(page, kind="hud").inner_text()
        self.assertRegex(
            text_later,
            r"\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:day|nesday|sday|rsday|iday|urday)?\b",
        )
        self.assertNotEqual(text_day1, text_later, "Day-of-week schedule display must update across days")

    def test_T1_CORE_05_stats_crafting_and_clamped_fun_multiplier(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=25&debug=1")
        snap = start_sibling(page, "asher")
        st = require_snapshot_fields(
            snap,
            ("energy", "maxEnergy", "fun", "intel", "strength", "crafting", "dollars", "xp", "level"),
        )
        self.assertGreaterEqual(float(st["crafting"]), 0)
        self.assertGreaterEqual(float(st["fun"]), -100)
        self.assertLessEqual(float(st["fun"]), 100)
        self.assertGreaterEqual(int(st["level"]), 1)

        hud_text = get_overlay_panel(page, kind="hud").inner_text().lower()
        for label in ("energy", "fun", "int", "str", "craft"):
            self.assertIn(label, hud_text, f"HUD should surface {label} stat")

        # Exercise a Fun-positive activity (Mom Cuddles) and confirm Fun stays clamped [-100, 100].
        debug_warp(page, "home", "mom")
        interact(page)
        locate_first(
            page,
            [("role:button:cuddle", lambda t: t.get_by_role("button", name=re.compile(r"cuddle", re.I)))],
            "Mom Cuddles Fun activity",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=4)
        st_after = get_snapshot(page)["state"]
        self.assertGreaterEqual(float(st_after["fun"]), float(st["fun"]))
        self.assertLessEqual(float(st_after["fun"]), 100)
        self.assertGreaterEqual(float(st_after["fun"]), -100)
        self.assertGreaterEqual(float(st_after["energy"]), 0)
        self.assertLessEqual(float(st_after["energy"]), float(st_after["maxEnergy"]))

    def test_T1_CORE_06_xp_gain_and_level_up_progression(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=26&debug=1")
        s0 = start_sibling(page, "asher")["state"]
        lvl0 = int(s0["level"])
        xp0 = float(s0["xp"])
        sp0 = int(s0["skillPoints"])

        # Perform office/training activity via warp + interact to earn XP.
        debug_warp(page, "home", "office")
        for _ in range(5):
            interact(page)
            action = locate_first(
                page,
                [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"minecraft|solder|study|code|circuit", re.I)))],
                "Office XP-earning action",
            )
            action.click()
            advance_dialog_queue(page, page=page, max_steps=6)
            cur = get_snapshot(page)["state"]
            if int(cur["level"]) > lvl0:
                break

        s1 = get_snapshot(page)["state"]
        self.assertTrue(
            float(s1["xp"]) > xp0 or int(s1["level"]) > lvl0,
            "Performing Office activities must grant XP or trigger level-up",
        )
        if int(s1["level"]) > lvl0:
            self.assertGreater(int(s1["skillPoints"]), sp0, "Leveling up must award skillPoints")
        self.assertEqual(get_snapshot(page)["screen"], "playing")
