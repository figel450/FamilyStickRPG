"""Opaque-box UI interaction helpers (semantic selectors first, data-testid disambiguators)."""

from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Any

from helpers.contracts import ContractMissingError, get_snapshot, require_debug_method


def locate_first(
    target: Any,
    selectors: list[tuple[str, Any]],
    desc: str,
    *,
    timeout_ms: int = 3500,
    must_be_visible: bool = True,
) -> Any:
    """Resolve the first matching semantic or ``data-testid`` locator, else fail loudly."""
    deadline = time.monotonic() + max(0.2, timeout_ms / 1000.0)
    while True:
        for _kind, factory in selectors:
            try:
                loc = factory(target).first
                if loc.count() > 0:
                    if not must_be_visible or loc.is_visible():
                        return loc
            except Exception:
                continue
        if time.monotonic() >= deadline:
            break
        time.sleep(0.08)
    labels = [k for k, _ in selectors]
    raise ContractMissingError(f"Could not locate {desc} (tried: {labels})")


def click_first(
    target: Any,
    selectors: list[tuple[str, Any]],
    desc: str,
    *,
    timeout_ms: int = 3500,
) -> Any:
    loc = locate_first(target, selectors, desc, timeout_ms=timeout_ms)
    loc.click()
    return loc


def start_sibling(target: Any, sibling: str = "asher", *, timeout_ms: int = 4500) -> dict[str, Any]:
    """Start a new run as Asher or Elliot from the title screen."""
    sib = sibling.lower()
    if sib not in ("asher", "elliot"):
        raise ValueError(f"Unsupported sibling: {sibling!r}")
    click_first(
        target,
        [
            (f"testid:start-{sib}", lambda t: t.get_by_test_id(f"start-{sib}")),
            (f"role:button:{sib}", lambda t: t.get_by_role("button", name=re.compile(sib, re.I))),
        ],
        f"title screen {sib.title()} start button",
        timeout_ms=timeout_ms,
    )
    deadline = time.monotonic() + 3.0
    last_snap: dict[str, Any] | None = None
    while time.monotonic() < deadline:
        last_snap = get_snapshot(target)
        if last_snap.get("screen") == "playing":
            return last_snap
        time.sleep(0.06)
    raise ContractMissingError(
        f"Clicking {sib.title()} did not transition DebugSnapshot.screen to 'playing' (got {last_snap and last_snap.get('screen')!r})"
    )


def _kb_page(target: Any) -> Any:
    return target.page if hasattr(target, "page") else target


def hold_move(page: Any, key: str, duration_ms: int = 350) -> None:
    """Hold a keyboard movement key (WASD or Arrow key) cleanly and release."""
    kb = _kb_page(page)
    kb.keyboard.down(key)
    try:
        kb.wait_for_timeout(duration_ms)
    finally:
        kb.keyboard.up(key)


def hold_multi_move(page: Any, keys: list[str], duration_ms: int = 350) -> None:
    """Hold multiple movement keys simultaneously (e.g., diagonal W+D) and release."""
    kb = _kb_page(page)
    for key in keys:
        kb.keyboard.down(key)
    try:
        kb.wait_for_timeout(duration_ms)
    finally:
        for key in reversed(keys):
            kb.keyboard.up(key)


def interact(page: Any, key: str = "e") -> None:
    kb = _kb_page(page)
    kb.keyboard.press(key)
    kb.wait_for_timeout(120)


def get_dialog_overlay(target: Any) -> Any:
    return locate_first(
        target,
        [
            ("testid:dialog-overlay", lambda t: t.get_by_test_id("dialog-overlay")),
            ("role:dialog", lambda t: t.get_by_role("dialog")),
        ],
        "active dialog overlay",
        timeout_ms=2500,
    )


def get_drawer_panel(target: Any, slug: str, *, timeout_ms: int = 2500) -> Any:
    """Locate an open drawer/panel scoped to its container (never falls back to body)."""
    key = slug.lower().strip()
    pattern_map = {
        "quests": r"quest|journal|bount",
        "skills": r"skill|tree|perk",
        "map": r"map|travel|district",
        "wardrobe": r"wardrobe|cosmetic|shop",
        "inventory": r"inventory|bag|items",
        "dex": r"dex|collectible|postcard|catalog",
        "achievements": r"achievement|badge|collectible|postcard",
        "pause": r"pause|menu",
        "settings": r"setting|audio|option",
        "saves": r"save|slot|load",
        "help": r"help|instruction|control",
        "wrapped": r"wrapped|summary|finale",
    }
    rx = re.compile(pattern_map.get(key, re.escape(key)), re.I)
    return locate_first(
        target,
        [
            (f"testid:{key}-drawer", lambda t: t.get_by_test_id(f"{key}-drawer")),
            (f"testid:drawer-{key}", lambda t: t.get_by_test_id(f"drawer-{key}")),
            (f"testid:{key}-panel", lambda t: t.get_by_test_id(f"{key}-panel")),
            (f"role:dialog:{key}", lambda t: t.get_by_role("dialog", name=rx)),
            (f"role:region:{key}", lambda t: t.get_by_role("region", name=rx)),
            ("role:dialog", lambda t: t.get_by_role("dialog")),
        ],
        f"open '{key}' drawer panel",
        timeout_ms=timeout_ms,
    )


