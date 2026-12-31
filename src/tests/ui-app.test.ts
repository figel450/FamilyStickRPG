import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  applyRetryGameOverState,
  applyWrappedFinaleState,
  buildCanvasPointerTapPayload,
  createAppController,
  createRafScheduler,
  getOfficePrimaryActionLabel,
  sanitizeDistrictSubPath,
  shouldConsumeDogToyForResult
} from '../app/controller';
import {
  APP_VERSION,
  buildDebugSnapshot,
  createDebugBridgeObject,
  parseLaunchFlags,
  resolveDebugWarp
} from '../app/testHooks';
import { COSMETICS, GAME_CONTENT } from '../content/index';
import {
  canStartNewGamePlus,
  createInitialState,
  createRng,
  exportSave,
  findInteractTarget,
  getPlayerBounds,
  rectsOverlap,
  reduce
} from '../engine/index';
import { computeViewportLayout, screenToLogical } from '../minigames/shared';
import { createPlatformAdapter, type PlatformAdapter } from '../platform/index';
import { buildFreezeDriedEntry, buildFuguExpressEntry, type QueuedDialogEntry } from '../ui/dialog';
import { el, escapePlainText, isSafeHtmlAttr, sanitizeDisplayText } from '../ui/dom';
import { renderSkillsDrawer } from '../ui/drawers';
import {
  createHoldActionTracker,
  createUiShell,
  isCosmeticBuyDisabled,
  runCosmeticPurchaseWithLock,
  shouldKeepShopRefresh
} from '../ui/index';
import { createTouchControls } from '../ui/touchControls';
import { renderWardrobeDrawer } from '../ui/wardrobe';

const platformMockState = vi.hoisted(() => ({
  override: null as null | (() => Promise<PlatformAdapter>)
}));

vi.mock('../platform/index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../platform/index')>();
  return {
    ...actual,
    createPlatformAdapter: (...args: Parameters<typeof actual.createPlatformAdapter>) =>
      platformMockState.override ? platformMockState.override() : actual.createPlatformAdapter(...args)
  };
});

const REQUIRED_STATE_CORE_KEYS = [
  'version',
  'seed',
  'character',
  'activeSibling',
  'day',
  'daysLimit',
  'clockMinutes',
  'energy',
  'maxEnergy',
  'fun',
  'intel',
  'strength',
  'crafting',
  'dollars',
  'xp',
  'level',
  'skillPoints',
  'unlockedSkills',
  'district',
  'x',
  'y',
  'facing',
  'companion',
  'buffs',
  'inventory',
  'treehouse',
  'quests',
  'dailyBounties',
  'collectibles',
  'foodRatings',
  'printsCompleted',
  'achievements',
  'ownedCosmetics',
  'equippedCosmetics',
  'ngPlusLevel',
  'mutators',
  'activeBattle',
  'activeMinigame'
] as const;

const ALL_29_WARP_TARGETS: ReadonlyArray<[string, string]> = [
  ['home', 'bedroom'],
  ['home', 'office'],
  ['home', 'garage'],
  ['home', 'treehouse'],
  ['home', 'sope_creek'],
  ['home', 'grace_marietta'],
  ['home', 'gp_center'],
  ['downtown', 'fugu_express'],
  ['downtown', 'home_depot'],
  ['sports', 'braves_diamond'],
  ['sports', 'sports_complex'],
  ['wilderness', 'campsite'],
  ['wilderness', 'fall_creek_falls'],
  ['wilderness', 'scenic_overlook'],
  ['home', 'taj_house'],
  ['home', 'mom'],
  ['home', 'supreme_court'],
  ['home', 'fire_rescue'],
  ['downtown', 'burgerpallooza'],
  ['downtown', 'slurpee_711'],
  ['downtown', 'arcade'],
  ['home', 'dog_chase_demo'],
  ['home', 'combat_demo'],
  ['home', 'combat_defeat_demo'],
  ['home', 'boss_evil_hamburger_p1'],
  ['home', 'boss_evil_hamburger_p2'],
  ['home', 'blackout_demo'],
  ['home', 'max_level_demo'],
  ['home', 'wrapped_finale']
];

