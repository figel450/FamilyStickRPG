# Family Stick RPG — Treehouse Legends E2E Test Harness

Complete opaque-box 4-tier Playwright E2E test suite (`167` named tests) and same-origin
Shenanigans mock host harness built strictly on the pre-installed VM runtime:
Python 3.12 + Playwright `sync_api` + Pillow + stdlib `unittest`.
Zero edits to root `package.json`, `vite.config.ts`, `tsconfig.json`, or `src/`.

## Directory Layout

- `run_e2e.py` — Unified CLI runner (`--dist`, `--base-url`, `--tier`, `--viewport`, `--pattern`, `--allow-empty`, `--out-dir`, `--json-report`, `--scan-only`, `--dist-only`, `--list-tests`, `--selftest`)
- `server.py` — Verbatim Shenanigans CSP-enforcing static HTTP + optional fixed-upstream reverse proxy (`E2EServer`)
- `mock-shenanigans-host.html` — Same-origin sandboxed iframe host (`sandbox="allow-scripts allow-same-origin"`) implementing the full ArcadeMenu `postMessage` contract, fatal detectors (`playerDied`, non-cosmetic `spendCoins`), and `window.__MOCK_HOST__.failNextSpend(errorCode)` rollback hook
- `spoof-sender.html` — Opaque-origin (`sandbox="allow-scripts"`) probe verifying cross-origin `postMessage` rejection
- `security_guards.py` — Playwright `securitypolicyviolation` init script, non-localhost HTTP/WebSocket blocker, `pageerror`/console error collector
- `security_scan.py` — Redacted static bundle scanner (never echoes secret/email literals; intentionally omits `.py` from `SCANNABLE_EXTENSIONS` so harness rule definitions are not self-flagged)
- `contact_sheet.py` — Aspect-preserving Pillow PNG grid generator (`1440x900` + `390x844`)
- `helpers/` — `contracts.py`, `browser.py`, `actions.py`, `assertions.py`
- `suites/tier1/` — `67` happy-path feature tests across 12 feature groups
- `suites/tier2/` — `74` boundary, corner-case, and security tests across 12 feature groups
- `suites/tier3/test_pairwise.py` — `14` cross-feature pairwise tests
- `suites/tier4/` — `12` complete scripted end-to-end journeys
- `_selftest/` — Strictly isolated harness self-test (`selftest_harness.py`, never discovered as real-app coverage)

## Quick Commands

```bash
# List all real-app tests and verify counts (T1=67, T2=74, T3=14, T4=12, TOTAL=167)
python3 tests/e2e/run_e2e.py --list-tests

# Run isolated harness self-tests (CSP, traversal, traps, spoof, scanner, detectors)
python3 tests/e2e/run_e2e.py --selftest

# Static redacted security scan on harness files
python3 tests/e2e/security_scan.py --targets tests/e2e/mock-shenanigans-host.html tests/e2e/spoof-sender.html

# Static redacted security scan on built app + integration bundle (or --dist-only)
python3 tests/e2e/run_e2e.py --scan-only --dist dist

# Run real-app E2E suites (desktop + mobile); exits 2 on zero matches unless --allow-empty
python3 tests/e2e/run_e2e.py --dist dist --tier all --viewport both --json-report tests/e2e/artifacts/report.json

# Direct unittest discovery
PYTHONPATH=tests/e2e python3 -m unittest discover -s tests/e2e/suites -t tests/e2e -p 'test_*.py'

# Run against a deployed URL through the local CSP proxy
python3 tests/e2e/run_e2e.py --base-url https://figel450.github.io/FamilyStickRPG/ --tier 1 --viewport desktop
```

## Environment Variables

- `E2E_DIST_DIR` — Default built `dist/` path when running `unittest` directly
- `E2E_BASE_URL` — Upstream URL proxy target
- `E2E_VIEWPORT` — `desktop` (`1440x900`) or `mobile` (`390x844`, `is_mobile=True`, `has_touch=True`)
- `E2E_OUT_DIR` — Screenshot/contact-sheet output directory (default: `tests/e2e/artifacts`)
- `E2E_CHROME_EXECUTABLE` — Optional Chromium binary override
- `E2E_HEADLESS` — Set to `0` for headed debugging

## M5 Contract Reconciliation Checklist

Before running full green verification against the completed M5 build:
1. Confirm `window.__FAMILY_RPG_DEBUG__` exports `version`, `isAudioMuted()`, `getSnapshot()`, and (`?debug=1` only) `warpToZone(districtId, zoneId)` and `setFastForward(minutesOrStep)`.
2. Confirm `DebugSnapshot` includes `screen`, `platformMode`, `state`, `activeDialog`, `shaniCoins`, and redacted `recentPostMessages`.
3. Confirm `?seed=<uint32>` yields deterministic Mulberry32 PRNG outcomes and invalid seeds fall back safely.
4. Confirm `cosmetic_*` cards expose `data-cosmetic-id`, `data-category`, `data-price`, `data-gameplay-effect="null"`, and `cosmetic-buy-<id>` / `cosmetic-equip-<id>` controls.
5. Confirm Shenanigans `postMessage` adapter never emits `playerDied`, ignores `arcadePowerup`, rotates `session_token` sequentially, and checks `event.origin === window.location.origin && event.source === window.parent`.
6. Confirm all missing contracts fail loudly with `CONTRACT_MISSING: ...` (zero silent skips or soft assertions).
