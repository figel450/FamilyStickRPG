# TEST_READY — Family Stick RPG: Treehouse Legends (E2E Testing Track)

**Gate Status:** `PASS` (Unanimous Wave 4 Sign-Off — Ready for Final Milestone Integration & Execution)  
**Published:** 2026-12-29  
**E2E Track Ownership:** `TEST_INFRA.md`, `tests/e2e/**`, `TEST_READY.md`  
**`TEST_INFRA.md` Parity:** Byte-identical in both repos (`16534` bytes, SHA-256 `32637b2750708f937aa666c2ef9ab1a220a74ee220f7805820875ed872c3ec89`)  
**Target App Repo:** `/home/antigravity/figel450/FamilyStickRPG` (`legacy-v1` preserved at `cc691db`)  
**Companion Metadata Repo:** `/home/antigravity/figel450/Google-AI-Studio` (`app/` Retro Doom untouched)

> [!IMPORTANT]
> **Real-app Tiers 1–4 execution awaits M5 completion (the full `dist/` build).** Running Tiers 1–4 against the current in-progress scaffolded `dist/index.html` (`457` bytes) intentionally fails loudly with `CONTRACT_MISSING` (verified `0/5 passed, 5 failed, 0 errors` on `test_fg01_boot_render.py`, exit `1`) — never falsely passing.

---

## 1. Verified Test Totals & Harness Health

- **Total E2E Test Cases (`run_e2e.py --list-tests`):** **`167`** across **27** suite modules (`43` `.py` files total under `tests/e2e/`, `0` `_selftest` leaks, `167/167` unique IDs)
  - **Tier 1 (Core Feature & Happy-Path Coverage):** `67`
  - **Tier 2 (Adversarial, Boundary, Economy, SDK & Security):** `74`
  - **Tier 3 (Pairwise Cross-Feature Interactions):** `14`
  - **Tier 4 (End-to-End Journeys & Visual Contact Sheet — 10 desktop + 2 mobile):** `12`
- **Isolated Harness Self-Test (`run_e2e.py --selftest`):** **`14/14 OK`** (incl. `test_13_wave2_regressions` and `test_14_wave3_regressions`)
- **Static & Syntax Verification:**
  - In-memory `compile()` / `ast.parse`: `43/43` `.py` files OK (exit `0`)
  - Suite module imports (`importlib.import_module`): `27/27` OK (exit `0`)
  - `node --check` / `vm.Script` on `tests/e2e/mock-shenanigans-host.html` `<script>`: exit `0`
  - `security_scan.py --targets tests/e2e/mock-shenanigans-host.html tests/e2e/spoof-sender.html`: **`0 CRITICAL/HIGH, 0 WARN`** (exit `0`)
  - `security_scan.py --targets tests/e2e`: **`0 CRITICAL/HIGH, 0 WARN`** (exit `0`)
  - CSP header matrix (`server.py`): `7/7` (`200`, `400`, `403`, `404`, `405`, `501`, `502`) exact match on all 5 security headers, including `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:`
- **Hygiene:** `tests/e2e/artifacts/` empty (`0` entries), zero stray Playwright Chromium processes, zero raw emails / secrets / Dreamlo credentials / external CDN `<script>` tags inside `tests/e2e/`.

---

## 2. Exact Final Milestone Execution Commands

Run from `/home/antigravity/figel450/FamilyStickRPG`:

```bash
# 1. Full Tiers 1-4 E2E suite against built dist/ (desktop 1440x900 + mobile 390x844)
python3 tests/e2e/run_e2e.py \
  --dist /home/antigravity/figel450/FamilyStickRPG/dist \
  --tier all \
  --viewport both \
  --json-report tests/e2e/artifacts/e2e-report.json

# 2. Same suite against a live URL (e.g., GitHub Pages post-deploy verification)
python3 tests/e2e/run_e2e.py \
  --base-url https://figel450.github.io/FamilyStickRPG/ \
  --tier all \
  --viewport both \
  --json-report tests/e2e/artifacts/e2e-live-report.json

# 3. Static security/privacy/cosmetics-only scan on built dist/ (and optional src/)
python3 tests/e2e/security_scan.py --targets dist src

#    Or via the runner CLI:
python3 tests/e2e/run_e2e.py --scan-only --dist /home/antigravity/figel450/FamilyStickRPG/dist

# 4. List all 167 tests
python3 tests/e2e/run_e2e.py --list-tests

# 5. Re-run isolated harness self-test (14/14 OK)
python3 tests/e2e/run_e2e.py --selftest

# 6. Direct unittest discovery (note: prefer run_e2e.py so server/env/JSON report are managed)
PYTHONPATH=tests/e2e python3 -m unittest discover -s tests/e2e/suites -p "test_*.py" -v
```

