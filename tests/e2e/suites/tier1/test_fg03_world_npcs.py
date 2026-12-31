"""Tier 1 FG-03: World, 4 Districts, 20+ Zones, NPCs & Fast Travel (T1-WORLD-01 .. T1-WORLD-06)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_warp,
    fast_travel,
    get_dialog_overlay,
    get_drawer_panel,
    hold_move,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


EXPECTED_ZONES = (
    "Office",
    "Bedroom",
    "Garage",
    "Treehouse",
    "Sope Creek",
    "Grace Marietta",
    "Taj",
    "GP Center",
    "Fugu Express",
    "Home Depot",
    "BurgerPallooza",
    "7-Eleven",
    "Arcade",
    "Sports Complex",
    "Braves",
    "Puttshack",
    "Sibling Supreme Court",
    "Fall Creek Falls",
    "Basecamp Supply Outpost",
    "Overlook",
    "Fire Tower",
)


class TestTier1FG03WorldNPCs(E2ETestCase):
    def test_T1_WORLD_01_four_districts_and_twenty_plus_zones(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=31")
        start_sibling(page, "asher")
        open_drawer(page, "map")

        map_text = get_drawer_panel(page, "map").inner_text()
        for district in ("Home", "Downtown", "Sports", "Wilderness"):
            self.assertRegex(map_text, re.compile(re.escape(district), re.I), f"Missing district {district}")
        found = [z for z in EXPECTED_ZONES if re.search(re.escape(z), map_text, re.I)]
        self.assertGreaterEqual(len(found), 20, f"Expected >= 20 zones on Map, found {len(found)}: {found}")

    def test_T1_WORLD_02_building_collision_and_contextual_interact_prompt(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=32&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "treehouse")
        prompt = locate_first(
            page,
            [
                ("testid:interact-prompt", lambda t: t.get_by_test_id("interact-prompt")),
                ("text:interact", lambda t: t.get_by_text(re.compile(r"treehouse|press e|interact|tap", re.I))),
            ],
            "contextual interact prompt near Treehouse",
        )
        self.assertTrue(prompt.is_visible())

        before = get_snapshot(page)["state"]
        hold_move(page, "w", 600)
        mid = get_snapshot(page)["state"]
        hold_move(page, "w", 600)
        after = get_snapshot(page)["state"]
        self.assertTrue(
            isinstance(after["x"], (int, float)) and isinstance(after["y"], (int, float)),
            "Position must remain finite under wall collision",
        )
        # Moving into a solid building exterior must halt cleanly against the wall rather than tunneling.
        self.assertGreaterEqual(float(after["y"]), -50.0)
        self.assertLess(abs(float(after["y"]) - float(mid["y"])), 2.0, "Wall collision must halt continued movement into Treehouse")
        self.assertLessEqual(abs(float(after["y"]) - float(before["y"])), 1500.0)

    def test_T1_WORLD_03_mom_and_dad_placement_and_actions(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=33&debug=1")
        start_sibling(page, "asher")

        # Bug #4: Treehouse build prompt must reach Treehouse (not intercepted by Mom).
        debug_warp(page, "home", "treehouse")
        interact(page)
        self.assertIsNotNone(get_snapshot(page)["activeDialog"], "Treehouse interact must open dialog")
        tree_text = get_dialog_overlay(page).inner_text()
        self.assertRegex(tree_text, re.compile(r"treehouse|build|stage", re.I))
        advance_dialog_queue(page, page=page, max_steps=5)

        # Mom (Kim): Cuddles, Rest, Treehouse Couch ($500 gate).
        debug_warp(page, "home", "mom")
        interact(page)
        self.assertIsNotNone(get_snapshot(page)["activeDialog"], "Mom interact must open dialog")
        mom_text = get_dialog_overlay(page).inner_text()
        self.assertRegex(mom_text, re.compile(r"mom|kim", re.I))
        self.assertRegex(mom_text, re.compile(r"cuddle", re.I))
        self.assertRegex(mom_text, re.compile(r"couch", re.I))
        advance_dialog_queue(page, page=page, max_steps=5)

        # Bug #3: Dad (Kyle) inside GP Center with Fusion 360 scripts + LED Lights.
        debug_warp(page, "home", "gp_center")
        interact(page)
        self.assertIsNotNone(get_snapshot(page)["activeDialog"], "Dad interact must open dialog")
        dad_text = get_dialog_overlay(page).inner_text()
        self.assertRegex(dad_text, re.compile(r"dad|kyle|gp center", re.I))
        self.assertRegex(dad_text, re.compile(r"fusion|script|led", re.I))

    def test_T1_WORLD_04_grace_marietta_church_friends_and_sleepover(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=34&debug=1")
        start_sibling(page, "asher")

        debug_warp(page, "home", "grace_marietta")
        interact(page)
        txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(txt, re.compile(r"grace marietta|church", re.I))
        self.assertRegex(txt, re.compile(r"david|will|joey|brian", re.I))
        self.assertRegex(txt, re.compile(r"sleepover", re.I), "Restored Sleepover event must be reachable at Church")

    def test_T1_WORLD_05_extended_family_cast_and_dogs(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=35")
        start_sibling(page, "asher")
        open_drawer(page, "dex")
        dex_text = get_drawer_panel(page, "dex").inner_text()
        for name in ("Rohan", "Taj", "Beignet", "Kylo", "Finn"):
            self.assertRegex(dex_text, re.compile(re.escape(name), re.I), f"Missing cast member/dog {name}")
        self.assertRegex(dex_text, re.compile(r"lois|faye", re.I), "Expected Lois & Faye cameo entry")

    def test_T1_WORLD_06_fast_travel_pin_transition(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=36")
        s0 = start_sibling(page, "asher")["state"]
        self.assertEqual(s0["district"], "home")

        fast_travel(page, "Downtown")
        s1 = get_snapshot(page)["state"]
        self.assertEqual(s1["district"], "downtown")
        self.assertTrue(isinstance(s1["x"], (int, float)) and isinstance(s1["y"], (int, float)))
