import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SUPREME_COURT_DEBATES } from '../content/combatData';
import { CANONICAL_MINIGAME_IDS as DISTRICT_MINIGAME_IDS, DISTRICTS } from '../content/districts';
import { AWESOME_SAUCE_SCALE, BURGER_SPOT_DETAILS, ITEMS, PRINT_BLUEPRINTS } from '../content/items';
import {
  buyHomeDepotCart,
  DOG_CHASE_FENCE_SPEED_BASE,
  get3dPrintSuccessChance,
  getDogChaseFenceSpeed,
  MAX_CART_QTY
} from '../engine/economy';
import { createRng } from '../engine/rng';
import { getMinigameFirstClearCoinEvent, MINIGAME_FIRST_CLEAR_COINS } from '../engine/shaniCoins';
import { createInitialState } from '../engine/state';
import type { CharacterId, ContentRegistry, GameState, MinigameResult } from '../engine/types';
import { BEIGNET_PENALTY_ENERGY, DOG_TOY_COOLDOWN_MINUTES } from '../engine/world';
import {
  adjustCartQty,
  AWESOME_SAUCE_LABELS,
  buildMinigameResult,
  BURGER_TOUR_SPOTS,
  CANONICAL_MINIGAME_IDS,
  castRayDDA,
  CHESS_PUZZLES,
  CIRCUIT_STAGES,
  clearCart,
  computeCalibrationScore,
  computeCartTotal,
  computeHomeDepotShiftPayout,
  computeViewportLayout,
  createCartState,
  createHeldRepeatTracker,
  createMinigame,
  DOOM_MAP,
  drawFittedText,
  drawRoundedRect,
  evaluateCircuit,
  generateMathQuestion,
  getBasketballMeterSpeed,
  getDogJumpApexHeight,
  hasMinigame,
  isSquareAttacked,
  isValidAwesomeRating,
  isValidChessSolution,
  MINIGAME_METADATA,
  MINIGAME_REGISTRY,
  PRINT_LAB_BLUEPRINTS,
  PUTTSHACK_BUMPERS,
  screenToLogical,
  setCartQty,
  SLURPEE_CREW,
  stepHeldRepeat,
  stepMiniGolfBall,
  SUPREME_COURT_CASES,
  toEngineCartPayload,
  VOXEL_POINTS,
  type MinigameContext,
  type MinigameInputState
} from '../minigames';

function emptyInput(overrides: Partial<MinigameInputState> = {}): MinigameInputState {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    action: false,
    actionJustPressed: false,
    secondaryJustPressed: false,
    cancelJustPressed: false,
    ...overrides
  };
}

function makeMinimalContent(): ContentRegistry {
  return {
    districts: {} as ContentRegistry['districts'],
    fastTravelPins: [],
    items: {},
    blueprints: { ...PRINT_BLUEPRINTS },
    quests: {},
    dailyBounties: [],
    skills: {},
    moves: {},
    enemies: {},
    achievements: [],
    collectibles: {},
    cosmetics: []
  };
}

function makeCtx(opts: {
  character?: CharacterId;
  seed?: string;
  meta?: Record<string, string | number | boolean>;
  mutateState?: (s: GameState) => void;
} = {}): {
  ctx: MinigameContext;
  results: MinigameResult[];
  cancelled: () => number;
  sounds: string[];
} {
  const seed = opts.seed ?? 'test_seed_123';
  const state = createInitialState(opts.character ?? 'asher', seed);
  if (opts.mutateState) opts.mutateState(state);
  const results: MinigameResult[] = [];
  const sounds: string[] = [];
  let cancelCount = 0;

  const ctx: MinigameContext = {
    state,
    content: makeMinimalContent(),
    rng: createRng(opts.seed ?? 'test_seed_123'),
    character: opts.character ?? 'asher',
    ...(opts.meta ? { meta: opts.meta } : {}),
    emitSound(cue) {
      sounds.push(cue.id);
    },
    finish(res) {
      results.push(res);
    },
    cancel() {
      cancelCount += 1;
    }
  };
  return { ctx, results, cancelled: () => cancelCount, sounds };
}

function createCanvasAuditMock() {
  const badArgs: string[] = [];
  const texts: string[] = [];

  const checkNums = (fn: string, args: unknown[]) => {
    for (const a of args) {
      if (typeof a === 'number' && !Number.isFinite(a)) {
        badArgs.push(`${fn}(${args.map(String).join(', ')})`);
      }
    }
  };

  const gradient = {
    addColorStop: vi.fn((...args: unknown[]) => checkNums('addColorStop', args))
  };

  const mock = new Proxy(
    {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '12px sans-serif',
      textAlign: 'left',
      globalAlpha: 1,
      createLinearGradient: (...args: unknown[]) => {
        checkNums('createLinearGradient', args);
        return gradient;
      },
      fillText: (text: string, ...args: unknown[]) => {
        texts.push(String(text));
        checkNums('fillText', args);
      },
      strokeText: (text: string, ...args: unknown[]) => {
        texts.push(String(text));
        checkNums('strokeText', args);
      },
      measureText: (text: string) => ({ width: String(text).length * 7 })
    } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (prop in target) return target[prop];
        return (...args: unknown[]) => {
          checkNums(prop, args);
        };
      },
      set(target, prop: string, val: unknown) {
        if (typeof val === 'number' && !Number.isFinite(val)) {
          badArgs.push(`set ${prop}=${String(val)}`);
        }
        target[prop] = val;
        return true;
      }
    }
  );

  return {
    ctx2d: mock as unknown as CanvasRenderingContext2D,
    badArgs,
    texts
  };
}