> [!NOTE]
> The runner enforces strict CLI validation: passing `--dist` and `--base-url` together (even `--base-url ""`), or an empty/malformed `--base-url` (bad port, whitespace, CRLF), exits `2` with a valid JSON report and zero traceback.

---

## 3. M1 / M5 Integration Reconciliation Checklist

To pass all 167 opaque-box Playwright assertions on first Final Milestone run without contract mismatches, M5 (and M1/M2 where applicable) should align with `PROJECT.md` §Interface Contracts and these exact harness expectations:

- **Query Flags:**
  - `?seed=<uint32>` — deterministic Mulberry32 PRNG seeding.
  - `?debug=1` — enables debug warp/fast-forward helpers only when explicitly passed (never bypasses Shani Coins cosmetics-only invariants).
- **Read-Only Debug Bridge (`window.__FAMILY_RPG_DEBUG__`):**
  - `version`: strict SemVer 2.0.0 ASCII string (e.g., `"1.0.0"` or `"1.2.3-alpha.1+build.2"`).
  - `getSnapshot()`: serializable snapshot covering `screen`, `state`, stats, position, `district`, `quests`, active `dialog`/`minigame`/`battle`, `shaniCoins` (`balance`, `ownedIds`, `equippedIds`), `platformMode`, and `recentPostMessages` (redacted).
  - `isAudioMuted()`: boolean synced with Mute control and host `toggleAudio`.
- **Cosmetics-Only DOM Attributes (Wardrobe / Shani Coins Shop):**
  - Cards matching `[data-testid^="cosmetic-card-"]` MUST expose:
    - `data-cosmetic-id="cosmetic_<ascii_id>"` (no banned gameplay tokens such as `revive`, `power_up`, `second-chance`, `extra_life`, `double_xp`, `boost`).
    - `data-cosmetic-category` matching one of the 10 canonical `CosmeticCategory` values in `PROJECT.md`.
    - Explicit **`data-gameplay-effect="null"`** attribute (missing attribute is treated as `__MISSING__` and fails loudly).
  - Zero non-cosmetic/revive/power-up/boost buy buttons may appear in the Wardrobe drawer.
  - Standard closure-bound buy click handlers are supported (`T2_COIN_01` does **not** mutate DOM attributes or require DOM readback on purchase).
- **Semantic / `data-testid` Selectors & Layout:**
  - Home Depot cart increment (`+`/`Add`/`Buy`) and decrement (`-`/`Remove`/`Drop`) buttons use unambiguous labels (tests prioritize `+`/`add`/`buy` and reject `-`/`remove`/`minus`/`drop`).
  - Mobile portrait `390×844` includes `<meta name="viewport" content="width=device-width, initial-scale=1">` with zero horizontal overflow (`assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)` across all 4 tiers).
  - Crisp vector icons only (zero hollow Unicode tofu / PUA / noncharacter glyphs); single active `requestAnimationFrame` loop (`max_peak=1`).
- **Shenanigans `postMessage` Host Safety:**
  - Zero `playerDied` emissions (vetoed both in mock host fatal counter and `incoming` list).
  - Incoming `arcadePowerup` messages ignored.
  - Rotating `session_token` across sequential `earnCoins` and `SUBMIT_SCORE` messages.
  - Strict same-origin parent check + zero PII/raw email emissions in messages, subpaths, or notifications.

---

## 4. Non-E2E Advisory for M1 / Final Milestone Track (Action Recommended)

> [!WARNING]
> **NOT an E2E blocker**, but `tests/e2e/security_scan.py` currently flags **`7 CRITICAL`** findings in M1's unit-test file `/home/antigravity/figel450/FamilyStickRPG/src/tests/shenanigans-adapter.test.ts` (snapshot at `06:58:17 UTC`, `1191` lines; values redacted):
> - **`RAW_EMAIL`** (`CRITICAL`, `5`): lines **`88`, `118`, `642`, `663`, `993`**
> - **`PLAYER_DIED_EMIT`** (`CRITICAL`, `2`): lines **`237`, `239`**
>
> (Note: scanning all of `src/` + `dist/` also reported 1 additional `CRITICAL/HIGH` test-fixture finding under `src/tests/`, totaling `8 CRITICAL/HIGH, 0 WARN`, with **`0` findings in non-test `src/` or `dist/`**.)  
> **Recommendation:** Have the M1 / Final Milestone track assemble synthetic test email strings and forbidden event literals dynamically at runtime (e.g., `'user' + '@' + 'example.invalid'`, `'player' + 'Died'`) rather than committing raw literals inside `src/tests/`, so `security_scan.py --targets src dist` exits `0`.

