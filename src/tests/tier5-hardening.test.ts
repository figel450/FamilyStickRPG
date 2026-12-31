import { describe, expect, it, vi } from 'vitest';
import { applyRetryGameOverState, createAppController } from '../app/controller';
import { COSMETICS, GAME_CONTENT, MOVES } from '../content/index';
import {
  createInitialState,
  createMemoryStorage,
  createRng,
  exportSave,
  fastTravel,
  hydrateStarterQuests,
  importSave,
  reduce,
  refreshDailyBounties,
  SAVE_KEY_PREFIX,
  saveToSlot,
  transferDistrict
} from '../engine/index';
import { getActCoinEvent } from '../engine/shaniCoins';
import type { CosmeticItem, StorageLike } from '../engine/types';
import {
  DEFAULT_CATALOG_PRICES,
  getCanonicalCosmeticPrice,
  LocalMockAdapter,
  ShenanigansAdapter,
  type MessageEventLike,
  type PlatformAdapter,
  type WindowLike
} from '../platform/index';
import { renderBattleUi } from '../ui/battleUI';
import { buildFreezeDriedEntry } from '../ui/dialog';
import { isSafeHtmlAttr } from '../ui/dom';
import { createUiShell } from '../ui/index';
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

interface MockHost {
  win: WindowLike;
  outgoing: Array<{ msg: Record<string, unknown>; targetOrigin: string }>;
  dispatchFromParent(data: unknown, origin?: string, sourceOverride?: unknown): void;
  setResponder(fn: (msg: Record<string, unknown>) => void): void;
}

function createMockHost(origin = 'https://shenanigans.example'): MockHost {
  const listeners = new Set<(e: MessageEventLike) => void>();
  const outgoing: Array<{ msg: Record<string, unknown>; targetOrigin: string }> = [];
  let responder: ((msg: Record<string, unknown>) => void) | null = null;

  const parent = {
    postMessage(message: unknown, targetOrigin: string) {
      const msg = message as Record<string, unknown>;
      outgoing.push({ msg, targetOrigin });
      if (responder) responder(msg);
    }
  };

  const win: WindowLike = {
    location: { origin },
    parent,
    addEventListener(type, listener) {
      if (type === 'message') listeners.add(listener);
    },
    removeEventListener(type, listener) {
      if (type === 'message') listeners.delete(listener);
    }
  };

  return {
    win,
    outgoing,
    dispatchFromParent(data, msgOrigin = origin, sourceOverride) {
      const ev: MessageEventLike = {
        origin: msgOrigin,
        source: sourceOverride === undefined ? parent : sourceOverride,
        data
      };
      for (const l of Array.from(listeners)) {
        l(ev);
      }
    },
    setResponder(fn) {
      responder = fn;
    }
  };
}

const SYNTHETIC_HAT: CosmeticItem = {
  id: 'cosmetic_tier5_test_hat',
  name: 'Tier 5 Test Hat',
  category: 'hat',
  price: 40,
  description: 'Pure visual regression hat.',
  previewToken: 'hat_tier5_test',
  gameplayEffect: null
};

const GOLD_NOTEBOOK_UNDERPRICED: CosmeticItem = {
  ...COSMETICS.find((c) => c.id === 'cosmetic_theme_gold_notebook')!,
  price: 1
};

interface MiniEl {
  tagName: string;
  className: string;
  id: string;
  textContent: string;
  disabled: boolean;
  hidden: boolean;
  tabIndex: number;
  value: string;
  title: string;
  placeholder: string;
  accept: string;
  min: string;
  max: string;
  step: string;
  maxLength: number;
  checked: boolean;
  type: string;
  style: Record<string, string>;
  attrs: Map<string, string>;
  listeners: Map<string, Array<(ev: unknown) => void>>;
  classList: {
    add(...cls: string[]): void;
    remove(...cls: string[]): void;
    contains(cls: string): boolean;
    toggle(cls: string, force?: boolean): boolean;
  };
  childNodes: MiniEl[];
  parentNode: MiniEl | null;
  firstChild: MiniEl | null;
  offsetParent: object | null;
  nodeValue?: string | null;
  setAttribute(name: string, val: string): void;
  getAttribute(name: string): string | null;
  removeAttribute(name: string): void;
  appendChild(child: MiniEl): MiniEl;
  removeChild(child: MiniEl): MiniEl;
  addEventListener(type: string, fn: (ev: unknown) => void): void;
  removeEventListener(type: string, fn: (ev: unknown) => void): void;
  dispatchEvent(ev: { type: string; key?: string; target?: unknown; preventDefault?: () => void }): void;
  querySelector(sel: string): MiniEl | null;
  querySelectorAll(sel: string): MiniEl[];
  getClientRects(): object[];
  focus(): void;
  contains(node: MiniEl | null): boolean;
  getContext(): unknown;
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
}

function makeMiniNode(tag: string): MiniEl {
  const node: MiniEl = {
    tagName: tag.toUpperCase(),
    className: '',
    id: '',
    textContent: '',
    disabled: false,
    hidden: false,
    tabIndex: 0,
    value: '',
    title: '',
    placeholder: '',
    accept: '',
    min: '',
    max: '',
    step: '',
    maxLength: -1,
    checked: false,
    type: '',
    style: { setProperty(this: Record<string, unknown>, k: string, v: string) { this[k] = v; } } as unknown as Record<string, string>,
    attrs: new Map(),
    listeners: new Map(),
    classList: {
      add(...cls: string[]) {
        const set = new Set((node.className || '').split(/\s+/).filter(Boolean));
        for (const c of cls) set.add(c);
        node.className = Array.from(set).join(' ');
      },
      remove(...cls: string[]) {
        const set = new Set((node.className || '').split(/\s+/).filter(Boolean));
        for (const c of cls) set.delete(c);
        node.className = Array.from(set).join(' ');
      },
      contains(cls: string) {
        return (node.className || '').split(/\s+/).includes(cls);
      },
      toggle(cls: string, force?: boolean) {
        const has = this.contains(cls);
        const next = force === undefined ? !has : force;
        if (next) this.add(cls);
        else this.remove(cls);
        return next;
      }
    },
    childNodes: [],
    parentNode: null,
    get firstChild() {
      return this.childNodes[0] ?? null;
    },
    offsetParent: {},
    setAttribute(name, val) {
      this.attrs.set(name, String(val));
      if (name === 'class') this.className = String(val);
      if (name === 'id') this.id = String(val);
    },
    getAttribute(name) {
      if (name === 'class') return this.className || null;
      return this.attrs.get(name) ?? null;
    },
    removeAttribute(name) {
      this.attrs.delete(name);
    },
    appendChild(child) {
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    },
    addEventListener(type, fn) {
      const list = this.listeners.get(type) ?? [];
      list.push(fn);
      this.listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = this.listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(ev) {
      const evt = { preventDefault: () => {}, target: this, ...ev };
      for (const fn of this.listeners.get(ev.type) ?? []) fn(evt);
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] ?? null;
    },
    querySelectorAll(sel) {
      const results: MiniEl[] = [];
      const parts = sel.split(',').map((p) => p.trim()).filter(Boolean);
      const matchesSimple = (el: MiniEl, p: string): boolean => {
        if (p.startsWith('.')) return el.className.split(/\s+/).includes(p.slice(1));
        const testIdMatch = /^\[data-testid="([^"]+)"\]$/.exec(p);
        if (testIdMatch) return el.attrs.get('data-testid') === testIdMatch[1];
        const testIdPrefix = /^\[data-testid\^="([^"]+)"\]$/.exec(p);
        if (testIdPrefix) return (el.attrs.get('data-testid') ?? '').startsWith(testIdPrefix[1]!);
        const ariaMatch = /^\[aria-label="([^"]+)"\]$/.exec(p);
        if (ariaMatch) return el.attrs.get('aria-label') === ariaMatch[1];
        return el.tagName.toLowerCase() === p.toLowerCase();
      };
      const matchesChain = (el: MiniEl, chain: string[]): boolean => {
        if (!matchesSimple(el, chain[chain.length - 1]!)) return false;
        let cur = el.parentNode;
        for (let i = chain.length - 2; i >= 0; i -= 1) {
          let found = false;
          while (cur) {
            if (matchesSimple(cur, chain[i]!)) {
              found = true;
              cur = cur.parentNode;
              break;
            }
            cur = cur.parentNode;
          }
          if (!found) return false;
        }
        return true;
      };
      const chains = parts.map((p) => p.split(/\s+(?![^\[]*\])/).filter(Boolean));
      const walk = (cur: MiniEl): void => {
        for (const ch of cur.childNodes) {
          if (chains.some((chain) => matchesChain(ch, chain))) results.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return results;
    },
    getClientRects() {
      return [{}];
    },
    focus() {},
    contains(target) {
      if (!target) return false;
      if (target === this) return true;
      return this.childNodes.some((ch) => ch.contains(target));
    },
    getContext() {
      return {
        setTransform() {},
        clearRect() {},
        fillRect() {},
        strokeRect() {},
        beginPath() {},
        closePath() {},
        moveTo() {},
        lineTo() {},
        arc() {},
        ellipse() {},
        rect() {},
        roundRect() {},
        quadraticCurveTo() {},
        fill() {},
        stroke() {},
        clip() {},
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        scale() {},
        fillText() {},
        strokeText() {},
        measureText: (t: string) => ({ width: t.length * 7 }),
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} })
      };
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 })
  };
  return node;
}