describe('M4 Registry & Global Invariants', () => {
  it('registers exact 12 canonical minigame IDs matching src/content/districts.ts', () => {
    expect([...CANONICAL_MINIGAME_IDS]).toEqual([...DISTRICT_MINIGAME_IDS]);
    expect(Object.keys(MINIGAME_REGISTRY)).toHaveLength(12);
    expect(Object.keys(MINIGAME_METADATA)).toHaveLength(12);
    for (const id of DISTRICT_MINIGAME_IDS) {
      expect(hasMinigame(id)).toBe(true);
      expect(hasMinigame(`  ${id.toUpperCase()}  `)).toBe(true);
      const ctrl = createMinigame(id);
      expect(ctrl.id).toBe(id);
      expect(ctrl.title.length).toBeGreaterThan(2);
    }
  });

  it('rejects unknown and prototype-pollution minigame IDs cleanly', () => {
    for (const bad of [
      '',
      'fire_rescue_911',
      'home_depot',
      '__proto__',
      'constructor',
      'toString',
      'basketball\n',
      'basketball\r',
      'basketball\t',
      'dog_chase\0'
    ]) {
      expect(hasMinigame(bad)).toBe(false);
      expect(() => createMinigame(bad)).toThrow();
    }
  });

  it('matches 12/12 MINIGAME_METADATA district & zoneId verbatim against src/content/districts.ts', () => {
    for (const id of CANONICAL_MINIGAME_IDS) {
      const meta = MINIGAME_METADATA[id];
      const districtDef = DISTRICTS[meta.district];
      expect(districtDef, `${id} district ${meta.district}`).toBeDefined();
      const zone = districtDef.zones.find((z) => z.id === meta.zoneId);
      expect(zone, `${id} zone ${meta.district}.${meta.zoneId}`).toBeDefined();
      expect(zone?.minigameId, `${id} zone.minigameId`).toBe(id);
    }
  });

  it('contains zero forbidden timers, unsafe DOM sinks, or fatal-death literal emits in src/minigames/*.ts', () => {
    const dir = join(process.cwd(), 'src', 'minigames');
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(14);
    const forbiddenDeathToken = 'player' + 'Died';
    for (const file of files) {
      const code = readFileSync(join(dir, file), 'utf8');
      expect(code, `${file} setTimeout`).not.toMatch(/\bsetTimeout\s*\(/);
      expect(code, `${file} setInterval`).not.toMatch(/\bsetInterval\s*\(/);
      expect(code, `${file} requestAnimationFrame`).not.toMatch(/\brequestAnimationFrame\s*\(/);
      expect(code, `${file} innerHTML`).not.toMatch(/\binnerHTML\b/);
      expect(code, `${file} outerHTML`).not.toMatch(/\bouterHTML\b/);
      expect(code, `${file} insertAdjacentHTML`).not.toMatch(/\binsertAdjacentHTML\b/);
      expect(code, `${file} document.write`).not.toMatch(/\bdocument\.write/);
      expect(code, `${file} eval`).not.toMatch(/\beval\s*\(/);
      expect(code, `${file} new Function`).not.toMatch(/\bnew\s+Function\b/);
      expect(code, `${file} death token`).not.toContain(forbiddenDeathToken);
      expect(code, `${file} dreamlo`).not.toMatch(/dreamlo/i);
    }
  });

  it('hardens shared.ts screenToLogical, drawRoundedRect, drawFittedText, buildMinigameResult, and HeldRepeatTracker', () => {
    const layout = computeViewportLayout(390, 844, 900, 540);
    const origin = screenToLogical(layout.offsetX, layout.offsetY, layout);
    expect(origin?.x).toBeCloseTo(0, 4);
    expect(origin?.y).toBeCloseTo(0, 4);
    expect(screenToLogical(10, 10, { ...layout, scale: 0 })).toBeNull();
    expect(screenToLogical(Number.NaN, 10, layout)).toBeNull();

    const audit = createCanvasAuditMock();
    drawRoundedRect(audit.ctx2d, Number.NaN, Number.NaN, 100, 50, Number.NaN, '#fff', '#000', Number.NaN);
    expect(audit.badArgs).toEqual([]);

    const throwingCtx = {
      fillStyle: '#000',
      textAlign: 'left' as CanvasTextAlign,
      font: '12px sans-serif',
      measureText: () => {
        throw new Error('measure failed');
      },
      fillText: vi.fn()
    } as unknown as CanvasRenderingContext2D;
    expect(() => drawFittedText(throwingCtx, 'Hello World!', 10, 20, 40, Number.NaN, '#fff')).not.toThrow();

    for (const badId of ['__proto__', '  __proto__  ', 'basketball\n', 'toString\r', 'CONSTRUCTOR', '']) {
      expect(() =>
        buildMinigameResult({ minigameId: badId, completed: true, score: 10, summaryText: 'bad' })
      ).toThrow();
    }
    const clampedRes = buildMinigameResult({
      minigameId: 'basketball',
      completed: true,
      score: 10,
      statRewards: { xp: 1e300, energy: -1e300, fun: 12 },
      summaryText: 'clamped'
    });
    expect(clampedRes.statRewards).toEqual({ xp: 10000, energy: -500, fun: 12 });

    const tracker = createHeldRepeatTracker();
    expect(stepHeldRepeat(tracker, false, true, 0)).toBe(0);
    expect(stepHeldRepeat(tracker, false, true, Number.NaN)).toBe(0);
    expect(tracker.activeDir).toBe(0);
    expect(stepHeldRepeat(tracker, false, true, 1 / 60)).toBe(1); // immediate edge
    expect(stepHeldRepeat(tracker, false, true, 0.1)).toBe(0); // waiting delay
    expect(stepHeldRepeat(tracker, false, true, 0.2)).toBe(1); // delay elapsed
    expect(stepHeldRepeat(tracker, false, true, 0.05)).toBe(0);
    expect(stepHeldRepeat(tracker, false, true, 0.07)).toBe(1); // repeat elapsed
  });

  it('rejects extended unsafe minigameId values, skips throwing statRewards getters, and sanitizes itemsAwarded keys', () => {
    const nullProto = Object.create(null) as unknown as string;
    const unsafeIds: unknown[] = [
      'TOSTRING',
      'tostring',
      'VALUEOF',
      'HASOWNPROPERTY',
      'toLocaleString',
      'isPrototypeOf',
      '__defineGetter__',
      nullProto,
      'foo/bar',
      'a'.repeat(500),
      'basketball\u202e'
    ];
    for (const bad of unsafeIds) {
      expect(() =>
        buildMinigameResult({ minigameId: bad as string, completed: true, score: 10, summaryText: 'bad' })
      ).toThrow(/Unsafe minigameId rejected/);
      try {
        buildMinigameResult({ minigameId: bad as string, completed: true, score: 10, summaryText: 'bad' });
      } catch (err) {
        expect(err).toBeInstanceOf(Error);
        expect(err).not.toBeInstanceOf(TypeError);
      }
    }

    const trickyRewards: Record<string, number> = { fun: 5 };
    Object.defineProperty(trickyRewards, 'xp', {
      enumerable: true,
      get() {
        throw new Error('getter exploded');
      }
    });
    const trickyItems: Record<string, number> = { good_item: 2, 'foo/bar': 3 };
    Object.defineProperty(trickyItems, '__proto__', {
      enumerable: true,
      value: 4,
      configurable: true
    });
    const clean = buildMinigameResult({
      minigameId: 'basketball',
      completed: true,
      score: 10,
      statRewards: trickyRewards,
      itemsAwarded: trickyItems,
      summaryText: 'safe'
    });
    expect(clean.statRewards).toEqual({ fun: 5 });
    expect(clean.itemsAwarded).toEqual({ good_item: 2 });

    const clampedMeta = buildMinigameResult({
      minigameId: 'basketball',
      completed: true,
      score: 10,
      minutesSpent: 1e308,
      unlockedFlag: 'foo/bar\u202e\n',
      summaryText: 'meta'
    });
    expect(clampedMeta.minutesSpent).toBe(1440);
    expect(clampedMeta.unlockedFlag).toBeUndefined();

    const validFlag = buildMinigameResult({
      minigameId: 'basketball',
      completed: true,
      score: 10,
      unlockedFlag: 'valid_flag_1',
      summaryText: 'ok'
    });
    expect(validFlag.unlockedFlag).toBe('valid_flag_1');

    const drawAudit = createCanvasAuditMock();
    expect(() =>
      drawFittedText(drawAudit.ctx2d, Object.create(null) as unknown as string, 10, 20, 120, 14, '#fff')
    ).not.toThrow();
    expect(drawAudit.texts).toEqual(['[unprintable]']);
  });

  it('renders cleanly at 390x844, 1440x900, and 0x0 with zero NaN/Infinity or hollow glyphs', () => {
    // Disallow replacement char, white square tofu U+25A1, and private use area glyphs
    const hollowGlyphRe = /[\uFFFD\u25A1\uE000-\uF8FF]/;
    for (const id of CANONICAL_MINIGAME_IDS) {
      const ctrl = createMinigame(id);
      const { ctx } = makeCtx();
      ctrl.mount(ctx);
      ctrl.update(1 / 60, emptyInput());

      for (const [w, h] of [[390, 844], [1440, 900], [0, 0]] as const) {
        const audit = createCanvasAuditMock();
        expect(() => ctrl.render(audit.ctx2d, w, h)).not.toThrow();
        expect(audit.badArgs, `${id} bad canvas args at ${w}x${h}`).toEqual([]);
        for (const t of audit.texts) {
          expect(t, `${id} hollow glyph in "${t}"`).not.toMatch(hollowGlyphRe);
        }
      }
      ctrl.unmount();
    }
  });

  it('handles cancel() cleanly and allows safe replay mount() reset on all 12 minigames', () => {
    for (const id of CANONICAL_MINIGAME_IDS) {
      const ctrl = createMinigame(id);
      const run1 = makeCtx();
      ctrl.mount(run1.ctx);
      ctrl.update(1 / 60, emptyInput({ cancelJustPressed: true }));
      expect(run1.cancelled(), `${id} cancel via input`).toBe(1);
      // Extra cancel does not double-fire
      ctrl.update(1 / 60, emptyInput({ cancelJustPressed: true }));
      expect(run1.cancelled()).toBe(1);
      ctrl.unmount();

      // Replay cleanly
      const run2 = makeCtx();
      ctrl.mount(run2.ctx);
      ctrl.handleAction('cancel');
      expect(run2.cancelled(), `${id} cancel via handleAction`).toBe(1);
      ctrl.unmount();
    }
  });

  it('matches 60Hz (N * 1/60) vs 120Hz (2N * 1/120) HUD progression identically on timed minigames', () => {
    for (const id of CANONICAL_MINIGAME_IDS) {
      const a = createMinigame(id);
      const b = createMinigame(id);
      const ctxA = makeCtx({ seed: 'parity_seed' });
      const ctxB = makeCtx({ seed: 'parity_seed' });
      a.mount(ctxA.ctx);
      b.mount(ctxB.ctx);

      const frames60 = 120; // 2.0 seconds
      for (let i = 0; i < frames60; i += 1) {
        a.update(1 / 60, emptyInput());
      }
      for (let i = 0; i < frames60 * 2; i += 1) {
        b.update(1 / 120, emptyInput());
      }
      expect(a.getHudSummary?.(), `${id} 60Hz vs 120Hz`).toEqual(b.getHudSummary?.());
      expect(ctxA.results.length).toBe(ctxB.results.length);
      a.unmount();
      b.unmount();
    }
  });

  it('matches 30Hz/60Hz/120Hz/144Hz held-input parity and zero mutation on dt<=0/NaN across previously failing minigames', () => {
    const heldIds = [
      'home_depot_shift',
      'burger_tour',
      'slurpee_run',
      'print_lab',
      'circuit_puzzle',
      'supreme_court',
      'park_games'
    ] as const;

    for (const id of heldIds) {
      // Zero mutation check on dt = 0, -0.5, NaN
      const z = createMinigame(id);
      const zCtx = makeCtx({ seed: 'zero_dt_seed', ...(id === 'park_games' ? { meta: { subgame: 'puttshack' } } : {}) });
      z.mount(zCtx.ctx);
      const before = z.getHudSummary?.();
      z.update(0, emptyInput({ left: true, right: true, up: true, down: true, action: true, actionJustPressed: true, secondaryJustPressed: true }));
      z.update(-0.5, emptyInput({ right: true, action: true, actionJustPressed: true, secondaryJustPressed: true }));
      z.update(Number.NaN, emptyInput({ right: true, action: true, actionJustPressed: true, secondaryJustPressed: true }));
      expect(z.getHudSummary?.(), `${id} zero/neg/NaN dt mutated HUD`).toEqual(before);
      z.unmount();

      // 30Hz vs 60Hz vs 120Hz vs 144Hz held input parity over 1.0s
      const snapshots: unknown[] = [];
      for (const hz of [30, 60, 120, 144] as const) {
        const ctrl = createMinigame(id);
        const h = makeCtx({ seed: 'held_parity', ...(id === 'park_games' ? { meta: { subgame: 'puttshack' } } : {}) });
        ctrl.mount(h.ctx);
        for (let f = 0; f < hz; f += 1) {
          ctrl.update(1 / hz, emptyInput({ right: true, up: true }));
        }
        snapshots.push(ctrl.getHudSummary?.());
        ctrl.unmount();
      }
      expect(snapshots[1], `${id} 60Hz vs 30Hz`).toEqual(snapshots[0]);
      expect(snapshots[2], `${id} 120Hz vs 60Hz`).toEqual(snapshots[1]);
      expect(snapshots[3], `${id} 144Hz vs 60Hz`).toEqual(snapshots[1]);
    }
  });
});

describe('Basketball Shootout', () => {
  it('applies Airless Ball + Bento 0.8x speed perks and reports them in HUD', () => {
    const base = makeCtx();
    const perked = makeCtx({
      mutateState: (s) => {
        s.inventory.items['airless_basketball_item'] = 1;
        s.buffs.hasBentoBonus = true;
      }
    });
    expect(getBasketballMeterSpeed(base.ctx.state)).toBeCloseTo(1.35, 3);
    expect(getBasketballMeterSpeed(perked.ctx.state)).toBeLessThan(getBasketballMeterSpeed(base.ctx.state));
    expect(getBasketballMeterSpeed(perked.ctx.state)).toBeCloseTo(0.496, 3);

    const ctrl = createMinigame('basketball');
    ctrl.mount(perked.ctx);
    const hudText = JSON.stringify(ctrl.getHudSummary?.());
    expect(hudText).toContain('Airless Ball');
    expect(hudText).toContain('Bento 0.8x speed');
    ctrl.unmount();
  });

  it('prevents spam-clicking from auto-firing Round 2 and awards 2 SC identically for Asher & Elliot', () => {
    const outcomes: MinigameResult[] = [];
    for (const ch of ['asher', 'elliot'] as const) {
      const h = makeCtx({ character: ch });
      const ctrl = createMinigame('basketball');
      ctrl.mount(h.ctx);
      // Shoot 5 times cleanly using cooldown & fixed dt progression
      for (let r = 0; r < 5; r += 1) {
        // Advance meter to center (~0.37s at 1.35/s)
        for (let f = 0; f < 22; f += 1) ctrl.update(1 / 60, emptyInput());
        ctrl.update(1 / 60, emptyInput({ actionJustPressed: true }));
        // Spam click immediately during flight/feedback — must not fire early
        ctrl.handleAction('shoot');
        // Wait out flight (44) + feedback (51) + cooldown (15) cleanly
        for (let f = 0; f < 116; f += 1) ctrl.update(1 / 60, emptyInput());
      }
      expect(h.results).toHaveLength(1);
      const res = h.results[0]!;
      expect(res.completed).toBe(true);
      expect(res.coinEvent).toEqual(getMinigameFirstClearCoinEvent('basketball'));
      expect(res.coinEvent?.amount).toBe(MINIGAME_FIRST_CLEAR_COINS);
      outcomes.push(res);
      ctrl.unmount();
    }
    expect(outcomes[0]?.coinEvent).toEqual(outcomes[1]?.coinEvent);
  });

  it('freezes meterPos during cooldown (blocks blind-spam exploit), handles pointer_tap, and guards null state slices', () => {
    const h = makeCtx();
    const ctrl = createMinigame('basketball');
    ctrl.mount(h.ctx);
    // Round 1 clean swish via pointer_tap
    for (let f = 0; f < 22; f += 1) ctrl.update(1 / 60, emptyInput());
    ctrl.handleAction('pointer_tap');
    // Spam immediately across flight/feedback/cooldown -> round 2 fires at meterPos ~ 0 (miss!)
    for (let f = 0; f < 112; f += 1) {
      ctrl.update(1 / 60, emptyInput({ actionJustPressed: true }));
    }
    // Round 2 shot fired right after cooldown ended must NOT have scored inside sweet window
    const afterRound2 = ctrl.getHudSummary?.().find((x) => x.label === 'Made')?.value ?? '';
    expect(afterRound2.startsWith('1 ')).toBe(true);
    ctrl.unmount();

    // Missing buffs/inventory/flags should not throw
    const sparse = makeCtx();
    (sparse.ctx.state as unknown as Record<string, unknown>)['buffs'] = undefined;
    (sparse.ctx.state as unknown as Record<string, unknown>)['inventory'] = undefined;
    (sparse.ctx.state as unknown as Record<string, unknown>)['flags'] = undefined;
    expect(() => ctrl.mount(sparse.ctx)).not.toThrow();
    ctrl.unmount();
  });
});

describe('Neighborhood Dog Chase', () => {
  it('makes 3D Shoes strictly beneficial (higher jump apex, identical fence speed)', () => {
    expect(getDogChaseFenceSpeed(false)).toBe(DOG_CHASE_FENCE_SPEED_BASE);
    expect(getDogChaseFenceSpeed(true)).toBe(DOG_CHASE_FENCE_SPEED_BASE);
    expect(getDogJumpApexHeight(true)).toBeGreaterThan(getDogJumpApexHeight(false));

    const h = makeCtx({ mutateState: (s) => { s.flags['printed_shoes_3d'] = true; } });
    const ctrl = createMinigame('dog_chase');
    ctrl.mount(h.ctx);
    expect(JSON.stringify(ctrl.getHudSummary?.())).toContain('3D Shoes');
    ctrl.unmount();
  });

  it('throws Dog Toy to distract dog, rejects empty/cooldown, and clamps energy >= 0 on catch', () => {
    const withToy = makeCtx({
      mutateState: (s) => { s.inventory.items['dog_toy'] = 1; },
      meta: { dogId: 'kylo_finn' }
    });
    const ctrl = createMinigame('dog_chase');
    ctrl.mount(withToy.ctx);
    ctrl.handleAction('throw_toy');
    for (let f = 0; f < 80; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(withToy.results).toHaveLength(1);
    expect(withToy.results[0]?.completed).toBe(true);
    expect(withToy.results[0]?.summaryText).toContain('distracted');
    expect(withToy.sounds).toContain('toy_squeak');
    ctrl.unmount();

    // Empty toy & cooldown rejected cleanly
    const noToy = makeCtx({ mutateState: (s) => { s.inventory.items['dog_toy'] = 0; } });
    ctrl.mount(noToy.ctx);
    ctrl.handleAction('throw_toy');
    expect(noToy.sounds).toContain('ui_deny');
    ctrl.unmount();

    const cooldown = makeCtx({
      mutateState: (s) => {
        s.inventory.items['dog_toy'] = 2;
        s.buffs.dogToyCooldownMinutes = DOG_TOY_COOLDOWN_MINUTES;
      }
    });
    ctrl.mount(cooldown.ctx);
    ctrl.handleAction('throw_toy');
    expect(cooldown.sounds).toContain('ui_deny');
    ctrl.unmount();

    // Energy loss clamp check with low energy
    const lowE = makeCtx({ mutateState: (s) => { s.energy = 7; } });
    ctrl.mount(lowE.ctx);
    for (let f = 0; f < 900 && lowE.results.length === 0; f += 1) {
      ctrl.update(1 / 60, emptyInput());
    }
    if (lowE.results[0] && !lowE.results[0].completed) {
      const delta = lowE.results[0].statRewards.energy ?? 0;
      expect(delta).toBeGreaterThanOrEqual(-7);
      expect(Math.abs(delta)).toBeLessThanOrEqual(BEIGNET_PENALTY_ENERGY);
    }
    ctrl.unmount();
  });

  it('never prints "Press Space" in mobile touch mode', () => {
    const touchCtx = makeCtx({ meta: { touch: true } });
    const ctrl = createMinigame('dog_chase');
    ctrl.mount(touchCtx.ctx);
    const audit = createCanvasAuditMock();
    ctrl.render(audit.ctx2d, 390, 844);
    expect(audit.texts.join(' ')).not.toMatch(/Press Space/i);
    expect(audit.texts.join(' ')).toMatch(/Tap JUMP/i);
    ctrl.unmount();
  });

  it('fails closed on NaN/Infinity cooldown, hits TOY_BTN via pointerDown, and clamps low energy unconditionally', () => {
    const nanCd = makeCtx({
      mutateState: (s) => {
        s.inventory.items['dog_toy'] = 2;
        s.buffs.dogToyCooldownMinutes = Number.NaN;
      }
    });
    const ctrl = createMinigame('dog_chase');
    ctrl.mount(nanCd.ctx);
    ctrl.handleAction('throw_toy');
    expect(nanCd.sounds).toContain('ui_deny');
    expect(nanCd.sounds).not.toContain('toy_squeak');
    ctrl.unmount();

    const infCd = makeCtx({
      mutateState: (s) => {
        s.inventory.items['dog_toy'] = 2;
        s.buffs.dogToyCooldownMinutes = Number.POSITIVE_INFINITY;
      }
    });
    ctrl.mount(infCd.ctx);
    ctrl.handleAction('throw_toy');
    expect(infCd.sounds).toContain('ui_deny');
    ctrl.unmount();

    // Pointer down on TOY_BTN (after 390x844 render) throws toy instead of jumping
    const toyPtr = makeCtx({ mutateState: (s) => { s.inventory.items['dog_toy'] = 1; } });
    ctrl.mount(toyPtr.ctx);
    const audit = createCanvasAuditMock();
    ctrl.render(audit.ctx2d, 390, 844);
    const layout = computeViewportLayout(390, 844, 900, 420);
    const toyScreenX = layout.offsetX + (900 - 88) * layout.scale;
    const toyScreenY = layout.offsetY + 373 * layout.scale;
    ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: toyScreenX, pointerY: toyScreenY }));
    expect(toyPtr.sounds).toContain('toy_squeak');
    ctrl.unmount();

    // Unconditional energy clamp check (energy=2 -> escaped OR caught delta must be >= -2)
    const lowE = makeCtx({ mutateState: (s) => { s.energy = 2; } });
    ctrl.mount(lowE.ctx);
    for (let f = 0; f < 1000 && lowE.results.length === 0; f += 1) {
      ctrl.update(1 / 60, emptyInput());
    }
    expect(lowE.results).toHaveLength(1);
    const delta = lowE.results[0]!.statRewards.energy ?? 0;
    expect(delta).toBeGreaterThanOrEqual(-2);
    ctrl.unmount();
  });
});

describe('Target Math', () => {
  it('generates exam (1..9 x 1..9) and blitz (1..9 x 10..99) questions with 4 unique positive choices', () => {
    const rng = createRng('math_gen');
    for (let i = 0; i < 25; i += 1) {
      const ex = generateMathQuestion('exam', rng);
      expect(ex.a).toBeGreaterThanOrEqual(1);
      expect(ex.a).toBeLessThanOrEqual(9);
      expect(ex.b).toBeGreaterThanOrEqual(1);
      expect(ex.b).toBeLessThanOrEqual(9);
      expect(new Set(ex.choices).size).toBe(4);
      expect(ex.choices.every((c) => c > 0)).toBe(true);
      expect(ex.choices).toContain(ex.answer);

      const bz = generateMathQuestion('blitz', rng);
      expect(bz.b).toBeGreaterThanOrEqual(10);
      expect(bz.b).toBeLessThanOrEqual(99);
    }
  });

  it('handles wrong/999999 answers and timeouts cleanly via fixed dt', () => {
    const h = makeCtx({ meta: { mode: 'exam' } });
    const ctrl = createMinigame('target_math');
    ctrl.mount(h.ctx);
    // Wrong answer 999999 on Q1
    ctrl.handleAction('answer', 999999);
    for (let f = 0; f < 50; f += 1) ctrl.update(1 / 60, emptyInput());
    // Let Q2 and Q3 time out completely
    for (let f = 0; f < 1600 && h.results.length === 0; f += 1) {
      ctrl.update(1 / 60, emptyInput());
    }
    expect(h.results).toHaveLength(1);
    expect(h.results[0]?.completed).toBe(false);
    expect(Number.isFinite(h.results[0]?.score)).toBe(true);
    ctrl.unmount();

    // Verify HUD exposes Problem during asking and Status starting with Wrong! / Time's up! during feedback
    const h2 = makeCtx({ meta: { mode: 'exam' } });
    const tm = createMinigame('target_math');
    tm.mount(h2.ctx);
    const problem = tm.getHudSummary?.().find((x) => x.label === 'Problem')?.value ?? '';
    expect(problem).toMatch(/^\d+\s*×\s*\d+$/);
    tm.handleAction('answer', 999999);
    expect(tm.getHudSummary?.().find((x) => x.label === 'Status')?.value).toMatch(/^Wrong!\s+\d+\s*×\s*\d+\s*=\s*\d+$/);
    for (let f = 0; f < 50; f += 1) tm.update(1 / 60, emptyInput());
    for (let f = 0; f < 650; f += 1) {
      tm.update(1 / 60, emptyInput());
      if (tm.getHudSummary?.().some((x) => x.label === 'Status')) break;
    }
    expect(tm.getHudSummary?.().find((x) => x.label === 'Status')?.value).toMatch(/^Time's up!/);
    tm.unmount();

    const hd = createMinigame('home_depot_shift');
    hd.mount(makeCtx().ctx);
    expect(hd.getHudSummary?.().find((x) => x.label === 'Order')?.value).toMatch(/^\d+x (NAILS|SCREWS|LUMBER|FILAMENT)$/);
    hd.unmount();
  });

  it('rejects empty, whitespace, hex, scientific, float, and bare undefined answers without submitting choice 0', () => {
    const h = makeCtx({ meta: { mode: 'exam' } });
    const ctrl = createMinigame('target_math');
    ctrl.mount(h.ctx);
    for (const bad of ['', '   ', '0xc', '1e2', '12.3', undefined]) {
      ctrl.handleAction('answer', bad);
    }
    // Still on Question 1!
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Question')?.value).toBe('1/3');
    // Explicit confirm submits selected choice
    ctrl.handleAction('confirm');
    for (let f = 0; f < 50; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Question')?.value).toBe('2/3');
    ctrl.unmount();
  });

  it('rejects non-finite and non-integer numeric answers with ui_deny without burning the active question', () => {
    const h = makeCtx({ meta: { mode: 'exam' } });
    const ctrl = createMinigame('target_math');
    ctrl.mount(h.ctx);
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5]) {
      h.sounds.length = 0;
      ctrl.handleAction('answer', bad);
      expect(h.sounds).toContain('ui_deny');
      h.sounds.length = 0;
      ctrl.handleAction('submit', bad);
      expect(h.sounds).toContain('ui_deny');
    }
    // Question 1 must still be active and answerable!
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Question')?.value).toBe('1/3');
    ctrl.handleAction('confirm');
    for (let f = 0; f < 50; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Question')?.value).toBe('2/3');
    ctrl.unmount();
  });

  it('rejects negative, unsafe, huge string, and float select_choice/digit inputs while still accepting 0 as a wrong guess', () => {
    const h = makeCtx({ meta: { mode: 'exam' } });
    const ctrl = createMinigame('target_math');
    ctrl.mount(h.ctx);
    for (const bad of [-1, 1e308, '-1', '999999999999999999999999']) {
      h.sounds.length = 0;
      ctrl.handleAction('answer', bad);
      expect(h.sounds, `answer(${String(bad)})`).toContain('ui_deny');
    }
    h.sounds.length = 0;
    ctrl.handleAction('select_choice', 1.9);
    expect(h.sounds).toContain('ui_deny');
    h.sounds.length = 0;
    ctrl.handleAction('digit', 1.9);
    expect(h.sounds).toContain('ui_deny');
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Question')?.value).toBe('1/3');

    // Valid non-negative integer 0 is still accepted as a wrong guess
    ctrl.handleAction('answer', 0);
    for (let f = 0; f < 50; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Question')?.value).toBe('2/3');
    ctrl.unmount();
  });
});

describe('Home Depot Shift & Pure Cart Helpers', () => {
  it('clamps cart quantities to [0, MAX_CART_QTY] and rejects NaN/negatives safely', () => {
    let cart = createCartState();
    cart = adjustCartQty(cart, 'nails', 5);
    expect(cart.nails).toBe(5);
    cart = adjustCartQty(cart, 'nails', Number.NaN);
    expect(cart.nails).toBe(5);
    cart = setCartQty(cart, 'lumber', -10);
    expect(cart.lumber).toBe(0);
    cart = setCartQty(cart, 'filament', 99999);
    expect(cart.filament).toBe(MAX_CART_QTY);
    expect(computeCartTotal(cart)).toBe(5 * 2 + MAX_CART_QTY * 12);
    expect(computeCartTotal(clearCart())).toBe(0);
  });

  it('uses canonical shift payout formula clamped to perf [0.5, 1.5]', () => {
    const lo = computeHomeDepotShiftPayout(10, 10, 0.01, 0);
    const mid = computeHomeDepotShiftPayout(10, 10, 1.0, 0);
    const hi = computeHomeDepotShiftPayout(10, 10, 99.0, 0);
    expect(lo).toBe(Math.round((28 + 14 + 18) * 0.5));
    expect(mid).toBe(60);
    expect(hi).toBe(Math.round((28 + 14 + 18) * 1.5));
  });

  it('guards cart keys with isSafeKey, converts filament via toEngineCartPayload for buyHomeDepotCart, and pays $0 on 0 sorted', () => {
    const base = createCartState();
    const evilKey = '__proto__' as unknown as 'nails';
    const safe1 = setCartQty(base, evilKey, 5);
    const safe2 = adjustCartQty(safe1, 'unknown_sku' as unknown as 'nails', 5);
    expect(Object.prototype.hasOwnProperty.call(safe2, '__proto__')).toBe(false);
    expect(computeCartTotal(safe2)).toBe(0);

    const payload = toEngineCartPayload({ nails: 1, screws: 0, lumber: 0, filament: 2 });
    expect(payload.items?.['filament']).toBe(2);
    const buyer = makeCtx({ mutateState: (s) => { s.dollars = 100; } });
    const initialFilament = buyer.ctx.state.inventory.materials['filament'] ?? 0;
    const bought = buyHomeDepotCart(buyer.ctx.state, payload, { items: ITEMS });
    expect(bought.ok).toBe(true);
    expect(bought.state.inventory.materials['filament']).toBe(initialFilament + 2);
    expect(bought.state.inventory.items['filament']).toBeUndefined();

    // AFK shift (0 sorted orders) must pay $0
    const afk = makeCtx();
    const ctrl = createMinigame('home_depot_shift');
    ctrl.mount(afk.ctx);
    for (let f = 0; f < 2800 && afk.results.length === 0; f += 1) {
      ctrl.update(1 / 60, emptyInput());
    }
    expect(afk.results).toHaveLength(1);
    expect(afk.results[0]?.statRewards.dollars ?? 0).toBe(0);
    ctrl.unmount();
  });

  it('omits zero-clamped unknown/negative items and zero filament from toEngineCartPayload', () => {
    const payload = toEngineCartPayload({
      nails: 2,
      screws: 0,
      lumber: 0,
      filament: 0,
      items: { bad_neg: -3, zero_qty: 0, valid_item: 2, filament: 5 }
    });
    expect(payload.items).toEqual({ valid_item: 2 });
    expect('bad_neg' in (payload.items ?? {})).toBe(false);
    expect('zero_qty' in (payload.items ?? {})).toBe(false);
    expect('filament' in (payload.items ?? {})).toBe(false);
  });

  it('rejects float, negative, and out-of-range pick_bin payloads with ui_deny without scoring or logging mistakes', () => {
    const h = makeCtx();
    const ctrl = createMinigame('home_depot_shift');
    ctrl.mount(h.ctx);
    for (const bad of [1.9, -1, 4, Number.NaN, 'bogus_sku']) {
      h.sounds.length = 0;
      ctrl.handleAction('pick_bin', bad);
      expect(h.sounds, `pick_bin(${String(bad)})`).toContain('ui_deny');
    }
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Sorted')?.value).toBe('0/10');
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Mistakes')?.value).toBe('0');
    ctrl.unmount();
  });
});

describe('BurgerPallooza Tour', () => {
  it('includes all 10 exact BurgerPallooza spots and Awesome sauce labels', () => {
    const expectedIds = Object.keys(BURGER_SPOT_DETAILS).sort();
    const actualIds = BURGER_TOUR_SPOTS.map((s) => s.spotId).sort();
    expect(actualIds).toEqual(expectedIds);
    expect(AWESOME_SAUCE_LABELS).toEqual(AWESOME_SAUCE_SCALE);
  });

  it('overwrites duplicate ratings in place and rejects invalid ratings', () => {
    expect(isValidAwesomeRating(0)).toBe(false);
    expect(isValidAwesomeRating(6)).toBe(false);
    expect(isValidAwesomeRating(3.5)).toBe(false);
    expect(isValidAwesomeRating(Number.NaN)).toBe(false);
    expect(isValidAwesomeRating(5)).toBe(true);

    const h = makeCtx();
    const ctrl = createMinigame('burger_tour');
    ctrl.mount(h.ctx);
    ctrl.handleAction('rate', { spotId: 'chick_fil_a', rating: 4 });
    ctrl.handleAction('rate', { spotId: 'chick_fil_a', rating: 5 });
    ctrl.handleAction('rate', { spotId: 'limerick_junction', rating: 5 });
    ctrl.handleAction('rate', { spotId: 'moxie_burger', rating: 4 });
    ctrl.handleAction('rate', { spotId: 'moxie_burger', rating: 99 }); // rejected
    const uniqueHud = ctrl.getHudSummary?.().find((x) => x.label === 'Unique Spots')?.value;
    expect(uniqueHud).toBe('3/10'); // zero duplicate entries!
    ctrl.handleAction('finish_tour');
    expect(h.results[0]?.completed).toBe(true);
    ctrl.unmount();
  });

  it('enforces single-use Zucchini Bluff, rejects invalid spotId without fallback, and renders Adult size burger', () => {
    const h = makeCtx({ character: 'elliot' });
    const ctrl = createMinigame('burger_tour');
    ctrl.mount(h.ctx);
    // Unknown spotId must NOT rate selected spot
    ctrl.handleAction('rate', { spotId: 'fake_spot_999', rating: 5 });
    ctrl.handleAction('rate', { spotId: '__proto__', rating: 5 });
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Unique Spots')?.value).toBe('0/10');

    // Win Zucchini Bluff once (+50), attempt a second time -> stays capped at +50
    ctrl.handleAction('start_bluff');
    for (let f = 0; f < 21; f += 1) ctrl.update(1 / 60, emptyInput());
    ctrl.handleAction('bluff_strike');
    const bonusAfter1 = Number(ctrl.getHudSummary?.().find((x) => x.label === 'Bonus')?.value);
    expect(bonusAfter1).toBe(50);

    ctrl.handleAction('start_bluff');
    for (let f = 0; f < 21; f += 1) ctrl.update(1 / 60, emptyInput());
    ctrl.handleAction('bluff_strike');
    const bonusAfter2 = Number(ctrl.getHudSummary?.().find((x) => x.label === 'Bonus')?.value);
    expect(bonusAfter2).toBe(50);

    // Select Moxie Burger and verify 'Adult size burger' & zucchini warning render
    ctrl.handleAction('select_spot', 'moxie_burger');
    const audit = createCanvasAuditMock();
    ctrl.render(audit.ctx2d, 900, 540);
    const rendered = audit.texts.join(' ');
    expect(rendered).toMatch(/Adult size burger/i);
    expect(rendered).toMatch(/skip the zucchini/i);
    ctrl.unmount();
  });

  it('counts the +50 Zucchini Bluff bonus exactly once in finishOnce() score', () => {
    const one = makeCtx({ character: 'elliot' });
    const ctrl = createMinigame('burger_tour');
    ctrl.mount(one.ctx);
    ctrl.handleAction('rate', { spotId: 'chick_fil_a', rating: 5 });
    ctrl.handleAction('start_bluff');
    for (let f = 0; f < 21; f += 1) ctrl.update(1 / 60, emptyInput());
    ctrl.handleAction('bluff_strike');
    ctrl.handleAction('finish_tour');
    expect(one.results[0]?.completed).toBe(false);
    expect(one.results[0]?.score).toBe(75); // 25 + 50 (not 125)
    ctrl.unmount();

    const asher = makeCtx({ character: 'asher' });
    ctrl.mount(asher.ctx);
    for (const spotId of ['wendys_baseline', 'chick_fil_a', 'limerick_junction', 'cookout']) {
      ctrl.handleAction('rate', { spotId, rating: 5 });
    }
    ctrl.handleAction('start_bluff');
    for (let f = 0; f < 21; f += 1) ctrl.update(1 / 60, emptyInput());
    ctrl.handleAction('bluff_strike');
    ctrl.handleAction('finish_tour');
    expect(asher.results[0]?.completed).toBe(true);
    expect(asher.results[0]?.score).toBe(180); // 4*25 + 30 Cookout + 50 bluff (not 230)
    ctrl.unmount();
  });
});

describe('Slurpee Run', () => {
  it('matches exact family crew colors, handles overflow spill reset, and awards slurpee_pass', () => {
    expect(SLURPEE_CREW.map((c) => c.color)).toEqual(['#a78bfa', '#22c55e', '#3b82f6', '#ef4444']);
    const h = makeCtx();
    const ctrl = createMinigame('slurpee_run');
    ctrl.mount(h.ctx);
    // Overflow spill guard (hold pour > 2.5s)
    ctrl.handleAction('pour_start');
    for (let f = 0; f < 145; f += 1) ctrl.update(1 / 60, emptyInput({ action: true }));
    ctrl.handleAction('pour_stop');
    const spills = Number(ctrl.getHudSummary?.().find((x) => x.label === 'Spills')?.value);
    expect(spills).toBeGreaterThanOrEqual(1);
    ctrl.unmount();

    // Fresh run: finish all 3 stops cleanly and claim slurpee_pass
    const h2 = makeCtx();
    ctrl.mount(h2.ctx);
    for (let stop = 0; stop < 3; stop += 1) {
      for (let layer = 0; layer < 4; layer += 1) {
        for (let f = 0; f < 28; f += 1) ctrl.update(1 / 60, emptyInput({ action: true }));
        ctrl.handleAction('next_flavor');
      }
    }
    expect(h2.results[0]?.completed).toBe(true);
    expect(h2.results[0]?.itemsAwarded?.['slurpee_pass']).toBe(1);
    ctrl.unmount();
  });

  it('blocks 0%-pour instant clear, hides (Shift) on touch, clears pourHeld on NEXT_BTN, and drains tap pour via stepFixed', () => {
    const zero = makeCtx();
    const ctrl = createMinigame('slurpee_run');
    ctrl.mount(zero.ctx);
    for (let i = 0; i < 12; i += 1) {
      ctrl.handleAction('next_flavor');
    }
    expect(zero.results).toHaveLength(1);
    expect(zero.results[0]?.completed).toBe(false);
    expect(zero.results[0]?.itemsAwarded?.['slurpee_pass']).toBeUndefined();
    expect(zero.results[0]?.coinEvent).toBeUndefined();
    ctrl.unmount();

    const touch = makeCtx({ meta: { touch: true } });
    ctrl.mount(touch.ctx);
    const audit = createCanvasAuditMock();
    ctrl.render(audit.ctx2d, 900, 540);
    expect(audit.texts.join(' ')).not.toContain('(Shift)');

    // pointer_tap on POUR_BTN queues timer without mutating fill until update(dt) runs
    ctrl.handleAction('pointer_tap', { x: 650, y: 350, width: 900, height: 540 });
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value).toBe('0%');
    for (let f = 0; f < 12; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value).not.toBe('0%');

    // NEXT_BTN clears pourHeld cleanly
    ctrl.handleAction('pour_start');
    ctrl.handleAction('pointer_tap', { x: 650, y: 430, width: 900, height: 540 });
    const afterNext = ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value;
    for (let f = 0; f < 10; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value).toBe(afterNext);
    ctrl.unmount();
  });

  it('blocks Stop-1-only pour + empty Stops 2 & 3 clear and clears pointerOnPour on crew row tap / select_flavor', () => {
    // Stop 1 exact ~99% match (43,35,36,28 frames -> total 0.994, grade 99%), Stops 2 & 3 empty (10% each -> avg 40%)
    const oneStop = makeCtx();
    const ctrl = createMinigame('slurpee_run');
    ctrl.mount(oneStop.ctx);
    for (const frames of [43, 35, 36, 28]) {
      for (let f = 0; f < frames; f += 1) ctrl.update(1 / 60, emptyInput({ action: true }));
      ctrl.handleAction('next_flavor');
    }
    for (let i = 0; i < 8; i += 1) {
      ctrl.handleAction('next_flavor');
    }
    expect(oneStop.results).toHaveLength(1);
    expect(oneStop.results[0]?.completed).toBe(false);
    expect(oneStop.results[0]?.itemsAwarded?.['slurpee_pass']).toBeUndefined();
    expect(oneStop.results[0]?.coinEvent).toBeUndefined();
    ctrl.unmount();

    // Active pointerOnPour must clear on crewRowHit pointer_tap and on select_flavor
    const ptr = makeCtx();
    ctrl.mount(ptr.ctx);
    ctrl.render(createCanvasAuditMock().ctx2d, 900, 540);
    for (let f = 0; f < 5; f += 1) {
      ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: 650, pointerY: 350 }));
    }
    ctrl.handleAction('pointer_tap', { x: 650, y: 196, width: 900, height: 540 }); // crew row 1 (Dad)
    const afterRowTap = ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value;
    for (let f = 0; f < 10; f += 1) {
      ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: 650, pointerY: 350 }));
    }
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value).toBe(afterRowTap);

    ctrl.update(1 / 60, emptyInput({ pointerDown: false }));
    for (let f = 0; f < 5; f += 1) {
      ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: 650, pointerY: 350 }));
    }
    ctrl.handleAction('select_flavor', 2);
    const afterSelect = ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value;
    for (let f = 0; f < 10; f += 1) {
      ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: 650, pointerY: 350 }));
    }
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value).toBe(afterSelect);
    ctrl.unmount();
  });

  it('clears 120Hz stale pointerJustDown race, keeps single-frame taps, clears stream on finish/unmount, and documents 25% per stop', () => {
    const fillRectCalls: { x: number; y: number; w: number; h: number }[] = [];
    const baseCtx = createCanvasAuditMock().ctx2d;
    const rectSpy = new Proxy(baseCtx, {
      get(target, prop: string) {
        if (prop === 'fillRect') {
          return (x: number, y: number, w: number, h: number) => {
            fillRectCalls.push({ x, y, w, h });
            return (target.fillRect as (...args: unknown[]) => void)(x, y, w, h);
          };
        }
        return (target as unknown as Record<string, unknown>)[prop];
      }
    });

    // 1. Stale 120Hz pointerJustDown cleared by select_flavor, next_flavor, crewRow tap, and keyboard Right
    const ctrl = createMinigame('slurpee_run');
    const race = makeCtx();
    ctrl.mount(race.ctx);
    ctrl.render(createCanvasAuditMock().ctx2d, 900, 540);
    const triggers: Array<() => void> = [
      () => ctrl.handleAction('select_flavor', 1),
      () => ctrl.handleAction('next_flavor'),
      () => ctrl.handleAction('pointer_tap', { x: 650, y: 196, width: 900, height: 540 }),
      () => ctrl.update(1 / 120, emptyInput({ right: true, pointerDown: false }))
    ];
    for (let i = 0; i < triggers.length; i += 1) {
      const m = makeCtx();
      ctrl.mount(m.ctx);
      ctrl.render(createCanvasAuditMock().ctx2d, 900, 540);
      ctrl.update(1 / 120, emptyInput({ pointerDown: true, pointerX: 650, pointerY: 350 }));
      triggers[i]!();
      if (i < 3) {
        ctrl.update(1 / 120, emptyInput({ pointerDown: false }));
      }
      for (let f = 0; f < 6; f += 1) ctrl.update(1 / 60, emptyInput());
      expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value, `race case ${i}`).toBe('0%');
      ctrl.unmount();
    }

    // 2. 120Hz single-frame tap on POUR_BTN registers a pour pulse (> 0%)
    const tap = makeCtx();
    ctrl.mount(tap.ctx);
    ctrl.render(createCanvasAuditMock().ctx2d, 900, 540);
    ctrl.update(1 / 120, emptyInput({ pointerDown: true, pointerX: 650, pointerY: 350 }));
    ctrl.update(1 / 120, emptyInput({ pointerDown: false }));
    for (let f = 0; f < 6; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value).not.toBe('0%');

    // 3. Spout stream disappears after unmount()
    ctrl.handleAction('pour_start');
    ctrl.unmount();
    fillRectCalls.length = 0;
    ctrl.render(rectSpy, 900, 540);
    expect(fillRectCalls.some((r) => r.x === 330 && r.y === 170 && r.w === 10)).toBe(false);

    // 4. Spout stream disappears after finishOnce() and incomplete copy mentions 25% per stop
    const inc = makeCtx();
    ctrl.mount(inc.ctx);
    ctrl.handleAction('pour_start');
    for (let i = 0; i < 12; i += 1) ctrl.handleAction('next_flavor');
    expect(inc.results[0]?.completed).toBe(false);
    expect(inc.results[0]?.summaryText).toMatch(/40%\+.*25%\+ poured per stop/i);
    fillRectCalls.length = 0;
    ctrl.render(rectSpy, 900, 540);
    expect(fillRectCalls.some((r) => r.x === 330 && r.y === 170 && r.w === 10)).toBe(false);
    ctrl.unmount();
  });

  it('floors 35-tick (0.245) Cup Fill to 24% and rejects float select_flavor without changing crew layer', () => {
    const h = makeCtx();
    const ctrl = createMinigame('slurpee_run');
    ctrl.mount(h.ctx);
    for (let f = 0; f < 35; f += 1) {
      ctrl.update(1 / 60, emptyInput({ action: true }));
    }
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cup Fill')?.value).toBe('24%');
    const audit = createCanvasAuditMock();
    ctrl.render(audit.ctx2d, 900, 540);
    expect(audit.texts.some((t) => t.startsWith('Mom: 24%'))).toBe(true);

    h.sounds.length = 0;
    ctrl.handleAction('select_flavor', 1.5);
    expect(h.sounds).toContain('ui_deny');
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Crew')?.value).toBe('Mom');
    ctrl.unmount();
  });
});

