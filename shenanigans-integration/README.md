# Shenanigans Integration Drop-In Bundle

**Game:** Family Stick RPG: Treehouse Legends (`family-stick-rpg`)  
**Target Platform:** Shenanigans (`https://shenanigans.elliotrunsontech.com`)  
**Source Repository:** `sentimentalfart/shenanigans`  
**Live Preview (GitHub Pages):** `https://figel450.github.io/FamilyStickRPG/`

This directory is a self-contained, CSP-clean, privacy-audited drop-in integration bundle for adding **Family Stick RPG: Treehouse Legends** as an **official** game inside Shenanigans Arcade, complete with catalog metadata, custom SVG preview artwork, update-broadcast payload, Elliot notification payloads (`@tigerdogpoop`), and a ready-to-send email draft containing **zero raw email addresses or real credentials**.

---

## Live Status & Unresolved External Blockers

As of the latest read-only environment re-check (`2026-12-30T04:07Z`), **all 4 external Shenanigans access blockers remain unresolved**. Consequently:

- **NOT executed yet:** Live drop-in to `sentimentalfart/shenanigans`, `POST /api/admin/broadcast-update`, `POST /api/admin/force-notify`, `POST /api/mcp` (`send_dm_message`), and Resend email delivery.
- **Ready locally:** Production build (`dist/`), GitHub Actions Pages workflow (`.github/workflows/deploy-pages.yml`), and every file in this bundle.

| # | External Blocker | Status (`2026-12-30T04:07Z`) | Required to Clear |
|---|---|---|---|
| 1 | `sentimentalfart/shenanigans` GitHub repo access | **Blocked** (`HTTP 404`, no pending invitations) | Collaborator re-invite accepted & GitHub App access granted |
| 2 | Origin server / Cloudflare / SSH access | **Blocked** (no SSH directory, no Cloudflare token) | Access to host origin, or `@sentimentalfart` merges & deploys PR |
| 3 | Shenanigans REST/MCP API auth & admin password | **Blocked** (`HTTP 401` on `/api/arcade/games`; `/api/mcp/status` is `guide_only`) | Admin session cookie, Developer API Key, or admin password |
| 4 | Resend email API access | **Blocked** (no Resend API key or plugin) | Resend key, or send manually via Shenanigans Admin Panel |

---

## Bundle Contents

| File | Purpose |
|---|---|
| `README.md` | This drop-in installation, API, Pages, and verification guide |
| `arcade-catalog-entry.json` | Exact `ArcadeMenu` official-tier catalog registration object |
| `family-stick-rpg-preview.svg` | Custom `1280×720` hand-crafted vector preview (zero scripts, zero external URLs/fonts) |
| `broadcast-update.json` | Payload template for `POST /api/admin/broadcast-update` |
| `force-notify-elliot.json` | Payload template for `POST /api/admin/force-notify` targeting `@tigerdogpoop` |
| `mcp-dm-elliot.json` | JSON-RPC 2.0 `tools/call` template invoking `send_dm_message` via `POST /api/mcp` |
| `email-announcement.md` | Ready-to-send announcement draft (zero raw email addresses) |

---

## Verified Game & Economy Summary

Counts verified directly against `src/content/`, `src/minigames/`, and `src/engine/shaniCoins.ts`:

