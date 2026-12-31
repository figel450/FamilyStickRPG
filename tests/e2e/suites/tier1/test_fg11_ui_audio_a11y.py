"""Tier 1 FG-11: Responsive UI, Race-Free Dialogs, Audio & Accessibility (T1-UI-01 .. T1-UI-06)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_warp,
    get_dialog_overlay,
    interact,
    locate_first,
    open_drawer,
    open_settings,
    start_sibling,
    tap_touch_control,
    wait_for_audio_muted,
)
from helpers.assertions import assert_no_horizontal_overflow, assert_touch_targets_unobstructed
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier1FG11UIAudioA11y(E2ETestCase):
    def test_T1_UI_01_desktop_1440x900_hud_and_drawers(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=111")
        start_sibling(page, "asher")
        assert_no_horizontal_overflow(page)

        for drawer in ("quests", "skills", "map", "wardrobe"):
            open_drawer(page, drawer)
            page.wait_for_timeout(120)
            assert_no_horizontal_overflow(page)
            page.keyboard.press("Escape")
            page.wait_for_timeout(80)

    def test_T1_UI_02_race_free_fifo_dialog_queue_and_keyboard_nav(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=112&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "mom")
        y_before = float(get_snapshot(page)["state"]["y"])

        interact(page)
        locate_first(
            page,
            [("role:button:cuddles", lambda t: t.get_by_role("button", name=re.compile(r"cuddle", re.I)))],
            "Mom Cuddles option",
        ).click()
        seen = advance_dialog_queue(page, page=page, max_steps=10)
        self.assertGreaterEqual(len(seen), 2, "Cuddles dialog chain must display >= 2 FIFO entries cleanly")
        titles_bodies = [(str(d.get("title", "")), str(d.get("body", ""))) for d in seen]
        self.assertEqual(len(titles_bodies), len(set(titles_bodies)), "FIFO dialog queue must not duplicate entries")
        y_after = float(get_snapshot(page)["state"]["y"])
        # Bug #7 fix: closing dialog must NOT drift position.y (+10px legacy bug).
        self.assertAlmostEqual(y_before, y_after, delta=0.5, msg="Closing dialog drifted player y position")

        # Exercise Escape and numeric hotkey ('1') dialog navigation.
        interact(page)
        self.assertIsNotNone(get_snapshot(page)["activeDialog"])
        page.keyboard.press("Escape")
        page.wait_for_timeout(100)
        self.assertIsNone(get_snapshot(page)["activeDialog"], "Escape must close active dialog cleanly")
        interact(page)
        page.keyboard.press("1")
        page.wait_for_timeout(120)
        advance_dialog_queue(page, page=page, max_steps=6)
        self.assertAlmostEqual(y_before, float(get_snapshot(page)["state"]["y"]), delta=0.5)

    def test_T1_UI_03_mobile_390x844_touch_controls_and_action(self) -> None:
        _, page, _ = self.new_context("mobile")
        self.open_app(page, "?seed=113")
        s0 = start_sibling(page, "elliot")["state"]
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        assert_touch_targets_unobstructed(page, min_height_px=32)

        x0 = float(s0["x"])
        tap_touch_control(page, "right", hold_ms=260)
        s1 = get_snapshot(page)["state"]
        self.assertGreater(float(s1["x"]), x0, "Mobile right touch control must move player right")
        tap_touch_control(page, "action", hold_ms=100)

    def test_T1_UI_04_audio_first_gesture_unlock_sliders_and_mute(self) -> None:
        _, page, _ = self.new_context("desktop")
        page.add_init_script(
            """(() => {
              window.__AUDIO_STATES__ = [];
              const Orig = window.AudioContext || window.webkitAudioContext;
              if (!Orig) return;
              class WrappedAudioContext extends Orig {
                constructor(...args) {
                  super(...args);
                  window.__AUDIO_STATES__.push({ at: 'create', state: this.state });
                }
              }
              window.AudioContext = WrappedAudioContext;
            })();"""
        )
        self.open_app(page, "?seed=114")
        before = page.evaluate("() => window.__AUDIO_STATES__ || []")
        # Bug #16: no actively running AudioContext before first user gesture.
        self.assertFalse(any(x.get("state") == "running" for x in before))

        start_sibling(page, "asher")
        open_settings(page)
        music_slider = locate_first(
            page,
            [
                ("testid:audio-music-slider", lambda t: t.get_by_test_id("audio-music-slider")),
                ("role:slider:music", lambda t: t.get_by_role("slider", name=re.compile(r"music", re.I))),
            ],
            "Music volume slider",
        )
        sfx_slider = locate_first(
            page,
            [
                ("testid:audio-sfx-slider", lambda t: t.get_by_test_id("audio-sfx-slider")),
                ("role:slider:sfx", lambda t: t.get_by_role("slider", name=re.compile(r"sfx|sound", re.I))),
            ],
            "SFX volume slider",
        )
        music_max = music_slider.get_attribute("max") or "1"
        sfx_max = sfx_slider.get_attribute("max") or "1"
        music_slider.fill("0")
        self.assertEqual(float(music_slider.input_value()), 0.0)
        music_slider.fill(music_max)
        self.assertEqual(float(music_slider.input_value()), float(music_max))
        sfx_slider.fill("0")
        self.assertEqual(float(sfx_slider.input_value()), 0.0)
        sfx_slider.fill(sfx_max)
        self.assertEqual(float(sfx_slider.input_value()), float(sfx_max))
        mute_btn = locate_first(
            page,
            [
                ("testid:audio-mute-toggle", lambda t: t.get_by_test_id("audio-mute-toggle")),
                ("role:button:mute", lambda t: t.get_by_role("button", name=re.compile(r"mute|audio", re.I))),
            ],
            "Mute toggle button",
        )
        mute_btn.click()
        self.assertTrue(bool(page.evaluate("() => window.__FAMILY_RPG_DEBUG__.isAudioMuted()")))
        page.reload(wait_until="domcontentloaded")
        self.assertTrue(bool(page.evaluate("() => window.__FAMILY_RPG_DEBUG__.isAudioMuted()")))

    def test_T1_UI_05_host_toggle_audio_sync_in_shenanigans_iframe(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, seed=115)
        start_sibling(game_frame, "asher")

        host_page.evaluate("() => window.__MOCK_HOST__.toggleAudio(true)")
        self.assertTrue(wait_for_audio_muted(game_frame, True, timeout_ms=2000))

        host_page.evaluate("() => window.__MOCK_HOST__.toggleAudio(false)")
        self.assertFalse(wait_for_audio_muted(game_frame, False, timeout_ms=2000))

    def test_T1_UI_06_pause_help_and_restart_without_reload(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=116")
        start_sibling(page, "asher")

        open_drawer(page, "pause")
        self.assertEqual(get_snapshot(page)["screen"], "paused")
        p0 = get_snapshot(page)["state"]
        page.keyboard.down("d")
        page.wait_for_timeout(200)
        page.keyboard.up("d")
        p1 = get_snapshot(page)["state"]
        self.assertEqual(p0["x"], p1["x"], "Movement must freeze while paused")

        help_btn = locate_first(
            page,
            [("role:button:help", lambda t: t.get_by_role("button", name=re.compile(r"help|instruction|control", re.I)))],
            "Help button inside pause menu",
        )
        help_btn.click()
        help_txt = get_dialog_overlay(page).inner_text()
        for word in ("Mom", "Dad", "Church"):
            self.assertRegex(help_txt, re.compile(word, re.I), f"Help modal should mention {word}")
        page.keyboard.press("Escape")
        page.wait_for_timeout(80)

        restart_btn = locate_first(
            page,
            [("role:button:title", lambda t: t.get_by_role("button", name=re.compile(r"title|new\s*run|restart", re.I)))],
            "Return to Title / Restart button",
        )
        restart_btn.click()
        self.assertEqual(get_snapshot(page)["screen"], "title")