describe('Bambu 3D Print Lab', () => {
  it('covers all 10 exact blueprints and rewards skilled calibration over sloppy tuning', () => {
    expect(PRINT_LAB_BLUEPRINTS.map((b) => b.id).sort()).toEqual(Object.keys(PRINT_BLUEPRINTS).sort());
    expect(PRINT_LAB_BLUEPRINTS.filter((b) => b.printer === 'X1C')).toHaveLength(6);
    expect(PRINT_LAB_BLUEPRINTS.filter((b) => b.printer === 'A1 mini')).toHaveLength(4);

    const perfectCal = computeCalibrationScore([0, 0, 0, 0], 215, 0.5);
    const sloppyCal = computeCalibrationScore([0.9, -0.9, 0.8, -0.8], 185, 0.0);
    expect(perfectCal).toBe(100);
    expect(sloppyCal).toBeLessThan(20);

    const state = createInitialState('elliot', 'print_lab_seed');
    const bp = PRINT_BLUEPRINTS['airless_basketball']!;
    expect(get3dPrintSuccessChance(state, bp, perfectCal)).toBeGreaterThan(
      get3dPrintSuccessChance(state, bp, sloppyCal)
    );
  });

  it('aligns all 10 blueprint descriptions with items.ts, sanitizes NaN crafting odds, and supports touch-only calibration', () => {
    for (const bp of PRINT_LAB_BLUEPRINTS) {
      expect(bp.description).toBe(PRINT_BLUEPRINTS[bp.id]?.description);
    }

    const nanState = makeCtx({ mutateState: (s) => { s.crafting = Number.NaN; } });
    const ctrl = createMinigame('print_lab');
    ctrl.mount(nanState.ctx);
    const audit = createCanvasAuditMock();
    ctrl.render(audit.ctx2d, 900, 540);
    expect(audit.texts.join(' ')).not.toContain('NaN');
    ctrl.unmount();

    // Touch-only high calibration (>= 90/100) using corners, -/+ nudge, temp +5/+1, and confirm button
    const h = makeCtx({ meta: { touch: true } });
    ctrl.mount(h.ctx);
    ctrl.render(createCanvasAuditMock().ctx2d, 900, 540);
    const corners: readonly [number, number, number][] = [
      [136, 198, 6], // +0.6 -> -0.1 x 6
      [420, 198, 4], // -0.45 -> +0.1 x 4
      [136, 382, 5], // +0.5 -> -0.1 x 5
      [420, 382, 5] // -0.55 -> +0.1 x 5
    ];
    for (let i = 0; i < 4; i += 1) {
      const [cx, cy, taps] = corners[i]!;
      ctrl.handleAction('pointer_tap', { x: cx, y: cy, width: 900, height: 540 });
      const btnX = i % 2 === 0 ? 225 : 330; // minus vs plus
      for (let t = 0; t < taps; t += 1) {
        ctrl.handleAction('pointer_tap', { x: btnX, y: 445, width: 900, height: 540 });
      }
    }
    ctrl.handleAction('pointer_tap', { x: 700, y: 430, width: 900, height: 540 }); // bed -> temp
    // Temp starts at 192 -> tap +5 five times = 217 (inside 210..220 sweet spot!)
    for (let t = 0; t < 5; t += 1) {
      ctrl.handleAction('pointer_tap', { x: 818, y: 257, width: 900, height: 540 });
    }
    ctrl.handleAction('pointer_tap', { x: 700, y: 430, width: 900, height: 540 }); // temp -> flow
    // Advance flow to ~0.5 (0.5 / 1.15 = 0.435s ~ 26 frames)
    for (let f = 0; f < 26; f += 1) ctrl.update(1 / 60, emptyInput());
    ctrl.handleAction('pointer_tap', { x: 700, y: 430, width: 900, height: 540 }); // lock flow
    expect(h.results).toHaveLength(1);
    expect(h.results[0]!.score).toBeGreaterThanOrEqual(90);
    ctrl.unmount();
  });
});

