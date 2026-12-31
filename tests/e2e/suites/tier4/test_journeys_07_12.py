"""Tier 4 Journeys 07-12: Cosmetics, Lore Tour, Church/Target, Boss Gauntlet, Offline CSP, Contact Sheets."""

from __future__ import annotations

import re

from contact_sheet import build_contact_sheet
from helpers.actions import (
    advance_dialog_queue,
    buy_and_equip_cosmetic,
    capture_screenshot,
    complete_home_depot_shift,
    debug_warp,
    get_dialog_overlay,
    get_drawer_panel,
    get_overlay_panel,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
)
from helpers.assertions import (
    assert_canvas_frames_differ,
    assert_canvas_non_blank,
    assert_dpr_aspect_ratio,
    assert_no_hollow_unicode_glyphs,
    assert_no_horizontal_overflow,
)
from helpers.browser import E2ETestCase
from helpers.contracts import (
    ContractMissingError,
    EXPECTED_COSMETIC_CATEGORIES,
    assert_cosmetics_only_catalog,
    assert_no_player_died,
    assert_stats_unchanged,
    get_mock_transcript,
    get_snapshot,
)
from security_scan import scan_targets


class TestTier4Journeys07to12(E2ETestCase):
    def test_T4_J07_full_cosmetics_shopping_and_treehouse_showcase(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=107&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "treehouse")
        before_treehouse = page.screenshot()

        open_drawer(page, "wardrobe")
        catalog = page.evaluate(
            """() => Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]')).map((el) => ({
              id: el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', ''),
              category: el.getAttribute('data-category') || '',
              price: Number(el.getAttribute('data-price') || 'NaN'),
              gameplayEffect: el.hasAttribute('data-gameplay-effect')
                ? (el.getAttribute('data-gameplay-effect') === 'null' ? null : el.getAttribute('data-gameplay-effect'))
                : '__MISSING__',
            }))"""
        )
        assert_cosmetics_only_catalog(catalog, require_category=True)
        self.assertGreaterEqual(len(catalog), 40)
        cats = {c["category"] for c in catalog if c.get("category")}
        self.assertEqual(cats, EXPECTED_COSMETIC_CATEGORIES)

        before_stats = get_snapshot(page)["state"]
        # Prefer a visible avatar/treehouse cosmetic so equipped visual diff renders on Treehouse canvas.
        preferred_cats = {"hat", "outfit", "treehouse_led", "treehouse_decor", "treehouse_poster", "trail"}
        affordable = next((c for c in catalog if c["category"] in preferred_cats and 15 <= c["price"] <= 100), None)
        if affordable is None:
            affordable = next((c for c in catalog if 15 <= c["price"] <= 100), None)
        self.assertIsNotNone(affordable)
        buy_and_equip_cosmetic(page, affordable["id"])
        assert_stats_unchanged(before_stats, get_snapshot(page)["state"])
        page.keyboard.press("Escape")

        debug_warp(page, "home", "treehouse")
        page.wait_for_timeout(150)
        assert_canvas_non_blank(page)
        after_treehouse = page.screenshot()
        assert_canvas_frames_differ(before_treehouse, after_treehouse, min_diff_ratio=0.001)

    def test_T4_J08_burgerpallooza_freezedried_slurpee_and_retro_doom_tour(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=108&debug=1")
        start_sibling(page, "elliot")

        debug_warp(page, "downtown", "burgerpallooza")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"awesome\s*sauce", re.I))
        ratings_before = len(get_snapshot(page)["state"]["foodRatings"])
        locate_first(
            page,
            [("role:button:rate", lambda t: t.get_by_role("button", name=re.compile(r"5|awesome\s*sauce|wendy|rate", re.I)))],
            "Rate burger button",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=3)
        self.assertGreater(len(get_snapshot(page)["state"]["foodRatings"]), ratings_before)
        page.keyboard.press("Escape")

        debug_warp(page, "downtown", "slurpee_711")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"slurpee|7/11", re.I))
        mix_btn = get_dialog_overlay(page).get_by_role("button", name=re.compile(r"mix|slurpee|play|start", re.I))
        if mix_btn.count() > 0 and mix_btn.first.is_enabled():
            mix_btn.first.click()
            page.wait_for_timeout(120)
        page.keyboard.press("Escape")

        debug_warp(page, "wilderness", "campsite")
        interact(page)
        camp_txt = get_dialog_overlay(page).inner_text()
        for pat in (r"alfredo", r"tikka\s*masala", r"milk|dairy", r"not\s*a\s*treat"):
            self.assertRegex(camp_txt, re.compile(pat, re.I))
        page.keyboard.press("Escape")

        debug_warp(page, "downtown", "arcade")
        interact(page)
        locate_first(
            page,
            [("testid:retro-doom-btn", lambda t: t.get_by_test_id("retro-doom-btn")),
             ("role:button:doom", lambda t: t.get_by_role("button", name=re.compile(r"retro\s*doom|doom|cabinet", re.I)))],
            "Retro Doom cabinet",
        ).click()
        assert_canvas_non_blank(page)
        locate_first(
            page,
            [("role:button:exit", lambda t: t.get_by_role("button", name=re.compile(r"exit|back|quit|close", re.I)))],
            "Retro Doom exit",
        ).click()

        open_drawer(page, "dex")
        tab = get_drawer_panel(page, "dex").get_by_role("tab", name=re.compile(r"postcard|travel", re.I))
        if tab.count() > 0:
            tab.first.click()
        else:
            btn = get_drawer_panel(page, "dex").get_by_role("button", name=re.compile(r"postcard|travel", re.I))
            if btn.count() > 0:
                btn.first.click()
        self.assertRegex(get_drawer_panel(page, "dex").inner_text(), re.compile(r"flagstaff|orlando|atlanta|postcard", re.I))
        slots = page.evaluate("() => document.querySelectorAll('[data-testid^=\"postcard-\"], .postcard-slot').length")
        self.assertGreaterEqual(slots, 12, f"Expected 12 Postcard slots in Dex, found {slots}")

    def test_T4_J09_church_sleepover_target_blitz_and_home_depot(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=109&debug=1")
        start_sibling(page, "asher")

        debug_warp(page, "home", "grace_marietta")
        interact(page)
        e_before = float(get_snapshot(page)["state"]["energy"])
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"sleepover", re.I))
        locate_first(
            page,
            [("role:button:church-friend", lambda t: t.get_by_role("button", name=re.compile(r"sleepover|david|will|joey|brian", re.I)))],
            "Church friend/sleepover option",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=6)
        st_church = get_snapshot(page)["state"]
        self.assertTrue(
            float(st_church["buffs"].get("maxEnergyBuffTimer", 0)) > 0
            or float(st_church["energy"]) >= e_before,
            "Church interaction must grant energy buff or non-negative energy",
        )

        debug_warp(page, "home", "sope_creek")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"target|math", re.I))
        locate_first(
            get_dialog_overlay(page),
            [("role:button:target-exam", lambda t: t.get_by_role("button", name=re.compile(r"target\s*exam", re.I)))],
            "Target Exam launch",
        ).click()
        math_txt = get_overlay_panel(page, kind="minigame").inner_text()
        m = re.search(r"(\d+)\s*[×x*]\s*(\d+)", math_txt)
        self.assertIsNotNone(m, f"Expected multiplication question, got {math_txt[:150]}")
        ans = int(m.group(1)) * int(m.group(2))
        inp = locate_first(
            page,
            [("role:textbox", lambda t: t.get_by_role("textbox")),
             ("css:input", lambda t: t.locator("input[type='number'], input[type='text']"))],
            "Target Math answer input",
        )
        inp.fill(str(ans))
        page.keyboard.press("Enter")
        page.wait_for_timeout(150)
        page.keyboard.press("Escape")

        debug_warp(page, "downtown", "home_depot")
        d0 = float(get_snapshot(page)["state"]["dollars"])
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"shift", re.I))
        locate_first(
            page,
            [("role:button:shift", lambda t: t.get_by_role("button", name=re.compile(r"work.*shift|shift", re.I)))],
            "Home Depot Shift",
        ).click()
        complete_home_depot_shift(page)
        self.assertGreater(float(get_snapshot(page)["state"]["dollars"]), d0)

        # Verify keepOpen on Too Expensive dismissal.
        interact(page)
        lumber_btn = locate_first(
            page,
            [
                ("role:button:add-lumber", lambda t: t.get_by_role("button", name=re.compile(r"^(?!.*(?:remove|minus|drop|\s-\s|^-\s*)).*(?:(?:\+|\badd\b|\bbuy\b|\bmore\b).*lumber|lumber.*\+)", re.I))),
                ("role:button:lumber-non-decrement", lambda t: t.get_by_role("button", name=re.compile(r"^(?!.*(?:-|remove|minus|drop)).*lumber", re.I))),
            ],
            "Add Lumber",
        )
        for _ in range(25):
            lumber_btn.click()
        locate_first(
            page,
            [("role:button:checkout", lambda t: t.get_by_role("button", name=re.compile(r"buy|checkout|confirm", re.I)))],
            "Checkout Too Expensive",
        ).click()
        page.wait_for_timeout(120)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"not enough|can'?t afford|too expensive|insufficient", re.I))
        page.keyboard.press("Enter")
        page.wait_for_timeout(100)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"nails|screws|lumber", re.I))

    def test_T4_J10_evil_hamburger_part1_and_part2_boss_gauntlet(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=100, seed=110, debug=True, daily_cap=1000)
        start_sibling(game_frame, "asher")

        debug_warp(game_frame, "home", "boss_evil_hamburger_p1")
        interact(game_frame)
        self.assertRegex(get_overlay_panel(game_frame, kind="battle").inner_text(), re.compile(r"evil\s*hamburger", re.I))
        locate_first(
            game_frame,
            [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
             ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|bonk|strike|slam", re.I)))],
            "Evil Hamburger P1 move",
        ).click()
        game_frame.press("body", "Space")
        host_page.wait_for_timeout(200)

        debug_warp(game_frame, "home", "fire_rescue")
        interact(game_frame)
        self.assertRegex(get_overlay_panel(game_frame, kind="minigame").inner_text(), re.compile(r"911|tap|fire", re.I))
        tap_btn = locate_first(
            game_frame,
            [("testid:mg-911-tap", lambda t: t.get_by_test_id("mg-911-tap")),
             ("role:button:tap", lambda t: t.get_by_role("button", name=re.compile(r"911|tap|hose", re.I)))],
            "911 tap button",
        )
        for _ in range(3):
            tap_btn.click()
            host_page.wait_for_timeout(100)

        debug_warp(game_frame, "home", "boss_evil_hamburger_p2")
        interact(game_frame)
        self.assertRegex(get_overlay_panel(game_frame, kind="battle").inner_text(), re.compile(r"super\s*power\s*juice", re.I))
        sib_before = get_snapshot(game_frame)["state"]["activeSibling"]
        locate_first(
            game_frame,
            [("testid:combat-tag-switch", lambda t: t.get_by_test_id("combat-tag-switch")),
             ("role:button:tag", lambda t: t.get_by_role("button", name=re.compile(r"tag|switch|swap|elliot|asher", re.I)))],
            "Tag-Team switch in P2 finale",
        ).click()
        host_page.wait_for_timeout(150)
        self.assertNotEqual(get_snapshot(game_frame)["state"]["activeSibling"], sib_before)
        locate_first(
            game_frame,
            [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
             ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|bonk|strike|slam", re.I)))],
            "Evil Hamburger P2 move",
        ).click()
        game_frame.press("body", "Space")
        host_page.wait_for_timeout(200)

        assert_no_player_died(get_mock_transcript(host_page))

    def test_T4_J11_strict_offline_csp_and_static_bundle_audit(self) -> None:
        if not (self.dist_dir / "index.html").is_file():
            raise ContractMissingError(f"Built dist/index.html missing at {self.dist_dir / 'index.html'}")
        targets = [self.dist_dir]
        integ = self.repo_root / "shenanigans-integration"
        if integ.is_dir():
            targets.append(integ)
        scan = scan_targets(targets, display_root=self.repo_root)
        self.assertTrue(scan["ok"], "Static bundle audit failed:\n" + "\n".join(scan["formatted"]))

        _, page, guard = self.new_context("desktop")
        self.open_app(page, "?seed=111")
        start_sibling(page, "asher")
        for drawer in ("quests", "skills", "map", "wardrobe"):
            open_drawer(page, drawer)
            page.keyboard.press("Escape")
        self.assertEqual(guard.collect_csp_violations(page), [])
        self.assertEqual(guard.external_requests, [])
        self.assertEqual(guard.external_ws_requests, [])

    def test_T4_J12_visual_contact_sheet_desktop_and_mobile(self) -> None:
        captures: list[tuple] = []

        # Desktop 1440x900 tour (10 key screens)
        _, dpage, _ = self.new_context("desktop")
        self.open_app(dpage, "?seed=112&debug=1")
        assert_no_hollow_unicode_glyphs(dpage)
        captures.append((capture_screenshot(dpage, "j12_desktop_title", self.out_dir), "Desktop Title"))
        start_sibling(dpage, "asher")
        assert_dpr_aspect_ratio(dpage, max_distortion=0.02)
        captures.append((capture_screenshot(dpage, "j12_desktop_overworld", self.out_dir), "Desktop Overworld"))

        debug_warp(dpage, "home", "treehouse")
        captures.append((capture_screenshot(dpage, "j12_desktop_treehouse", self.out_dir), "Desktop Treehouse"))
        debug_warp(dpage, "downtown", "burgerpallooza")
        captures.append((capture_screenshot(dpage, "j12_desktop_downtown", self.out_dir), "Desktop BurgerPallooza"))
        debug_warp(dpage, "wilderness", "fall_creek_falls")
        captures.append((capture_screenshot(dpage, "j12_desktop_wilderness", self.out_dir), "Desktop Fall Creek Falls"))
        debug_warp(dpage, "home", "garage")
        captures.append((capture_screenshot(dpage, "j12_desktop_garage", self.out_dir), "Desktop Garage Bambu Lab"))

        debug_warp(dpage, "sports", "sports_complex")
        interact(dpage)
        locate_first(dpage, [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))], "Basketball v2").click()
        captures.append((capture_screenshot(dpage, "j12_desktop_basketball", self.out_dir), "Desktop Basketball v2"))
        dpage.keyboard.press("Escape")

        debug_warp(dpage, "home", "boss_evil_hamburger_p1")
        interact(dpage)
        captures.append((capture_screenshot(dpage, "j12_desktop_combat", self.out_dir), "Desktop Combat Boss"))
        debug_warp(dpage, "home", "treehouse")

        open_drawer(dpage, "wardrobe")
        captures.append((capture_screenshot(dpage, "j12_desktop_wardrobe", self.out_dir), "Desktop Wardrobe"))
        dpage.keyboard.press("Escape")

        debug_warp(dpage, "home", "wrapped_finale")
        captures.append((capture_screenshot(dpage, "j12_desktop_wrapped", self.out_dir), "Desktop Wrapped"))

        # Mobile 390x844 tour (2 key screens -> 12 total tiles!)
        _, mpage, _ = self.new_context("mobile")
        self.open_app(mpage, "?seed=112&debug=1")
        assert_no_horizontal_overflow(mpage, expected_width=390, require_viewport_meta=True)
        captures.append((capture_screenshot(mpage, "j12_mobile_title", self.out_dir), "Mobile Title"))
        start_sibling(mpage, "elliot")
        assert_no_horizontal_overflow(mpage, expected_width=390, require_viewport_meta=True)
        assert_dpr_aspect_ratio(mpage, max_distortion=0.02)
        captures.append((capture_screenshot(mpage, "j12_mobile_overworld", self.out_dir), "Mobile Overworld"))

        self.assertEqual(len(captures), 12)
        sheet = build_contact_sheet(
            captures,
            self.out_dir / "contact_sheet_j12.png",
            title="Family Stick RPG — Treehouse Legends E2E",
            cols=3,
            tile_width=480,
        )
        self.assertGreater(sheet["width"], 0)
        self.assertEqual(len(sheet["tiles"]), 12)
        self.assertTrue(all(t["aspect_preserved"] for t in sheet["tiles"]))
