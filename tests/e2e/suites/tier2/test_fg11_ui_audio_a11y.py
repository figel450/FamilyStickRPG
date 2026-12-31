"""Tier 2 FG-11 Boundaries: Key Storm, Mobile Overflow, Touch Sizing, Audio Limits & ARIA (T2-UI-01..06)."""

from __future__ import annotations

import re

from helpers.actions import (
    debug_warp,
    interact,
    locate_first,
    open_drawer,
    open_settings,
    start_sibling,
    wait_for_audio_muted,
)
from helpers.assertions import assert_no_horizontal_overflow, assert_touch_targets_unobstructed
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG11UIAudioA11yBoundaries(E2ETestCase):
    def test_T2_UI_01_rapid_key_storm_during_dialog_no_softlock(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=301&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "mom")
        interact(page)
        for key in ("Enter", "e", "q", "Escape", "1", "Enter", "Escape"):
            page.keyboard.press(key)
            page.wait_for_timeout(25)
        self.assertEqual(get_snapshot(page)["screen"], "playing")

    def test_T2_UI_02_mobile_390x844_zero_horizontal_overflow_all_screens(self) -> None:
        _, page, _ = self.new_context("mobile")
        self.open_app(page, "?seed=302&debug=1")
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        start_sibling(page, "asher")
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)

        for drawer in ("quests", "skills", "map", "wardrobe", "saves", "settings"):
            open_drawer(page, drawer)
            page.wait_for_timeout(80)
            assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
            page.keyboard.press("Escape")
            page.wait_for_timeout(60)

        debug_warp(page, "home", "wrapped_finale")
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)

    def test_T2_UI_03_mobile_390x844_unobstructed_tap_targets(self) -> None:
        _, page, _ = self.new_context("mobile")
        self.open_app(page, "?seed=303")
        start_sibling(page, "elliot")
        assert_touch_targets_unobstructed(page, min_height_px=32)

    def test_T2_UI_04_audio_volume_slider_boundaries(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=304")
        start_sibling(page, "asher")
        open_settings(page)
        music_slider = locate_first(
            page,
            [("testid:audio-music-slider", lambda t: t.get_by_test_id("audio-music-slider")),
             ("role:slider:music", lambda t: t.get_by_role("slider", name=re.compile(r"music", re.I)))],
            "Music slider",
        )
        sfx_slider = locate_first(
            page,
            [("testid:audio-sfx-slider", lambda t: t.get_by_test_id("audio-sfx-slider")),
             ("role:slider:sfx", lambda t: t.get_by_role("slider", name=re.compile(r"sfx|sound", re.I)))],
            "SFX slider",
        )
        for label, slider in (("music", music_slider), ("sfx", sfx_slider)):
            min_v = float(slider.get_attribute("min") or "0")
            max_v = float(slider.get_attribute("max") or "1")
            slider.fill(str(min_v))
            self.assertEqual(float(slider.input_value()), min_v, f"{label} slider min bound failed")
            slider.fill(str(max_v))
            self.assertEqual(float(slider.input_value()), max_v, f"{label} slider max bound failed")
            # Out-of-range assignment must clamp strictly inside [min, max].
            slider.evaluate(
                """(el, badVal) => {
                  el.value = String(badVal);
                  el.dispatchEvent(new Event('input', { bubbles: true }));
                  el.dispatchEvent(new Event('change', { bubbles: true }));
                }""",
                "-50",
            )
            self.assertGreaterEqual(float(slider.input_value()), min_v, f"{label} slider failed lower clamp")
            slider.evaluate(
                """(el, badVal) => {
                  el.value = String(badVal);
                  el.dispatchEvent(new Event('input', { bubbles: true }));
                  el.dispatchEvent(new Event('change', { bubbles: true }));
                }""",
                "999",
            )
            self.assertLessEqual(float(slider.input_value()), max_v, f"{label} slider failed upper clamp")

        # Verify app handles missing/throwing AudioContext gracefully without uncaught errors.
        _, no_audio_page, _ = self.new_context("desktop")
        no_audio_page.add_init_script(
            """(() => {
              delete window.AudioContext;
              window.webkitAudioContext = function() { throw new Error('AudioContext disabled'); };
            })();"""
        )
        self.open_app(no_audio_page, "?seed=304")
        start_sibling(no_audio_page, "asher")
        open_settings(no_audio_page)
        self.assertEqual(get_snapshot(no_audio_page)["screen"], "playing")

    def test_T2_UI_05_host_toggle_audio_rapid_flip_stays_synced(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, seed=305)
        start_sibling(game_frame, "asher")
        open_settings(game_frame)
        mute_btn = locate_first(
            game_frame,
            [("testid:audio-mute-toggle", lambda t: t.get_by_test_id("audio-mute-toggle")),
             ("role:button:mute", lambda t: t.get_by_role("button", name=re.compile(r"mute|audio", re.I)))],
            "Mute toggle button inside settings",
        )
        for state in (True, False, True, False, True):
            host_page.evaluate("(m) => window.__MOCK_HOST__.toggleAudio(m)", state)
            self.assertEqual(wait_for_audio_muted(game_frame, state, timeout_ms=2000), state)
            aria = mute_btn.get_attribute("aria-pressed") or mute_btn.get_attribute("aria-checked")
            if aria is not None:
                self.assertEqual(aria.lower() == "true", state, f"Mute toggle ARIA out of sync with toggleAudio({state})")

    def test_T2_UI_06_keyboard_focus_and_aria_dialog_labels(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=306&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "mom")
        interact(page)
        dialog = locate_first(
            page,
            [("role:dialog", lambda t: t.get_by_role("dialog")),
             ("testid:dialog-overlay", lambda t: t.get_by_test_id("dialog-overlay"))],
            "Accessible dialog container",
        )
        self.assertTrue(dialog.is_visible())
        for _ in range(5):
            page.keyboard.press("Tab")
            inside = page.evaluate(
                """() => {
                  const dlg = document.querySelector('[role="dialog"], [data-testid="dialog-overlay"]');
                  return Boolean(dlg && document.activeElement && dlg.contains(document.activeElement));
                }"""
            )
            self.assertTrue(inside, "Keyboard Tab focus escaped open dialog container")
        unnamed_btns = page.evaluate(
            """() => Array.from(document.querySelectorAll('button')).filter((b) => {
              const st = getComputedStyle(b);
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const name = (b.getAttribute('aria-label') || b.textContent || '').trim();
              return name.length === 0;
            }).length"""
        )
        self.assertEqual(unnamed_btns, 0, "All visible buttons must expose non-empty accessible names")