describe('Ellicode Circuit Puzzle', () => {
  it('evaluates AND, OR, NOT, XOR truth tables and terminates cleanly on cyclic graphs', () => {
    // AND / OR / NOT / XOR
    expect(evaluateCircuit(
      [
        { id: 'a', kind: 'INPUT', label: 'A', x: 0, y: 0, value: true },
        { id: 'b', kind: 'INPUT', label: 'B', x: 0, y: 0, value: false },
        { id: 'and', kind: 'AND', label: 'AND', x: 0, y: 0 },
        { id: 'or', kind: 'OR', label: 'OR', x: 0, y: 0 },
        { id: 'not', kind: 'NOT', label: 'NOT', x: 0, y: 0 },
        { id: 'xor', kind: 'XOR', label: 'XOR', x: 0, y: 0 }
      ],
      [
        { from: 'a', to: 'and' }, { from: 'b', to: 'and' },
        { from: 'a', to: 'or' }, { from: 'b', to: 'or' },
        { from: 'b', to: 'not' },
        { from: 'a', to: 'xor' }, { from: 'b', to: 'xor' }
      ]
    )).toMatchObject({ and: false, or: true, not: true, xor: true });

    // Cycle termination guard
    const cyclic = evaluateCircuit(
      [
        { id: 'n1', kind: 'NOT', label: 'N1', x: 0, y: 0 },
        { id: 'n2', kind: 'NOT', label: 'N2', x: 0, y: 0 }
      ],
      [
        { from: 'n1', to: 'n2' },
        { from: 'n2', to: 'n1' }
      ]
    );
    expect(typeof cyclic['n1']).toBe('boolean');
  });

  it('starts all 3 stages unsolved and solves every stage mathematically', () => {
    for (const s of CIRCUIT_STAGES) {
      const vals = evaluateCircuit(s.nodes, s.edges);
      const leds = s.nodes.filter((n) => n.kind === 'LED');
      expect(leds.every((l) => vals[l.id])).toBe(false);
    }

    const h = makeCtx();
    const ctrl = createMinigame('circuit_puzzle');
    ctrl.mount(h.ctx);
    // Stage 1: in_a=true, in_b=true
    ctrl.handleAction('toggle_input', 'bogus_id'); // safe no-op
    ctrl.handleAction('toggle_input', 'in_a');
    ctrl.handleAction('toggle_input', 'in_b');
    ctrl.handleAction('test_circuit');
    // Stage 2: in_b=true, in_c=true
    ctrl.handleAction('toggle_input', 'in_b');
    ctrl.handleAction('toggle_input', 'in_c');
    ctrl.handleAction('test_circuit');
    // Stage 3: in_a=true, in_c=false
    ctrl.handleAction('toggle_input', 'in_a');
    ctrl.handleAction('toggle_input', 'in_c');
    ctrl.handleAction('test_circuit');
    expect(h.results).toHaveLength(1);
    expect(h.results[0]?.completed).toBe(true);
    ctrl.unmount();
  });

  it('uses null-prototype dictionary in evaluateCircuit and solves Stage 1 via keyboard alone', () => {
    const res = evaluateCircuit(
      [
        { id: '__proto__', kind: 'INPUT', label: 'bad', x: 0, y: 0, value: true },
        { id: 'in_a', kind: 'INPUT', label: 'A', x: 0, y: 0, value: true }
      ],
      [{ from: '__proto__', to: 'in_a' }]
    );
    expect(Object.getPrototypeOf(res)).toBeNull();
    expect('__proto__' in res).toBe(false);
    expect(res['in_a']).toBe(true);

    const h = makeCtx();
    const ctrl = createMinigame('circuit_puzzle');
    ctrl.mount(h.ctx);
    // Toggle SW-A (index 0) -> Down to SW-B (index 1) -> Toggle SW-B -> Shift Test Circuit
    ctrl.update(1 / 60, emptyInput({ actionJustPressed: true }));
    ctrl.update(1 / 60, emptyInput({ down: true }));
    ctrl.update(1 / 60, emptyInput({ actionJustPressed: true }));
    ctrl.update(1 / 60, emptyInput({ secondaryJustPressed: true }));
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Stage')?.value).toBe('2/3');
    ctrl.unmount();
  });
});

