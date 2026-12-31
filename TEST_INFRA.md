# TEST_INFRA — Family Stick RPG: Treehouse Legends (E2E Testing Infrastructure)

**Track:** Parallel Dual-Track Opaque-Box E2E Verification (`tests/e2e/`)  
**Target Repo:** `/home/antigravity/figel450/FamilyStickRPG` (built `dist/` or `--base-url`)  
**Hands-Off Boundary:** Zero modifications to `src/`, `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `shenanigans-integration/`, or Retro Doom files in `Google-AI-Studio/app/`.  
**Privacy & Security Invariant:** Zero secrets, zero raw email addresses, zero Dreamlo credentials, zero external CDN `<script>` tags, zero `innerHTML` with untrusted inputs, zero `playerDied` emissions, `arcadePowerup` ignored, strict `gameplayEffect: null` for all Shani Coins items.

---

## 1. Runtime & Zero-Dependency Stack

Verified directly on the VM runtime:
- **Interpreter:** Python `3.12.16` (`/opt/pyenv/shims/python3`)
- **Browser Automation:** Playwright `1.65.2` (`playwright.sync_api`, incl. `context.route_web_socket`)
  - *Note:* Node `v22.23.5` has **no** `playwright` or `playwright-core` installed, and global `/opt/pipx/bin/pytest` runs inside an isolated pipx venv that **cannot** import `playwright`. Using Python stdlib `unittest` + `playwright.sync_api` requires **zero installs** and **zero changes to root `package.json`**.
- **Browser:** Pre-installed Playwright Chromium (`/opt/ms-playwright/chromium-1255`, `159.0.8154.6`) launched with `--no-sandbox --disable-dev-shm-usage`; optional override via `E2E_CHROME_EXECUTABLE=/usr/bin/google-chrome` (`158.0.8127.36`).
- **Local Server:** Python stdlib `http.server.ThreadingHTTPServer` on `127.0.0.1:0` (ephemeral port) enforcing verbatim Shenanigans CSP + `X-Frame-Options: SAMEORIGIN`.
- **Contact Sheets:** Python `Pillow 13.0.0` (`PIL`) with `/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf` (`ImageFont.load_default()` fallback).

---

## 2. Directory Layout (`/home/antigravity/figel450/FamilyStickRPG/tests/e2e/`)

```text
tests/e2e/
├── README.md                              # CLI usage, env vars, contract reconciliation notes
├── run_e2e.py                             # Unified CLI runner (--dist | --base-url, --tier, --viewport, --scan-only, --selftest, --json-report)
├── server.py                              # CSP-enforcing static HTTP + optional --base-url proxy + traversal defense
├── mock-shenanigans-host.html             # Same-origin sandboxed iframe host (exact ArcadeMenu postMessage contract)
├── spoof-sender.html                      # Opaque-origin iframe probe (sandbox="allow-scripts") for cross-origin rejection tests
├── security_guards.py                     # CSP violation init script, non-localhost HTTP/WS blocker, pageerror/console traps
├── security_scan.py                       # Redacted static bundle scanner (zero secret/email echo)
├── contact_sheet.py                       # Pillow 13.0.0 aspect-preserving 1440x900 + 390x844 contact-sheet generator
├── helpers/
│   ├── __init__.py
│   ├── contracts.py                       # Typed DebugSnapshot validation & loud CONTRACT_MISSING assertions
│   ├── browser.py                         # Desktop (1440x900) & Mobile (390x844 touch) context fixtures + E2EServer manager
│   ├── actions.py                         # Opaque-box UI helpers (start, move, interact, FIFO dialog stepper, map, drawers, debug helpers)
│   └── assertions.py                      # DPR aspect ratio, mobile overflow, tap targets, hollow-glyph scan, XSS probe, canvas checks
├── suites/
│   ├── __init__.py
│   ├── tier1/                             # 12 files — 67 isolated happy-path tests (T1-BOOT-01 .. T1-SEC-05)
│   ├── tier2/                             # 12 files — 74 boundary/corner/security tests (T2-BOOT-01 .. T2-SEC-08)
│   ├── tier3/test_pairwise.py             # 14 cross-feature pairwise tests (T3-PAIR-01 .. T3-PAIR-14)
│   └── tier4/                             # 12 complete scripted end-to-end journeys (T4-J01 .. T4-J12)
│       ├── test_journeys_01_06.py
│       └── test_journeys_07_12.py
├── artifacts/                             # Runtime PNG captures & contact sheets (NOT committed, never in /tmp or dist/)
└── _selftest/                             # STRICTLY ISOLATED — NEVER discovered by real-app unittest runs!
    ├── selftest_app.html                  # Dummy fixture (visible banner: HARNESS SELF-TEST FIXTURE — NOT FAMILY STICK RPG)
    └── selftest_harness.py                # Proves CSP blocking, traversal guard, traps, spoof, XSS/overflow/glyph detectors, contact sheets, scanner
