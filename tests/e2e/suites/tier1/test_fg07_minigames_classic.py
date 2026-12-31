"""Tier 1 FG-07: Overhauled Classic Minigames (T1-MGCL-01 .. T1-MGCL-05)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_warp,
    earn_dollars_via_home_depot,
    get_dialog_overlay,
    get_overlay_panel,
    interact,
    locate_first,
    start_sibling,
)
from helpers.assertions import assert_canvas_non_blank
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier1FG07MinigamesClassic(E2ETestCase):
    def test_T1_MGCL_01_basketball_shootout_v2_happy_path(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=71&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "sports", "sports_complex")
        interact(page)

        play_btn = locate_first(
            page,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout|play", re.I)))],
            "Basketball Shootout v2 launch button",
        )
        play_btn.click()
        mg_state = get_snapshot(page)["state"]
        self.assertIsNotNone(mg_state["activeMinigame"], "Basketball minigame must activate")
        assert_canvas_non_blank(page)
        page.keyboard.press("Space")
        page.wait_for_timeout(200)
        txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertRegex(txt, re.compile(r"swish|streak|score|shot|miss|brick|rim", re.I))

    def test_T1_MGCL_02_dog_chase_v2_and_working_dog_toy_throw(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=72&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "dog_chase_demo")
        interact(page)

        snap = get_snapshot(page)["state"]
        if snap["activeMinigame"] is None:
            locate_first(
                page,
                [("role:button:dog-chase", lambda t: t.get_by_role("button", name=re.compile(r"dog\s*chase|play|start", re.I)))],
                "Dog Chase v2 start button",
            ).click()

        assert_canvas_non_blank(page)
        txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertRegex(txt, re.compile(r"beignet|kylo|finn", re.I))
        # Bug #5 fix: active Dog Toy Throw control when owned.
        toy_btn = locate_first(
            page,
            [
                ("testid:mg-dogtoy-throw", lambda t: t.get_by_test_id("mg-dogtoy-throw")),
                ("role:button:throw-toy", lambda t: t.get_by_role("button", name=re.compile(r"throw.*toy|dog\s*toy", re.I))),
            ],
            "Dog Toy throw control in Dog Chase v2",
        )
        toy_btn.click()
        page.keyboard.press("Space")
        page.wait_for_timeout(150)
        self.assertRegex(get_overlay_panel(page, kind="minigame").inner_text(), re.compile(r"toy|distract|fetch|stun|score|beignet|kylo|finn", re.I))

    def test_T1_MGCL_03_target_math_entrance_exam_and_blitz(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=73&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "sope_creek")
        interact(page)

        exam_btn = locate_first(
            get_dialog_overlay(page),
            [("role:button:target-exam", lambda t: t.get_by_role("button", name=re.compile(r"target\s*exam", re.I)))],
            "Sope Creek Target Exam button",
        )
        exam_btn.click()
        body_txt = get_overlay_panel(page, kind="minigame").inner_text()
        m = re.search(r"(\d+)\s*[×x*]\s*(\d+)", body_txt)
        self.assertIsNotNone(m, f"Expected multiplication question in Target Math, got: {body_txt[:200]}")
        ans = int(m.group(1)) * int(m.group(2))
        inp = locate_first(
            page,
            [("role:textbox", lambda t: t.get_by_role("textbox")),
             ("css:input", lambda t: t.locator("input[type='number'], input[type='text']"))],
            "Target Math answer input",
        )
        inp.fill(str(ans))
        page.keyboard.press("Enter")
        page.wait_for_timeout(180)
        self.assertRegex(get_overlay_panel(page, kind="minigame").inner_text(), re.compile(r"correct|nice|streak|score|next|target|\d+\s*[×x*]\s*\d+", re.I))

    def test_T1_MGCL_04_home_depot_cart_checkout_receipt(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=74&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "home_depot")
        interact(page)

        locate_first(
            page,
            [("role:button:nails", lambda t: t.get_by_role("button", name=re.compile(r"\+.*nails|add.*nails", re.I)))],
            "Add Nails button",
        ).click()
        locate_first(
            page,
            [("role:button:screws", lambda t: t.get_by_role("button", name=re.compile(r"\+.*screws|add.*screws", re.I)))],
            "Add Screws button",
        ).click()
        locate_first(
            page,
            [("role:button:checkout", lambda t: t.get_by_role("button", name=re.compile(r"buy|checkout|confirm", re.I)))],
            "Checkout button",
        ).click()
        active_dlg = get_snapshot(page).get("activeDialog")
        self.assertIsNotNone(active_dlg, "Home Depot receipt dialog must appear immediately")
        self.assertTrue(str(active_dlg["id"]).startswith("hd_bought_"), f"Expected Home Depot receipt dialog, got {active_dlg['id']}")
        receipt = get_dialog_overlay(page).inner_text()
        self.assertRegex(receipt, re.compile(r"thanks for shopping|order total", re.I))
        advance_dialog_queue(page, page=page, max_steps=4)
        self.assertEqual(get_snapshot(page)["screen"], "playing")

    def test_T1_MGCL_05_basketball_airless_ball_and_bento_speed_feedback(self) -> None:
        _, base_page, _ = self.new_context("desktop")
        self.open_app(base_page, "?seed=75&debug=1")
        start_sibling(base_page, "elliot")
        debug_warp(base_page, "sports", "sports_complex")
        interact(base_page)
        locate_first(
            base_page,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))],
            "Baseline Basketball button",
        ).click()
        base_txt = get_overlay_panel(base_page, kind="minigame").inner_text()

        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=75&debug=1")
        start_sibling(page, "elliot")
        earn_dollars_via_home_depot(page, 150)
        debug_warp(page, "downtown", "fugu_express")
        interact(page)
        locate_first(
            page,
            [("role:button:bento", lambda t: t.get_by_role("button", name=re.compile(r"bento", re.I)))],
            "Bento Box button",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=4)
        st = get_snapshot(page)["state"]
        has_bento = bool(st["buffs"].get("hasBentoBonus"))
        has_airless = "airless" in str(st.get("inventory", "")).lower()
        self.assertTrue(has_bento or has_airless, "Expected hasBentoBonus=True or airless ball in inventory")

        debug_warp(page, "sports", "sports_complex")
        interact(page)
        locate_first(
            page,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))],
            "Basketball button",
        ).click()
        txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertRegex(txt, re.compile(r"bento|airless|slow|0\.8|bonus|speed", re.I))
        self.assertNotEqual(txt, base_txt, "Bento/airless bonus must visibly update Basketball feedback vs baseline")