function withFakeDom<T>(fn: (win: Record<string, unknown>) => Promise<T> | T): Promise<T> | T {
  const docEl = makeMiniNode('html');
  const doc = {
    documentElement: docEl,
    body: makeMiniNode('body'),
    activeElement: null,
    createElement: (tag: string) => makeMiniNode(tag),
    createElementNS: (_ns: string, tag: string) => makeMiniNode(tag),
    createTextNode: (text: string) => {
      const n = makeMiniNode('#text');
      n.textContent = text;
      n.nodeValue = text;
      return n;
    },
    addEventListener() {},
    removeEventListener() {}
  };
  const win: Record<string, unknown> = {
    location: { search: '?debug=1', origin: 'https://shenanigans.example' },
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 1,
    localStorage: createMemoryStorage(),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    matchMedia: (q: string) => ({ matches: q.includes('coarse') }),
    addEventListener() {},
    removeEventListener() {}
  };

  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevWin = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).window = win;

  const restore = () => {
    if (prevDoc === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDoc;
    if (prevWin === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWin;
    platformMockState.override = null;
  };

  try {
    const out = fn(win);
    if (out && typeof (out as Promise<T>).then === 'function') {
      return (out as Promise<T>).finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

describe('Tier 5 adversarial hardening regressions', () => {
  it('SDK-1A: spendCoinsResult without balance does not arm trailing coinsUpdated suppression using pre-spend balance', async () => {
    const host = createMockHost();
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't1', balance: 100 });
      } else if (msg.type === 'spendCoins') {
        // Deliberately omit balance field from spendCoinsResult
        host.dispatchFromParent({ type: 'spendCoinsResult', success: true, item_id: msg.item_id });
      } else if (msg.type === 'earnCoins') {
        // 0-delta rotated ack (100 -> 100) must fail closed; coinsUpdated(100) must NOT be dropped as spend trail
        setTimeout(() => {
          host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't2', balance: 100 });
          host.dispatchFromParent({ type: 'coinsUpdated', coins: 100 });
        }, 5);
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 120 });
    const seenBalances: number[] = [];
    adapter.onBalanceChange((b) => seenBalances.push(b));
    await adapter.init();
    const spendRes = await adapter.spendCoins(SYNTHETIC_HAT, 'k_no_bal');
    expect(spendRes.success).toBe(true);
    expect(spendRes.balance).toBe(100);

    const listenersBefore = seenBalances.length;
    host.dispatchFromParent({ type: 'coinsUpdated', coins: 100 });
    expect(seenBalances.length).toBe(listenersBefore + 1);
    expect(
      adapter.getRecentPostMessages().filter((m) => m.direction === 'dropped' && m.type === 'coinsUpdated')
    ).toHaveLength(0);

    // 0-delta rotated ack must NOT falsely confirm earnCoins or burn eventId
    const earnRes = await adapter.earnCoins(getActCoinEvent(1));
    expect(earnRes.success).toBe(false);
    adapter.destroy();
  });

  it('ECONOMY-1J: underpriced catalog cosmetic is rejected in both LocalMockAdapter and ShenanigansAdapter with zero deduction/postMessage', async () => {
    const local = new LocalMockAdapter({ storage: createMemoryStorage(), initialBalance: 500 });
    await local.init();
    const localRes = await local.spendCoins(GOLD_NOTEBOOK_UNDERPRICED, 'k_cheap_local');
    expect(localRes.success).toBe(false);
    expect(localRes.error).toMatch(/price mismatch/i);
    expect(await local.getBalance()).toBe(500);
    expect(await local.getOwnedCosmetics()).toEqual([]);

    const host = createMockHost();
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't1', balance: 500 });
      }
    });
    const shen = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 200 });
    await shen.init();
    const sentBefore = host.outgoing.length;
    const shenRes = await shen.spendCoins(GOLD_NOTEBOOK_UNDERPRICED, 'k_cheap_shen');
    expect(shenRes.success).toBe(false);
    expect(shenRes.error).toMatch(/price mismatch/i);
    expect(host.outgoing.length).toBe(sentBefore);
    expect(await shen.getOwnedCosmetics()).toEqual([]);
    shen.destroy();
  });

  it('SDK-1B & SDK-1C: echoed identical token does not confirm 0-delta earnCoins, and unsolicited coinsUpdated does not reject earnWaiter early', async () => {
    const host = createMockHost();
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 'tok_same_1', balance: 100 });
      } else if (msg.type === 'earnCoins') {
        if (msg.eventId === 'act_complete_1') {
          // Echo identical token with unchanged balance -> MUST fail closed
          setTimeout(() => {
            host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 'tok_same_1', balance: 100 });
            host.dispatchFromParent({ type: 'coinsUpdated', coins: 100 });
          }, 5);
        } else if (msg.eventId === 'act_complete_2') {
          // Unsolicited coinsUpdated arrives BEFORE real earnCoinsResult
          setTimeout(() => {
            host.dispatchFromParent({ type: 'coinsUpdated', coins: 100 });
          }, 5);
          setTimeout(() => {
            host.dispatchFromParent({
              type: 'earnCoinsResult',
              eventId: msg.eventId,
              seq: msg.seq,
              success: true,
              balance: 155,
              sessionToken: 'tok_new_2'
            });
          }, 30);
        }
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 120 });
    await adapter.init();

    const echoed = await adapter.earnCoins(getActCoinEvent(1));
    expect(echoed.success).toBe(false);

    const waited = await adapter.earnCoins(getActCoinEvent(2));
    expect(waited.success).toBe(true);
    expect(waited.balance).toBe(155);
    adapter.destroy();
  });

  it('SDK-1F/O/P, SDK-1G, and SDK-1M: rejects negative host balances, rejects tokenless SESSION_INFO on token session (accepts when tokenless), and ignores late SUBMIT_SCORE_RESULT', async () => {
    const host = createMockHost();
    let seenTokenOnNext = '';
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 'tok_a', balance: 120 });
      } else if (msg.type === 'earnCoins') {
        seenTokenOnNext = String(msg.session_token ?? '');
        // Tokenless SESSION_INFO must NOT confirm earn on a token-authenticated session
        setTimeout(() => {
          host.dispatchFromParent({ type: 'SESSION_INFO', balance: 160 });
          host.dispatchFromParent({ type: 'coinsUpdated', coins: 160 });
        }, 5);
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 80 });
    await adapter.init();

    // Negative balances in SESSION_INFO & coinsUpdated (incl. amount fallback guard) never wipe 120 -> 0
    host.dispatchFromParent({ type: 'SESSION_INFO', balance: -50 });
    host.dispatchFromParent({ type: 'coinsUpdated', balance: -10, amount: 999 });
    expect(await Promise.resolve(adapter['balance'])).toBe(120);

    // SUBMIT_SCORE times out, then late SUBMIT_SCORE_RESULT tries to rotate token (SDK-1M)
    await adapter.submitScore(123, { character: 'asher', act: 1, daysUsed: 1, ngPlus: 0 });
    host.dispatchFromParent({ type: 'SUBMIT_SCORE_RESULT', success: true, sessionToken: 'tok_stale_evil' });

    const earnRes = await adapter.earnCoins(getActCoinEvent(1));
    expect(seenTokenOnNext).toBe('tok_a');
    expect(earnRes.success).toBe(false);
    adapter.destroy();

    // When the session itself is tokenless (sessionToken === null), tokenless higher-balance SESSION_INFO confirms earn
    const tokenlessHost = createMockHost();
    tokenlessHost.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        tokenlessHost.dispatchFromParent({ type: 'SESSION_INFO', balance: 120 });
      } else if (msg.type === 'earnCoins') {
        setTimeout(() => {
          tokenlessHost.dispatchFromParent({ type: 'SESSION_INFO', balance: 160 });
        }, 5);
      }
    });
    const tokenlessAdapter = new ShenanigansAdapter({ win: tokenlessHost.win, handshakeTimeoutMs: 200, requestTimeoutMs: 80 });
    await tokenlessAdapter.init();
    const tokenlessEarn = await tokenlessAdapter.earnCoins(getActCoinEvent(1));
    expect(tokenlessEarn).toEqual({ success: true, balance: 160, error: undefined });
    tokenlessAdapter.destroy();
  });

  it('SAVE-3A & SAVE-3C: migrates bits/daysRemaining v0 saves and rejects unknown catalog cosmetic IDs when allowlist provided', () => {
    const legacy = JSON.stringify({ bits: 75, daysRemaining: 28 });
    const migrated = importSave(legacy);
    expect(migrated.ok).toBe(true);
    expect(migrated.data?.state.dollars).toBe(75);
    expect(migrated.data?.state.day).toBe(3);

    const state = createInitialState('asher', 42, { ownedCosmetics: ['cosmetic_not_in_catalog'] });
    const exported = exportSave(state, 'slot_1');
    expect(exported.ok).toBe(true);
    const catalogIds = new Set(COSMETICS.map((c) => c.id));
    expect(importSave(exported.data!, { validCosmeticIds: catalogIds }).ok).toBe(false);
    expect(importSave(exported.data!, { validCosmeticIds: catalogIds }).errorCode).toBe('INVALID_COSMETIC_DETECTED');
  });

  it('DOM-1N: isSafeHtmlAttr blocks SVG data URIs, entity-encoded javascript hrefs, and CSS url()/expression()', () => {
    expect(isSafeHtmlAttr('href', 'data:image/svg+xml,<svg onload=alert(1)>')).toBe(false);
    expect(isSafeHtmlAttr('href', '&#x6a;avascript:alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('href', 'java&#x73;cript&colon;alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('style', 'background: url(https://evil.example/x)')).toBe(false);
    expect(isSafeHtmlAttr('style', 'background: u/*x*/rl(x)')).toBe(false);
    expect(isSafeHtmlAttr('style', 'width: expression(alert(1))')).toBe(false);
    expect(isSafeHtmlAttr('href', 'https://example.com')).toBe(true);
    expect(isSafeHtmlAttr('style', 'color: #fff')).toBe(true);
  });

  it('HIGH-1 & HIGH-2: refreshes daily bounties on day rollover and hydrates starter quests + Day 1 bounties on NG+', () => {
    const rng = createRng(999);
    const base = refreshDailyBounties(
      hydrateStarterQuests(createInitialState('asher', 999), GAME_CONTENT),
      GAME_CONTENT.dailyBounties,
      rng
    );
    expect(base.dailyBounties.length).toBe(3);
    const day1Claimed = {
      ...base,
      dailyBounties: base.dailyBounties.map((b, i) =>
        i === 0 ? { ...b, progress: b.target, claimed: true } : b
      )
    };

    const day2Adv = reduce(day1Claimed, { type: 'advance_time', minutes: 1440 }, GAME_CONTENT, rng);
    expect(day2Adv.state.day).toBe(2);
    expect(day2Adv.state.dailyBounties.every((b) => b.dayGenerated === 2 && !b.claimed && b.progress === 0)).toBe(true);

    const evening = { ...day1Claimed, clockMinutes: 1200 };
    const day2Sleep = reduce(evening, { type: 'sleep' }, GAME_CONTENT, rng);
    expect(day2Sleep.state.day).toBe(2);
    expect(day2Sleep.state.dailyBounties.every((b) => b.dayGenerated === 2 && !b.claimed)).toBe(true);

    const cleared = {
      ...base,
      ownedCosmetics: [COSMETICS[0]!.id],
      equippedCosmetics: { hat: COSMETICS[0]!.id },
      achievements: ['ach_first_step'],
      treehouse: { ...base.treehouse, evilHamburgerPart2Defeated: true }
    };
    const ng = reduce(cleared, { type: 'start_ng_plus', mutators: ['speed_clock'] }, GAME_CONTENT, rng);
    expect(ng.state.ngPlusLevel).toBe(1);
    expect(ng.state.ownedCosmetics).toEqual([COSMETICS[0]!.id]);
    expect(ng.state.equippedCosmetics.hat).toBe(COSMETICS[0]!.id);
    expect(ng.state.achievements).toContain('ach_first_step');
    expect(ng.state.achievements).toContain('ach_ng_plus_hero');
    expect(ng.state.mutators).toEqual(['speed_clock']);
    expect(Object.keys(ng.state.quests).length).toBeGreaterThan(0);
    expect(ng.state.dailyBounties.length).toBe(3);
    expect(ng.state.dailyBounties.every((b) => b.dayGenerated === 1 && !b.claimed)).toBe(true);
  });

  it('HIGH-3, MEDIUM-1, MEDIUM-2: exposes all 15 moves + mango prank item, cleans up fire_rescue battle hook without blackout, and blocks travel mid-battle', async () => {
    const rng = createRng(321);
    let state = createInitialState('asher', 321);
    state = {
      ...state,
      energy: 5,
      inventory: {
        ...state.inventory,
        items: { ...state.inventory.items, fd_mango_sticky_rice: 1 }
      }
    };

    const started = reduce(state, { type: 'start_battle', enemyId: 'rogue_fries' }, GAME_CONTENT, rng);
    expect(started.state.activeBattle?.status).toBe('ongoing');

    // MEDIUM-2: travel blocked while battle is ongoing
    expect(fastTravel(started.state, 'pin_home_depot', GAME_CONTENT).traveled).toBe(false);
    expect(transferDistrict(started.state, 'downtown', 200, 200, GAME_CONTENT).state.district).toBe('home');

    // MEDIUM-1: battle hook cleanup + no mid-battle blackout
    const withHook = {
      ...started.state,
      mode: 'minigame' as const,
      activeBattle: { ...started.state.activeBattle!, pendingMinigameHook: 'fire_rescue' }
    };
    const done = reduce(
      withHook,
      {
        type: 'complete_minigame',
        result: {
          minigameId: 'fire_rescue',
          completed: true,
          score: 100,
          statRewards: { energy: -50 },
          summaryText: 'Saved the treehouse!',
          soundCues: []
        }
      },
      GAME_CONTENT,
      rng
    );
    expect(done.state.mode).toBe('battle');
    expect(done.state.activeBattle?.pendingMinigameHook).toBeUndefined();
    expect(done.state.energy).toBeGreaterThanOrEqual(1);

    // applyRetryGameOverState clears activeBattle
    const retried = applyRetryGameOverState({ ...done.state, mode: 'game_over' });
    expect(retried.activeBattle).toBeNull();
    expect(retried.activeMinigame).toBeNull();

    // HIGH-3: battle UI renders all 15 usable player moves + mango sticky rice throw button
    const expectedMoves = Object.values(MOVES).filter(
      (m) =>
        !m.id.startsWith('enm_') &&
        !m.isTagCombo &&
        m.category !== 'tag_combo' &&
        !m.requiresAlly &&
        (m.character === 'both' || m.character === 'asher')
    );
    expect(expectedMoves.length).toBeGreaterThanOrEqual(15);

    await withFakeDom(() => {
      const battleEl = renderBattleUi({
        state: started.state,
        battle: started.state.activeBattle!,
        timingPos: 0.5,
        turnLocked: false,
        subMenu: 'item',
        onSetSubMenu: () => {},
        onAction: () => {},
        onFinishBattle: () => {},
        onRetryBattle: () => {},
        onLaunchMinigameHook: () => {}
      }) as unknown as MiniEl;

      const moveBtns = battleEl.querySelectorAll('[data-testid^="combat-move-"]');
      expect(moveBtns.length).toBe(expectedMoves.length);
      expect(battleEl.querySelector('[data-testid="combat-move-shared_mom_hug_heal"]')).not.toBeNull();
      expect(battleEl.querySelector('[data-testid="combat-move-shared_tarp_guard"]')).not.toBeNull();
      expect(battleEl.querySelector('[data-testid="combat-move-shared_slurpee_sip"]')).not.toBeNull();
      expect(battleEl.querySelector('[data-testid="combat-item-fd_mango_sticky_rice"]')).not.toBeNull();
    });
  });

  it('MEDIUM-3: pushDialogsImmediate displays outcome dialog immediately in front of open shop modal', async () => {
    await withFakeDom(() => {
      const root = makeMiniNode('div');
      const stubRenderer = { renderPortrait() {} } as never;
      const noop = () => {};
      const shell = createUiShell(root as unknown as HTMLElement, stubRenderer, {
        onStartGame: noop,
        onContinueAutosave: noop,
        onResume: noop,
        onPause: noop,
        onReturnToTitle: noop,
        onRetryGameOver: noop,
        onDispatch: () => true,
        onBuyDirectItem: () => true,
        onLaunchMinigame: noop,
        onMinigameAction: noop,
        onCancelMinigame: noop,
        onStartBattle: noop,
        onBattleAction: noop,
        onFinishBattle: noop,
        onRetryBattle: noop,
        onClaimDailyBonus: noop,
        onBuyCosmetic: async () => {},
        onEquipCosmetic: noop,
        onWardrobeVisibilityChange: noop,
        onSaveSlot: noop,
        onLoadSlot: noop,
        onDeleteSlot: noop,
        onExportSave: noop,
        onImportSaveFile: noop,
        onMusicVolume: noop,
        onSfxVolume: noop,
        onToggleMute: noop,
        onStartNgPlus: noop,
        onInteract: noop,
        onTouchDir: noop,
        onTouchActionPress: noop,
        onTouchActionRelease: noop
      });

      const snap = {
        screen: 'playing' as const,
        state: createInitialState('asher', 7),
        content: GAME_CONTENT,
        scBalance: 0,
        ownedCosmetics: [],
        equippedCosmeticIds: [],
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
        toasts: []
      };

      shell.openShop('home_depot', snap);
      expect(shell.getActiveDialogSnapshot()?.id).toBe('shop_home_depot');
      shell.pushDialogsImmediate([{ id: 'hd_bought_1_480', speaker: 'Home Depot Clerk', body: 'Thanks for shopping!' }]);
      expect(shell.getActiveDialogSnapshot()?.id).toBe('hd_bought_1_480');
      expect(shell.getActiveDialogSnapshot()?.queueLength).toBe(2);
      shell.handleKeyDown({ key: 'Escape', preventDefault() {} } as unknown as KeyboardEvent);
      expect(shell.getActiveDialogSnapshot()?.id).toBe('shop_home_depot');
      shell.destroy();
    });
  });

  it('UI-COS-2A, SAVE-3B, and CTRL-1Q: syncs host owned cosmetics across runs/import and retains idempotencyKey on spend timeout', async () => {
    await withFakeDom(async (win) => {
      const hostItem = COSMETICS[0]!;
      const unownedItem = COSMETICS[1]!;
      const spendKeys: string[] = [];
      let spendCalls = 0;

      const fakeAdapter: PlatformAdapter = {
        mode: 'shenanigans',
        init: async () => ({ id: 'u1', username: 'kid', displayName: 'Kid', isShenanigans: true }),
        getBalance: async () => 200,
        earnCoins: async () => ({ success: true, balance: 200 }),
        spendCoins: async (_item, key) => {
          spendCalls += 1;
          spendKeys.push(key);
          if (spendCalls === 1) {
            return { success: false, balance: 200, itemId: _item.id, error: 'Host spendCoinsResult timed out' };
          }
          return { success: true, balance: 200 - _item.price, itemId: _item.id };
        },
        claimDailyBonus: async () => ({ success: false, balance: 200, error: 'Use header bar' }),
        getOwnedCosmetics: async () => [hostItem.id],
        submitScore: async () => {},
        notify: async () => false,
        setSubPath: () => {},
        setShellOverlayState: () => {},
        onAudioToggle: () => () => {},
        onBalanceChange: () => () => {},
        getRecentPostMessages: () => [],
        destroy: () => {}
      };
      platformMockState.override = async () => fakeAdapter;

      const canvasEl = makeMiniNode('canvas') as unknown as HTMLCanvasElement;
      const rootEl = makeMiniNode('div');
      const ctrl = createAppController(canvasEl, rootEl as unknown as HTMLElement);
      await ctrl.boot();

      const dbg = win.__FAMILY_RPG_DEBUG__ as {
        getSnapshot(): { state: { ownedCosmetics: string[]; equippedCosmetics: Record<string, string | null> } };
      };
      // UI-COS-2A: starting a new run keeps host-owned cosmetic synced into state.ownedCosmetics
      rootEl.querySelector('[data-testid="start-asher"]')!.dispatchEvent({ type: 'click' });
      expect(dbg.getSnapshot().state.ownedCosmetics).toEqual([hostItem.id]);

      // CTRL-1Q: retry after timeout reuses exact same idempotencyKey
      rootEl.querySelector('[data-testid="hud-btn-wardrobe"]')!.dispatchEvent({ type: 'click' });
      const buyBtn = rootEl.querySelector(`[data-testid="cosmetic-buy-${unownedItem.id}"]`)!;
      buyBtn.dispatchEvent({ type: 'click' });
      await new Promise((r) => setTimeout(r, 15));
      buyBtn.dispatchEvent({ type: 'click' });
      await new Promise((r) => setTimeout(r, 15));
      expect(spendCalls).toBe(2);
      expect(spendKeys[0]).toBe(spendKeys[1]);

      // SAVE-3B: importing a save claiming unownedItem in Shenanigans mode strips unownedItem & clears its slot
      rootEl.querySelector('[data-testid="hud-btn-saves"]')!.dispatchEvent({ type: 'click' });
      const forgedState = createInitialState('asher', 1, {
        ownedCosmetics: [unownedItem.id],
        equippedCosmetics: { [unownedItem.category]: unownedItem.id }
      });
      const exported = exportSave(forgedState, 'slot_1');
      expect(exported.ok).toBe(true);
      const fileInput = rootEl.querySelector('input')!;
      fileInput.dispatchEvent({
        type: 'change',
        target: {
          files: [{ size: exported.data!.length, text: async () => exported.data! }],
          value: ''
        }
      });
      await new Promise((r) => setTimeout(r, 25));
      expect(dbg.getSnapshot().state.ownedCosmetics).toEqual([hostItem.id]);
      expect(dbg.getSnapshot().state.equippedCosmetics[unownedItem.category] ?? null).toBeNull();
      ctrl.destroy();
    });
  });

  it('CTRL-AUTOSAVE-BYPASS & SAVE-3B/3C: sanitizes autosave, strips unowned/fake posters & decor, and excludes fake IDs from Wardrobe Owned count', async () => {
    await withFakeDom(async (win) => {
      const hostHat = COSMETICS.find((c) => c.category === 'hat')!;
      const unownedPoster = COSMETICS.find((c) => c.category === 'treehouse_poster')!;
      const unownedDecor = COSMETICS.find((c) => c.category === 'treehouse_decor')!;
      const storage = win.localStorage as StorageLike;

      // Save an autosave containing valid-format unowned cosmetics + poster/decor references
      const forgedAutosave = createInitialState('asher', 9, {
        ownedCosmetics: [unownedPoster.id, unownedDecor.id],
        equippedCosmetics: { [unownedPoster.category]: unownedPoster.id }
      });
      forgedAutosave.treehouse.posterIds = [unownedPoster.id, 'cosmetic_not_in_catalog'];
      forgedAutosave.treehouse.decorIds = [unownedDecor.id, 'cosmetic_fake_decor'];
      expect(saveToSlot(storage, 'autosave', forgedAutosave).ok).toBe(true);

      // Direct importSave with validCosmeticIds filters non-catalog posterIds/decorIds
      const validIds = new Set(COSMETICS.map((c) => c.id));
      const exported = exportSave(forgedAutosave, 'slot_1');
      expect(exported.ok).toBe(true);
      const imported = importSave(exported.data!, { validCosmeticIds: validIds });
      expect(imported.ok).toBe(true);
      expect(imported.data?.state.treehouse.posterIds).toEqual([unownedPoster.id]);
      expect(imported.data?.state.treehouse.decorIds).toEqual([unownedDecor.id]);

      const fakeAdapter: PlatformAdapter = {
        mode: 'shenanigans',
        init: async () => ({ id: 'u2', username: 'kid', displayName: 'Kid', isShenanigans: true }),
        getBalance: async () => 50,
        earnCoins: async () => ({ success: true, balance: 50 }),
        spendCoins: async () => ({ success: false, balance: 50, error: 'blocked' }),
        claimDailyBonus: async () => ({ success: false, balance: 50, error: 'Use header' }),
        getOwnedCosmetics: async () => [hostHat.id, 'cosmetic_host_non_catalog'],
        submitScore: async () => {},
        notify: async () => false,
        setSubPath: () => {},
        setShellOverlayState: () => {},
        onAudioToggle: () => () => {},
        onBalanceChange: () => () => {},
        getRecentPostMessages: () => [],
        destroy: () => {}
      };
      platformMockState.override = async () => fakeAdapter;

      const canvasEl = makeMiniNode('canvas') as unknown as HTMLCanvasElement;
      const rootEl = makeMiniNode('div');
      const ctrl = createAppController(canvasEl, rootEl as unknown as HTMLElement);
      await ctrl.boot();

      rootEl.querySelector('[data-testid="btn-continue"]')!.dispatchEvent({ type: 'click' });
      const dbg = win.__FAMILY_RPG_DEBUG__ as {
        getSnapshot(): {
          state: {
            ownedCosmetics: string[];
            equippedCosmetics: Record<string, string | null>;
            treehouse: { posterIds: string[]; decorIds: string[] };
          };
        };
      };
      const snap = dbg.getSnapshot().state;
      expect(snap.ownedCosmetics).toEqual([hostHat.id]);
      expect(snap.equippedCosmetics[unownedPoster.category] ?? null).toBeNull();
      expect(snap.treehouse.posterIds).toEqual([]);
      expect(snap.treehouse.decorIds).toEqual([]);

      // Wardrobe count excludes non-catalog IDs even if passed directly
      const drawer = renderWardrobeDrawer({
        state: createInitialState('asher', 1, { ownedCosmetics: [hostHat.id, 'cosmetic_fake_extra'] }),
        balance: 50,
        ownedIds: [hostHat.id, 'cosmetic_host_non_catalog'],
        equippedIds: [],
        dailyClaimed: false,
        inFlightIds: new Set(),
        selectedCategory: 'all',
        feedback: null,
        onSelectCategory: () => {},
        onClaimDaily: () => {},
        onBuy: () => {},
        onEquip: () => {},
        onClose: () => {}
      }) as unknown as MiniEl;
      const chips = drawer.querySelectorAll('.chip').map((c) => c.textContent);
      expect(chips).toContain(`Owned: 1/${COSMETICS.length}`);

      // Forged non-catalog owned cosmetic in a valid-checksum autosave is rejected on Continue
      const badState = createInitialState('asher', 9, {
        ownedCosmetics: ['cosmetic_not_in_catalog']
      });
      const badExport = exportSave(badState, 'autosave');
      expect(badExport.ok).toBe(true);
      storage.setItem(`${SAVE_KEY_PREFIX}autosave`, badExport.data!);
      ctrl.destroy();
      const root2 = makeMiniNode('div');
      const ctrl2 = createAppController(canvasEl, root2 as unknown as HTMLElement);
      await ctrl2.boot();
      const continueBtn2 = root2.querySelector('[data-testid="btn-continue"]');
      expect(continueBtn2).not.toBeNull();
      continueBtn2!.dispatchEvent({ type: 'click' });
      expect(root2.querySelector('[data-testid="title-screen"]')).not.toBeNull();
      ctrl2.destroy();
    });
  });

  it('SDK-1C, SDK-1G, hostile coinsUpdated getter, and idle trailing spend coinsUpdated drop', async () => {
    const host = createMockHost();
    let balance = 50;
    let mode: 'reversed' | 'tokenless' | 'spend_trail' = 'reversed';

    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 'tok_1', balance });
      } else if (msg.type === 'earnCoins' && mode === 'reversed') {
        balance = 90;
        setTimeout(() => {
          host.dispatchFromParent({ type: 'coinsUpdated', coins: 90 });
          setTimeout(() => {
            host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 'tok_2', balance: 90 });
          }, 5);
        }, 5);
      } else if (msg.type === 'earnCoins' && mode === 'tokenless') {
        balance = 140;
        setTimeout(() => {
          host.dispatchFromParent({ type: 'SESSION_INFO', coins: 140 });
        }, 5);
      } else if (msg.type === 'spendCoins' && mode === 'spend_trail') {
        balance -= Number(msg.amount);
        host.dispatchFromParent({
          type: 'spendCoinsResult',
          idempotencyKey: msg.idempotencyKey,
          item_id: msg.item_id,
          success: true,
          balance
        });
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 120 });
    const seenBalances: number[] = [];
    adapter.onBalanceChange((b) => seenBalances.push(b));
    await adapter.init();

    // SDK-1C: coinsUpdated(90) -> SESSION_INFO(tok_2, 90)
    const ev1 = getActCoinEvent(1);
    const res1 = await adapter.earnCoins(ev1);
    expect(res1).toEqual({ success: true, balance: 90, error: undefined });
    const earnPostsAfter1 = host.outgoing.filter((o) => o.msg.type === 'earnCoins').length;
    expect(earnPostsAfter1).toBe(1);
    const replay1 = await adapter.earnCoins(ev1);
    expect(replay1.success).toBe(true);
    expect(host.outgoing.filter((o) => o.msg.type === 'earnCoins').length).toBe(1);

    // Tokenless SESSION_INFO({ coins: 140 }) on token-authenticated session (tok_2) must NOT confirm earnCoins
    mode = 'tokenless';
    const ev2 = getActCoinEvent(2);
    const res2 = await adapter.earnCoins(ev2);
    expect(res2.success).toBe(false);
    expect(host.outgoing.filter((o) => o.msg.type === 'earnCoins').length).toBe(2);

    // Hostile throwing amount getter in coinsUpdated must not throw
    const hostileCoins = {
      type: 'coinsUpdated',
      get amount() {
        throw new Error('hostile amount getter');
      }
    };
    expect(() => host.dispatchFromParent(hostileCoins)).not.toThrow();

    // Idle trailing coinsUpdated matching lastSpendResultBalance is dropped without firing balanceListeners
    mode = 'spend_trail';
    const cheapHat = COSMETICS.find((c) => c.price <= 100)!;
    const spendRes = await adapter.spendCoins(cheapHat, 'k_idle_trail');
    expect(spendRes.success).toBe(true);
    const expectedAfterSpend = 140 - cheapHat.price;
    expect(spendRes.balance).toBe(expectedAfterSpend);
    const listenersCountBeforeTrail = seenBalances.length;
    host.dispatchFromParent({ type: 'coinsUpdated', coins: expectedAfterSpend });
    expect(seenBalances.length).toBe(listenersCountBeforeTrail);
    const droppedLogs = adapter
      .getRecentPostMessages()
      .filter((m) => m.direction === 'dropped' && m.type === 'coinsUpdated');
    expect(droppedLogs.length).toBeGreaterThanOrEqual(2);

    adapter.destroy();
  });

  it('DOM-1N: blocks CSS hex escapes, image-set, -moz-binding, behavior, non-raster data URIs, srcset, background, and ping', () => {
    expect(isSafeHtmlAttr('style', 'background: \\75rl(https://evil.example/x.png)')).toBe(false);
    expect(isSafeHtmlAttr('style', 'background: \\75 rl(https://evil.example/x.png)')).toBe(false);
    expect(isSafeHtmlAttr('style', 'background: &#92;75rl(https://evil.example/x.png)')).toBe(false);
    expect(isSafeHtmlAttr('style', 'background-image: image-set("a.png" 1x)')).toBe(false);
    expect(isSafeHtmlAttr('style', '-moz-binding: none')).toBe(false);
    expect(isSafeHtmlAttr('style', 'behavior: foo')).toBe(false);
    expect(isSafeHtmlAttr('style', 'color: #fff; width: 50%;')).toBe(true);

    expect(isSafeHtmlAttr('href', 'data:application/xhtml+xml;base64,PHNjcmlwdD4=')).toBe(false);
    expect(isSafeHtmlAttr('href', 'data:text/javascript,alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('src', 'data:text/xml,<x/>')).toBe(false);
    expect(isSafeHtmlAttr('src', 'data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeHtmlAttr('src', 'data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isSafeHtmlAttr('src', 'data:image/webp,abc')).toBe(true);

    expect(isSafeHtmlAttr('srcset', 'data:image/png;base64,AAA 1x, javascript:alert(1) 2x')).toBe(false);
    expect(isSafeHtmlAttr('srcset', 'data:image/png;base64,AAA,javascript:alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('srcset', 'data:image/png;base64,AAA 1x, https://example.com/a.png 2x')).toBe(true);
    expect(isSafeHtmlAttr('background', 'javascript:alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('background', 'data:application/xhtml+xml,<x/>')).toBe(false);
    expect(isSafeHtmlAttr('ping', 'https://good.example data:text/javascript,alert(1)')).toBe(false);
    expect(isSafeHtmlAttr('ping', 'https://good.example/ping')).toBe(true);
  });

  it('HIGH-1 adjacent: upgrade_treehouse_stage and dog_encounter(caught) across midnight refresh daily bounties', () => {
    const rng = createRng(77);
    const baseTh = refreshDailyBounties(
      {
        ...createInitialState('asher', 77),
        day: 1,
        clockMinutes: 23 * 60 + 30,
        energy: 80,
        inventory: {
          ...createInitialState('asher', 77).inventory,
          nails: 500,
          screws: 500,
          lumber: 500
        }
      },
      GAME_CONTENT.dailyBounties,
      rng
    );
    const thRes = reduce(baseTh, { type: 'upgrade_treehouse_stage' }, GAME_CONTENT, rng);
    expect(thRes.state.day).toBe(2);
    expect(thRes.events.some((e) => e.message === 'Day 2 daily bounties refreshed.')).toBe(true);

    const baseDog = refreshDailyBounties(
      {
        ...createInitialState('asher', 78),
        day: 1,
        clockMinutes: 22 * 60,
        energy: 5
      },
      GAME_CONTENT.dailyBounties,
      createRng(78)
    );
    const dogRes = reduce(
      baseDog,
      { type: 'dog_encounter', dogId: 'beignet', outcome: 'caught' },
      GAME_CONTENT,
      createRng(78)
    );
    expect(dogRes.state.day).toBe(2);
    expect(dogRes.events.some((e) => e.message === 'Day 2 daily bounties refreshed.')).toBe(true);
  });

  it('polish: Mango Sticky Rice buy-to-bag, onRetryGameOver overlay reset, dynamic timing label, and immutable DEFAULT_CATALOG_PRICES', async () => {
    // 1. DEFAULT_CATALOG_PRICES is frozen & backed by private Map
    const firstItem = COSMETICS[0]!;
    expect(getCanonicalCosmeticPrice(firstItem.id)).toBe(firstItem.price);
    expect(DEFAULT_CATALOG_PRICES.get(firstItem.id)).toBe(firstItem.price);
    expect(() => {
      (DEFAULT_CATALOG_PRICES as unknown as Map<string, number>).set(firstItem.id, 0);
    }).toThrow();
    expect(() => {
      Map.prototype.set.call(DEFAULT_CATALOG_PRICES, firstItem.id, 0);
    }).toThrow();
    expect(getCanonicalCosmeticPrice(firstItem.id)).toBe(firstItem.price);

    // 2. Mango Sticky Rice buy-to-bag calls onBuyDirectItem without eating
    await withFakeDom(() => {
      const bought: string[] = [];
      const dispatched: unknown[] = [];
      const dialogs: unknown[] = [];
      const shop = buildFreezeDriedEntry({
        state: { ...createInitialState('elliot', 5), dollars: 50 },
        content: GAME_CONTENT,
        homeDepotCart: { nails: 0, screws: 0, lumber: 0, filament: 0 },
        onUpdateCart: () => {},
        onCheckoutHomeDepot: () => {},
        onDispatch: (a) => {
          dispatched.push(a);
          return true;
        },
        onBuyDirectItem: (id) => {
          bought.push(id);
          return true;
        },
        onLaunchMinigame: () => {},
        onStartBattle: () => {},
        onPushDialog: () => {},
        onPushDialogImmediate: (d) => dialogs.push(d),
        onClose: () => {}
      });
      const bagBtn = (shop.customBody as unknown as MiniEl).querySelector('[data-testid="buy-bag-fd_mango_sticky_rice"]');
      expect(bagBtn).not.toBeNull();
      const bagText = bagBtn!.textContent || bagBtn!.childNodes.map((c) => c.textContent).join('');
      expect(bagText).toContain('Buy Mango Sticky Rice (Bag) — $');
      bagBtn!.dispatchEvent({ type: 'click' });
      expect(bought).toEqual(['fd_mango_sticky_rice']);
      expect(dispatched).toEqual([]);
      expect(dialogs).toEqual([]);

      // 3. updateBattleTimingCursor updates timing label dynamically
      const root = makeMiniNode('div');
      const shell = createUiShell(root as unknown as HTMLElement, { renderPortrait() {} } as never, {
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
        onBuyCosmetic: async () => {},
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
      const battleRes = reduce(
        createInitialState('asher', 11),
        { type: 'start_battle', enemyId: Object.keys(GAME_CONTENT.enemies)[0]! },
        GAME_CONTENT,
        createRng(11)
      );
      expect(battleRes.state.activeBattle).not.toBeNull();
      shell.render({
        screen: 'playing',
        state: battleRes.state,
        content: GAME_CONTENT,
        scBalance: 0,
        ownedCosmetics: [],
        equippedCosmeticIds: [],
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
        toasts: []
      });
      shell.updateBattleTimingCursor(0.02);
      expect(root.querySelector('.timing-bar-wrap .item-card-meta')?.textContent).toBe('Timing (MISS):');
      shell.updateBattleTimingCursor(0.3);
      expect(root.querySelector('.timing-bar-wrap .item-card-meta')?.textContent).toBe('Timing (GOOD):');
      shell.updateBattleTimingCursor(0.5);
      expect(root.querySelector('.timing-bar-wrap .item-card-meta')?.textContent).toBe('Timing (PERFECT):');
      shell.destroy();
    });

    // 4. onRetryGameOver clears dialogs, drawer, and cart
    await withFakeDom(async (win) => {
      platformMockState.override = async () => new LocalMockAdapter({ storage: createMemoryStorage(), initialBalance: 0 });
      const storage = win.localStorage as StorageLike;
      const lastDay = createInitialState('asher', 33);
      const nearEnd = {
        ...lastDay,
        day: lastDay.daysLimit,
        clockMinutes: 23 * 60 + 50,
        dollars: 200,
        energy: 80,
        inventory: {
          ...lastDay.inventory,
          nails: 500,
          screws: 500,
          lumber: 500
        }
      };
      expect(saveToSlot(storage, 'autosave', nearEnd).ok).toBe(true);

      const canvasEl = makeMiniNode('canvas') as unknown as HTMLCanvasElement;
      const rootEl = makeMiniNode('div');
      const ctrl = createAppController(canvasEl, rootEl as unknown as HTMLElement);
      await ctrl.boot();

      const dbg = win.__FAMILY_RPG_DEBUG__ as {
        warpToZone(d: string, z: string): boolean;
        getSnapshot(): { screen: string; activeDialog: { id: string } | null };
      };
      rootEl.querySelector('[data-testid="btn-continue"]')!.dispatchEvent({ type: 'click' });
      expect(dbg.warpToZone('downtown', 'home_depot')).toBe(true);
      rootEl.querySelector('[data-testid="touch-action"]')!.dispatchEvent({ type: 'click' });
      expect(dbg.getSnapshot().activeDialog?.id).toBe('shop_home_depot');
      rootEl.querySelector('[aria-label="+ Nails"]')!.dispatchEvent({ type: 'click' });
      expect(rootEl.querySelectorAll('.chip').some((c) => /^Cart Total: \$[1-9]/.test(c.textContent))).toBe(true);

      // Warp to treehouse, keep shop dialog + inventory drawer open, and upgrade past midnight -> game_over
      expect(dbg.warpToZone('home', 'treehouse')).toBe(true);
      rootEl.querySelector('[data-testid="touch-action"]')!.dispatchEvent({ type: 'click' });
      const upgradeBtn = rootEl.querySelector('[aria-label="Upgrade Treehouse to Stage 1"]');
      expect(upgradeBtn).not.toBeNull();
      rootEl.querySelector('[data-testid="hud-btn-inventory"]')!.dispatchEvent({ type: 'click' });
      expect(rootEl.querySelector('[data-testid="inventory-drawer"]')).not.toBeNull();
      upgradeBtn!.dispatchEvent({ type: 'click' });

      expect(dbg.getSnapshot().screen).toBe('game_over');
      rootEl.querySelector('[aria-label="Retry for free"]')!.dispatchEvent({ type: 'click' });
      expect(dbg.getSnapshot().screen).toBe('playing');
      expect(dbg.getSnapshot().activeDialog).toBeNull();
      expect(rootEl.querySelector('[data-testid="inventory-drawer"]')).toBeNull();

      // Re-open Home Depot and verify cart was reset to $0
      expect(dbg.warpToZone('downtown', 'home_depot')).toBe(true);
      rootEl.querySelector('[data-testid="touch-action"]')!.dispatchEvent({ type: 'click' });
      expect(rootEl.querySelectorAll('.chip').some((c) => c.textContent === 'Cart Total: $0')).toBe(true);
      ctrl.destroy();
    });
  });

  it('T5F-1: hostile getters across all handleIncoming branches never throw or deadlock tokenQueue/notify', async () => {
    const host = createMockHost();
    let spendCount = 0;
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't1', balance: 150 });
      } else if (msg.type === 'spendCoins') {
        spendCount += 1;
        if (spendCount === 1) {
          host.dispatchFromParent({
            type: 'spendCoinsResult',
            idempotencyKey: msg.idempotencyKey,
            item_id: msg.item_id,
            success: true,
            get total_coins() {
              throw new Error('hostile spend total_coins');
            }
          });
        } else {
          host.dispatchFromParent({
            type: 'spendCoinsResult',
            idempotencyKey: msg.idempotencyKey,
            item_id: msg.item_id,
            success: true,
            total_coins: 110
          });
        }
      } else if (msg.type === 'earnCoins') {
        host.dispatchFromParent({
          type: 'earnCoinsResult',
          eventId: msg.eventId,
          seq: msg.seq,
          success: true,
          get balance() {
            throw new Error('hostile earn balance');
          }
        });
      } else if (msg.type === 'SUBMIT_SCORE') {
        host.dispatchFromParent({
          type: 'SUBMIT_SCORE_RESULT',
          success: true,
          get sessionToken() {
            throw new Error('hostile score token');
          }
        });
      } else if (msg.type === 'SHENANIGANS_SEND_NOTIFICATION') {
        host.dispatchFromParent({
          type: 'SHENANIGANS_NOTIFICATION_RESULT',
          get ok() {
            throw new Error('hostile notify ok');
          }
        });
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 200 });
    await adapter.init();

    // Hostile SESSION_INFO / SHENANIGANS_SDK_CONTEXT getters never throw
    expect(() =>
      host.dispatchFromParent({
        type: 'SESSION_INFO',
        get sessionToken() {
          throw new Error('hostile session token');
        },
        get ownedCosmetics() {
          throw new Error('hostile ownedCosmetics');
        },
        get user() {
          throw new Error('hostile user');
        }
      })
    ).not.toThrow();
    expect(() =>
      host.dispatchFromParent({
        type: 'SHENANIGANS_SDK_CONTEXT',
        get sessionToken() {
          throw new Error('hostile ctx token');
        },
        get user() {
          throw new Error('hostile ctx user');
        }
      })
    ).not.toThrow();
    expect(() =>
      host.dispatchFromParent({
        type: 'toggleAudio',
        get muted() {
          throw new Error('hostile muted');
        }
      })
    ).not.toThrow();

    // Hostile spendCoinsResult, earnCoinsResult, SUBMIT_SCORE_RESULT must settle cleanly and never deadlock tokenQueue
    const badSpend = await adapter.spendCoins(SYNTHETIC_HAT, 'k_hostile_spend');
    expect(badSpend.success).toBe(false);
    expect(await adapter.getOwnedCosmetics()).toEqual([]);

    const badEarn = await adapter.earnCoins(getActCoinEvent(1));
    expect(badEarn.success).toBe(false);

    await expect(
      adapter.submitScore(50, { character: 'asher', act: 1, daysUsed: 1, ngPlus: 0 })
    ).resolves.toBeUndefined();

    const notifyOk = await adapter.notify({ title: 'Hi', body: 'Test' });
    expect(notifyOk).toBe(false);

    // Queue remains healthy after hostile messages
    const goodSpend = await adapter.spendCoins(SYNTHETIC_HAT, 'k_after_hostile');
    expect(goodSpend.success).toBe(true);
    expect(goodSpend.balance).toBe(110);
    adapter.destroy();
  });

  it('T5F-2: clears expectSpendTrailingCoinsUpdated on getBalance/non-matching coinsUpdated and drops delayed spend trail without clobbering or confirming earn', async () => {
    const host = createMockHost();
    let balance = 100;
    let phase: 'get_bal' | 'non_match' | 'delayed_trail' = 'get_bal';

    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't1', balance });
      } else if (msg.type === 'spendCoins') {
        balance -= Number(msg.amount);
        host.dispatchFromParent({
          type: 'spendCoinsResult',
          idempotencyKey: msg.idempotencyKey,
          item_id: msg.item_id,
          success: true,
          total_coins: balance
        });
      } else if (msg.type === 'getCoins' && phase === 'get_bal') {
        host.dispatchFromParent({ type: 'coinsUpdated', coins: balance });
      } else if (msg.type === 'earnCoins' && phase === 'delayed_trail') {
        // Rotate token with 115, then delayed trailing spend coinsUpdated(75) arrives (no coinsUpdated(115))
        setTimeout(() => {
          host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't2', balance: 115 });
          host.dispatchFromParent({ type: 'coinsUpdated', coins: 75 });
        }, 5);
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 120 });
    await adapter.init();

    // 1. getBalance() consumes coinsUpdated(60) and clears expectSpendTrailingCoinsUpdated
    const hat1 = { ...SYNTHETIC_HAT, id: 'cosmetic_t5f_hat1', price: 25 };
    await adapter.spendCoins(hat1, 'k_t5f_1');
    expect(await adapter.getBalance()).toBe(75);
    expect(adapter['expectSpendTrailingCoinsUpdated']).toBe(false);
    expect(adapter['lastSpendResultBalance']).toBeNull();

    // 2. Non-matching coinsUpdated clears expectSpendTrailingCoinsUpdated
    phase = 'non_match';
    const hat2 = { ...SYNTHETIC_HAT, id: 'cosmetic_t5f_hat2', price: 25 };
    await adapter.spendCoins(hat2, 'k_t5f_2');
    expect(adapter['expectSpendTrailingCoinsUpdated']).toBe(true);
    host.dispatchFromParent({ type: 'coinsUpdated', coins: 80 });
    expect(adapter['expectSpendTrailingCoinsUpdated']).toBe(false);
    expect(adapter['lastSpendResultBalance']).toBeNull();
    expect(adapter['balance']).toBe(80);

    // 3. Delayed trailing spend coinsUpdated(75) during earnCoins must be dropped (balance stays 115, earn fails closed)
    balance = 100;
    phase = 'delayed_trail';
    const hat3 = { ...SYNTHETIC_HAT, id: 'cosmetic_t5f_hat3', price: 25 };
    await adapter.spendCoins(hat3, 'k_t5f_3');
    const earnRes = await adapter.earnCoins(getActCoinEvent(1));
    expect(earnRes.success).toBe(false);
    expect(earnRes.balance).toBe(115);
    adapter.destroy();
  });

  it('T5F-3: boot() throwing getOwnedCosmetics() still strips forged autosave cosmetics in Shenanigans mode', async () => {
    await withFakeDom(async (win) => {
      const storage = win.localStorage as StorageLike;
      const forgedHat = COSMETICS[0]!;
      const forgedAutosave = createInitialState('asher', 4, {
        ownedCosmetics: [forgedHat.id],
        equippedCosmetics: { [forgedHat.category]: forgedHat.id }
      });
      expect(saveToSlot(storage, 'autosave', forgedAutosave).ok).toBe(true);

      let rejectOwned: ((err: Error) => void) | null = null;
      const ownedPending = new Promise<string[]>((_resolve, reject) => {
        rejectOwned = reject;
      });
      const fakeAdapter: PlatformAdapter = {
        mode: 'shenanigans',
        init: async () => ({ id: 'u3', username: 'kid', displayName: 'Kid', isShenanigans: true }),
        getBalance: async () => 50,
        earnCoins: async () => ({ success: true, balance: 50 }),
        spendCoins: async () => ({ success: false, balance: 50, error: 'blocked' }),
        claimDailyBonus: async () => ({ success: false, balance: 50, error: 'header' }),
        getOwnedCosmetics: () => ownedPending,
        submitScore: async () => {},
        notify: async () => false,
        setSubPath: () => {},
        setShellOverlayState: () => {},
        onAudioToggle: () => () => {},
        onBalanceChange: () => () => {},
        getRecentPostMessages: () => [],
        destroy: () => {}
      };
      platformMockState.override = async () => fakeAdapter;

      const canvasEl = makeMiniNode('canvas') as unknown as HTMLCanvasElement;
      const rootEl = makeMiniNode('div');
      const ctrl = createAppController(canvasEl, rootEl as unknown as HTMLElement);
      const bootPromise = ctrl.boot();

      // Wait until getOwnedCosmetics() is in flight, then early-click Continue to load forged autosave
      for (let i = 0; i < 10 && !rejectOwned; i += 1) {
        await Promise.resolve();
      }
      expect(rejectOwned).not.toBeNull();
      rootEl.querySelector('[data-testid="btn-continue"]')!.dispatchEvent({ type: 'click' });
      const dbg = win.__FAMILY_RPG_DEBUG__ as {
        getSnapshot(): { state: { ownedCosmetics: string[]; equippedCosmetics: Record<string, string | null> } };
      };
      expect(dbg.getSnapshot().state.ownedCosmetics).toEqual([forgedHat.id]);

      rejectOwned!(new Error('host owned lookup failed'));
      await bootPromise;

      expect(dbg.getSnapshot().state.ownedCosmetics).toEqual([]);
      expect(dbg.getSnapshot().state.equippedCosmetics[forgedHat.category] ?? null).toBeNull();
      ctrl.destroy();
    });
  });

  it('T5F-4: Day 30 game_over inside Fugu Express, Home Depot, and active minigame leaves 0 dialogs/drawers/minigame overlays and Retry Free clickable', async () => {
    await withFakeDom(async (win) => {
      platformMockState.override = async () => new LocalMockAdapter({ storage: createMemoryStorage(), initialBalance: 0 });
      const storage = win.localStorage as StorageLike;
      const lastDay = createInitialState('asher', 44);
      const nearEnd = {
        ...lastDay,
        day: lastDay.daysLimit,
        clockMinutes: 23 * 60 + 50,
        dollars: 200,
        energy: 80
      };
      expect(saveToSlot(storage, 'autosave', nearEnd).ok).toBe(true);

      const canvasEl = makeMiniNode('canvas') as unknown as HTMLCanvasElement;
      const rootEl = makeMiniNode('div');
      const ctrl = createAppController(canvasEl, rootEl as unknown as HTMLElement);
      await ctrl.boot();
      const dbg = win.__FAMILY_RPG_DEBUG__ as {
        warpToZone(d: string, z: string): boolean;
        setFastForward(minutes: number): boolean;
        getSnapshot(): { screen: string; activeDialog: { id: string } | null; state: { activeMinigame: unknown } };
      };

      // A. Fugu Express Day 30 game_over
      rootEl.querySelector('[data-testid="btn-continue"]')!.dispatchEvent({ type: 'click' });
      expect(dbg.warpToZone('downtown', 'fugu_express')).toBe(true);
      rootEl.querySelector('[data-testid="touch-action"]')!.dispatchEvent({ type: 'click' });
      expect(dbg.getSnapshot().activeDialog?.id).toBe('shop_fugu_express');
      rootEl.querySelector('[data-testid="hud-btn-inventory"]')!.dispatchEvent({ type: 'click' });
      expect(rootEl.querySelector('[data-testid="inventory-drawer"]')).not.toBeNull();
      const mealBtn = rootEl
        .querySelectorAll('button')
        .find((b) => (b.getAttribute('aria-label') ?? '').startsWith('Order ') && !b.disabled);
      expect(mealBtn).toBeDefined();
      mealBtn!.dispatchEvent({ type: 'click' });
      expect(dbg.getSnapshot().screen).toBe('game_over');
      expect(dbg.getSnapshot().activeDialog).toBeNull();
      expect(rootEl.querySelector('[data-testid="inventory-drawer"]')).toBeNull();
      expect(rootEl.querySelector('[data-testid="minigame-overlay"]')).toBeNull();
      const retry1 = rootEl.querySelector('[aria-label="Retry for free"]');
      expect(retry1).not.toBeNull();
      retry1!.dispatchEvent({ type: 'click' });
      expect(dbg.getSnapshot().screen).toBe('playing');

      // B. Home Depot Day 30 game_over
      expect(saveToSlot(storage, 'autosave', nearEnd).ok).toBe(true);
      ctrl.destroy();

      const root2 = makeMiniNode('div');
      const ctrl2 = createAppController(canvasEl, root2 as unknown as HTMLElement);
      await ctrl2.boot();
      const dbg2 = win.__FAMILY_RPG_DEBUG__ as typeof dbg;
      root2.querySelector('[data-testid="btn-continue"]')!.dispatchEvent({ type: 'click' });
      expect(dbg2.warpToZone('downtown', 'home_depot')).toBe(true);
      root2.querySelector('[data-testid="touch-action"]')!.dispatchEvent({ type: 'click' });
      root2.querySelector('[aria-label="+ Nails"]')!.dispatchEvent({ type: 'click' });
      root2.querySelector('[data-testid="hud-btn-inventory"]')!.dispatchEvent({ type: 'click' });
      expect(root2.querySelector('[data-testid="inventory-drawer"]')).not.toBeNull();
      expect(dbg2.getSnapshot().activeDialog?.id).toBe('shop_home_depot');
      dbg2.setFastForward(30);
      expect(dbg2.getSnapshot().screen).toBe('game_over');
      expect(dbg2.getSnapshot().activeDialog).toBeNull();
      expect(root2.querySelector('[data-testid="inventory-drawer"]')).toBeNull();
      expect(root2.querySelector('[data-testid="minigame-overlay"]')).toBeNull();
      expect(root2.querySelector('[aria-label="Retry for free"]')).not.toBeNull();

      // C. Active minigame unmounted cleanly when game_over fires
      root2.querySelector('[aria-label="Retry for free"]')!.dispatchEvent({ type: 'click' });
      expect(dbg2.warpToZone('sports', 'sports_complex')).toBe(true);
      root2.querySelector('[data-testid="touch-action"]')!.dispatchEvent({ type: 'click' });
      expect(dbg2.getSnapshot().state.activeMinigame).not.toBeNull();
      expect(root2.querySelector('[data-testid="minigame-overlay"]')).not.toBeNull();
      // Advance to end of day 30 from inside the active minigame
      dbg2.setFastForward(30 * 24 * 60);
      expect(dbg2.getSnapshot().screen).toBe('game_over');
      expect(dbg2.getSnapshot().activeDialog).toBeNull();
      expect(root2.querySelector('[data-testid="minigame-overlay"]')).toBeNull();
      root2.querySelector('[aria-label="Retry for free"]')!.dispatchEvent({ type: 'click' });
      expect(dbg2.getSnapshot().screen).toBe('playing');
      expect(dbg2.getSnapshot().state.activeMinigame).toBeNull();
      ctrl2.destroy();
    });
  });
});