```

---

## 3. Verbatim Shenanigans CSP & Mock Host Contract

### 3.1 Exact HTTP Headers (`server.py` on Every Response, Incl. 403/404/Proxied)
```text
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' data: blob:; connect-src 'self' blob: data: ws: wss:; frame-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'
X-Frame-Options: SAMEORIGIN
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Cache-Control: no-store
```
- Serves `/__e2e__/mock-shenanigans-host.html`, `/__e2e__/spoof-sender.html`, `/__e2e__/health`, `/public/games/family-stick-rpg/*` alias (1:1 Shenanigans URL parity), and `/` from `--dist` or fixed `--base-url` proxy.
- `/__e2e__/_selftest/*` is **disabled (404)** unless `--selftest` is explicitly passed.
- Double-percent-decode & symlink-safe `Path.is_relative_to()` path-traversal protection; real `404` for missing assets (no blind SPA fallback).
- Explicit RFC MIME map (`.js`/`.mjs` → `text/javascript; charset=utf-8`, `.wasm`, `.svg`, `.json`, fonts, audio).

### 3.2 `mock-shenanigans-host.html` Protocol & Security Traps
- Same-origin `<iframe id="game-frame" sandbox="allow-scripts allow-same-origin" allow="autoplay">` (intentionally omits `allow-modals`, `allow-popups`, `allow-top-navigation`, `allow-forms`).
- Strict inbound guard: `event.origin === window.location.origin && event.source === iframe.contentWindow`.
- Pure local HTML/CSS/JS — zero external CDNs, zero raw emails (synthetic user `test_sibling`), zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`eval`/`new Function`.
- Single-use rotating `sessionToken` (`tok_1`, `tok_2`, …):
  - `REQUEST_SESSION` → `SESSION_INFO` (`{ sessionToken, user: { id, username, coins } }`; anon/0 when `?tier=quarantined`)
  - `getCoins` → `coinsUpdated`
  - `earnCoins` / `COIN_DROP` → validates snake_case `session_token`, finite non-negative `amount`, idempotency key, configurable `perCallCap`/`dailyCap` warnings (+ optional `strictCaps=1`), credits balance, rotates token, replies `SESSION_INFO` + `coinsUpdated`
  - `spendCoins` → **FATAL block** if `!item_id.startsWith('cosmetic_')`, token-boundary banned word (`revive`/`powerup`/`second_chance`/`extra_life`/`booster` — never false-positiving `cosmetic_skip_zucchini_tee`), or non-null `gameplayEffect`; validates finite positive `amount`, idempotency cache, insufficient balance → replies `spendCoinsResult` (+ `coinsUpdated` on success)
  - `SUBMIT_SCORE` / `gameScore` / `GAME_OVER` / `shareScore` → validates token & finite non-negative score, rotates token
  - `SHENANIGANS_SDK_INIT` / `SHENANIGANS_GET_CONTEXT` → replies `SHENANIGANS_SDK_CONTEXT` + `SHENANIGANS_USER_CONTEXT`
  - `SHENANIGANS_SEND_NOTIFICATION` / `sendGameNotification` → redacts PII check, replies `SHENANIGANS_NOTIFICATION_RESULT`
  - `SHENANIGANS_SET_SUBPATH` → updates via `textContent` (immune to XSS)
  - `SHENANIGANS_SPECTATE_FRAME` → records metadata/length only (no raw data URL retained)
  - Voice overlay events (`menuOpen`/`inMenu`/`shopOpen` ↔ `gameStart`/`gamePlaying`/`gameResume`/`menuClosed`)
  - **`playerDied` FATAL DETECTOR** (`violations.playerDiedCount++`, revive blocked!)
- Programmatic API `window.__MOCK_HOST__`: `injectArcadePowerup(powerup, extra)`, `toggleAudio(muted)`, `injectSpoofedCrossOriginCheck()`, `sendRawToGame(payload)`, `getTranscript()`, `getBalance()`, `getCurrentToken()`, `getViolations()`, `setBalance(n)`, `resetState(overrides)`, `waitForMessage(type, timeoutMs)`.

### 3.3 Static Redacted Security Scanner (`security_scan.py`)
Scans `dist/`, `src/`, `shenanigans-integration/` (never echoing matched secret/email literals — output format `file:line [SEV] RULE_ID <redacted len=N>`):
- `DREAMLO_URL`, `DREAMLO_CODE`, `RAW_EMAIL` (skips `@2x.png`), `EXTERNAL_SCRIPT_CDN`, `EXTERNAL_STYLESHEET_CDN`, `PLAINTEXT_HTTP_URL` (allowlists loopback & SVG/MathML namespaces), `UNSAFE_INNER_HTML`, `EVAL_NEW_FUNCTION`, `PLAYER_DIED_EMIT` (`src/`/`dist/` only), `HARDCODED_SECRET_TOKEN`, `NON_NULL_GAMEPLAY_EFFECT` (`src/content/cosmetics.ts`).

---

## 4. Complete Feature Inventory Traceability (25 / 25 Mapped)

| # | `PROJECT.md` Feature | Milestone | Test IDs |
|---|---|---|---|
| 1 | Legacy Backup & Toolchain (`base: './'`, CSP, zero Dreamlo/CDN) | M1 | `T1-SEC-05`, `T2-SEC-05`, `T2-SEC-06`, `T2-SEC-07`, `T4-J11` |
| 2 | Core Fixed-dt Engine (seeded PRNG, single-loop, collisions) | M1 | `T1-BOOT-02`, `T1-CORE-01`, `T1-WORLD-02`, `T2-BOOT-05`, `T2-CORE-01..03` |
| 3 | Time, Calendar & Sleep v2 (late-night, blackout fix, no negative days) | M1 | `T1-CORE-02..04`, `T2-CORE-04..06`, `T3-PAIR-03` |
| 4 | Stats, Clamped Fun & XP/Levels (`+0..+50%`, `-0..30%`, `crafting`, Lv 1–30) | M1 | `T1-CORE-05..06`, `T2-CORE-07`, `T3-PAIR-03`, `T3-PAIR-07` |
| 5 | Fixed Buffs & Companions (`dumplingTimer`, `hasBentoBonus`, Rohan/Taj) | M1 | `T1-SIB-02..03`, `T2-SIB-02..03`, `T3-PAIR-01`, `T3-PAIR-03`, `T4-J09` |
| 6 | Save System (3 slots, autosave, JSON export/import, reset/NG+) | M1 | `T1-SEC-01..04`, `T2-SEC-01..04`, `T4-J06` |
| 7 | Shani Coins Engine & Strict Invariant (`gameplayEffect: null`, caps, idempotency) | M1 | `T1-COIN-01..03`, `T2-COIN-01..05`, `T3-PAIR-05`, `T3-PAIR-09`, `T4-J07` |
| 8 | Shenanigans `PlatformAdapter` (`postMessage`, NO `playerDied`, ignore `arcadePowerup`) | M1 | `T1-COIN-04..06`, `T2-COIN-06..08`, `T3-PAIR-08..09`, `T4-J03` |
| 9 | Playable Siblings & Family Cast (Asher/Elliot/Mom/Dad/Friends/Lois&Faye/Dogs) | M2 | `T1-SIB-01`, `T1-WORLD-03..05`, `T3-PAIR-01..02`, `T4-J04..05`, `T4-J09` |
| 10 | Multi-District World (4 districts, 20+ zones, fast travel) | M2 | `T1-WORLD-01..02`, `T1-WORLD-06`, `T2-WORLD-01..05`, `T3-PAIR-02`, `T4-J01` |
| 11 | 5-Act Story Campaign (~5h + Tag-Team + NG+ + Mutators) | M2 | `T1-PROG-01..02`, `T1-PROG-06`, `T2-PROG-01`, `T2-PROG-04`, `T3-PAIR-02`, `T4-J01`, `T4-J04..05` |
| 12 | Quests, Bounties & Skill Trees (25+ main, 20+ side, 3 trees / 24+ perks) | M2 | `T1-SIB-04..05`, `T1-PROG-03`, `T2-SIB-04..05`, `T2-PROG-02`, `T3-PAIR-07`, `T3-PAIR-13` |
| 13 | Authentic Family Items & Lore (Home Depot+Shift, Fugu+Mystery Roll, BurgerPallooza, Freeze-Dried, 10 Prints) | M2 | `T1-ECON-01..06`, `T1-MGNF-01..02`, `T2-ECON-01..06`, `T2-MGNF-01..02`, `T3-PAIR-06`, `T4-J08` |
| 14 | Collectibles, Bestiary & Achievements (12 Postcards, 30+ Achievements, `Elliot birthday`, Wrapped) | M2 | `T1-PROG-04..06`, `T2-PROG-03`, `T2-PROG-05`, `T3-PAIR-11`, `T4-J01`, `T4-J08` |
| 15 | Cosmetics-Only Shani Coins Catalog (40+ items, 10 categories, `15–400 SC`) | M2 | `T1-COIN-02..03`, `T2-COIN-01..03`, `T3-PAIR-02`, `T3-PAIR-05`, `T4-J07` |
| 16 | Illustrated 2.5D Graphics Overhaul (DPR, camera, day/night, zero hollow glyphs) | M3 | `T1-BOOT-03..05`, `T2-BOOT-01..04`, `T4-J12` |
| 17 | Articulated Stick Rigs & Real Dogs (backpack/`-3.5°`, cap, 4-legged dogs, cosmetics visuals) | M3 | `T1-BOOT-04`, `T1-SIB-01`, `T1-MGCL-02`, `T3-PAIR-02`, `T3-PAIR-04`, `T4-J07`, `T4-J12` |
| 18 | Procedural Web Audio Engine (first-gesture unlock, sliders, mute, `toggleAudio`) | M3 | `T1-UI-04..05`, `T2-UI-04..05`, `T3-PAIR-08`, `T4-J03` |
| 19 | Overhauled Classic Minigames (Basketball v2, Dog Chase v2+Toy, Target Blitz, Home Depot) | M4 | `T1-MGCL-01..05`, `T2-MGCL-01..06`, `T3-PAIR-04`, `T4-J09` |
| 20 | New Family Minigames Suite (BurgerPallooza, Slurpee, Bambu, Circuit, Court, 911/Fire, Park, Retro Doom) | M4 | `T1-MGNF-01..06`, `T2-MGNF-01..06`, `T3-PAIR-05..06`, `T3-PAIR-12`, `T4-J08` |
| 21 | Pokemon-Style RPG Boss Combat (damage formula, crits, types, Evil Hamburger P1 & P2) | M4 | `T1-CMB-01..05`, `T2-CMB-01..05`, `T3-PAIR-05`, `T3-PAIR-10`, `T4-J01`, `T4-J10` |
| 22 | Responsive UI, Dialogs & Wardrobe (`390×844` + `1440×900`, FIFO dialogs, touch, hooks) | M5 | `T1-UI-01..03`, `T1-UI-06`, `T2-UI-01..03`, `T2-UI-06`, `T4-J02`, `T4-J12` |
| 23 | GitHub Pages Live + `shenanigans-integration/` Bundle | M6 | `T1-SEC-05`, `T2-SEC-07..08`, `T4-J11` |
| 24 | Automated E2E Test Suite (Tiers 1–4) | E2E | `67 T1 + 74 T2 + 14 T3 + 12 T4 = 167 tests` + `_selftest/` |
| 25 | Final Pass + Tier 5 Adversarial Hardening | Final | 100% Tiers 1–4 + Tier 5 + live Pages verify + Forensic Audit |

**Legacy Bugs Mapped:** 17 / 17 (incl. double-`rAF` start, Dreamlo/XSS, Dad outside GP Center, Mom overlapping Treehouse, unwired `hasDogToy`, missing buff timers/multiplier, `showDialog` `+10px` drift & `keepOpen`, `setTimeout` races, negative-day bypass & free blackout heal, canvas aspect distortion & mobile overflow, unnormalized `dt`/diagonals, Dog Chase `x=1200`/Beignet clamp/`3D Shoes`/Touch copy, Fall Creek `12h` vs `1440m`, Basketball reset, Fun `0`-cost/`0`-gain/Church overwrite, eager `AudioContext`/no save/pause/mute, grind balance).

---

## 5. App Interaction & Debug Hook Contract (for M5 Implementation Reconciliation)

1. **URL Parameters:**
   - `?seed=<uint32>`: deterministic Mulberry32 PRNG.
   - `?debug=1`: ONLY when explicitly present, activates `warpToZone(districtId, zoneId)` and `setFastForward(minutesOrStep)` (MUST NOT alter Shani Coins server-side or bypass cosmetics-only checks).
2. **Read-Only `window.__FAMILY_RPG_DEBUG__`:**
   - `version`: non-empty semver string
   - `isAudioMuted()`: boolean
   - `getSnapshot()`: serializable JSON containing:
     - `screen`, `platformMode` (`'shenanigans' | 'local'`)
     - `state` (`version`, `seed`, `character`, `activeSibling`, `day`, `daysLimit`, `clockMinutes`, `energy`, `maxEnergy`, `fun`, `intel`, `strength`, `crafting`, `dollars`, `xp`, `level`, `skillPoints`, `unlockedSkills`, `district`, `x`, `y`, `facing`, `companion`, `buffs`, `inventory`, `treehouse`, `quests`, `dailyBounties`, `collectibles`, `foodRatings`, `printsCompleted`, `achievements`, `ownedCosmetics`, `equippedCosmetics`, `ngPlusLevel`, `mutators`, `activeBattle`, `activeMinigame`)
     - `activeDialog` (`null | { title, text, optionCount, queueLength }`)
     - `shaniCoins` (`{ balance, ownedCount, equippedIds }`)
     - `recentPostMessages` (redacted `{ direction, type, timestamp }[]`)
3. **Selector Strategy:** Semantic ARIA role/label/text selectors first, with optional `data-testid` disambiguators (`start-asher`, `start-elliot`, `game-canvas`, `hud-btn-quests|skills|map|wardrobe|pause`, `dialog-overlay|title|body|option-N`, `touch-dpad-up|down|left|right`, `touch-action`, `cosmetic-card|buy|equip-<id>`, `audio-music-slider|sfx-slider|mute-toggle`, `save-slot-1..3|export|import-input`, `mg-dogtoy-throw`, `combat-move-<id>|tag-switch`, `wrapped-screen|initials`, `btn-ngplus`).
4. **Hard Loud-Failure Rule:** Tests **MUST NEVER** silently pass, swallow missing contracts with `try/catch`, fall back to fake mocks, or skip missing features. Missing selectors, bridge methods, or snapshot keys fail immediately with `CONTRACT_MISSING: ...`.

---

## 6. Test Totals & Self-Test Isolation Guarantee

- **Tier 1 (Feature Coverage):** `67` unique named tests across 12 feature groups (`>= 5` each).
- **Tier 2 (Boundaries, Corner Cases & Security):** `74` unique named tests across 12 feature groups (`>= 5` each).
- **Tier 3 (Cross-Feature Pairwise Interactions):** `14` unique named tests.
- **Tier 4 (Real-World End-to-End Scenarios):** `12` complete scripted journeys (`>= 10`).
- **Grand Total:** **`167` opaque-box E2E tests**.
- **Isolated Self-Test (`tests/e2e/_selftest/`):** Uses filename `selftest_harness.py` (never `test_*.py`) and server flag `--selftest` (404 otherwise) so it **cannot** be discovered, executed, or counted as real-app coverage.