def get_overlay_panel(target: Any, *, kind: str = "dialog", timeout_ms: int = 2500) -> Any:
    """Locate an active dialog, minigame, or battle overlay (never falls back to body)."""
    k = kind.lower().strip()
    if k == "dialog":
        return get_dialog_overlay(target)
    if k == "minigame":
        return locate_first(
            target,
            [
                ("testid:minigame-overlay", lambda t: t.get_by_test_id("minigame-overlay")),
                ("css:.minigame-overlay", lambda t: t.locator(".minigame-overlay")),
                (
                    "role:region:minigame",
                    lambda t: t.get_by_role("region", name=re.compile(r"minigame|shootout|chase|math|court|circuit|slurpee|print|rescue|burger|doom", re.I)),
                ),
                ("role:dialog", lambda t: t.get_by_role("dialog")),
            ],
            "active minigame overlay",
            timeout_ms=timeout_ms,
        )
    if k == "battle":
        return locate_first(
            target,
            [
                ("testid:battle-ui", lambda t: t.get_by_test_id("battle-ui")),
                ("testid:combat-overlay", lambda t: t.get_by_test_id("combat-overlay")),
                ("role:region:battle", lambda t: t.get_by_role("region", name=re.compile(r"battle|combat|boss|hamburger", re.I))),
                ("role:dialog", lambda t: t.get_by_role("dialog")),
            ],
            "active battle overlay",
            timeout_ms=timeout_ms,
        )
    if k == "hud":
        return locate_first(
            target,
            [
                ("testid:hud", lambda t: t.get_by_test_id("hud")),
                ("testid:stats-bar", lambda t: t.get_by_test_id("stats-bar")),
                ("css:header", lambda t: t.locator("header")),
                ("role:status", lambda t: t.get_by_role("status")),
            ],
            "HUD status panel",
            timeout_ms=timeout_ms,
        )
    raise ValueError(f"Unsupported overlay kind: {kind!r}")


def wait_for_audio_muted(target: Any, expected: bool, *, timeout_ms: int = 2000) -> bool:
    """Poll ``window.__FAMILY_RPG_DEBUG__.isAudioMuted()`` until it matches ``expected``."""
    deadline = time.monotonic() + max(0.1, timeout_ms / 1000.0)
    last_val: Any = None
    while time.monotonic() < deadline:
        last_val = target.evaluate("() => window.__FAMILY_RPG_DEBUG__.isAudioMuted()")
        if bool(last_val) is bool(expected):
            return bool(last_val)
        time.sleep(0.03)
    raise AssertionError(
        f"Timed out after {timeout_ms}ms waiting for isAudioMuted() == {expected!r} (last={last_val!r})"
    )


def wait_for_host_message_count(
    host_page: Any,
    msg_types: tuple[str, ...],
    min_count: int,
    *,
    timeout_ms: int = 5000,
) -> list[dict[str, Any]]:
    """Poll ``window.__MOCK_HOST__.getTranscript().incoming`` until ``min_count`` messages arrive."""
    type_set = set(msg_types)
    deadline = time.monotonic() + max(0.1, timeout_ms / 1000.0)
    matched: list[dict[str, Any]] = []
    while time.monotonic() < deadline:
        transcript = host_page.evaluate("() => window.__MOCK_HOST__.getTranscript()")
        incoming = transcript.get("incoming", []) if isinstance(transcript, dict) else []
        matched = [m for m in incoming if isinstance(m, dict) and m.get("type") in type_set]
        if len(matched) >= min_count:
            return matched
        time.sleep(0.05)
    raise AssertionError(
        f"Timed out after {timeout_ms}ms waiting for >= {min_count} host messages in {msg_types!r} (got {len(matched)})"
    )