describe('Sibling Supreme Court', () => {
  it('covers all 5 canonical fallacies and deflates Smug-o-Meter cleanly to victory', () => {
    expect(SUPREME_COURT_CASES.map((c) => c.id)).toEqual(SUPREME_COURT_DEBATES.map((d) => d.id));
    const h = makeCtx();
    const ctrl = createMinigame('supreme_court');
    ctrl.mount(h.ctx);
    for (const c of SUPREME_COURT_CASES) {
      ctrl.handleAction('select_rebuttal', c.winningIndex);
      for (let f = 0; f < 55; f += 1) ctrl.update(1 / 60, emptyInput());
      if (h.results.length > 0) break;
    }
    expect(h.results[0]?.completed).toBe(true);
    expect(h.results[0]?.itemsAwarded?.['court_gavel']).toBe(1);
    ctrl.unmount();
  });

  it('keeps the Judge head/wig completely clear of the claim bubble', () => {
    const h = makeCtx();
    const ctrl = createMinigame('supreme_court');
    ctrl.mount(h.ctx);
    const rects: { x: number; y: number; w: number; h: number }[] = [];
    const arcs: { x: number; y: number; r: number }[] = [];
    const spyCtx = new Proxy(createCanvasAuditMock().ctx2d, {
      get(target, prop: string) {
        if (prop === 'arc') {
          return (x: number, y: number, r: number, ...rest: unknown[]) => {
            arcs.push({ x, y, r });
            return (target.arc as (...args: unknown[]) => void)(x, y, r, ...rest);
          };
        }
        if (prop === 'moveTo') {
          return (x: number, y: number) => {
            rects.push({ x, y, w: 0, h: 0 });
            return (target.moveTo as (...args: unknown[]) => void)(x, y);
          };
        }
        return (target as unknown as Record<string, unknown>)[prop];
      }
    });
    ctrl.render(spyCtx, 900, 540);
    // Judge head arc at (145, 128, r=22) -> max wig right edge 179; claim bubble starts at x=266
    const judgeHead = arcs.find((a) => a.r === 22);
    expect(judgeHead).toBeDefined();
    expect(judgeHead!.x + 34).toBeLessThan(266);
    expect(rects.some((pt) => pt.x >= 266 && pt.y <= 164)).toBe(true);
    ctrl.unmount();
  });

  it('rejects float rebuttal indices with ui_deny without burning a gavel', () => {
    const h = makeCtx();
    const ctrl = createMinigame('supreme_court');
    ctrl.mount(h.ctx);
    h.sounds.length = 0;
    ctrl.handleAction('select_rebuttal', 1.5);
    expect(h.sounds).toContain('ui_deny');
    h.sounds.length = 0;
    ctrl.handleAction('choose', 1.5);
    expect(h.sounds).toContain('ui_deny');
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Gavels')?.value).toBe('3/3');
    ctrl.unmount();
  });

  it('ignores invalid select_rebuttal payloads during active feedback window without extra ui_deny or overwriting banner', () => {
    const h = makeCtx();
    const ctrl = createMinigame('supreme_court');
    ctrl.mount(h.ctx);
    const winning = SUPREME_COURT_CASES[0]!.winningIndex;
    ctrl.handleAction('select_rebuttal', winning);
    const beforeAudit = createCanvasAuditMock();
    ctrl.render(beforeAudit.ctx2d, 900, 540);
    expect(beforeAudit.texts).toContain(SUPREME_COURT_CASES[0]!.popText);

    h.sounds.length = 0;
    ctrl.handleAction('select_rebuttal', 1.5);
    expect(h.sounds).toEqual([]);
    const afterAudit = createCanvasAuditMock();
    ctrl.render(afterAudit.ctx2d, 900, 540);
    expect(afterAudit.texts).toContain(SUPREME_COURT_CASES[0]!.popText);
    expect(afterAudit.texts.join(' ')).not.toContain('Invalid choice');
    ctrl.unmount();
  });
});