describe('M5B UI Shell & App Controller Units', () => {
  it('parses ?seed= and ?debug=1 launch flags strictly', () => {
    expect(parseLaunchFlags('')).toEqual({ seed: 424242, debugEnabled: false });
    expect(parseLaunchFlags('?seed=105')).toEqual({ seed: 105, debugEnabled: false });
    expect(parseLaunchFlags('?seed=105&debug=1')).toEqual({ seed: 105, debugEnabled: true });
    expect(parseLaunchFlags('?seed=105&debug=0')).toEqual({ seed: 105, debugEnabled: false });
    expect(parseLaunchFlags('?seed=true&debug=yes')).toEqual({ seed: 424242, debugEnabled: false });
    expect(parseLaunchFlags('?seed=-5&debug=1')).toEqual({ seed: 424242, debugEnabled: true });
  });

  it('omits warpToZone and setFastForward when debug mode is absent and freezes bridge', () => {
    const handlers = {
      getSnapshot: () => ({ ok: true }),
      isAudioMuted: () => false,
      warpToZone: () => true,
      setFastForward: () => true
    };
    const prod = createDebugBridgeObject(false, handlers);
    expect(Object.isFrozen(prod)).toBe(true);
    expect(prod['version']).toBe(APP_VERSION);
    expect(prod['version']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(typeof prod['getSnapshot']).toBe('function');
    expect(typeof prod['isAudioMuted']).toBe('function');
    expect('warpToZone' in prod).toBe(false);
    expect('setFastForward' in prod).toBe(false);

    const dbg = createDebugBridgeObject(true, handlers);
    expect(Object.isFrozen(dbg)).toBe(true);
    expect(typeof dbg['warpToZone']).toBe('function');
    expect(typeof dbg['setFastForward']).toBe('function');
  });

  it('builds complete snapshot schema with all 38 required state keys and projected battle/minigame', () => {
    const rng = createRng(1234);
    let state = createInitialState('asher', 1234);
    state = reduce(state, { type: 'start_battle', enemyId: 'rogue_fries' }, GAME_CONTENT, rng).state;
    state = {
      ...state,
      activeMinigame: { id: 'basketball', startedAtMinute: state.clockMinutes, meta: { round: 1 } }
    };

    const snap = buildDebugSnapshot({
      screen: 'playing',
      platformMode: 'local',
      state,
      scBalance: 100,
      ownedIds: ['cosmetic_hat_backward_cap_red'],
      equippedIds: ['cosmetic_hat_backward_cap_red'],
      activeDialog: null,
      recentPostMessages: []
    }) as Record<string, unknown>;

    expect(snap['version']).toBe('2.0.0');
    expect(snap['screen']).toBe('playing');
    expect(snap['platformMode']).toBe('local');
    expect(snap['shaniCoins']).toEqual({
      balance: 100,
      ownedIds: ['cosmetic_hat_backward_cap_red'],
      equippedIds: ['cosmetic_hat_backward_cap_red']
    });
    const st = snap['state'] as Record<string, unknown>;
    for (const key of REQUIRED_STATE_CORE_KEYS) {
      expect(key in st, `Missing snapshot state key: ${key}`).toBe(true);
    }
    const battle = st['activeBattle'] as Record<string, unknown>;
    expect(battle['enemyId']).toBe('rogue_fries');
    expect(typeof battle['playerHp']).toBe('number');
    expect(typeof battle['enemyHp']).toBe('number');
    expect(battle['activeSibling']).toBe('asher');
    const mg = st['activeMinigame'] as Record<string, unknown>;
    expect(mg['id']).toBe('basketball');
    expect(mg['startedAtMinute']).toBe(state.clockMinutes);
  });

  it('resolves all 29 documented warpToZone targets, aliases, and demo hooks', () => {
    for (const [district, zone] of ALL_29_WARP_TARGETS) {
      const resolved = resolveDebugWarp(district, zone, GAME_CONTENT);
      expect(resolved, `Failed to resolve warp ${district}/${zone}`).not.toBeNull();
    }
    expect(resolveDebugWarp('home', 'taj_house', GAME_CONTENT)).toEqual({
      kind: 'zone',
      district: 'home',
      zoneId: 'rohan_taj_house'
    });
    expect(resolveDebugWarp('home', 'mom', GAME_CONTENT)).toEqual({
      kind: 'zone',
      district: 'home',
      zoneId: 'home_porch',
      xOverride: 520,
      yOverride: 545
    });
    expect(resolveDebugWarp('home', 'supreme_court', GAME_CONTENT)).toEqual({
      kind: 'zone',
      district: 'sports',
      zoneId: 'supreme_court_pavilion'
    });
    expect(resolveDebugWarp('home', 'fire_rescue', GAME_CONTENT)).toEqual({
      kind: 'zone',
      district: 'wilderness',
      zoneId: 'fire_tower'
    });
    expect(resolveDebugWarp('downtown', 'burgerpallooza', GAME_CONTENT)).toEqual({
      kind: 'zone',
      district: 'downtown',
      zoneId: 'burger_strip'
    });
    expect(resolveDebugWarp('downtown', 'slurpee_711', GAME_CONTENT)).toEqual({
      kind: 'zone',
      district: 'downtown',
      zoneId: 'slurpee_chickamauga'
    });
    expect(resolveDebugWarp('downtown', 'arcade', GAME_CONTENT)).toEqual({
      kind: 'zone',
      district: 'downtown',
      zoneId: 'retro_arcade'
    });
    expect(resolveDebugWarp('unknown', 'nope', GAME_CONTENT)).toBeNull();
  });

  it('escapes XSS payloads and strips tofu/PUA glyphs safely', () => {
    const xss = '<img src=x onerror=alert(1)><script>boom()</script>';
    const escaped = escapePlainText(xss);
    expect(escaped).not.toContain('<script>');
    expect(escaped).not.toContain('<img');
    expect(escaped).toContain('&lt;script&gt;');
    expect(sanitizeDisplayText('Hello \uFFFD \u25A1 \uE000 World')).toBe('Hello    World');
  });

  it('enforces strictly 1 active requestAnimationFrame callback across start/stop/restart', () => {
    let nextId = 1;
    const queue = new Map<number, FrameRequestCallback>();
    let peakActive = 0;

    const rAF = (cb: FrameRequestCallback): number => {
      const id = nextId++;
      queue.set(id, cb);
      peakActive = Math.max(peakActive, queue.size);
      return id;
    };
    const cAF = (id: number): void => {
      queue.delete(id);
    };

    const sched = createRafScheduler(rAF, cAF);
    let ticks = 0;
    const onFrame = () => {
      ticks += 1;
    };

    sched.start(onFrame);
    sched.start(onFrame);
    sched.start(onFrame);
    expect(queue.size).toBe(1);

    for (let i = 0; i < 5; i += 1) {
      const entries = Array.from(queue.entries());
      queue.clear();
      for (const [, fn] of entries) fn(i * 16.67);
    }
    expect(ticks).toBe(5);
    expect(peakActive).toBe(1);

    // Simulate entering/exiting screens or Retro Doom 3x
    for (let i = 0; i < 3; i += 1) {
      sched.stop();
      expect(queue.size).toBe(0);
      sched.start(onFrame);
      expect(queue.size).toBe(1);
    }
    sched.stop();
    expect(queue.size).toBe(0);
    expect(peakActive).toBe(1);
  });

  it('detects dog_chase distracted outcome for toy consumption', () => {
    expect(
      shouldConsumeDogToyForResult('dog_chase', {
        summaryText: 'Distracted Beignet (outcome: distracted, +10 Fun)'
      })
    ).toBe(true);
    expect(
      shouldConsumeDogToyForResult('dog_chase', {
        summaryText: 'Outran Beignet cleanly!'
      })
    ).toBe(false);
    expect(
      shouldConsumeDogToyForResult('basketball', {
        summaryText: 'Distracted crowd shot'
      })
    ).toBe(false);
  });

  it('keeps standalone local balance configurable at 100 SC and catalog strictly cosmetics-only (48 items)', async () => {
    const adapter = await createPlatformAdapter({ forceMode: 'local', initialLocalBalance: 100 });
    expect(adapter.mode).toBe('local');
    expect(await adapter.getBalance()).toBe(100);
    adapter.destroy();

    expect(COSMETICS).toHaveLength(48);
    const categories = new Set(COSMETICS.map((c) => c.category));
    expect(categories.size).toBe(10);
    for (const item of COSMETICS) {
      expect(item.gameplayEffect).toBeNull();
      expect(item.price).toBeGreaterThanOrEqual(15);
      expect(item.price).toBeLessThanOrEqual(400);
    }
  });

  it('has zero unsafe DOM sinks, forbidden playerDied literals, or external CDN URLs in M5B files', () => {
    const repoRoot = path.resolve(process.cwd());
    const filesToCheck = [
      'index.html',
      'src/main.ts',
      'src/styles/main.css',
      'src/app/controller.ts',
      'src/app/testHooks.ts',
      'src/ui/dom.ts',
      'src/ui/hud.ts',
      'src/ui/dialog.ts',
      'src/ui/drawers.ts',
      'src/ui/wardrobe.ts',
      'src/ui/battleUI.ts',
      'src/ui/screens.ts',
      'src/ui/touchControls.ts',
      'src/ui/index.ts'
    ];
    const forbiddenEvent = ['player', 'Died'].join('');
    const forbidden = [
      /\binnerHTML\b/,
      /\bouterHTML\b/,
      /\binsertAdjacentHTML\b/,
      /\bdocument\.write\b/,
      /\beval\s*\(/,
      /\bnew\s+Function\b/,
      new RegExp(forbiddenEvent),
      /https?:\/\/[^\s"'<>]+/
    ];
    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
      for (const rx of forbidden) {
        expect(rx.test(content), `Forbidden pattern ${rx} found in ${rel}`).toBe(false);
      }
    }
  });

  it('emits CSS-pixel pointer_tap coords matching minigame screenToLogical', () => {
    const payload = buildCanvasPointerTapPayload(812, 373, 900, 520);
    expect(payload.x).toBe(812);
    expect(payload.y).toBe(373);
    expect(payload.width).toBe(900);
    expect(payload.height).toBe(520);
    expect(payload.nx).toBeCloseTo(812 / 900, 6);
    expect(payload.ny).toBeCloseTo(373 / 520, 6);

    const layout = computeViewportLayout(payload.width, payload.height, 900, 520);
    const mapped = screenToLogical(payload.x, payload.y, layout);
    expect(mapped).not.toBeNull();
    expect(mapped!.x).toBeCloseTo(812, 4);
    expect(mapped!.y).toBeCloseTo(373, 4);

    const safeZero = buildCanvasPointerTapPayload(Number.NaN, -5, 0, -10);
    expect(safeZero).toEqual({ x: 0, y: -5, width: 1, height: 1, nx: 0, ny: -5 });
  });

  it('clamps day within daysLimit on retry game over so +1 minute does not re-trigger game_over', () => {
    const rng = createRng(77);
    const base = createInitialState('asher', 77);
    const overDay = { ...base, mode: 'game_over' as const, day: 31, daysLimit: 30, clockMinutes: 1400, energy: 0 };
    const retried = applyRetryGameOverState(overDay);
    expect(retried.mode).toBe('playing');
    expect(retried.day).toBe(30);
    expect(retried.clockMinutes).toBe(420);
    expect(retried.energy).toBeGreaterThanOrEqual(50);

    const next = reduce(retried, { type: 'advance_time', minutes: 1 }, GAME_CONTENT, rng).state;
    expect(next.mode).toBe('playing');
    expect(next.day).toBe(30);
    expect(next.clockMinutes).toBe(421);
  });

  it('blocks on* event handler attrs and executable URL schemes in isSafeHtmlAttr and el()', () => {
    expect(isSafeHtmlAttr('onclick', 'alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('ONERROR', 'alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('srcdoc', '<script>alert(1)</script>')).toBe(false);
    expect(isSafeHtmlAttr('href', 'javascript:alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('href', '  Java\nScript:alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('href', 'vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHtmlAttr('src', 'data:text/html,<script>1</script>')).toBe(false);
    expect(isSafeHtmlAttr('data-cosmetic-id', 'cosmetic_hat_cap')).toBe(true);
    expect(isSafeHtmlAttr('data-price', '45')).toBe(true);

    const attrs = new Map<string, string>();
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      createElement: () => ({
        setAttribute: (k: string, v: string) => {
          attrs.set(k, v);
        }
      })
    };
    try {
      el('div', {
        attrs: {
          onclick: 'alert(1)',
          ONLOAD: 'evil()',
          href: 'javascript:alert(1)',
          'data-safe': 'ok'
        }
      });
    } finally {
      if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
      else (globalThis as { document?: unknown }).document = prevDoc;
    }
    expect(attrs.has('onclick')).toBe(false);
    expect(attrs.has('ONLOAD')).toBe(false);
    expect(attrs.has('href')).toBe(false);
    expect(attrs.get('data-safe')).toBe('ok');
  });

  it('sets evilHamburgerPart2Defeated on wrapped_finale so New Game+ can start cleanly', () => {
    const rng = createRng(99);
    const base = createInitialState('asher', 99);
    const finale = applyWrappedFinaleState(base);
    expect(finale.mode).toBe('victory');
    expect(finale.completedActs).toEqual([1, 2, 3, 4, 5]);
    expect(finale.treehouse.stage).toBe(10);
    expect(finale.treehouse.hasCouch).toBe(true);
    expect(finale.treehouse.hasTV).toBe(true);
    expect(finale.treehouse.hasLEDs).toBe(true);
    expect(finale.treehouse.evilHamburgerPart2Defeated).toBe(true);
    expect(canStartNewGamePlus(finale)).toBe(true);

    const ngPlus = reduce(finale, { type: 'start_ng_plus', mutators: [] }, GAME_CONTENT, rng).state;
    expect(ngPlus.ngPlusLevel).toBe(1);
    expect(ngPlus.mode).toBe('playing');
  });

  it('places home/gp_center warp within dad_kyle interactRadius and clear of solid obstacles', () => {
    const resolved = resolveDebugWarp('home', 'gp_center', GAME_CONTENT);
    expect(resolved).toEqual({
      kind: 'zone',
      district: 'home',
      zoneId: 'gp_center',
      xOverride: 290,
      yOverride: 815
    });
    const home = GAME_CONTENT.districts.home;
    const target = findInteractTarget({ district: 'home', x: 290, y: 815 }, home);
    expect(target.kind).toBe('npc');
    expect(target.npc?.id).toBe('dad_kyle');
    expect(target.distance).toBeLessThanOrEqual(target.npc!.interactRadius);

    const bounds = getPlayerBounds(290, 815);
    for (const obs of home.obstacles) {
      expect(rectsOverlap(bounds, obs)).toBe(false);
    }
    for (const z of home.zones) {
      if (z.solid) expect(rectsOverlap(bounds, z.bounds)).toBe(false);
    }
  });

  it('sanitizes district sub-paths cleanly for SHENANIGANS_SET_SUBPATH', () => {
    expect(sanitizeDistrictSubPath('home')).toBe('/home');
    expect(sanitizeDistrictSubPath('DOWNTOWN')).toBe('/downtown');
    expect(sanitizeDistrictSubPath('../../etc/passwd')).toBe('/etcpasswd');
    expect(sanitizeDistrictSubPath('   ')).toBe('/home');
    expect(sanitizeDistrictSubPath('wilderness_1')).toBe('/wilderness_1');
  });

  it('releases inFlightCosmetics lock on both synchronous throw and async rejection', async () => {
    const inFlight = new Set<string>();
    let startCount = 0;
    let settleCount = 0;

    const syncAttempt = runCosmeticPurchaseWithLock(
      inFlight,
      'cosmetic_hat_test',
      () => { startCount += 1; },
      () => {
        throw new Error('sync boom');
      },
      () => { settleCount += 1; }
    );
    expect(syncAttempt).not.toBeNull();
    await expect(syncAttempt!).rejects.toThrow('sync boom');
    expect(inFlight.has('cosmetic_hat_test')).toBe(false);
    expect(startCount).toBe(1);
    expect(settleCount).toBe(1);

    let resolveAsync!: () => void;
    const pending = runCosmeticPurchaseWithLock(
      inFlight,
      'cosmetic_hat_test',
      () => { startCount += 1; },
      () => new Promise<void>((res) => { resolveAsync = res; }),
      () => { settleCount += 1; }
    );
    expect(inFlight.has('cosmetic_hat_test')).toBe(true);
    // Concurrent duplicate blocked while in-flight
    expect(
      runCosmeticPurchaseWithLock(
        inFlight,
        'cosmetic_hat_test',
        () => { startCount += 1; },
        async () => {},
        () => { settleCount += 1; }
      )
    ).toBeNull();
    resolveAsync();
    await pending;
    expect(inFlight.has('cosmetic_hat_test')).toBe(false);
    expect(startCount).toBe(2);
    expect(settleCount).toBe(2);

    const asyncErr = runCosmeticPurchaseWithLock(
      inFlight,
      'cosmetic_hat_test',
      () => { startCount += 1; },
      async () => {
        throw new Error('async boom');
      },
      () => { settleCount += 1; }
    );
    await expect(asyncErr!).rejects.toThrow('async boom');
    expect(inFlight.has('cosmetic_hat_test')).toBe(false);
    expect(settleCount).toBe(3);
  });

  it('renames Elliot Office option 0 to keep Code and avoid circuit/solder/ellicode collision', () => {
    const elliotLabel = getOfficePrimaryActionLabel('elliot');
    expect(elliotLabel).toBe('Code & Tinker (Maker Kit)');
    expect(elliotLabel).not.toMatch(/circuit|solder|ellicode/i);
    expect(elliotLabel).toMatch(/code/i);

    const asherLabel = getOfficePrimaryActionLabel('asher');
    expect(asherLabel).toMatch(/minecraft/i);
    expect(asherLabel).toMatch(/code/i);
  });

  it('disables Wardrobe buy buttons when balance or price is non-finite (e.g. NaN)', () => {
    expect(isCosmeticBuyDisabled(Number.NaN, 15, false)).toBe(true);
    expect(isCosmeticBuyDisabled(Number.POSITIVE_INFINITY, 15, false)).toBe(true);
    expect(isCosmeticBuyDisabled(Number.NEGATIVE_INFINITY, 15, false)).toBe(true);
    expect(isCosmeticBuyDisabled(100, Number.NaN, false)).toBe(true);
    expect(isCosmeticBuyDisabled(-5, 15, false)).toBe(true);
    expect(isCosmeticBuyDisabled(100, -1, false)).toBe(true);
    expect(isCosmeticBuyDisabled(14, 15, false)).toBe(true);
    expect(isCosmeticBuyDisabled(15, 15, true)).toBe(true);
    expect(isCosmeticBuyDisabled(15, 15, false)).toBe(false);
    expect(isCosmeticBuyDisabled(100, 15, false)).toBe(false);
  });

  it('releases active pour/spray holds on cleanup without idle spam, disposes after cleanup, and clears click suppression via timer', async () => {
    const idleEvents: string[] = [];
    const idlePour = createHoldActionTracker('pour_start', 'pour_stop', (t) => idleEvents.push(t));
    // Idle cleanup (e.g. viewport resize with no hold active) emits nothing.
    idlePour.cleanup();
    expect(idleEvents).toEqual([]);
    // Post-cleanup calls on a disposed tracker are ignored completely.
    idlePour.start();
    idlePour.stop(true);
    idlePour.handleClick('pour_burst');
    expect(idleEvents).toEqual([]);
    expect(idlePour.isHeld()).toBe(false);

    const pourEvents: string[] = [];
    const pour = createHoldActionTracker('pour_start', 'pour_stop', (t) => pourEvents.push(t));
    // Active hold interrupted by touchMode flip emits pour_stop exactly once.
    pour.start();
    expect(pour.isHeld()).toBe(true);
    pour.cleanup();
    pour.cleanup();
    pour.start();
    pour.handleClick('spray_burst');
    expect(pourEvents).toEqual(['pour_start', 'pour_stop']);

    const sprayEvents: string[] = [];
    const spray = createHoldActionTracker('spray_start', 'spray_stop', (t) => sprayEvents.push(t));
    spray.start();
    spray.stop(true);
    expect(spray.isClickSuppressed()).toBe(true);
    // Immediate synthetic click after pointerup is suppressed.
    spray.handleClick('spray_burst');
    expect(sprayEvents).toEqual(['spray_start', 'spray_stop']);
    spray.handleClick('spray_burst');
    expect(sprayEvents).toEqual(['spray_start', 'spray_stop', 'spray_burst']);

    // If no synthetic click follows pointerup, timer clears suppression cleanly.
    spray.start();
    spray.stop(true);
    expect(spray.isClickSuppressed()).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(spray.isClickSuppressed()).toBe(false);
    spray.handleClick('spray_burst');
    expect(sprayEvents).toEqual(['spray_start', 'spray_stop', 'spray_burst', 'spray_start', 'spray_stop', 'spray_burst']);

    // Cleanup clears any pending suppression timer immediately and ignores later clicks.
    spray.start();
    spray.stop(true);
    spray.cleanup();
    expect(spray.isClickSuppressed()).toBe(false);
    spray.handleClick('spray_burst');
    expect(sprayEvents).toEqual([
      'spray_start',
      'spray_stop',
      'spray_burst',
      'spray_start',
      'spray_stop',
      'spray_burst',
      'spray_start',
      'spray_stop'
    ]);
  });

  it('clears shop refresh retention when no shop dialog remains and avoids duplicate Mango prank dialog', () => {
    expect(shouldKeepShopRefresh([])).toBe(false);
    expect(shouldKeepShopRefresh([{ id: 'fd_fd_spaghetti_1_420' }])).toBe(false);
    expect(shouldKeepShopRefresh([{ id: 'mango_prank_alert' }, { id: 'shop_freeze_dried' }])).toBe(true);

    interface FakeNode {
      tag: string;
      attrs: Record<string, string>;
      children: FakeNode[];
      listeners: Record<string, EventListener[]>;
      textContent: string;
      style: Record<string, string>;
      className: string;
      setAttribute(k: string, v: string): void;
      addEventListener(ev: string, fn: EventListener): void;
      appendChild(child: FakeNode): FakeNode;
    }
    const makeFakeNode = (tag: string): FakeNode => {
      const node: FakeNode = {
        tag,
        attrs: {},
        children: [],
        listeners: {},
        textContent: '',
        style: {},
        className: '',
        setAttribute: (k, v) => {
          node.attrs[k] = v;
        },
        addEventListener: (ev, fn) => {
          (node.listeners[ev] ??= []).push(fn);
        },
        appendChild: (child) => {
          node.children.push(child);
          return child;
        }
      };
      return node;
    };
    const findAll = (root: FakeNode, pred: (n: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] => {
      if (pred(root)) out.push(root);
      for (const ch of root.children) findAll(ch, pred, out);
      return out;
    };

    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => makeFakeNode(tag),
      createTextNode: (text: string) => {
        const n = makeFakeNode('#text');
        n.textContent = text;
        return n;
      },
      createElementNS: (_ns: string, tag: string) => makeFakeNode(tag)
    };
    try {
      const baseState = {
        ...createInitialState('elliot', 12),
        dollars: 100,
        inventory: {
          ...createInitialState('elliot', 12).inventory,
          items: { fd_mango_sticky_rice: 1 }
        }
      };

      const dispatchCalls: Array<{ action: unknown; opts: unknown }> = [];
      const pushedDialogs: QueuedDialogEntry[] = [];
      const shopOk = buildFreezeDriedEntry({
        state: baseState,
        content: GAME_CONTENT,
        homeDepotCart: { nails: 0, screws: 0, lumber: 0, filament: 0 },
        onUpdateCart: () => {},
        onCheckoutHomeDepot: () => {},
        onDispatch: (action, opts) => {
          dispatchCalls.push({ action, opts });
          return true;
        },
        onBuyDirectItem: () => true,
        onLaunchMinigame: () => {},
        onStartBattle: () => {},
        onPushDialog: () => {},
        onPushDialogImmediate: (entry) => pushedDialogs.push(entry),
        onClose: () => {}
      });
      const mangoBtnOk = findAll(
        shopOk.customBody as unknown as FakeNode,
        (n) => n.tag === 'button' && n.attrs['aria-label'] === 'Taste Mango Sticky Rice'
      )[0]!;
      mangoBtnOk.listeners['click']![0]!(new Event('click'));
      expect(dispatchCalls).toEqual([
        { action: { type: 'eat_freeze_dried', mealId: 'fd_mango_sticky_rice' }, opts: { skipDialog: true } }
      ]);
      expect(pushedDialogs.map((d) => d.id)).toEqual(['mango_prank_alert']);

      // When dispatch returns false, do not push prank alert.
      pushedDialogs.length = 0;
      const shopFail = buildFreezeDriedEntry({
        state: baseState,
        content: GAME_CONTENT,
        homeDepotCart: { nails: 0, screws: 0, lumber: 0, filament: 0 },
        onUpdateCart: () => {},
        onCheckoutHomeDepot: () => {},
        onDispatch: () => false,
        onBuyDirectItem: () => true,
        onLaunchMinigame: () => {},
        onStartBattle: () => {},
        onPushDialog: () => {},
        onPushDialogImmediate: (entry) => pushedDialogs.push(entry),
        onClose: () => {}
      });
      const mangoBtnFail = findAll(
        shopFail.customBody as unknown as FakeNode,
        (n) => n.tag === 'button' && n.attrs['aria-label'] === 'Taste Mango Sticky Rice'
      )[0]!;
      mangoBtnFail.listeners['click']![0]!(new Event('click'));
      expect(pushedDialogs).toEqual([]);

      // Verify data-testid="skill-perk-<id>" lives on the Unlock button with skill metadata attrs.
      const drawer = renderSkillsDrawer({
        state: { ...baseState, skillPoints: 1 },
        onUnlockSkill: () => {},
        onClose: () => {}
      }) as unknown as FakeNode;
      const perkNodes = findAll(drawer, (n) => (n.attrs['data-testid'] ?? '').startsWith('skill-perk-'));
      expect(perkNodes.length).toBeGreaterThanOrEqual(24);
      for (const node of perkNodes) {
        expect(node.tag).toBe('button');
        expect(Boolean(node.attrs['data-skill-id'])).toBe(true);
        expect(Boolean(node.attrs['data-skill-tier'])).toBe(true);
      }
      const articles = findAll(drawer, (n) => n.tag === 'article' && Boolean(n.attrs['data-skill-id']));
      expect(articles.length).toBe(perkNodes.length);
      for (const art of articles) {
        expect(art.attrs['data-testid']).toBeUndefined();
      }
    } finally {
      if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
      else (globalThis as { document?: unknown }).document = prevDoc;
    }
  });

  it('gates non-finite/negative Wardrobe balances, isolates post-destroy async paths, and fixes touchControls hold/click lifecycle (M5 W4)', async () => {
    interface MiniNode {
      tag: string;
      tagName: string;
      attrs: Record<string, string>;
      children: MiniNode[];
      parentNode: MiniNode | null;
      listeners: Record<string, EventListener[]>;
      _text: string;
      textContent: string;
      firstChild: MiniNode | null;
      style: Record<string, string> & { setProperty(k: string, v: string): void };
      className: string;
      classList: {
        add(...names: string[]): void;
        remove(...names: string[]): void;
        toggle(name: string, force?: boolean): boolean;
        contains(name: string): boolean;
      };
      disabled: boolean;
      type: string;
      value: string;
      checked: boolean;
      title: string;
      setAttribute(k: string, v: string): void;
      getAttribute(k: string): string | null;
      removeAttribute(k: string): void;
      addEventListener(ev: string, fn: EventListener): void;
      removeEventListener(ev: string, fn: EventListener): void;
      dispatchEvent(ev: { type: string; preventDefault?: () => void }): boolean;
      appendChild(child: MiniNode): MiniNode;
      removeChild(child: MiniNode): MiniNode;
      contains(target: MiniNode | null): boolean;
      querySelector(sel: string): MiniNode | null;
      querySelectorAll(sel: string): MiniNode[];
      focus(): void;
    }

    const classesOf = (n: MiniNode): Set<string> =>
      new Set(n.className.split(/\s+/).filter(Boolean));
    const setClasses = (n: MiniNode, set: Set<string>): void => {
      n.className = Array.from(set).join(' ');
    };
    const matchesSimple = (n: MiniNode, sel: string): boolean => {
      const s = sel.trim();
      if (!s) return false;
      const tagAttr = s.match(/^([a-zA-Z0-9_-]+)\[([a-zA-Z0-9_-]+)="([^"]*)"\]$/);
      if (tagAttr) {
        const attrName = tagAttr[2]!;
        const attrVal = tagAttr[3]!;
        return (
          n.tag.toLowerCase() === tagAttr[1]!.toLowerCase() &&
          (n.attrs[attrName] === attrVal || (attrName === 'type' && n.type === attrVal))
        );
      }
      const attrPrefix = s.match(/^\[([a-zA-Z0-9_-]+)\^="([^"]*)"\]$/);
      if (attrPrefix) return (n.attrs[attrPrefix[1]!] ?? '').startsWith(attrPrefix[2]!);
      const attrExact = s.match(/^\[([a-zA-Z0-9_-]+)="([^"]*)"\]$/);
      if (attrExact) return n.attrs[attrExact[1]!] === attrExact[2]!;
      if (s.startsWith('.')) return classesOf(n).has(s.slice(1));
      return n.tag.toLowerCase() === s.toLowerCase();
    };
    const collectMatches = (root: MiniNode, sel: string, out: MiniNode[] = []): MiniNode[] => {
      for (const ch of root.children) {
        if (matchesSimple(ch, sel)) out.push(ch);
        collectMatches(ch, sel, out);
      }
      return out;
    };
    const collectText = (n: MiniNode): string =>
      n.tag === '#text' || n.children.length === 0 ? n._text : n.children.map(collectText).join('');

    let mutationCount = 0;
    const makeMiniNode = (tag: string): MiniNode => {
      const styleObj: MiniNode['style'] = Object.assign({} as Record<string, string>, {
        setProperty: (k: string, v: string) => {
          styleObj[k] = v;
        }
      });
      const node: MiniNode = {
        tag,
        tagName: tag.toUpperCase(),
        attrs: {},
        children: [],
        parentNode: null,
        listeners: {},
        _text: '',
        get textContent() {
          return collectText(node);
        },
        set textContent(v: string) {
          node._text = v;
          if (tag !== '#text') {
            node.children = [];
            mutationCount += 1;
          }
        },
        get firstChild() {
          return node.children[0] ?? null;
        },
        style: styleObj,
        className: '',
        classList: {
          add: (...names) => {
            const set = classesOf(node);
            for (const nm of names) if (nm) set.add(nm);
            setClasses(node, set);
          },
          remove: (...names) => {
            const set = classesOf(node);
            for (const nm of names) set.delete(nm);
            setClasses(node, set);
          },
          toggle: (name, force) => {
            const set = classesOf(node);
            const next = force ?? !set.has(name);
            if (next) set.add(name);
            else set.delete(name);
            setClasses(node, set);
            return next;
          },
          contains: (name) => classesOf(node).has(name)
        },
        disabled: false,
        type: '',
        value: '',
        checked: false,
        title: '',
        setAttribute: (k, v) => {
          node.attrs[k] = v;
          mutationCount += 1;
        },
        getAttribute: (k) => (k in node.attrs ? node.attrs[k]! : null),
        removeAttribute: (k) => {
          delete node.attrs[k];
          mutationCount += 1;
        },
        addEventListener: (ev, fn) => {
          (node.listeners[ev] ??= []).push(fn);
        },
        removeEventListener: (ev, fn) => {
          const list = node.listeners[ev];
          if (!list) return;
          node.listeners[ev] = list.filter((f) => f !== fn);
        },
        dispatchEvent: (ev) => {
          const payload = { preventDefault: () => {}, target: node, ...ev } as unknown as Event;
          for (const fn of [...(node.listeners[ev.type] ?? [])]) fn(payload);
          return true;
        },
        appendChild: (child) => {
          child.parentNode = node;
          node.children.push(child);
          mutationCount += 1;
          return child;
        },
        removeChild: (child) => {
          const idx = node.children.indexOf(child);
          if (idx >= 0) {
            node.children.splice(idx, 1);
            child.parentNode = null;
            mutationCount += 1;
          }
          return child;
        },
        contains: (target) => {
          let cur = target;
          while (cur) {
            if (cur === node) return true;
            cur = cur.parentNode;
          }
          return false;
        },
        querySelector: (sel) => collectMatches(node, sel)[0] ?? null,
        querySelectorAll: (sel) => collectMatches(node, sel),
        focus: () => {}
      };
      return node;
    };

    const g = globalThis as Record<string, unknown>;
    const prevDoc = g.document;
    const prevWin = g.window;
    const docEl = makeMiniNode('html');
    const bodyEl = makeMiniNode('body');
    const fakeDoc = {
      documentElement: docEl,
      body: bodyEl,
      activeElement: null,
      createElement: (tag: string) => makeMiniNode(tag),
      createTextNode: (text: string) => {
        const n = makeMiniNode('#text');
        n._text = text;
        return n;
      },
      createElementNS: (_ns: string, tag: string) => makeMiniNode(tag),
      addEventListener: () => {},
      removeEventListener: () => {},
      querySelector: (sel: string) => bodyEl.querySelector(sel),
      querySelectorAll: (sel: string) => bodyEl.querySelectorAll(sel)
    };
    const fakeWin = {
      location: { search: '' },
      innerWidth: 1024,
      innerHeight: 768,
      devicePixelRatio: 1,
      matchMedia: () => ({ matches: false }),
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {}
    };
    g.document = fakeDoc;
    g.window = fakeWin;

    try {
      const baseState = createInitialState('asher', 17);

      // 1a) Direct renderWardrobeDrawer rejects Infinity, -Infinity, NaN, and negative balance
      for (const badBal of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN, -10]) {
        const drawer = renderWardrobeDrawer({
          state: baseState,
          balance: badBal,
          ownedIds: [],
          equippedIds: [],
          dailyClaimed: false,
          inFlightIds: new Set<string>(),
          selectedCategory: 'all',
          feedback: null,
          onSelectCategory: () => {},
          onClaimDaily: () => {},
          onBuy: () => {},
          onEquip: () => {},
          onClose: () => {}
        }) as unknown as MiniNode;
        const buyBtns = drawer.querySelectorAll('[data-testid^="cosmetic-buy-"]');
        expect(buyBtns.length, `badBal=${badBal}`).toBe(48);
        expect(buyBtns.every((b) => b.disabled), `all disabled for ${badBal}`).toBe(true);
        const chip = drawer.querySelector('.wardrobe-balance-chip');
        expect(chip?.textContent).toBe('Balance: 0 SC');
      }

      // 1b) ui.render(Infinity) sanitizes lastSnap.scBalance so tab-switch & feedback stay 48/48 disabled
      const uiRoot = makeMiniNode('div');
      let resolveBuy!: () => void;
      const stubRenderer = {
        renderFrame: () => {},
        renderPortrait: () => {},
        dispose: () => {}
      } as unknown as Parameters<typeof createUiShell>[1];
      const ui = createUiShell(uiRoot as unknown as HTMLElement, stubRenderer, {
        onStartGame: () => {},
        onContinueAutosave: () => {},
        onResume: () => {},
        onPause: () => {},
        onReturnToTitle: () => {},
        onRetryGameOver: () => {},
        onDispatch: () => true,
        onBuyDirectItem: () => true,
        onLaunchMinigame: () => {},
        onMinigameAction: () => {},
        onCancelMinigame: () => {},
        onStartBattle: () => {},
        onBattleAction: () => {},
        onFinishBattle: () => {},
        onRetryBattle: () => {},
        onClaimDailyBonus: () => {},
        onBuyCosmetic: () => new Promise<void>((res) => { resolveBuy = res; }),
        onEquipCosmetic: () => {},
        onWardrobeVisibilityChange: () => {},
        onSaveSlot: () => {},
        onLoadSlot: () => {},
        onDeleteSlot: () => {},
        onExportSave: () => {},
        onImportSaveFile: () => {},
        onMusicVolume: () => {},
        onSfxVolume: () => {},
        onToggleMute: () => {},
        onStartNgPlus: () => {},
        onInteract: () => {},
        onTouchDir: () => {},
        onTouchActionPress: () => {},
        onTouchActionRelease: () => {}
      });

      const snapBase = {
        screen: 'playing' as const,
        state: baseState,
        content: GAME_CONTENT,
        scBalance: Number.POSITIVE_INFINITY,
        ownedCosmetics: [] as readonly string[],
        equippedCosmeticIds: [] as readonly string[],
        dailyBonusClaimed: false,
        hasAutosave: false,
        saveSlots: [],
        saveError: null,
        saveStatus: null,
        musicVolume: 0.5,
        sfxVolume: 0.5,
        muted: false,
        interactLabel: null,
        activeMinigame: null,
        battleTimingPos: 0.5,
        battleTurnLocked: false,
        toasts: [] as readonly string[]
      };
      ui.render(snapBase);
      ui.openDrawer('wardrobe');
      const allTab = uiRoot.querySelector('[aria-label="Filter All cosmetics"]');
      allTab?.dispatchEvent({ type: 'click' });
      ui.setWardrobeFeedback({ text: 'Check balance', kind: 'err' });
      const infBuys = uiRoot.querySelectorAll('[data-testid^="cosmetic-buy-"]');
      expect(infBuys.length).toBe(48);
      expect(infBuys.every((b) => b.disabled)).toBe(true);
      expect(uiRoot.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 0 SC');

      // 1c) ui.updateBalance(Infinity) resets lastSnap.scBalance so Wardrobe tab switch stays 0 SC & 48/48 disabled
      ui.render({ ...snapBase, scBalance: 100 });
      ui.updateBalance(Number.POSITIVE_INFINITY);
      const hatsTab = uiRoot.querySelector('[aria-label="Filter Hats"]');
      expect(hatsTab).not.toBeNull();
      hatsTab!.dispatchEvent({ type: 'click' });
      const allTabAfterInf = uiRoot.querySelector('[aria-label="Filter All cosmetics"]');
      expect(allTabAfterInf).not.toBeNull();
      allTabAfterInf!.dispatchEvent({ type: 'click' });
      expect(uiRoot.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 0 SC');
      const postInfBuys = uiRoot.querySelectorAll('[data-testid^="cosmetic-buy-"]');
      expect(postInfBuys.length).toBe(48);
      expect(postInfBuys.every((b) => b.disabled)).toBe(true);

      // 2a) Pending cosmetic buy & post-destroy UI mutators perform zero detached DOM mutations
      ui.render({ ...snapBase, scBalance: 100 });
      const firstItem = COSMETICS[0]!;
      const buyBtn = uiRoot.querySelector(`[data-testid="cosmetic-buy-${firstItem.id}"]`);
      expect(buyBtn?.disabled).toBe(false);
      buyBtn?.dispatchEvent({ type: 'click' });
      ui.destroy();
      const mutationsAfterDestroy = mutationCount;
      ui.updateToasts(['post-destroy toast']);
      ui.updateMinigameHudSummary([{ label: 'Score', value: '99' }]);
      ui.openShop('home_depot', { ...snapBase, scBalance: 100 });
      ui.pushDialog({ id: 'post_destroy_dlg', speaker: 'Test', title: 'Test', body: 'Ignored' });
      ui.openDrawer('wardrobe');
      ui.setWardrobeFeedback({ text: 'Should not render', kind: 'err' });
      ui.closeDrawer();
      ui.clearDialogs();
      ui.updateBattleTimingCursor(0.9);
      resolveBuy();
      await Promise.resolve();
      await Promise.resolve();
      expect(mutationCount).toBe(mutationsAfterDestroy);

      // 2b) Controller guards Infinity balances (getBalance / claimDailyBonus / spendCoins) and post-destroy async paths
      const canvasEl = makeMiniNode('canvas') as unknown as HTMLCanvasElement;
      (canvasEl as unknown as { getContext: () => null }).getContext = () => null;
      (canvasEl as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 800, height: 600 } as DOMRect);
      const ctrlUiRoot = makeMiniNode('div');
      const storageMap = new Map<string, string>();
      const memStorage = {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => { storageMap.set(k, v); },
        removeItem: (k: string) => { storageMap.delete(k); }
      };
      const prevLocalStorage = g.localStorage;
      g.localStorage = memStorage;
      (fakeWin as unknown as { localStorage: typeof memStorage }).localStorage = memStorage;
      let subPathCalls = 0;
      const fakeAdapter: PlatformAdapter = {
        mode: 'local',
        init: async () => ({ id: 'local', username: 'local', displayName: 'Local', isShenanigans: false }),
        getBalance: async () => Number.POSITIVE_INFINITY,
        getOwnedCosmetics: async () => [],
        claimDailyBonus: async () => ({ success: true, balance: Number.POSITIVE_INFINITY }),
        earnCoins: async () => ({ success: true, balance: 100 }),
        spendCoins: async () => ({ success: true, balance: Number.POSITIVE_INFINITY }),
        submitScore: async () => {},
        notify: async () => true,
        setSubPath: () => { subPathCalls += 1; },
        setShellOverlayState: () => {},
        onBalanceChange: () => () => {},
        onAudioToggle: () => () => {},
        getRecentPostMessages: () => [],
        destroy: () => {}
      };
      try {
        platformMockState.override = async () => fakeAdapter;
        const ctrl = createAppController(canvasEl, ctrlUiRoot as unknown as HTMLElement);
        await ctrl.boot();
        const dbgHook = (fakeWin as Record<string, unknown>).__FAMILY_RPG_DEBUG__ as
          | {
              getSnapshot(): { shaniCoins: { balance: number; ownedIds: string[] } };
              warpToZone?: (district: string, zoneAlias: string) => boolean;
            }
          | undefined;
        expect(dbgHook).toBeDefined();
        // Start game & open wardrobe via UI controls
        const startBtn = ctrlUiRoot.querySelector('[data-testid="start-asher"]');
        expect(startBtn).not.toBeNull();
        startBtn!.dispatchEvent({ type: 'click' });
        const wardrobeBtn = ctrlUiRoot.querySelector('[data-testid="hud-btn-wardrobe"]');
        expect(wardrobeBtn).not.toBeNull();
        wardrobeBtn!.dispatchEvent({ type: 'click' });
        expect(ctrlUiRoot.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 0 SC');
        expect(Number.isFinite(dbgHook!.getSnapshot().shaniCoins.balance)).toBe(true);
        expect(dbgHook!.getSnapshot().shaniCoins.balance).toBe(0);

        // Trigger claimDailyBonus returning Infinity -> balance must stay finite 0
        const claimBtn = ctrlUiRoot.querySelector('[aria-label="Claim Daily Bonus (+25 SC)"]');
        expect(claimBtn).not.toBeNull();
        claimBtn!.dispatchEvent({ type: 'click' });
        await new Promise((r) => setTimeout(r, 10));
        expect(ctrlUiRoot.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 0 SC');
        const postBonusBuys = ctrlUiRoot.querySelectorAll('[data-testid^="cosmetic-buy-"]');
        expect(postBonusBuys.length).toBe(48);
        expect(postBonusBuys.every((b) => b.disabled)).toBe(true);

        // Trigger import save file + destroy before file.text() resolves -> zero writes/subPath calls
        const validExport = exportSave(createInitialState('elliot', 21), 'slot_1').data!;
        let resolveImportText!: (text: string) => void;
        const fakeFile = {
          size: validExport.length,
          text: () => new Promise<string>((res) => { resolveImportText = res; })
        } as unknown as File;
        const savesBtn = ctrlUiRoot.querySelector('[data-testid="hud-btn-saves"]');
        expect(savesBtn).not.toBeNull();
        savesBtn!.dispatchEvent({ type: 'click' });
        const fileInput = ctrlUiRoot.querySelector('input[type="file"]');
        expect(fileInput).not.toBeNull();
        (fileInput as unknown as { files: File[] }).files = [fakeFile];
        fileInput!.dispatchEvent({ type: 'change' });
        const storageWritesBeforeDestroy = storageMap.size;
        const subBeforeDestroy = subPathCalls;
        ctrl.destroy();
        resolveImportText(validExport);
        await new Promise((r) => setTimeout(r, 10));
        expect(storageMap.size).toBe(storageWritesBeforeDestroy);
        expect(subPathCalls).toBe(subBeforeDestroy);

        // Verify spendCoins returning Infinity preserves finite balance, and post-destroy onBuyCosmetic never dispatches or mutates detached DOM
        const ctrl2Root = makeMiniNode('div');
        let subCalls2 = 0;
        let spendCallIdx = 0;
        let finishSpend2!: (v: { success: boolean; balance: number; error?: string }) => void;
        platformMockState.override = async () => ({
          ...fakeAdapter,
          getBalance: async () => 100,
          spendCoins: async () => {
            spendCallIdx += 1;
            if (spendCallIdx === 1) return { success: true, balance: Number.POSITIVE_INFINITY };
            return new Promise((res) => { finishSpend2 = res; });
          },
          setSubPath: () => { subCalls2 += 1; }
        });
        const ctrl2 = createAppController(canvasEl, ctrl2Root as unknown as HTMLElement);
        await ctrl2.boot();
        ctrl2Root.querySelector('[data-testid="start-asher"]')!.dispatchEvent({ type: 'click' });
        ctrl2Root.querySelector('[data-testid="hud-btn-wardrobe"]')!.dispatchEvent({ type: 'click' });
        const buyBtnInf = ctrl2Root.querySelector(`[data-testid="cosmetic-buy-${firstItem.id}"]`)!;
        expect(buyBtnInf.disabled).toBe(false);
        buyBtnInf.dispatchEvent({ type: 'click' });
        await new Promise((r) => setTimeout(r, 10));
        expect(ctrl2Root.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 100 SC');

        const secondItem = COSMETICS[1]!;
        const buyBtn2 = ctrl2Root.querySelector(`[data-testid="cosmetic-buy-${secondItem.id}"]`)!;
        expect(buyBtn2.disabled).toBe(false);
        buyBtn2.dispatchEvent({ type: 'click' });
        await Promise.resolve();
        const subBeforeDestroy2 = subCalls2;
        ctrl2.destroy();
        const mutBeforeSettle2 = mutationCount;
        finishSpend2({ success: true, balance: 85 });
        await new Promise((r) => setTimeout(r, 10));
        expect(subCalls2).toBe(subBeforeDestroy2);
        expect(mutationCount).toBe(mutBeforeSettle2);

        // 2c) Queued earnCoins & submitScore behind a blocked platformQueue task do not execute after ctrl.destroy()
        const prevSearch = fakeWin.location.search;
        try {
          fakeWin.location.search = '?debug=1';
          const ctrl3Root = makeMiniNode('div');
          let resolveDailyBlock!: (v: { success: boolean; balance: number }) => void;
          let dailyCalls3 = 0;
          let earnCalls3 = 0;
          let scoreCalls3 = 0;
          platformMockState.override = async () => ({
            ...fakeAdapter,
            getBalance: async () => 100,
            claimDailyBonus: () => {
              dailyCalls3 += 1;
              return new Promise((res) => { resolveDailyBlock = res; });
            },
            earnCoins: async () => {
              earnCalls3 += 1;
              return { success: true, balance: 150 };
            },
            submitScore: async () => {
              scoreCalls3 += 1;
            }
          });
          const ctrl3 = createAppController(canvasEl, ctrl3Root as unknown as HTMLElement);
          await ctrl3.boot();
          const dbg3 = (fakeWin as Record<string, unknown>).__FAMILY_RPG_DEBUG__ as
            | {
                getSnapshot(): { shaniCoins: { balance: number; ownedIds: string[] } };
                warpToZone?: (district: string, zoneAlias: string) => boolean;
              }
            | undefined;
          expect(dbg3).toBeDefined();
          expect(dbg3!.warpToZone).toBeDefined();
          ctrl3Root.querySelector('[data-testid="start-asher"]')!.dispatchEvent({ type: 'click' });
          ctrl3Root.querySelector('[data-testid="hud-btn-wardrobe"]')!.dispatchEvent({ type: 'click' });
          ctrl3Root.querySelector('[aria-label="Claim Daily Bonus (+25 SC)"]')!.dispatchEvent({ type: 'click' });
          // Enqueue both earnCoins and submitScore behind the unresolved claimDailyBonus
          expect(dbg3!.warpToZone!('home', 'wrapped_finale')).toBe(true);
          await Promise.resolve();
          expect(dailyCalls3).toBe(1);
          expect(earnCalls3).toBe(0);
          expect(scoreCalls3).toBe(0);
          ctrl3.destroy();
          resolveDailyBlock({ success: true, balance: 125 });
          await new Promise((r) => setTimeout(r, 15));
          expect(earnCalls3).toBe(0);
          expect(scoreCalls3).toBe(0);
          expect(dbg3!.getSnapshot().shaniCoins.balance).toBe(100);

          // 2d) Negative finite balance (-5) rejected across getBalance, claimDailyBonus, onBalanceChange, spendCoins, earnCoins
          const ctrlNegRoot = makeMiniNode('div');
          let emitBalance!: (bal: number) => void;
          let spendNegCalls = 0;
          let earnNegCalls = 0;
          platformMockState.override = async () => ({
            ...fakeAdapter,
            getBalance: async () => -5,
            claimDailyBonus: async () => ({ success: true, balance: -5 }),
            onBalanceChange: (listener) => {
              emitBalance = listener;
              return () => {};
            },
            spendCoins: async () => {
              spendNegCalls += 1;
              return { success: true, balance: -5 };
            },
            earnCoins: async () => {
              earnNegCalls += 1;
              return { success: true, balance: -5 };
            }
          });
          const ctrlNeg = createAppController(canvasEl, ctrlNegRoot as unknown as HTMLElement);
          try {
            await ctrlNeg.boot();
            const dbgNeg = (fakeWin as Record<string, unknown>).__FAMILY_RPG_DEBUG__ as
              | {
                  getSnapshot(): { shaniCoins: { balance: number; ownedIds: string[] } };
                  warpToZone?: (district: string, zoneAlias: string) => boolean;
                }
              | undefined;
            expect(dbgNeg).toBeDefined();
            ctrlNegRoot.querySelector('[data-testid="start-asher"]')!.dispatchEvent({ type: 'click' });
            ctrlNegRoot.querySelector('[data-testid="hud-btn-wardrobe"]')!.dispatchEvent({ type: 'click' });
            expect(dbgNeg!.getSnapshot().shaniCoins.balance).toBe(0);
            expect(ctrlNegRoot.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 0 SC');
            const negBuys = ctrlNegRoot.querySelectorAll('[data-testid^="cosmetic-buy-"]');
            expect(negBuys.length).toBe(48);
            expect(negBuys.every((b) => b.disabled)).toBe(true);

            // claimDailyBonus returning -5 keeps balance 0 & all buys disabled
            ctrlNegRoot.querySelector('[aria-label="Claim Daily Bonus (+25 SC)"]')!.dispatchEvent({ type: 'click' });
            await new Promise((r) => setTimeout(r, 15));
            expect(dbgNeg!.getSnapshot().shaniCoins.balance).toBe(0);
            expect(ctrlNegRoot.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 0 SC');
            expect(
              ctrlNegRoot.querySelectorAll('[data-testid^="cosmetic-buy-"]').every((b) => b.disabled)
            ).toBe(true);

            // Valid balance update (50) works, then negative onBalanceChange(-5) is ignored
            emitBalance(50);
            expect(dbgNeg!.getSnapshot().shaniCoins.balance).toBe(50);
            emitBalance(-5);
            expect(dbgNeg!.getSnapshot().shaniCoins.balance).toBe(50);
            expect(ctrlNegRoot.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 50 SC');

            // spendCoins returning -5 keeps balance at 50
            const buyNegBtn = ctrlNegRoot.querySelector(`[data-testid="cosmetic-buy-${firstItem.id}"]`)!;
            expect(buyNegBtn.disabled).toBe(false);
            buyNegBtn.dispatchEvent({ type: 'click' });
            await new Promise((r) => setTimeout(r, 15));
            expect(spendNegCalls).toBe(1);
            expect(dbgNeg!.getSnapshot().shaniCoins.balance).toBe(50);
            expect(ctrlNegRoot.querySelector('.wardrobe-balance-chip')?.textContent).toBe('Balance: 50 SC');

            // earnCoins returning -5 keeps balance at 50
            expect(dbgNeg!.warpToZone!('home', 'wrapped_finale')).toBe(true);
            await new Promise((r) => setTimeout(r, 15));
            expect(earnNegCalls).toBeGreaterThanOrEqual(1);
            expect(dbgNeg!.getSnapshot().shaniCoins.balance).toBe(50);
            expect(ctrlNegRoot.querySelector('.wrapped-sc-value')?.textContent).toBe('50 SC');
          } finally {
            ctrlNeg.destroy();
          }
        } finally {
          fakeWin.location.search = prevSearch;
        }
      } finally {
        if (prevLocalStorage === undefined) delete g.localStorage;
        else g.localStorage = prevLocalStorage;
      }

      // 3) touchControls releases held action on setVisible(false), setMinigameMode(false), destroy(), and clears suppressNextClick via setTimeout(0)
      let presses = 0;
      let releases = 0;
      const tc = createTouchControls({
        onDirectionChange: () => {},
        onActionPress: () => { presses += 1; },
        onActionRelease: () => { releases += 1; }
      });
      const tcRoot = tc.element as unknown as MiniNode;
      const actBtn = tcRoot.querySelector('[data-testid="touch-action"]')!;

      // Hold + setVisible(false) releases exactly once; trailing pointerup does not double-release
      actBtn.dispatchEvent({ type: 'pointerdown' });
      expect(presses).toBe(1);
      expect(releases).toBe(0);
      tc.setVisible(false);
      expect(releases).toBe(1);
      actBtn.dispatchEvent({ type: 'pointerup' });
      expect(releases).toBe(1);

      // Hold in minigame + exit minigame (setMinigameMode(false)) releases exactly once
      tc.setVisible(true);
      tc.setMinigameMode(true);
      actBtn.dispatchEvent({ type: 'pointerdown' });
      expect(presses).toBe(2);
      tc.setMinigameMode(false);
      expect(releases).toBe(2);

      // Trailing click right after pointerup is suppressed, but click after 15ms works!
      actBtn.dispatchEvent({ type: 'pointerdown' });
      actBtn.dispatchEvent({ type: 'pointerup' });
      expect(presses).toBe(3);
      expect(releases).toBe(3);
      actBtn.dispatchEvent({ type: 'click' });
      expect(presses).toBe(3);
      actBtn.dispatchEvent({ type: 'pointerdown' });
      actBtn.dispatchEvent({ type: 'pointerup' });
      await new Promise((r) => setTimeout(r, 15));
      actBtn.dispatchEvent({ type: 'click' });
      expect(presses).toBe(5);
      expect(releases).toBe(5);

      // Hold + destroy() releases held action
      actBtn.dispatchEvent({ type: 'pointerdown' });
      expect(presses).toBe(6);
      tc.destroy();
      expect(releases).toBe(6);
    } finally {
      platformMockState.override = null;
      if (prevDoc === undefined) delete g.document;
      else g.document = prevDoc;
      if (prevWin === undefined) delete g.window;
      else g.window = prevWin;
    }
  });

  it('filters Fugu Express signature meal buttons by active sibling', () => {
    const g = globalThis as { document?: unknown };
    const prevDoc = g.document;
    interface NodeLike {
      tag: string;
      attrs: Record<string, string>;
      children: NodeLike[];
      textContent: string;
      className: string;
      style: Record<string, string>;
      setAttribute(k: string, v: string): void;
      appendChild(c: NodeLike): NodeLike;
      addEventListener(): void;
    }
    const mk = (tag: string): NodeLike => {
      const n: NodeLike = {
        tag,
        attrs: {},
        children: [],
        textContent: '',
        className: '',
        style: {},
        setAttribute: (k, v) => { n.attrs[k] = v; },
        appendChild: (c) => { n.children.push(c); return c; },
        addEventListener: () => {}
      };
      return n;
    };
    const collectButtonLabels = (node: NodeLike | undefined, out: string[] = []): string[] => {
      if (!node) return out;
      if (node.tag === 'button') out.push(node.attrs['aria-label'] ?? node.textContent);
      for (const ch of node.children) collectButtonLabels(ch, out);
      return out;
    };
    g.document = { createElement: mk, createTextNode: (t: string) => ({ ...mk('#text'), textContent: t }) };
    try {
      const makeCtx = (sibling: 'asher' | 'elliot') => ({
        state: { ...createInitialState(sibling, 1), dollars: 300 },
        content: GAME_CONTENT,
        homeDepotCart: { nails: 0, screws: 0, lumber: 0, filament: 0 },
        onUpdateCart: () => {},
        onCheckoutHomeDepot: () => {},
        onDispatch: () => true,
        onBuyDirectItem: () => true,
        onLaunchMinigame: () => {},
        onStartBattle: () => {},
        onPushDialog: () => {},
        onPushDialogImmediate: () => {},
        onClose: () => {}
      });
      const asherBtns = collectButtonLabels(buildFuguExpressEntry(makeCtx('asher')).customBody as unknown as NodeLike);
      const elliotBtns = collectButtonLabels(buildFuguExpressEntry(makeCtx('elliot')).customBody as unknown as NodeLike);
      expect(asherBtns.some((b) => /dumpling/i.test(b))).toBe(true);
      expect(asherBtns.some((b) => /bento/i.test(b))).toBe(false);
      expect(elliotBtns.some((b) => /bento/i.test(b))).toBe(true);
      expect(elliotBtns.some((b) => /dumpling/i.test(b))).toBe(false);
    } finally {
      if (prevDoc === undefined) delete g.document;
      else g.document = prevDoc;
    }
  });
});