def advance_dialog_queue(
    target: Any,
    page: Any | None = None,
    *,
    max_steps: int = 15,
    prefer_option: int | None = None,
) -> list[dict[str, Any]]:
    """Step through FIFO queued dialogs recording each title and body without blind drops."""
    seen: list[dict[str, Any]] = []
    for _ in range(max_steps):
        snap = get_snapshot(target, require_full_state=False)
        dlg = snap.get("activeDialog")
        if dlg is None:
            break
        seen.append(dict(dlg))
        if prefer_option is not None and int(dlg.get("optionCount", 0) or 0) > prefer_option:
            opt_loc = locate_first(
                target,
                [
                    (
                        f"testid:dialog-option-{prefer_option}",
                        lambda t: t.get_by_test_id(f"dialog-option-{prefer_option}"),
                    ),
                    (
                        "role:dialog-button",
                        lambda t: t.get_by_role("dialog").get_by_role("button").nth(prefer_option),
                    ),
                ],
                f"dialog option {prefer_option}",
                timeout_ms=1500,
            )
            opt_loc.click()
        elif page is not None:
            _kb_page(page).keyboard.press("Enter")
        else:
            btn = locate_first(
                target,
                [
                    ("testid:dialog-option-0", lambda t: t.get_by_test_id("dialog-option-0")),
                    ("role:dialog-button", lambda t: t.get_by_role("dialog").get_by_role("button").first),
                ],
                "dialog advance button",
                timeout_ms=1500,
            )
            btn.click()
        if page is not None:
            _kb_page(page).wait_for_timeout(80)
        else:
            time.sleep(0.08)
    return seen


def open_drawer(target: Any, name: str, *, timeout_ms: int = 3000) -> Any:
    """Open a HUD drawer (quests, skills, map, wardrobe, inventory, dex, achievements, pause)."""
    slug = name.lower().strip()
    pattern_map = {
        "quests": r"quest|journal",
        "skills": r"skill|tree",
        "map": r"map|travel",
        "wardrobe": r"wardrobe|cosmetic|shop",
        "inventory": r"inventory|bag|items",
        "dex": r"dex|collectible|postcard|catalog",
        "achievements": r"achievement|badge|collectible",
        "pause": r"pause|menu",
        "settings": r"setting|audio|option",
        "saves": r"save|slot|load",
        "help": r"help|instruction|control",
    }
    rx = re.compile(pattern_map.get(slug, re.escape(slug)), re.I)
    return click_first(
        target,
        [
            (f"testid:hud-btn-{slug}", lambda t: t.get_by_test_id(f"hud-btn-{slug}")),
            (f"testid:btn-{slug}", lambda t: t.get_by_test_id(f"btn-{slug}")),
            (f"role:button:{slug}", lambda t: t.get_by_role("button", name=rx)),
        ],
        f"HUD button for {slug}",
        timeout_ms=timeout_ms,
    )


def open_settings(target: Any) -> Any:
    return open_drawer(target, "settings")


def fast_travel(target: Any, zone_name: str) -> None:
    """Open Fast-Travel Map and select the named district or zone pin."""
    open_drawer(target, "map")
    click_first(
        target,
        [
            (
                f"role:button:{zone_name}",
                lambda t: t.get_by_role("button", name=re.compile(re.escape(zone_name), re.I)),
            ),
            (
                f"testid:map-pin-{zone_name.lower().replace(' ', '-')}",
                lambda t: t.get_by_test_id(f"map-pin-{zone_name.lower().replace(' ', '-')}"),
            ),
        ],
        f"fast-travel pin '{zone_name}'",
        timeout_ms=3500,
    )


def buy_and_equip_cosmetic(target: Any, cosmetic_id: str) -> None:
    """Purchase and equip a cosmetic item inside the Wardrobe UI."""
    buy_btn = locate_first(
        target,
        [
            (f"testid:cosmetic-buy-{cosmetic_id}", lambda t: t.get_by_test_id(f"cosmetic-buy-{cosmetic_id}")),
            (
                f"card-buy:{cosmetic_id}",
                lambda t: t.get_by_test_id(f"cosmetic-card-{cosmetic_id}").get_by_role(
                    "button", name=re.compile(r"buy|purchase", re.I)
                ),
            ),
        ],
        f"buy button for {cosmetic_id}",
    )
    buy_btn.click()
    equip_btn = locate_first(
        target,
        [
            (f"testid:cosmetic-equip-{cosmetic_id}", lambda t: t.get_by_test_id(f"cosmetic-equip-{cosmetic_id}")),
            (
                f"card-equip:{cosmetic_id}",
                lambda t: t.get_by_test_id(f"cosmetic-card-{cosmetic_id}").get_by_role(
                    "button", name=re.compile(r"equip", re.I)
                ),
            ),
        ],
        f"equip button for {cosmetic_id}",
    )
    equip_btn.click()