- **World:** `4` districts (`home`, `downtown`, `sports`, `wilderness`), `29` zones, `10` directed exits (`5` bidirectional pairs), `25` fast-travel pins, `25` NPCs, `56` dialogue nodes
- **Campaign & Progression:** `5` story acts, `25` main quests, `20` side quests (`45` total), `12` daily bounties, `3` skill trees (`24` skills), NG+ replay & mutators, Family Wrapped end screen
- **Family Content:** `43` items, `15` food spots (incl. `10` BurgerPallooza spots on the 1–5 Awesome sauce scale, Fugu Express with Mystery Roll, and Freeze-Dried Meals), `10` Bambu 3D print blueprints (`6` X1C + `4` A1 mini), `36` collectibles (incl. `12` Travel Memory Postcards & `10` 3D prints), `30` achievements
- **Minigames & Combat:** `12` minigames (incl. Park & Arcade 4-in-1 Hub and secret Retro Arcade Raycaster), `12` enemies/bosses (incl. Evil Hamburger Part 1 & Part 2: Super Power Juice and Sibling Supreme Court debates), `40` combat moves
- **Shani Coins (Strictly Cosmetics-Only):**
  - **Catalog:** `48` items across `10` categories (`hat`, `outfit`, `trail`, `emote`, `treehouse_led`, `treehouse_poster`, `treehouse_decor`, `dog_gear`, `ui_theme`, `title_badge`) priced `15–400 SC` (`5,190 SC` total catalog)
  - **Hard Invariant:** Every purchasable item enforces **`gameplayEffect: null`** — zero stat, speed, HP, XP, energy, money, damage, odds, unlock-skip, or revive advantages
  - **Balanced Single-Run Earn Budget:** **`948 SC`** (`893 SC` campaign subtotal: `350` acts + `100` main quests + `100` side quests + `90` bosses + `133` collectibles + `24` minigames + `96` achievements; plus `25 SC` day-one daily bonus and `30 SC` day-one bounties), aligned with Shenanigans' `+25 SC/day` economy and strictly equal for both Asher and Elliot

---

## Step-by-Step Drop-In for `sentimentalfart/shenanigans`

1. **Pull latest Shenanigans repo state** (per repo convention):
   ```bash
   node tools/ops/sync.js --pull
   ```

2. **Copy the built static game bundle** (`dist/` is built with `base: './'`, ~`720 KB` total, zero external CDN `<script>` tags):
   ```bash
   mkdir -p backend/public/games/family-stick-rpg backend/public/games/assets/previews
   cp -r dist/* backend/public/games/family-stick-rpg/
   cp shenanigans-integration/family-stick-rpg-preview.svg backend/public/games/assets/previews/family-stick-rpg-preview.svg
   ```

3. **Register in `ArcadeMenu` catalog:**
   Add the contents of `shenanigans-integration/arcade-catalog-entry.json` to the official games catalog inside `ArcadeMenu`.
   - Deep-link route once deployed: `https://shenanigans.elliotrunsontech.com/#/arcade/family-stick-rpg`
   - If registering dynamically via `GET /api/arcade/games`, the live client treats an entry as **official** when `!ai_generated && (!category_tier || category_tier === "official") && !url.startsWith("/quarantine-games/")`.