describe('911 Fire Rescue Drill', () => {
  it('progresses dial 9-1-1 -> siren -> hose extinguish -> Yay! win without fatal death emit', () => {
    const h = makeCtx();
    const ctrl = createMinigame('fire_rescue');
    ctrl.mount(h.ctx);
    // Premature wrong digit safe
    ctrl.handleAction('tap_911', '5');
    // Correct 9-1-1
    ctrl.handleAction('tap_911', '9');
    ctrl.handleAction('tap_911', '1');
    ctrl.handleAction('tap_911', '1');
    expect(h.sounds).toContain('siren_wail');
    // Advance siren 2.1s
    for (let f = 0; f < 130; f += 1) ctrl.update(1 / 60, emptyInput());
    // Spray all 4 flame X positions: Couch 220, TV 375, Deck 545, Roof 460 (with fixed-dt cooldown between bursts)
    for (const x of [220, 375, 460, 545]) {
      for (let b = 0; b < 7; b += 1) {
        ctrl.handleAction('spray_burst', x);
        for (let f = 0; f < 10; f += 1) ctrl.update(1 / 60, emptyInput());
      }
    }
    // Advance Yay! burst 1.3s
    for (let f = 0; f < 90; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(h.results[0]?.completed).toBe(true);
    expect(h.results[0]?.itemsAwarded?.['fire_extinguisher']).toBe(1);
    ctrl.unmount();
  });

  it('rejects non-digit tap_911 payloads, enforces spray_burst cooldown, and maps mobile pointerX=390 to Deck/Roof', () => {
    const h = makeCtx();
    const ctrl = createMinigame('fire_rescue');
    ctrl.mount(h.ctx);
    for (const bad of [{}, [], null, true, Number.NaN, '5']) {
      ctrl.handleAction('tap_911', bad);
    }
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Phase')?.value).toBe('DIAL 911');

    // Dial 9-1-1 using pointerDown after mobile 390x844 render
    ctrl.render(createCanvasAuditMock().ctx2d, 390, 844);
    const layout = computeViewportLayout(390, 844, 900, 540);
    const p9x = layout.offsetX + 335 * layout.scale;
    const p1x = layout.offsetX + 565 * layout.scale;
    const py = layout.offsetY + 320 * layout.scale;
    ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: p9x, pointerY: py }));
    ctrl.update(1 / 60, emptyInput({ pointerDown: false }));
    ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: p1x, pointerY: py }));
    ctrl.update(1 / 60, emptyInput({ pointerDown: false }));
    ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: p1x, pointerY: py }));
    ctrl.update(1 / 60, emptyInput({ pointerDown: false }));
    expect(h.sounds).toContain('siren_wail');

    for (let f = 0; f < 130; f += 1) ctrl.update(1 / 60, emptyInput());
    // 0s spam burst must NOT extinguish all 4 flames instantaneously
    for (const x of [220, 375, 460, 545]) {
      for (let b = 0; b < 5; b += 1) ctrl.handleAction('spray_burst', x);
    }
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Flames Lit')?.value).not.toBe('0/4');

    // Mobile pointerX maps into Deck (545) via screenToLogical transform (raw pointerX <= 390 could never reach 545!)
    const deckScreenX = 545 * layout.scale + layout.offsetX;
    for (let f = 0; f < 70; f += 1) {
      ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: deckScreenX, pointerY: py }));
    }
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Flames Lit')?.value).toBe('3/4');
    ctrl.unmount();
  });

  it('balances spray_burst pulse to held-hose DPS (0.14s) and centers Treehouse HP label at x=755', () => {
    const h = makeCtx();
    const ctrl = createMinigame('fire_rescue');
    ctrl.mount(h.ctx);
    const hpDraws: { text: string; x: number }[] = [];
    const baseCtx = createCanvasAuditMock().ctx2d;
    const textSpy = new Proxy(baseCtx, {
      get(target, prop: string) {
        if (prop === 'fillText') {
          return (text: string, x: number, ...rest: unknown[]) => {
            if (String(text).startsWith('Treehouse HP')) hpDraws.push({ text: String(text), x });
            return (target.fillText as (...args: unknown[]) => void)(text, x, ...rest);
          };
        }
        return (target as unknown as Record<string, unknown>)[prop];
      }
    });
    ctrl.render(textSpy, 900, 540);
    expect(hpDraws[0]?.x).toBe(755);

    ctrl.handleAction('tap_911', '9');
    ctrl.handleAction('tap_911', '1');
    ctrl.handleAction('tap_911', '1');
    for (let f = 0; f < 130; f += 1) ctrl.update(1 / 60, emptyInput());

    // 6 bursts * 0.14s * 115 DPS = 96.6 < 100 HP (must NOT extinguish yet)
    for (let b = 0; b < 6; b += 1) {
      ctrl.handleAction('spray_burst', 220);
      for (let f = 0; f < 10; f += 1) ctrl.update(1 / 60, emptyInput());
    }
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Flames Lit')?.value).toBe('4/4');
    // 7th burst pushes total damage to 112.7 >= 100 HP
    ctrl.handleAction('spray_burst', 220);
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Flames Lit')?.value).toBe('3/4');
    ctrl.unmount();
  });

  it('prevents 2x DPS stacking across normal, burst, stacked_action, and stacked_ptr and clears hose stream on unmount', () => {
    const startHosePhase = (ctrl: ReturnType<typeof createMinigame>) => {
      ctrl.handleAction('tap_911', '9');
      ctrl.handleAction('tap_911', '1');
      ctrl.handleAction('tap_911', '1');
      for (let f = 0; f < 130; f += 1) ctrl.update(1 / 60, emptyInput());
      ctrl.render(createCanvasAuditMock().ctx2d, 900, 540);
      ctrl.handleAction('aim', 220);
    };

    const modes = ['normal', 'burst', 'stacked_action', 'stacked_ptr'] as const;
    for (const mode of modes) {
      const h = makeCtx();
      const ctrl = createMinigame('fire_rescue');
      ctrl.mount(h.ctx);
      startHosePhase(ctrl);
      const layout = computeViewportLayout(900, 540, 900, 540);
      const couchX = layout.offsetX + 220 * layout.scale;
      const couchY = layout.offsetY + 295 * layout.scale;

      let extinguishedAt = -1;
      for (let tick = 1; tick <= 80; tick += 1) {
        if (mode === 'normal') {
          ctrl.update(1 / 60, emptyInput({ action: true }));
        } else if (mode === 'burst') {
          ctrl.handleAction('spray_burst', 220);
          ctrl.update(1 / 60, emptyInput());
        } else if (mode === 'stacked_action') {
          ctrl.handleAction('spray_burst', 220);
          ctrl.update(1 / 60, emptyInput({ action: true }));
        } else {
          ctrl.handleAction('pointer_tap', { x: couchX, y: couchY, width: 900, height: 540 });
          ctrl.update(1 / 60, emptyInput({ pointerDown: true, pointerX: couchX, pointerY: couchY }));
        }
        if (ctrl.getHudSummary?.().find((x) => x.label === 'Flames Lit')?.value === '3/4') {
          extinguishedAt = tick;
          break;
        }
      }
      expect(extinguishedAt, `${mode} extinguished ticks`).toBeGreaterThanOrEqual(50);
      ctrl.unmount();
    }

    // Verify unmount() and cancel() transition to done so neither #38bdf8 hose arc nor #bae6fd crosshair renders
    const hoseCheck = (finishFn: (ctrl: ReturnType<typeof createMinigame>) => void, label: string) => {
      const u = makeCtx();
      const ctrl = createMinigame('fire_rescue');
      ctrl.mount(u.ctx);
      startHosePhase(ctrl);
      ctrl.handleAction('spray_start');
      ctrl.update(1 / 60, emptyInput({ action: true }));
      finishFn(ctrl);

      const hoseStrokes: string[] = [];
      const baseCtx = createCanvasAuditMock().ctx2d;
      const strokeSpy = new Proxy(baseCtx, {
        get(target, prop: string) {
          if (prop === 'stroke') {
            return () => {
              const color = String((target as unknown as Record<string, unknown>)['strokeStyle'] ?? '');
              if (color === '#38bdf8' || color === '#bae6fd') hoseStrokes.push(color);
            };
          }
          return (target as unknown as Record<string, unknown>)[prop];
        }
      });
      ctrl.render(strokeSpy, 900, 540);
      expect(hoseStrokes, label).toEqual([]);
      ctrl.unmount();
    };
    hoseCheck((c) => c.unmount(), 'post-unmount');
    hoseCheck((c) => c.handleAction('cancel'), 'post-handleAction-cancel');
    hoseCheck((c) => c.update(1 / 60, emptyInput({ cancelJustPressed: true })), 'post-input-cancel');
  });
});