def debug_warp(target: Any, district_id: str, zone_id: str) -> dict[str, Any]:
    """Warp cleanly via ``?debug=1`` gated ``warpToZone`` bridge method."""
    require_debug_method(target, "warpToZone")
    target.evaluate(
        "([d, z]) => window.__FAMILY_RPG_DEBUG__.warpToZone(d, z)",
        [district_id, zone_id],
    )
    return get_snapshot(target)


def debug_fast_forward(target: Any, minutes_or_step: int | dict[str, Any]) -> dict[str, Any]:
    """Advance deterministic clock/timers via ``?debug=1`` gated ``setFastForward``."""
    require_debug_method(target, "setFastForward")
    target.evaluate(
        "(arg) => window.__FAMILY_RPG_DEBUG__.setFastForward(arg)",
        minutes_or_step,
    )
    return get_snapshot(target)


def complete_home_depot_shift(target: Any, *, timeout_s: float = 18.0) -> dict[str, Any]:
    """Play through the active Home Depot Work Shift minigame by sorting matching bins."""
    sku_to_label = {
        "NAILS": "Nails",
        "SCREWS": "Screws",
        "LUMBER": "Lumber",
        "FILAMENT": "Filament",
    }
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        snap = get_snapshot(target)
        if snap["state"].get("activeMinigame") is None:
            return snap
        overlay = get_overlay_panel(target, kind="minigame", timeout_ms=1500)
        txt = overlay.inner_text()
        m = re.search(r"Order:\s*\d+x\s*(NAILS|SCREWS|LUMBER|FILAMENT)", txt, re.I)
        label = sku_to_label.get(m.group(1).upper(), "Nails") if m else "Nails"
        btn = overlay.get_by_role("button", name=re.compile(rf"Pick {label} bin|^{label}$", re.I)).first
        if btn.count() > 0 and btn.is_visible():
            btn.click()
        time.sleep(0.42)
    raise AssertionError(f"Home Depot shift did not complete within {timeout_s}s")


def earn_dollars_via_home_depot(target: Any, min_dollars: float, *, max_shifts: int = 3) -> dict[str, Any]:
    """Genuinely earn dollars by warping to Home Depot and completing work shift minigames."""
    snap = get_snapshot(target)
    if float(snap["state"]["dollars"]) >= min_dollars:
        return snap
    for _ in range(max_shifts):
        if float(get_snapshot(target)["state"]["dollars"]) >= min_dollars:
            break
        debug_warp(target, "downtown", "home_depot")
        interact(target)
        locate_first(
            target,
            [("role:button:shift", lambda t: t.get_by_role("button", name=re.compile(r"work.*shift|shift", re.I)))],
            "Home Depot Work Shift button",
        ).click()
        snap = complete_home_depot_shift(target)
    return snap


def tap_touch_control(target: Any, control: str, *, hold_ms: int = 180) -> None:
    """Press and genuinely hold a mobile touch control (``up|down|left|right|action``)."""
    c = control.lower()
    testid = "touch-action" if c == "action" else f"touch-dpad-{c}"
    btn = locate_first(
        target,
        [
            (f"testid:{testid}", lambda t: t.get_by_test_id(testid)),
            (f"role:button:{c}", lambda t: t.get_by_role("button", name=re.compile(c, re.I))),
        ],
        f"mobile touch control '{c}'",
        timeout_ms=3000,
    )
    box = btn.bounding_box()
    if box and hold_ms > 0:
        kb = _kb_page(target)
        cx = box["x"] + box["width"] / 2.0
        cy = box["y"] + box["height"] / 2.0
        kb.mouse.move(cx, cy)
        kb.mouse.down()
        try:
            kb.wait_for_timeout(hold_ms)
        finally:
            kb.mouse.up()
        return
    btn.tap()
    if hold_ms > 0:
        time.sleep(hold_ms / 1000.0)


def capture_screenshot(page: Any, name: str, out_dir: Path | str) -> Path:
    """Save a viewport PNG capture inside ``out_dir`` (never ``/tmp`` or ``dist/``)."""
    safe_name = re.sub(r"[^A-Za-z0-9_.-]+", "_", name).strip("_") or "capture"
    if not safe_name.endswith(".png"):
        safe_name += ".png"
    target_dir = Path(out_dir)
    target_dir.mkdir(parents=True, exist_ok=True)
    out_path = target_dir / safe_name
    page.screenshot(path=str(out_path))
    if not out_path.is_file() or out_path.stat().st_size <= 0:
        raise AssertionError(f"Screenshot capture failed or empty: {out_path}")
    return out_path