4. **Verify host-shell & CSP compatibility:**
   - Shenanigans CSP allows `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:`. All JS/CSS in `dist/` is locally bundled with relative `./assets/` paths.
   - Same-origin `postMessage` adapter (`src/platform/shenanigans.ts`):
     - Checks `event.origin === window.location.origin` and `event.source === window.parent`
     - Sends and rotates `session_token` sequentially across `earnCoins`, `spendCoins`, and `SUBMIT_SCORE`
     - **NEVER** emits `playerDied` (vetoes the host shell's 50-coin `"Second Chance Revive"` button)
     - **IGNORES** incoming `arcadePowerup` messages
     - Falls back gracefully to `localStorage` when opened standalone (e.g., GitHub Pages)

---

## Push Update Notice & Notify Elliot (Manual / Post-Access Commands)

Replace all `<PLACEHOLDER>` values with real credentials at runtime. **Do not commit real secrets or emails.**

### 1. Broadcast Update Notice (`POST /api/admin/broadcast-update`)

Requires an authenticated admin session cookie (`<SESSION_COOKIE>`) and the admin password inside the payload:

```bash
read -rs -p "Shenanigans admin password: " SHENANIGANS_ADMIN_PASSWORD && echo
jq --arg pw "$SHENANIGANS_ADMIN_PASSWORD" '.password = $pw' \
  shenanigans-integration/broadcast-update.json \
  | curl -X POST "https://shenanigans.elliotrunsontech.com/api/admin/broadcast-update" \
    -H "Content-Type: application/json" \
    -H "Cookie: <SESSION_COOKIE>" \
    --data-binary @-
unset SHENANIGANS_ADMIN_PASSWORD
```

### 2. Force-Notify Elliot (`@tigerdogpoop`, `POST /api/admin/force-notify`)

Replace `<ELLIOT_USER_ID>` with Elliot's numeric user ID on Shenanigans (or remove the `targetUserId` field if sending via the Admin Panel default selector targeting `@tigerdogpoop`):

```bash
ELLIOT_USER_ID=<ELLIOT_USER_ID>
jq --argjson id "$ELLIOT_USER_ID" '.targetUserId = $id' \
  shenanigans-integration/force-notify-elliot.json \
  | curl -X POST "https://shenanigans.elliotrunsontech.com/api/admin/force-notify" \
    -H "Content-Type: application/json" \
    -H "Cookie: <SESSION_COOKIE>" \
    --data-binary @-
```

### 3. MCP Direct Message (`POST /api/mcp` → `send_dm_message`)

Generate a Developer API Key in `Shenanigans -> Settings -> AI, Keys & Help -> Developer API Key -> Generate Key`. Because `/api/mcp/status` runs in `guide_only` mode without auth, confirm exact argument key names via `tools/list` before firing `send_dm_message`:

```bash
# Optional: inspect authenticated tool schema first
curl -X POST "https://shenanigans.elliotrunsontech.com/api/mcp" \
  -H "Content-Type: application/json" \
  -H "x-api-key: <SHENANIGANS_API_KEY>" \
  -d '{"jsonrpc":"2.0","id":"list-tools","method":"tools/list","params":{}}'

# Send DM payload
curl -X POST "https://shenanigans.elliotrunsontech.com/api/mcp" \
  -H "Content-Type: application/json" \
  -H "x-api-key: <SHENANIGANS_API_KEY>" \
  -d @shenanigans-integration/mcp-dm-elliot.json
```

### 4. Optional Resend Email Announcement

Uses Shenanigans Resend verified sender (domain: `shenanigans.elliotrunsontech.com`). Copy the draft from `shenanigans-integration/email-announcement.md`, fill in Elliot's recipient address inside your mail tool or Admin Panel, and optionally verify provider health first:

```bash
curl -X POST "https://shenanigans.elliotrunsontech.com/api/admin/email-test" \
  -H "Content-Type: application/json" \
  -H "Cookie: <SESSION_COOKIE>" \
  -d '{}'
```

---

## GitHub Pages Hosting Note (`figel450/FamilyStickRPG`)

- **Preview URL:** `https://figel450.github.io/FamilyStickRPG/`
- **Legacy Preservation:** Original v1 (`game.js`, `index.html`, `style.css`) is preserved on local git branch `legacy-v1` at commit `cc691db` (push `legacy-v1` to `origin` if preserving it remotely).
- **Pages Build Mode Caveat:** As of `2026-12-30T04:07Z`, `figel450/FamilyStickRPG` GitHub Pages uses `build_type: "legacy"` with `source: { branch: "master", path: "/" }`. Before deploying Vite source to `master`, switch **Settings → Pages → Source** to **GitHub Actions** so `.github/workflows/deploy-pages.yml` builds and publishes `./dist`, **or** publish the compiled contents of `dist/` cleanly via a `gh-pages` branch so visitors receive the built bundle instead of raw TypeScript source.

---

## Privacy & Security Hygiene Checklist

- Zero raw email addresses anywhere in this repository or bundle
- Zero hardcoded API keys, session cookies, admin passwords, or Resend credentials
- Zero legacy external leaderboard credentials or plaintext non-local HTTP URLs
- Zero minor birthdates, ages, middle names, phone numbers, or street addresses
- Zero external CDN `<script>` tags, external fonts, or `<script>`/`<foreignObject>`/`on*` handlers in `family-stick-rpg-preview.svg`
- Strict cosmetics-only Shani Coins (`gameplayEffect: null`), zero `playerDied` emissions, ignores `arcadePowerup`
