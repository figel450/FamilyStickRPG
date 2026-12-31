"""Typed debug-snapshot contract helpers and loud CONTRACT_MISSING assertions."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Iterable

REPO_ROOT = Path(__file__).resolve().parents[3]

EXPECTED_COSMETIC_CATEGORIES = frozenset(
    {
        "hat",
        "outfit",
        "trail",
        "emote",
        "treehouse_led",
        "treehouse_poster",
        "treehouse_decor",
        "dog_gear",
        "ui_theme",
        "title_badge",
    }
)

GAMEPLAY_STAT_KEYS: tuple[str, ...] = (
    "energy",
    "maxEnergy",
    "fun",
    "intel",
    "strength",
    "crafting",
    "dollars",
    "xp",
    "level",
    "skillPoints",
)

REQUIRED_SNAPSHOT_TOP_KEYS: tuple[str, ...] = (
    "screen",
    "platformMode",
    "state",
    "activeDialog",
    "shaniCoins",
    "recentPostMessages",
)

REQUIRED_STATE_CORE_KEYS: tuple[str, ...] = (
    "version",
    "seed",
    "character",
    "activeSibling",
    "day",
    "daysLimit",
    "clockMinutes",
    "energy",
    "maxEnergy",
    "fun",
    "intel",
    "strength",
    "crafting",
    "dollars",
    "xp",
    "level",
    "skillPoints",
    "unlockedSkills",
    "district",
    "x",
    "y",
    "facing",
    "companion",
    "buffs",
    "inventory",
    "treehouse",
    "quests",
    "dailyBounties",
    "collectibles",
    "foodRatings",
    "printsCompleted",
    "achievements",
    "ownedCosmetics",
    "equippedCosmetics",
    "ngPlusLevel",
    "mutators",
    "activeBattle",
    "activeMinigame",
)

VALID_COSMETIC_ID_RE = re.compile(r"^cosmetic_[a-zA-Z0-9_-]+\Z")
BANNED_COSMETIC_TOKEN_RE = re.compile(
    r"(?:reviv(?:e|er)|power[_-]?up|second[_-]?chance|extra[_-]?li[vf]e|boost|"
    r"double[_-]?xp|(?:x\d+|\d+x)[_-]?xp|(?:^|[_-])(?:xp|hp|buff|perk)\d*(?:[_-]|$))",
    re.IGNORECASE,
)
FORBIDDEN_COSMETIC_KEY_RE = re.compile(
    r"(?:\A(?!gameplayEffect\Z)[\s\S]*?(?i:gameplay[\s_.-]*effect))"
    r"|(?:^|[_-]|(?<=[a-z0-9])(?=[A-Z]))"
    r"(?i:bonus|stats?|damage|dmg|energy|xp|exp|speed|spd|strength|str|intel|crafting|"
    r"dollars?|cash|money|crit|heal|hp|health|armor|defense|attack|buff|perk|"
    r"reviv(?:e|er)|power[_-]?ups?|extra[_-]?li[vf]es?|boost(?:er)?s?|second[_-]?chances?|"
    r"multiplier)"
    r"(?:$|[_-]|(?=[A-Z]))"
)
SEMVER_RE = re.compile(
    r"^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)"
    r"(?:-(?:(?:0|[1-9][0-9]*|[0-9]*[a-zA-Z-][0-9a-zA-Z-]*)"
    r"(?:\.(?:0|[1-9][0-9]*|[0-9]*[a-zA-Z-][0-9a-zA-Z-]*))*))?"
    r"(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?\Z",
    re.ASCII,
)


def is_banned_cosmetic_id(item_id: str) -> bool:
    if not isinstance(item_id, str) or not re.match(r"^[a-zA-Z0-9_-]+\Z", item_id):
        return True
    normalized = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", item_id)
    return bool(BANNED_COSMETIC_TOKEN_RE.search(normalized))


class ContractMissingError(AssertionError):
    """Raised whenever an expected app UI, bridge, snapshot, or SDK contract is absent."""

    def __init__(self, message: str) -> None:
        prefix = "CONTRACT_MISSING: "
        full = message if message.startswith(prefix) else prefix + message
        super().__init__(full)


def find_repo_root() -> Path:
    return REPO_ROOT


def require_debug_bridge(target: Any) -> dict[str, Any]:
    """Assert ``window.__FAMILY_RPG_DEBUG__`` exists with required read-only API."""
    try:
        info = target.evaluate(
            """() => {
              const b = window.__FAMILY_RPG_DEBUG__;
              if (!b || typeof b !== 'object') return { ok: false, reason: 'missing' };
              return {
                ok: true,
                version: b.version,
                hasGetSnapshot: typeof b.getSnapshot === 'function',
                hasIsAudioMuted: typeof b.isAudioMuted === 'function',
                hasWarpToZone: typeof b.warpToZone === 'function',
                hasSetFastForward: typeof b.setFastForward === 'function',
              };
            }"""
        )
    except Exception as exc:
        raise ContractMissingError(f"Unable to query window.__FAMILY_RPG_DEBUG__: {exc}") from exc

    if not isinstance(info, dict) or not info.get("ok"):
        raise ContractMissingError(
            "window.__FAMILY_RPG_DEBUG__ is undefined (see PROJECT.md §3 testHooks.ts)"
        )
    if not info.get("hasGetSnapshot"):
        raise ContractMissingError("window.__FAMILY_RPG_DEBUG__.getSnapshot() is required")
    if not info.get("hasIsAudioMuted"):
        raise ContractMissingError("window.__FAMILY_RPG_DEBUG__.isAudioMuted() is required")
    version = info.get("version")
    if not isinstance(version, str) or not SEMVER_RE.match(version):
        raise ContractMissingError(
            f"window.__FAMILY_RPG_DEBUG__.version must be a valid semver string, got {version!r}"
        )
    return info


def require_debug_method(target: Any, method_name: str) -> None:
    """Assert a ``?debug=1`` gated helper method is present and callable."""
    info = require_debug_bridge(target)
    key_map = {
        "warpToZone": "hasWarpToZone",
        "setFastForward": "hasSetFastForward",
    }
    flag = key_map.get(method_name)
    if flag is not None:
        present = bool(info.get(flag))
    else:
        present = bool(
            target.evaluate(
                "(name) => Boolean(window.__FAMILY_RPG_DEBUG__ && typeof window.__FAMILY_RPG_DEBUG__[name] === 'function')",
                method_name,
            )
        )
    if not present:
        raise ContractMissingError(
            f"window.__FAMILY_RPG_DEBUG__.{method_name}() is required when ?debug=1 is set"
        )


def get_snapshot(target: Any, *, require_full_state: bool = True) -> dict[str, Any]:
    """Read and validate the read-only debug snapshot from the app."""
    require_debug_bridge(target)
    snap = target.evaluate("() => window.__FAMILY_RPG_DEBUG__.getSnapshot()")
    if not isinstance(snap, dict):
        raise ContractMissingError(
            f"window.__FAMILY_RPG_DEBUG__.getSnapshot() must return an object, got {type(snap).__name__}"
        )
    missing_top = [k for k in REQUIRED_SNAPSHOT_TOP_KEYS if k not in snap]
    if missing_top:
        raise ContractMissingError(f"DebugSnapshot missing top-level keys: {missing_top}")
    if snap["platformMode"] not in ("shenanigans", "local"):
        raise ContractMissingError(
            f"DebugSnapshot.platformMode must be 'shenanigans' or 'local', got {snap['platformMode']!r}"
        )
    if not isinstance(snap["state"], dict):
        raise ContractMissingError("DebugSnapshot.state must be an object")
    if not isinstance(snap["shaniCoins"], dict):
        raise ContractMissingError("DebugSnapshot.shaniCoins must be an object")
    if not isinstance(snap["recentPostMessages"], list):
        raise ContractMissingError("DebugSnapshot.recentPostMessages must be a list")
    if require_full_state:
        require_snapshot_fields(snap, REQUIRED_STATE_CORE_KEYS)
    return snap


def require_snapshot_fields(snap: dict[str, Any], fields: Iterable[str]) -> dict[str, Any]:
    """Assert required fields exist inside ``snap['state']`` and return ``snap['state']``."""
    state = snap.get("state")
    if not isinstance(state, dict):
        raise ContractMissingError("DebugSnapshot.state is missing or not an object")
    missing = [f for f in fields if f not in state]
    if missing:
        raise ContractMissingError(f"DebugSnapshot.state missing required fields: {missing}")
    return state


def assert_cosmetics_only_catalog(
    catalog_items: list[dict[str, Any]],
    *,
    require_category: bool = False,
) -> None:
    """Enforce the strict cosmetics-only invariant on every Shani Coins catalog item."""
    if not isinstance(catalog_items, list) or len(catalog_items) == 0:
        raise ContractMissingError("Cosmetics catalog must be a non-empty list")

    errors: list[str] = []
    for idx, item in enumerate(catalog_items):
        if not isinstance(item, dict):
            errors.append(f"item[{idx}] is not an object")
            continue
        item_id = item.get("id")
        if not isinstance(item_id, str) or not VALID_COSMETIC_ID_RE.match(item_id):
            errors.append(f"item[{idx}] id={item_id!r} must match ^cosmetic_[a-zA-Z0-9_-]+$")
        elif is_banned_cosmetic_id(item_id):
            errors.append(f"item[{idx}] id={item_id!r} contains banned non-cosmetic token")
        if "gameplayEffect" not in item or item["gameplayEffect"] is not None:
            errors.append(
                f"item[{idx}] id={item_id!r} gameplayEffect must explicitly be null, got {item.get('gameplayEffect')!r}"
            )
        if require_category or "category" in item:
            cat = item.get("category")
            if cat not in EXPECTED_COSMETIC_CATEGORIES:
                errors.append(f"item[{idx}] id={item_id!r} invalid category={cat!r}")
        bad_keys = [k for k in item.keys() if isinstance(k, str) and FORBIDDEN_COSMETIC_KEY_RE.search(k)]
        if bad_keys:
            errors.append(f"item[{idx}] id={item_id!r} has forbidden gameplay-stat keys: {bad_keys}")
    if errors:
        raise AssertionError("COSMETICS_ONLY_VIOLATION:\n- " + "\n- ".join(errors))


def assert_stats_unchanged(
    before_state: dict[str, Any],
    after_state: dict[str, Any],
    keys: Iterable[str] = GAMEPLAY_STAT_KEYS,
) -> None:
    """Assert gameplay stats are strictly identical before/after cosmetic actions."""
    diffs: list[str] = []
    for k in keys:
        if k not in before_state or k not in after_state:
            raise ContractMissingError(f"Stat key {k!r} missing from snapshot state during comparison")
        b = before_state[k]
        a = after_state[k]
        if type(b) is not type(a) or b != a:
            diffs.append(f"{k}: {b!r} -> {a!r}")
    if diffs:
        raise AssertionError(
            "COSMETICS_ONLY_VIOLATION: gameplay stats changed after cosmetic action: "
            + ", ".join(diffs)
        )


def assert_no_player_died(mock_host_transcript: dict[str, Any]) -> None:
    """Assert zero ``playerDied`` emissions occurred inside the Shenanigans mock host."""
    if not isinstance(mock_host_transcript, dict):
        raise ContractMissingError("mock_host_transcript must be a dict")
    if "violations" not in mock_host_transcript or not isinstance(mock_host_transcript["violations"], dict):
        raise ContractMissingError("mock_host_transcript.violations must be a dict")
    violations = mock_host_transcript["violations"]
    if "incoming" not in mock_host_transcript or not isinstance(mock_host_transcript["incoming"], list):
        raise ContractMissingError("mock_host_transcript.incoming must be a list")
    incoming = mock_host_transcript["incoming"]
    if "playerDiedCount" not in violations:
        raise ContractMissingError("mock_host_transcript.violations.playerDiedCount is missing")
    raw_count = violations["playerDiedCount"]
    if type(raw_count) is not int:
        raise ContractMissingError(
            f"mock_host_transcript.violations.playerDiedCount must be an int, got {raw_count!r}"
        )
    if raw_count < 0:
        raise ContractMissingError(
            f"mock_host_transcript.violations.playerDiedCount must be >= 0, got {raw_count!r}"
        )
    died_msgs = [m for m in incoming if isinstance(m, dict) and m.get("type") == "playerDied"]
    if raw_count > 0 or died_msgs:
        raise AssertionError(
            f"FATAL_PLAYER_DIED_VIOLATION: playerDiedCount={raw_count}, incoming_hits={len(died_msgs)}"
        )


def require_mock_host(page: Any) -> None:
    ok = page.evaluate(
        "() => Boolean(window.__MOCK_HOST__ && typeof window.__MOCK_HOST__.getTranscript === 'function')"
    )
    if not ok:
        raise ContractMissingError("window.__MOCK_HOST__ is unavailable on mock host page")


def get_game_frame(page: Any, *, timeout_ms: int = 10000) -> Any:
    """Return the Playwright Frame belonging to ``#game-frame`` on ``mock-shenanigans-host.html``."""
    iframe_loc = page.locator("#game-frame")
    try:
        iframe_loc.wait_for(state="attached", timeout=timeout_ms)
    except Exception as exc:
        raise ContractMissingError("#game-frame iframe missing in mock Shenanigans host") from exc

    handle = iframe_loc.element_handle()
    if handle is None:
        raise ContractMissingError("#game-frame element handle is null")
    frame = handle.content_frame()
    if frame is None:
        raise ContractMissingError("#game-frame content_frame() is null")
    return frame


def get_mock_transcript(host_page: Any) -> dict[str, Any]:
    require_mock_host(host_page)
    return host_page.evaluate("() => window.__MOCK_HOST__.getTranscript()")