describe('Park & Arcade 4-in-1 Hub', () => {
  it('verifies Puttshack bumper bounce physics, real Chess checkmate legality, and Voxel bounds', () => {
    const ball = { x: 340, y: 200, vx: 300, vy: 0, radius: 12 };
    const bounced = stepMiniGolfBall(ball, PUTTSHACK_BUMPERS, 0.05);
    expect(bounced).toBe(true);
    expect(ball.vx).toBeLessThan(0);

    // Genuine Chess checkmate verifier (all 3 mate-in-1s valid, illegal/non-mate rejected)
    for (let i = 0; i < CHESS_PUZZLES.length; i += 1) {
      const p = CHESS_PUZZLES[i]!;
      expect(isValidChessSolution(i, p.solutionFrom, p.solutionTo)).toBe(true);
    }
    expect(isValidChessSolution(0, 'd1', 'd4')).toBe(false); // check? no, not mate!
    expect(isValidChessSolution(0, 'd1', 'e9')).toBe(false); // out of bounds
    expect(isSquareAttacked([[{ color: 'w', kind: 'R' }, null]], { file: 1, rank: 0 }, 'w')).toBe(true);

    // Voxel points & bounds
    expect(VOXEL_POINTS.diamond).toBeGreaterThan(VOXEL_POINTS.dirt);
    const h = makeCtx({ meta: { subgame: 'minecraft' } });
    const ctrl = createMinigame('park_games');
    ctrl.mount(h.ctx);
    ctrl.handleAction('dig', { row: -1, col: 0 });
    ctrl.handleAction('dig', { row: 99, col: 99 });
    ctrl.handleAction('dig', { row: 2, col: 4 }); // guaranteed diamond
    expect(Number(ctrl.getHudSummary?.().find((x) => x.label === 'Score')?.value)).toBeGreaterThanOrEqual(100);
    ctrl.unmount();
  });

  it('prevents unearned clears, caps Chess replay score, fixes golf tunneling/NaN, hides spoiler, and uses readable dirt contrast', () => {
    expect(CHESS_PUZZLES[0]!.hint).not.toMatch(/d1\s+to\s+d8/i);

    // stepMiniGolfBall NaN & extreme dt=5 tunneling safety
    const nanBall = { x: Number.NaN, y: 200, vx: 100, vy: 0, radius: 12 };
    expect(stepMiniGolfBall(nanBall, PUTTSHACK_BUMPERS, 0.05)).toBe(false);
    const fastBall = { x: 330, y: 200, vx: 2000, vy: 0, radius: 12 };
    expect(stepMiniGolfBall(fastBall, PUTTSHACK_BUMPERS, 5)).toBe(true);
    expect(fastBall.x).toBeLessThanOrEqual(350 - 12);

    // Extreme vx=1e6 clamped to MAX_GOLF_SPEED=1400 cannot tunnel past the 28px bumper
    const hyperBall = { x: 330, y: 200, vx: 1e6, vy: 0, radius: 12 };
    expect(stepMiniGolfBall(hyperBall, PUTTSHACK_BUMPERS, 0.05)).toBe(true);
    expect(hyperBall.x).toBeLessThanOrEqual(350 - 12);
    expect(hyperBall.vx).toBeLessThan(0);
    expect(Math.hypot(hyperBall.vx, hyperBall.vy)).toBeLessThanOrEqual(1400);

    // NaN / non-positive wall rects are skipped without teleporting/corrupting the ball
    const safeBall = { x: 200, y: 200, vx: 100, vy: 0, radius: 12 };
    stepMiniGolfBall(
      safeBall,
      [
        { x: Number.NaN, y: 120, w: 28, h: 170 },
        { x: 200, y: 120, w: 0, h: 170 },
        { x: 200, y: 120, w: 28, h: -5 }
      ],
      1 / 60
    );
    expect(Number.isFinite(safeBall.x)).toBe(true);
    expect(Number.isFinite(safeBall.y)).toBe(true);
    expect(safeBall.x).toBeGreaterThan(200);
    expect(safeBall.x).toBeLessThan(205);

    // Braves 0 hits does NOT clear
    const braves = makeCtx({ meta: { subgame: 'braves' } });
    const ctrl = createMinigame('park_games');
    ctrl.mount(braves.ctx);
    for (let p = 0; p < 3; p += 1) ctrl.handleAction('swing');
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cleared')?.value).toBe('0/4');
    ctrl.handleAction('finish_hub');
    expect(braves.results[0]?.completed).toBe(false);
    expect(braves.results[0]?.itemsAwarded?.['braves_ticket']).toBeUndefined();
    ctrl.unmount();

    // Minecraft < 3 digs does NOT clear & dirt uses high-contrast #fef3c7 label
    const mc = makeCtx({ meta: { subgame: 'minecraft' } });
    ctrl.mount(mc.ctx);
    const fillColors: string[] = [];
    const baseCtx = createCanvasAuditMock().ctx2d;
    const colorSpy = new Proxy(baseCtx, {
      set(target, prop: string, val: unknown) {
        if (prop === 'fillStyle' && typeof val === 'string') fillColors.push(val);
        (target as unknown as Record<string, unknown>)[prop] = val;
        return true;
      }
    });
    ctrl.render(colorSpy, 900, 540);
    expect(fillColors).toContain('#fef3c7');
    for (let f = 0; f < 1300; f += 1) ctrl.update(1 / 60, emptyInput());
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Cleared')?.value).toBe('0/4');
    ctrl.unmount();

    // Chess replay cannot farm score past 270
    const ch = makeCtx({ meta: { subgame: 'chess' } });
    ctrl.mount(ch.ctx);
    for (let run = 0; run < 3; run += 1) {
      ctrl.handleAction('select_game', 'chess');
      for (const p of CHESS_PUZZLES) {
        ctrl.handleAction('chess_move', { from: p.solutionFrom, to: p.solutionTo });
      }
    }
    expect(Number(ctrl.getHudSummary?.().find((x) => x.label === 'Score')?.value)).toBe(270);
    ctrl.unmount();

    // Back-to-hub button works inside subgame
    const back = makeCtx({ meta: { subgame: 'chess' } });
    ctrl.mount(back.ctx);
    ctrl.handleAction('pointer_tap', { x: 80, y: 498, width: 900, height: 540 });
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Mode')?.value).toBe('HUB');
    ctrl.unmount();
  });

  it('guards non-array walls and prevents tiny-radius and straddle tunneling in stepMiniGolfBall', () => {
    const ball = { x: 200, y: 200, vx: 300, vy: 0, radius: 12 };
    expect(stepMiniGolfBall(ball, undefined as unknown as typeof PUTTSHACK_BUMPERS, 0.05)).toBe(false);
    expect(ball.x).toBe(200);
    expect(ball.y).toBe(200);

    const thinWall = [{ x: 350, y: 120, w: 0.1, h: 170 }];
    const tiny = { x: 340, y: 200, vx: 1400, vy: 0, radius: 0.1 };
    expect(stepMiniGolfBall(tiny, thinWall, 0.1)).toBe(true);
    expect(tiny.vx).toBeLessThan(0);
    expect(tiny.x).toBeLessThanOrEqual(350 - 0.1);

    const straddle = { x: 349.4, y: 200, vx: 1400, vy: 0, radius: 0.5 };
    expect(stepMiniGolfBall(straddle, thinWall, 1 / 60)).toBe(true);
    expect(straddle.vx).toBeLessThan(0);
    expect(straddle.x).toBeLessThanOrEqual(350 - 0.5);

    // Ball starting inside PUTTSHACK_BUMPERS[0] (flush with top: 120) must exit cleanly and stay in bounds
    const inBounds = (b: { x: number; y: number; radius: number }) =>
      b.x - b.radius >= 100 && b.x + b.radius <= 800 && b.y - b.radius >= 120 && b.y + b.radius <= 420;
    const overlapsAnyWall = (b: { x: number; y: number; radius: number }, walls: typeof PUTTSHACK_BUMPERS) =>
      walls.some((w) => {
        const cx = Math.max(w.x, Math.min(w.x + w.w, b.x));
        const cy = Math.max(w.y, Math.min(w.y + w.h, b.y));
        const dx = b.x - cx;
        const dy = b.y - cy;
        return dx * dx + dy * dy < b.radius * b.radius - 1e-9;
      });
    const stuck = { x: 364, y: 130, vx: 0, vy: -40, radius: 12 };
    expect(stepMiniGolfBall(stuck, PUTTSHACK_BUMPERS, 1 / 60)).toBe(true);
    expect(stuck.y).toBeGreaterThanOrEqual(120 + stuck.radius);
    expect(inBounds(stuck)).toBe(true);
    expect(overlapsAnyWall(stuck, PUTTSHACK_BUMPERS)).toBe(false);
    stepMiniGolfBall(stuck, PUTTSHACK_BUMPERS, 1 / 60);
    expect(stuck.y).toBeGreaterThanOrEqual(120 + stuck.radius);
    expect(inBounds(stuck)).toBe(true);
    expect(overlapsAnyWall(stuck, PUTTSHACK_BUMPERS)).toBe(false);
  });

  it('prevents thin-wall straddle tunneling across high-speed swept steps and keeps flush-bound balls in bounds', () => {
    const inBounds = (b: { x: number; y: number; radius: number }) =>
      b.x - b.radius >= 100 && b.x + b.radius <= 800 && b.y - b.radius >= 120 && b.y + b.radius <= 420;

    const cases = [
      { w: 0.1, x: 399.9, vx: 1400, dt: 0.1, radius: 0.5 },
      { w: 0.1, x: 399.55, vx: 1400, dt: 0.1, radius: 0.5 },
      { w: 1.0, x: 399.9, vx: 1400, dt: 0.1, radius: 0.5 },
      { w: 0.1, x: 399.9, vx: 1400, dt: 0.05, radius: 0.5 },
      { w: 0.1, x: 399.9, vx: 780, dt: 0.1, radius: 0.5 },
      { w: 0.1, x: 399.9, vx: 500, dt: 0.1, radius: 0.2 }
    ];
    for (const c of cases) {
      const wall = [{ x: 400, y: 120, w: c.w, h: 300 }];
      const b = { x: c.x, y: 270, vx: c.vx, vy: 0, radius: c.radius };
      expect(stepMiniGolfBall(b, wall, c.dt), JSON.stringify(c)).toBe(true);
      expect(b.x, JSON.stringify(c)).toBeLessThan(400);
      expect(b.vx, JSON.stringify(c)).toBeLessThan(0);
      expect(inBounds(b), JSON.stringify(c)).toBe(true);
    }

    // Ball closer to right face moving right exits cleanly rightward without flipping
    const rightExit = { x: 400.2, y: 270, vx: 1400, vy: 0, radius: 0.5 };
    expect(stepMiniGolfBall(rightExit, [{ x: 400, y: 120, w: 0.1, h: 300 }], 1 / 60)).toBe(true);
    expect(rightExit.x).toBeGreaterThan(400.1 + rightExit.radius);
    expect(rightExit.vx).toBeGreaterThan(0);
    expect(inBounds(rightExit)).toBe(true);

    // Flush-top bumper and flush-outer-edge walls remain strictly in bounds
    const flushTop = { x: 364, y: 130, vx: 0, vy: -100, radius: 12 };
    expect(stepMiniGolfBall(flushTop, PUTTSHACK_BUMPERS, 0.05)).toBe(true);
    expect(inBounds(flushTop)).toBe(true);

    const flushEdges = [
      { wall: [{ x: 100, y: 120, w: 30, h: 300 }], ball: { x: 112, y: 270, vx: -500, vy: 0, radius: 12 } },
      { wall: [{ x: 770, y: 120, w: 30, h: 300 }], ball: { x: 788, y: 270, vx: 500, vy: 0, radius: 12 } },
      { wall: [{ x: 100, y: 390, w: 700, h: 30 }], ball: { x: 400, y: 408, vx: 0, vy: 500, radius: 12 } }
    ];
    for (const fe of flushEdges) {
      expect(stepMiniGolfBall(fe.ball, fe.wall, 0.05)).toBe(true);
      expect(inBounds(fe.ball)).toBe(true);
    }
  });

  it('resolves non-swept straddle overlaps and flush-bound exits cleanly without tunneling (M4-P1 & M4-P2)', () => {
    const inBounds = (b: { x: number; y: number; radius: number }) =>
      b.x - b.radius >= 100 && b.x + b.radius <= 800 && b.y - b.radius >= 120 && b.y + b.radius <= 420;
    const overlapsAnyWall = (b: { x: number; y: number; radius: number }, walls: typeof PUTTSHACK_BUMPERS) =>
      walls.some((w) => {
        const cx = Math.max(w.x, Math.min(w.x + w.w, b.x));
        const cy = Math.max(w.y, Math.min(w.y + w.h, b.y));
        const dx = b.x - cx;
        const dy = b.y - cy;
        return dx * dx + dy * dy < b.radius * b.radius - 1e-9;
      });

    // M4-P1: m4_w6_chal_1 REPRO_A..D & m4_w6_chal_2 REPRO_A..D
    const horizWall = [{ x: 200, y: 270, w: 500, h: 8 }];
    const straddleCases = [
      { name: 'chal1_A', walls: [{ x: 400, y: 120, w: 1, h: 300 }], ball: { x: 400.05, y: 270, vx: 1400, vy: 0, radius: 4 }, dt: 0.05, axis: 'x' as const, limit: 400 - 4 },
      { name: 'chal1_B', walls: [PUTTSHACK_BUMPERS[0]!], ball: { x: 362, y: 200, vx: 780, vy: 0, radius: 12 }, dt: 1 / 60, axis: 'x' as const, limit: 350 - 12 },
      { name: 'chal1_C', walls: [{ x: 400, y: 120, w: 4, h: 300 }], ball: { x: 401.5, y: 270, vx: 1400, vy: 0, radius: 12 }, dt: 0.1, axis: 'x' as const, limit: 400 - 12 },
      { name: 'chal1_D', walls: horizWall, ball: { x: 450, y: 272.5, vx: 0, vy: 1400, radius: 12 }, dt: 0.1, axis: 'y' as const, limit: 270 - 12 },
      { name: 'chal2_A', walls: [{ x: 400, y: 120, w: 1, h: 300 }], ball: { x: 400.1, y: 270, vx: 780, vy: 0, radius: 12 }, dt: 1 / 60, axis: 'x' as const, limit: 400 - 12 },
      { name: 'chal2_B', walls: [PUTTSHACK_BUMPERS[0]!], ball: { x: 363, y: 200, vx: 780, vy: 0, radius: 12 }, dt: 1 / 60, axis: 'x' as const, limit: 350 - 12 },
      { name: 'chal2_C', walls: [{ x: 400, y: 120, w: 1, h: 300 }], ball: { x: 400.1, y: 270, vx: 1400, vy: 0, radius: 2 }, dt: 1 / 60, axis: 'x' as const, limit: 400 - 2 },
      { name: 'chal2_D_1e7_outside', walls: [{ x: 400, y: 120, w: 1, h: 300 }], ball: { x: 399.9999999, y: 270, vx: 780, vy: 0, radius: 12 }, dt: 1 / 60, axis: 'x' as const, limit: 400 - 12 }
    ];
    for (const sc of straddleCases) {
      expect(stepMiniGolfBall(sc.ball, sc.walls, sc.dt), sc.name).toBe(true);
      expect(overlapsAnyWall(sc.ball, sc.walls), `${sc.name} overlapsWall`).toBe(false);
      expect(inBounds(sc.ball), `${sc.name} inBounds`).toBe(true);
      if (sc.axis === 'x') {
        expect(sc.ball.x, `${sc.name} x`).toBeLessThanOrEqual(sc.limit + 1e-6);
        expect(sc.ball.vx, `${sc.name} vx`).toBeLessThan(0);
      } else {
        expect(sc.ball.y, `${sc.name} y`).toBeLessThanOrEqual(sc.limit + 1e-6);
        expect(sc.ball.vy, `${sc.name} vy`).toBeLessThan(0);
      }
    }

    // Circle strictly outside corner (dx=-10, dy=+8, dist=sqrt(164) > r=12) must NOT falsely bounce
    const cornerMiss = { x: 340, y: 298, vx: 0, vy: 0, radius: 12 };
    expect(stepMiniGolfBall(cornerMiss, [PUTTSHACK_BUMPERS[0]!], 1 / 60)).toBe(false);
    expect(cornerMiss.x).toBe(340);
    expect(cornerMiss.y).toBe(298);

    // M4-P2: REPRO_E (flush-top PUTTSHACK_BUMPERS[0]) exits cleanly and stays out across 100 ticks
    const stuck = { x: 364, y: 130, vx: 0, vy: -40, radius: 12 };
    for (let tick = 0; tick < 100; tick += 1) {
      stepMiniGolfBall(stuck, PUTTSHACK_BUMPERS, 1 / 60);
      expect(inBounds(stuck), `REPRO_E tick ${tick} inBounds`).toBe(true);
      expect(overlapsAnyWall(stuck, PUTTSHACK_BUMPERS), `REPRO_E tick ${tick} overlapsWall`).toBe(false);
    }

    // M4-P2: REPRO_F (flush_left r=0.5 moving +1400 rightward) exits right cleanly without trapping
    const flushLeft = [{ x: 100, y: 120, w: 20, h: 300 }];
    const reproF = { x: 100.5, y: 270, vx: 1400, vy: 0, radius: 0.5 };
    expect(stepMiniGolfBall(reproF, flushLeft, 0.1)).toBe(true);
    expect(reproF.x).toBeGreaterThanOrEqual(120.5);
    expect(reproF.vx).toBeGreaterThan(0);
    expect(inBounds(reproF)).toBe(true);
    expect(overlapsAnyWall(reproF, flushLeft)).toBe(false);

    // Flush-left corner (r=12, near top=120) also exits cleanly into playfield
    const flushCorner = { x: 105, y: 130, vx: -50, vy: -40, radius: 12 };
    expect(stepMiniGolfBall(flushCorner, flushLeft, 1 / 60)).toBe(true);
    expect(inBounds(flushCorner)).toBe(true);
    expect(overlapsAnyWall(flushCorner, flushLeft)).toBe(false);
  });
});