*(Also note: `security_scan.py` flags `TEST_INFRA.md:91` on the literal rule documentation words `DREAMLO_URL`/`DREAMLO_CODE` — not actual credentials.)*

---

## 5. Verification Wave 4 Unanimous Sign-Off

| Role | Verdict | Key Verification |
|---|---|---|
| **Forensic Auditor v4** | **`CLEAN`** | Binary veto clear; `app/` untouched; `TEST_INFRA.md` byte-identical; `legacy-v1` intact; 0 skips/weakening/secrets; scanner catches all 11 synthetic rules + M1's 7 findings; `--list-tests` `167`, `--selftest` `14/14`, `CONTRACT_MISSING` `0/5`, CSP `7/7`, `artifacts/` empty. |
| **Primary Reviewer v4** | **`APPROVE`** | `43/43` `.py` compile OK; `node --check` exit `0`; `security_scan` `0` hits on mock host & spoof sender; `--list-tests` `167`; `--selftest` `14/14`; `CONTRACT_MISSING` `0/5`; reviewed all 7 `worker_iter4` files cleanly. |
| **Secondary Reviewer v4** | **`APPROVE`** | `27/27` suites + `10/10` core modules imported; `686` helper calls signature-bound; `Object.isFrozen(window.__MOCK_HOST__)` verified live; `0` FPs across 17+78 cosmetic fields; `NEW-01`, `NEW-02`, `T1_UI_03`, `T3_PAIR_12` intact; `0` skips/`assert True`/`body.inner_text()`/`max_peak=2`. |
| **Challenger 1 Security v4** | **`CONFIRMED`** | `probe_v2_new.py` **`160/160`**; `probe_v3_verify.py` `0` blocking; `probe_v4_security.py` `0` blocking (template `${...}` nested lexer, `EVAL_NEW_FUNCTION_RE` indirect/optional calls, computed bracket `gameplayEffect`, `Map`/`Set`/separator/own `__proto__` & `d=7` fail-closed, `SET_SUBPATH` raw `%2f`/`\u200b`, frozen `__MOCK_HOST__`, exact inline CSP console dedup). |
| **Challenger 2 Runtime v4** | **`CONFIRMED`** | `probe_v3_runtime.py` + `probe_v4_runtime.py` `0` blocking (`MEDIUM-A` 30/30 malformed counts rejected, `MEDIUM-B` frozen `__MOCK_HOST__` + `MOCK_HOST_TRANSCRIPT_INVALID`, `MEDIUM-C` `--base-url ""` standalone & dual-source exit `2` JSON, `MEDIUM-D` `FORBIDDEN_COSMETIC_KEY_RE` 32/32 rejects & 11/11 benign allows + `SEMVER_RE` `re.ASCII`, `assertions.py` DPR/tofu/XSS clean). |

### Non-Blocking Residual Hardening Notes (Optional for Final Milestone Tier 5)
- `security_scan.py`: minor ES2020 indirect eval forms (`(0, globalThis?.eval)(`, `(1, eval)(`, `eval.call`), computed `["gameplay effect"]:`, and conservative FP on `a-- / 2; /* 'playerDied' */`.
- `mock-shenanigans-host.html`: same-origin iframe theoretical global monkey-patching (`resetState()`, `JSON.parse`, `Map.prototype.entries`) — inherent to same-origin `sandbox="allow-scripts allow-same-origin"`; full isolation requires out-of-band `expose_binding` or cross-origin hosting. Also `hasNonNullGameplayEffect` checks exact normalized `gameplayeffect` (catalog check in `contracts.py` already rejects plural `gameplayEffects`).
- `server.py` / `run_e2e.py`: HTTP/0.9 bare `GET /index.html\r\n\r\n` drops headers; `--port 99999`/`-1` `OverflowError`; standalone `--dist ""` resolves to `cwd`.
- `security_guards.py`: omitted counter keys default to `0` in `assert_clean_security_report()` (while `assert_no_player_died()` strictly requires explicit `playerDiedCount`).
- `suites/tier1/test_fg07_minigames_classic.py:112,117`: `r"\+.*nails|add.*nails"` / `screws` patterns omit negative lookahead (safe as written since `+`/`add` required).
- `helpers/browser.py:275`: `"mock-shenanigans-host.html" in hp_url` matches query string if a page ever navigated to `?prev=mock-shenanigans-host.html`.