describe('Retro Arcade DDA Raycaster', () => {
  it('computes accurate perpendicular DDA hits, avoids rayDir===0 blowups, and blocks shots through walls', () => {
    const east = castRayDDA(1.5, 1.5, 1, 0, DOOM_MAP);
    expect(east.hit).toBe(true);
    expect(east.wallType).toBe(2); // Wall at column 6
    expect(east.distance).toBeCloseTo(4.5, 3);

    const north = castRayDDA(1.5, 1.5, 0, -1, DOOM_MAP);
    expect(north.hit).toBe(true);
    expect(north.distance).toBeCloseTo(0.5, 3);
    expect(Number.isFinite(north.distance)).toBe(true);

    // Wall occlusion test: standing at (1.5, 1.5) facing east cannot shoot onion_2 at (7.5, 1.5) through wall x=6
    const hOcc = makeCtx();
    const ctrl = createMinigame('retro_doom_egg');
    ctrl.mount(hOcc.ctx);
    ctrl.handleAction('set_pose', { x: 1.5, y: 1.5, angle: 0 });
    // First shot hits unoccluded broc_1 at (3.5, 1.5)
    ctrl.handleAction('fire');
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Targets')?.value).toBe('1/6');
    for (let f = 0; f < 16; f += 1) ctrl.update(1 / 60, emptyInput());
    // Second shot along same ray MUST be blocked by wall at x=6 before reaching onion_2 at (7.5, 1.5)
    ctrl.handleAction('fire');
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Targets')?.value).toBe('1/6');
    ctrl.unmount();

    // Clear all 6 veggies from valid unobstructed corridor positions -> retro_doom_token
    const h = makeCtx();
    ctrl.mount(h.ctx);
    const shots: readonly [number, number, number][] = [
      [2.0, 1.5, 0], // broc_1 at (3.5, 1.5)
      [1.5, 5.0, Math.PI * 0.5], // onion_1 at (1.5, 6.5)
      [4.5, 4.5, 0], // broc_2 at (5.5, 4.5)
      [7.5, 3.0, -Math.PI * 0.5], // onion_2 at (7.5, 1.5)
      [10.5, 4.0, Math.PI * 0.5], // broc_3 at (10.5, 5.5)
      [7.5, 9.8, 0] // onion_3 at (8.5, 9.8)
    ];
    for (const [sx, sy, ang] of shots) {
      ctrl.handleAction('set_pose', { x: sx, y: sy, angle: ang });
      ctrl.handleAction('fire');
      for (let f = 0; f < 16; f += 1) ctrl.update(1 / 60, emptyInput());
    }
    expect(h.results[0]?.completed).toBe(true);
    expect(h.results[0]?.itemsAwarded?.['retro_doom_token']).toBe(1);
    ctrl.unmount();
  });

  it('hardens castRayDDA edge cases, blocks large move wall teleports, differentiates Nerf/Slurpee, and renders touch HUD', () => {
    const zeroDir = castRayDDA(1.5, 1.5, 0, 0, DOOM_MAP);
    expect(zeroDir.hit).toBe(false);
    expect(zeroDir.distance).toBe(0);

    const nanRay = castRayDDA(Number.NaN, 1.5, 1, 0, DOOM_MAP);
    expect(nanRay.hit).toBe(false);
    expect(nanRay.mapX).toBe(-1);

    const insideWall = castRayDDA(0.5, 0.5, 1, 0, DOOM_MAP);
    expect(insideWall.hit).toBe(true);
    expect(insideWall.distance).toBeCloseTo(0.05, 3);

    const expectedMissing = { hit: false, distance: 32, side: 0, wallType: 0, mapX: -1, mapY: -1, wallX: 0 };
    expect(castRayDDA(1.5, 1.5, 1, 0, undefined as unknown as typeof DOOM_MAP)).toEqual(expectedMissing);
    expect(castRayDDA(1.5, 1.5, 1, 0, [])).toEqual(expectedMissing);

    const h = makeCtx({ meta: { touch: true } });
    const ctrl = createMinigame('retro_doom_egg');
    ctrl.mount(h.ctx);
    // Large move request facing east from (4.2, 1.5) must NOT teleport through wall at x=6 to hit onion_2 at (7.5, 1.5)
    ctrl.handleAction('set_pose', { x: 4.2, y: 1.5, angle: 0 });
    ctrl.handleAction('move', { forward: 20, dt: 0.25 });
    ctrl.handleAction('pointer_tap', { x: 780, y: 450, width: 900, height: 540 }); // FIRE blocked by wall x=6
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Targets')?.value).toBe('0/6');

    // Touch swap changes ammo to Slurpee Frost and touch HUD renders FIRE! / SWAP
    ctrl.handleAction('pointer_tap', { x: 790, y: 368, width: 900, height: 540 });
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Ammo')?.value).toBe('Slurpee Frost');
    const audit = createCanvasAuditMock();
    ctrl.render(audit.ctx2d, 900, 540);
    expect(audit.texts.join(' ')).toContain('FIRE!');
    expect(audit.texts.join(' ')).toContain('SWAP: NERF');

    // Touch FIRE hits unobstructed broc_1 at (3.5, 1.5)
    for (let f = 0; f < 25; f += 1) ctrl.update(1 / 60, emptyInput());
    ctrl.handleAction('set_pose', { x: 2.0, y: 1.5, angle: 0 });
    ctrl.handleAction('pointer_tap', { x: 780, y: 450, width: 900, height: 540 });
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Targets')?.value).toBe('1/6');
    ctrl.unmount();

    // Slurpee has wider frost cone (hits at dot ~0.936 where Nerf misses at <0.96)
    const coneTest = makeCtx();
    ctrl.mount(coneTest.ctx);
    ctrl.handleAction('set_pose', { x: 1.5, y: 1.5, angle: 0.36 }); // dot to broc_1 (3.5,1.5) = 0.936
    ctrl.handleAction('fire'); // Nerf (minDot 0.96) -> MISS
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Targets')?.value).toBe('0/6');
    for (let f = 0; f < 25; f += 1) ctrl.update(1 / 60, emptyInput());
    ctrl.handleAction('switch_ammo'); // Slurpee (minDot 0.91) -> HIT!
    ctrl.handleAction('fire');
    expect(ctrl.getHudSummary?.().find((x) => x.label === 'Targets')?.value).toBe('1/6');
    ctrl.unmount();
  });

  it('treats non-finite map cells as empty and scales 1e308 rayDir cleanly in castRayDDA', () => {
    const badMap = [
      [1, 1, 1, 1],
      [1, Number.POSITIVE_INFINITY, Number.NaN, 1],
      [1, 1, 1, 1]
    ];
    const infCellHit = castRayDDA(1.5, 1.5, 1, 0, badMap);
    expect(Number.isFinite(infCellHit.wallType)).toBe(true);
    expect(infCellHit.wallType).toBe(1);
    expect(infCellHit.mapX).toBe(3);

    const hugeRay = castRayDDA(1.5, 1.5, 1e308, 1e308, DOOM_MAP);
    expect(hugeRay.hit).toBe(true);
    expect(hugeRay.wallType).toBe(2);
    expect(hugeRay.distance).toBeGreaterThan(1.0);
    expect(hugeRay.distance).toBeCloseTo(1.5, 3);
  });
});

describe('Shani Coins Parity', () => {
  it('sums to exactly 24 SC across all 12 minigames and awards strictly 2 SC on completion', () => {
    let total = 0;
    for (const id of CANONICAL_MINIGAME_IDS) {
      const ev = getMinigameFirstClearCoinEvent(id);
      expect(ev.amount).toBe(2);
      expect(ev.category).toBe('minigame');
      total += ev.amount;
    }
    expect(total).toBe(24);
  });
});
