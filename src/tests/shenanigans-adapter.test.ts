import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../engine/save';
import { getActCoinEvent, getDailyBonusCoinEvent } from '../engine/shaniCoins';
import type { CosmeticItem } from '../engine/types';
import {
  createPlatformAdapter,
  GAME_TITLE,
  LOCAL_PLATFORM_STORAGE_KEY,
  LocalMockAdapter,
  redactMessagePayload,
  sanitizeAvatarUrl,
  sanitizePlainText,
  sanitizeSubPath,
  ShenanigansAdapter,
  type MessageEventLike,
  type WindowLike
} from '../platform';

const VALID_HAT: CosmeticItem = {
  id: 'cosmetic_judge_wig',
  name: 'Powdered Judge Wig',
  category: 'hat',
  price: 50,
  description: 'Pure courtroom drama — zero gameplay effect.',
  previewToken: 'hat_judge_wig',
  gameplayEffect: null
};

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

  const parentObj = {
    postMessage(message: unknown, targetOrigin: string) {
      const msg = message as Record<string, unknown>;
      outgoing.push({ msg, targetOrigin });
      if (responder) responder(msg);
    }
  };

  const win: WindowLike = {
    location: { origin },
    parent: parentObj,
    addEventListener(_type, cb) {
      listeners.add(cb);
    },
    removeEventListener(_type, cb) {
      listeners.delete(cb);
    }
  };

  return {
    win,
    outgoing,
    dispatchFromParent(data: unknown, msgOrigin = origin, sourceOverride?: unknown) {
      const event: MessageEventLike = {
        origin: msgOrigin,
        source: sourceOverride === undefined ? parentObj : sourceOverride,
        data
      };
      for (const cb of listeners) cb(event);
    },
    setResponder(fn) {
      responder = fn;
    }
  };
}

describe('ShenanigansAdapter same-origin postMessage SDK', () => {
  it('completes handshake, strips emails/unsafe avatars, and rejects spoofed origin/source', async () => {
    const host = createMockHost();
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({
          type: 'SESSION_INFO',
          sessionToken: 'tok_1',
          balance: 120,
          user: {
            id: 'u42',
            username: ['player', 'example.com'].join('@'),
            displayName: '<b>CoolKid</b>',
            avatarUrl: 'javascript:alert(1)'
          }
        });
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 200 });
    const identity = await adapter.init();
    expect(identity.isShenanigans).toBe(true);
    expect(identity.displayName).toBe('CoolKid');
    expect(identity.username).not.toContain('@example.com');
    expect(identity.avatarUrl).toBeUndefined();
    expect(host.outgoing.every((o) => o.targetOrigin === 'https://shenanigans.example')).toBe(true);

    // Spoofed origin & spoofed source MUST be ignored
    const updates: number[] = [];
    adapter.onBalanceChange((b) => updates.push(b));
    host.dispatchFromParent({ type: 'coinsUpdated', balance: 9999 }, 'https://evil.example');
    host.dispatchFromParent({ type: 'coinsUpdated', balance: 8888 }, 'https://shenanigans.example', {});
    expect(updates).toEqual([]);

    // Valid parent message updates balance
    host.dispatchFromParent({ type: 'coinsUpdated', balance: 150 });
    expect(updates).toEqual([150]);

    // Logs must redact secrets & emails
    const logs = adapter.getRecentPostMessages();
    expect(JSON.stringify(logs)).not.toContain('tok_1');
    expect(JSON.stringify(logs)).not.toContain(['player', 'example.com'].join('@'));
    adapter.destroy();
  });

  it('auto-falls back to LocalMockAdapter when iframe handshake times out', async () => {
    const host = createMockHost();
    const adapter = await createPlatformAdapter({
      win: host.win,
      storage: createMemoryStorage(),
      handshakeTimeoutMs: 50
    });
    expect(adapter.mode).toBe('local');
    adapter.destroy();
  });

  it('rotates session tokens sequentially under concurrent earnCoins + submitScore bursts', async () => {
    const host = createMockHost();
    let balance = 0;
    const seenTokens: Array<unknown> = [];

    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't1', balance });
      } else if (msg.type === 'earnCoins') {
        seenTokens.push(msg.session_token);
        balance += Number(msg.amount);
        setTimeout(() => {
          host.dispatchFromParent({
            type: 'earnCoinsResult',
            eventId: msg.eventId,
            success: true,
            balance,
            next_session_token: seenTokens.length === 1 ? 't2' : 't3'
          });
        }, 10);
      } else if (msg.type === 'SUBMIT_SCORE') {
        seenTokens.push(msg.session_token);
        setTimeout(() => {
          host.dispatchFromParent({
            type: 'scoreSubmitted',
            success: true,
            newSessionToken: 't4'
          });
        }, 5);
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 500 });
    await adapter.init();

    const p1 = adapter.earnCoins(getActCoinEvent(1));
    const p2 = adapter.earnCoins(getActCoinEvent(2));
    const p3 = adapter.submitScore(1250, { character: 'asher', act: 2, daysUsed: 5, ngPlus: 0 });
    const [r1, r2] = await Promise.all([p1, p2, p3]);

    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
    expect(seenTokens).toEqual(['t1', 't2', 't3']);

    // Duplicate eventId is a no-op (no extra postMessage)
    const countBefore = host.outgoing.length;
    const dup = await adapter.earnCoins(getActCoinEvent(1));
    expect(dup.success).toBe(true);
    expect(host.outgoing.length).toBe(countBefore);
    adapter.destroy();
  });

  it('rejects non-cosmetic spendCoins with zero postMessage and enforces idempotency on valid cosmetics', async () => {
    const host = createMockHost();
    let balance = 100;
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 'tok', balance });
      } else if (msg.type === 'spendCoins') {
        balance -= Number(msg.amount);
        host.dispatchFromParent({
          type: 'spendCoinsResult',
          success: true,
          total_coins: balance,
          item_id: msg.item_id,
          idempotencyKey: msg.idempotencyKey
        });
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 200 });
    await adapter.init();
    const sentBefore = host.outgoing.length;

    const sneaky = { ...VALID_HAT, statBonus: 10 } as unknown as CosmeticItem;
    const bad = await adapter.spendCoins(sneaky, 'key_bad');
    expect(bad.success).toBe(false);
    expect(host.outgoing.length).toBe(sentBefore);

    const good1 = await adapter.spendCoins(VALID_HAT, 'key_hat_1');
    expect(good1.success).toBe(true);
    expect(good1.balance).toBe(50);

    // Replay same idempotencyKey -> cached result, zero second charge
    const sentAfterFirst = host.outgoing.length;
    const good2 = await adapter.spendCoins(VALID_HAT, 'key_hat_1');
    expect(good2.success).toBe(true);
    expect(good2.balance).toBe(50);
    expect(host.outgoing.length).toBe(sentAfterFirst);
    adapter.destroy();
  });

  it('never emits playerDied, blocks runtime attempt, and ignores arcadePowerup', async () => {
    const host = createMockHost();
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 'tok', balance: 50 });
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 200 });
    await adapter.init();

    // Ensure outgoing never contains playerDied
    const forbiddenRevive = ['player', 'Died'].join('');
    expect(host.outgoing.some((o) => o.msg.type === forbiddenRevive)).toBe(false);
    expect(() =>
      (adapter as unknown as { postToParent: (m: { type: string }) => void }).postToParent({ type: forbiddenRevive })
    ).toThrow(/forbidden/i);

    // arcadePowerup must be dropped with zero side effects
    const balanceEvents: number[] = [];
    adapter.onBalanceChange((b) => balanceEvents.push(b));
    host.dispatchFromParent({ type: 'arcadePowerup', bonus: 'double_coins', amount: 500 });
    expect(balanceEvents).toEqual([]);
    expect(adapter.getRecentPostMessages().some((l) => l.direction === 'dropped' && l.type === 'arcadePowerup')).toBe(true);
    adapter.destroy();
  });

  it('supports toggleAudio, SET_SUBPATH traversal blocking, SEND_NOTIFICATION, shell overlays, getCoins & daily bonus message', async () => {
    const host = createMockHost();
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 'tok', balance: 42 });
      } else if (msg.type === 'getCoins') {
        host.dispatchFromParent({ type: 'coinsUpdated', balance: 77 });
      } else if (msg.type === 'SHENANIGANS_SEND_NOTIFICATION') {
        host.dispatchFromParent({ type: 'SHENANIGANS_NOTIFICATION_RESULT', success: true });
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 200 });
    await adapter.init();

    const audioStates: boolean[] = [];
    const unsub = adapter.onAudioToggle((muted) => audioStates.push(muted));
    host.dispatchFromParent({ type: 'toggleAudio', muted: true });
    expect(audioStates).toEqual([true]);
    unsub();

    adapter.setSubPath('../etc/passwd');
    expect(host.outgoing.some((o) => o.msg.type === 'SHENANIGANS_SET_SUBPATH')).toBe(false);
    adapter.setSubPath('treehouse/act-1');
    expect(host.outgoing.some((o) => o.msg.type === 'SHENANIGANS_SET_SUBPATH' && o.msg.sub_path === 'treehouse/act-1')).toBe(true);

    adapter.setShellOverlayState('menu');
    adapter.setShellOverlayState('playing');
    expect(host.outgoing.some((o) => o.msg.type === 'menuOpen')).toBe(true);
    expect(host.outgoing.some((o) => o.msg.type === 'gamePlaying')).toBe(true);

    expect(await adapter.getBalance()).toBe(77);
    expect(await adapter.notify({ title: 'New High Score!', body: 'Treehouse complete!', subPath: 'wrapped' })).toBe(true);

    const daily = await adapter.claimDailyBonus('2026-12-29');
    expect(daily.success).toBe(false);
    expect(daily.error).toContain('Shenanigans');
    adapter.destroy();
  });
});

describe('LocalMockAdapter standalone wallet & leaderboard', () => {
  it('persists balance, daily bonus, cosmetics purchases, idempotency & top-20 leaderboard', async () => {
    const storage = createMemoryStorage();
    const fixedNow = () => new Date('2026-12-29T12:00:00Z');
    const a1 = new LocalMockAdapter({ storage, now: fixedNow });
    await a1.init();

    expect(await a1.getBalance()).toBe(0);
    const daily = await a1.claimDailyBonus('2026-12-29');
    expect(daily.success).toBe(true);
    expect(daily.balance).toBe(25);
    expect((await a1.claimDailyBonus('2026-12-29')).success).toBe(false);

    const earn = await a1.earnCoins(getActCoinEvent(1));
    expect(earn.balance).toBe(65);

    // Rejects non-cosmetic
    const cheat = { ...VALID_HAT, gameplayEffect: 'speed' } as unknown as CosmeticItem;
    expect((await a1.spendCoins(cheat, 'bad')).success).toBe(false);
    expect(await a1.getBalance()).toBe(65);

    // Valid cosmetic purchase + idempotency
    const buy = await a1.spendCoins(VALID_HAT, 'buy_1');
    expect(buy.success).toBe(true);
    expect(buy.balance).toBe(15);
    expect((await a1.spendCoins(VALID_HAT, 'buy_1')).balance).toBe(15);

    // Duplicate coin event across reload rejected
    const a2 = new LocalMockAdapter({ storage, now: fixedNow });
    await a2.init();
    expect(await a2.getBalance()).toBe(15);
    expect(await a2.getOwnedCosmetics()).toEqual([VALID_HAT.id]);
    expect((await a2.earnCoins(getDailyBonusCoinEvent('2026-12-29'))).success).toBe(false);

    for (let i = 0; i < 25; i += 1) {
      await a2.submitScore(i * 100, { character: 'asher', act: 3, daysUsed: 10, ngPlus: 0 });
    }
    const board = a2.getLeaderboard();
    expect(board.length).toBe(20);
    expect(board[0]?.score).toBe(2400);
  });

  it('recovers gracefully from corrupt storage JSON', async () => {
    const storage = createMemoryStorage();
    storage.setItem(LOCAL_PLATFORM_STORAGE_KEY, '{corrupt json!!!');
    const adapter = new LocalMockAdapter({ storage });
    await adapter.init();
    expect(await adapter.getBalance()).toBe(0);
  });

  it('hardens spendCoins against Proxy TOCTOU, conflicting idempotency keys, and corrupt loadWallet data', async () => {
    const storage = createMemoryStorage();
    const a = new LocalMockAdapter({ storage, initialBalance: 200 });
    await a.init();

    // Proxy TOCTOU: 0 `get` trap reads
    let getCalls = 0;
    const proxyHat = new Proxy(VALID_HAT, {
      get(t, p, r) {
        getCalls += 1;
        return Reflect.get(t, p, r);
      }
    });
    expect((await a.spendCoins(proxyHat, 'k_proxy')).success).toBe(true);
    expect(getCalls).toBe(0);

    // Same key + DIFFERENT item must fail without double charge
    const otherHat: CosmeticItem = { ...VALID_HAT, id: 'cosmetic_other_hat', price: 25 };
    const conflict = await a.spendCoins(otherHat, 'k_proxy');
    expect(conflict.success).toBe(false);
    expect(await a.getBalance()).toBe(150);

    // Corrupt loadWallet sanitization
    storage.setItem(
      LOCAL_PLATFORM_STORAGE_KEY,
      JSON.stringify({
        balance: 50,
        ledger: {
          processedEventIds: [],
          dailyBonusDates: ['2026-12-29', 'not-a-date'],
          dailyBountyCounts: { '2026-12-29': 500, bad: 10 },
          dailyBountyCoins: ['not-an-object'],
          lastSeenUtcDate: '9999-99-99',
          totalEarned: 10
        },
        processedSpendKeys: {
          ok_key: 'cosmetic_judge_wig',
          bad_item: 'revive_token',
          'bad key!': 'cosmetic_judge_wig'
        },
        ownedCosmetics: ['cosmetic_judge_wig', 'cheat_item'],
        leaderboard: [
          {
            username: '<b>A</b>',
            score: 100,
            character: 'asher',
            act: 1,
            daysUsed: 1,
            ngPlus: 0,
            submittedAtUtc: 'not-iso'
          }
        ]
      })
    );
    const reloaded = new LocalMockAdapter({ storage });
    await reloaded.init();
    expect(reloaded.getLeaderboard()[0]?.submittedAtUtc).toBe('');
    expect(await reloaded.getOwnedCosmetics()).toEqual(['cosmetic_judge_wig']);
    // Valid persisted key replay works; different item conflict rejected
    expect((await reloaded.spendCoins(VALID_HAT, 'ok_key')).success).toBe(true);
    expect((await reloaded.spendCoins(otherHat, 'ok_key')).success).toBe(false);
  });
});

describe('Explorer 2C ShenanigansAdapter & helper regressions', () => {
  it('verifies host contract fields, SESSION_INFO resolving earn/score + user.coins, earnCoinsResult error/stale, spend correlation & concurrency', async () => {
    const host = createMockHost();
    let balance = 200;
    const otherHat: CosmeticItem = { ...VALID_HAT, id: 'cosmetic_other_hat', price: 20 };

    let earnCalls = 0;
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({
          type: 'SESSION_INFO',
          sessionToken: 't1',
          user: { id: 'u1', username: 'kid', displayName: 'Kid', coins: balance },
          ownedCosmetics: ['cosmetic_owned', 'revive_cheat']
        });
      } else if (msg.type === 'earnCoins') {
        earnCalls += 1;
        if (earnCalls === 1) {
          // SESSION_INFO rotates token & updates balance, earnCoinsResult confirms completion
          balance = 240;
          host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't2', user: { coins: balance } });
          host.dispatchFromParent({ type: 'earnCoinsResult', eventId: msg.eventId, success: true, balance });
        } else {
          // Fail closed when error present even if success omitted
          host.dispatchFromParent({ type: 'earnCoinsResult', error: 'Rate limited', eventId: msg.eventId });
        }
      } else if (msg.type === 'SUBMIT_SCORE') {
        expect(msg.gameTitle).toBe(GAME_TITLE);
        expect(msg.game_key).toBe('family-stick-rpg');
        expect(msg.broadcastDirect).toBe(false);
        host.dispatchFromParent({ type: 'scoreSubmitted', success: true, sessionToken: 't3' });
      } else if (msg.type === 'spendCoins') {
        expect(msg.item_id).toBeDefined();
        expect(msg.item_name).toBeDefined();
        expect(msg.game_key).toBe('family-stick-rpg');
        if (msg.item_id === 'cosmetic_judge_wig') {
          setTimeout(() => {
            balance = 190;
            host.dispatchFromParent({
              type: 'spendCoinsResult',
              success: true,
              total_coins: balance,
              item_id: 'cosmetic_judge_wig',
              idempotencyKey: msg.idempotencyKey
            });
          }, 15);
        } else if (msg.item_id === 'cosmetic_other_hat') {
          // Invalid item_id reply must fail without mutating ownedCosmetics
          host.dispatchFromParent({
            type: 'spendCoinsResult',
            success: true,
            total_coins: 0,
            item_id: 'revive_token',
            idempotencyKey: msg.idempotencyKey
          });
        }
      } else if (msg.type === 'getCoins') {
        setTimeout(() => {
          host.dispatchFromParent({ type: 'coinsUpdated', balance });
        }, 10);
      } else if (msg.type === 'SHENANIGANS_SEND_NOTIFICATION') {
        expect(msg.sub_path).toBe('treehouse/act-1');
        host.dispatchFromParent({ type: 'SHENANIGANS_NOTIFICATION_RESULT', success: true });
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 200 });
    await adapter.init();
    expect(await adapter.getOwnedCosmetics()).toEqual(['cosmetic_owned']);

    // Unsolicited/stale earnCoinsResult must NOT mutate balance/token
    host.dispatchFromParent({ type: 'earnCoinsResult', success: true, balance: 9999, sessionToken: 'evil' });
    expect(await adapter.getBalance()).toBe(200);

    // Earn via earnCoinsResult + error-without-success fail-closed
    expect((await adapter.earnCoins(getActCoinEvent(1))).success).toBe(true);
    expect((await adapter.earnCoins(getActCoinEvent(2))).success).toBe(false);

    // Submit score via scoreSubmitted
    await adapter.submitScore(500, { character: 'asher', act: 2, daysUsed: 5, ngPlus: 0 });

    // Proxy TOCTOU 0 `get` traps
    let getCalls = 0;
    const proxyHat = new Proxy(VALID_HAT, {
      get(t, p, r) {
        getCalls += 1;
        return Reflect.get(t, p, r);
      }
    });

    // Concurrent same-key spend -> single postMessage!
    const beforeSpend = host.outgoing.filter((o) => o.msg.type === 'spendCoins').length;
    const [sp1, sp2] = await Promise.all([
      adapter.spendCoins(proxyHat, 'same_key'),
      adapter.spendCoins(VALID_HAT, 'same_key')
    ]);
    expect(getCalls).toBe(0);
    expect(sp1.success).toBe(true);
    expect(sp2.success).toBe(true);
    expect(host.outgoing.filter((o) => o.msg.type === 'spendCoins').length).toBe(beforeSpend + 1);

    // Same key + different item fails
    expect((await adapter.spendCoins(otherHat, 'same_key')).success).toBe(false);

    // Invalid item_id in spendCoinsResult rejected
    const badReply = await adapter.spendCoins(otherHat, 'other_key');
    expect(badReply.success).toBe(false);
    expect(await adapter.getOwnedCosmetics()).not.toContain('revive_token');

    // Concurrent diff-key spend for the same not-yet-owned cosmetic sends only 1 postMessage
    const thirdHat: CosmeticItem = {
      ...VALID_HAT,
      id: 'cosmetic_third_hat',
      name: '<b>Shiny</b> Hat',
      price: 15
    };
    host.setResponder((msg) => {
      if (msg.type === 'spendCoins') {
        expect(msg.item_name).toBe('Shiny Hat');
        setTimeout(() => {
          balance = 175;
          host.dispatchFromParent({
            type: 'spendCoinsResult',
            success: true,
            total_coins: balance,
            item_id: msg.item_id,
            idempotencyKey: msg.idempotencyKey
          });
        }, 10);
      } else if (msg.type === 'getCoins') {
        setTimeout(() => {
          host.dispatchFromParent({ type: 'coinsUpdated', balance });
        }, 10);
      }
    });
    const beforeDiff = host.outgoing.filter((o) => o.msg.type === 'spendCoins').length;
    const [d1, d2] = await Promise.all([
      adapter.spendCoins(thirdHat, 'diff_key_1'),
      adapter.spendCoins(thirdHat, 'diff_key_2')
    ]);
    expect(d1.success).toBe(true);
    expect(d2.success).toBe(true);
    expect(host.outgoing.filter((o) => o.msg.type === 'spendCoins').length).toBe(beforeDiff + 1);

    // Notification uses sub_path & queues
    host.setResponder((msg) => {
      if (msg.type === 'SHENANIGANS_SEND_NOTIFICATION') {
        expect(msg.sub_path).toBe('treehouse/act-1');
        host.dispatchFromParent({ type: 'SHENANIGANS_NOTIFICATION_RESULT', success: true });
      } else if (msg.type === 'getCoins') {
        setTimeout(() => {
          host.dispatchFromParent({ type: 'coinsUpdated', balance });
        }, 10);
      }
    });
    const [n1, n2] = await Promise.all([
      adapter.notify({ title: 'T1', body: 'B1', subPath: 'treehouse/act-1' }),
      adapter.notify({ title: 'T2', body: 'B2', subPath: 'treehouse/act-1' })
    ]);
    expect(n1).toBe(true);
    expect(n2).toBe(true);

    // Unmatched spendCoinsResult (no key, no matching item_id) must be dropped without size===1 catch-all
    host.dispatchFromParent({ type: 'spendCoinsResult', success: true, total_coins: 12345 });
    expect(await adapter.getBalance()).toBe(175);

    // Coalesced getBalance sends only 1 request
    const beforeCoins = host.outgoing.filter((o) => o.msg.type === 'getCoins').length;
    const [b1, b2] = await Promise.all([adapter.getBalance(), adapter.getBalance()]);
    expect(b1).toBe(b2);
    expect(host.outgoing.filter((o) => o.msg.type === 'getCoins').length).toBe(beforeCoins + 1);

    adapter.destroy();
  });

  it('rejects opaque null origin, survives throwing type.toString, cleans up init() throws, fast-fails destroy(), and falls back on SecurityError', async () => {
    // Opaque 'null' origin rejected
    const opaqueHost = createMockHost('null');
    const opaqueAdapter = new ShenanigansAdapter({ win: opaqueHost.win, handshakeTimeoutMs: 50 });
    await expect(opaqueAdapter.init()).rejects.toThrow(/opaque/i);
    opaqueAdapter.destroy();

    // Throwing type.toString does not crash listener
    const host = createMockHost();
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't', balance: 10 });
      }
    });
    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 100, requestTimeoutMs: 5000 });
    await adapter.init();
    const evilEvent = Object.defineProperty({}, 'type', {
      get() {
        throw new Error('boom');
      }
    });
    expect(() => host.dispatchFromParent(evilEvent, 'https://evil.example')).not.toThrow();

    // Destroy settles queued earnCoins immediately
    const pendingEarn = adapter.earnCoins(getActCoinEvent(1));
    adapter.destroy();
    expect((await pendingEarn).success).toBe(false);

    // init() throw cleans up timer
    const throwingWin: WindowLike = {
      location: { origin: 'https://ok.example' },
      parent: {
        postMessage() {
          throw new Error('postMessage failed');
        }
      },
      addEventListener() {},
      removeEventListener() {}
    };
    const fallback = await createPlatformAdapter({ win: throwingWin, storage: createMemoryStorage() });
    expect(fallback.mode).toBe('local');
    fallback.destroy();

    // SecurityError on win.parent falls back to LocalMockAdapter
    const secWin = {
      location: { origin: 'https://ok.example' },
      get parent() {
        throw new Error('SecurityError');
      },
      addEventListener() {},
      removeEventListener() {}
    } as unknown as WindowLike;
    const secFallback = await createPlatformAdapter({ win: secWin, storage: createMemoryStorage() });
    expect(secFallback.mode).toBe('local');
    secFallback.destroy();
  });

  it('sanitizes redactMessagePayload, sanitizePlainText, sanitizeSubPath, and sanitizeAvatarUrl', () => {
    const evilObj = Object.create(null) as Record<string, unknown>;
    evilObj['__proto__'] = { bad: true };
    evilObj['x-api-key'] = 'secret';
    evilObj[['user', 'example.com'].join('@')] = 'Bearer abc.def.ghi';
    evilObj['note'] = 'token shenanigans_ak_12345';
    Object.defineProperty(evilObj, 'password', {
      enumerable: true,
      get() {
        throw new Error('must not call getter');
      }
    });
    const redacted = redactMessagePayload(evilObj) as Record<string, unknown>;
    expect(Object.getPrototypeOf(redacted)).toBeNull();
    expect(redacted['x-api-key']).toBe('[redacted]');
    expect(redacted['password']).toBe('[redacted]');
    expect(redacted['[redacted-email]']).toBe('Bearer [redacted]');
    expect(redacted['note']).toBe('token [redacted-key]');

    expect(sanitizePlainText('hi <script>alert(1)')).toBe('hi alert(1)');
    expect(sanitizePlainText('hi <img src=x onerror=alert(1)')).toBe('hi');
    expect(sanitizePlainText('ok\u202Etxt')).toBe('oktxt');
    expect(sanitizeSubPath('a//b')).toBe('');

    expect(sanitizeAvatarUrl('https://')).toBeUndefined();
    expect(sanitizeAvatarUrl('https://' + ['user:pass', 'example.com/a.png'].join('@'))).toBeUndefined();
    expect(sanitizeAvatarUrl('https://@example.com/a.png')).toBeUndefined();
    expect(sanitizeAvatarUrl('https://:@example.com/a.png')).toBeUndefined();
    expect(sanitizeAvatarUrl('https://example.com/a b.png')).toBeUndefined();
    expect(sanitizeAvatarUrl('https://example.com/a"b.png')).toBeUndefined();
    expect(sanitizeAvatarUrl('https://example.com/avatar.png')).toBe('https://example.com/avatar.png');
    expect(sanitizeAvatarUrl('/img/avatar.png')).toBe('/img/avatar.png');
    expect(sanitizeAvatarUrl('//evil.com/x.png')).toBeUndefined();
    expect(sanitizePlainText('a\u200Eb\u200Fc\u061Cd')).toBe('abcd');
  });

  it('hardens LocalMockAdapter.earnCoins against Proxy TOCTOU, prunes loaded ledger, guards non-numeric meta & null-proto date', async () => {
    const storage = createMemoryStorage();
    const oldDaily = Array.from({ length: 2200 }, (_, i) => `daily_bounty_2025-01-01_${i}`);
    storage.setItem(
      LOCAL_PLATFORM_STORAGE_KEY,
      JSON.stringify({
        balance: 0,
        ledger: {
          processedEventIds: [...oldDaily, 'act_complete_1', 'act_complete_1'],
          dailyBonusDates: ['2026-12-29'],
          dailyBountyCounts: {},
          dailyBountyCoins: {},
          lastSeenUtcDate: 'bad-date',
          totalEarned: 40
        },
        processedSpendKeys: {},
        ownedCosmetics: [],
        leaderboard: [
          { username: 'Bad', score: 50, character: 'asher', act: 'oops', daysUsed: Number.NaN, ngPlus: 'x', submittedAtUtc: '' }
        ]
      })
    );
    const local = new LocalMockAdapter({ storage, now: () => new Date('2026-12-29T12:00:00Z') });
    await local.init();
    expect(local.getLeaderboard()[0]?.act).toBe(1);
    expect(local.getLeaderboard()[0]?.daysUsed).toBe(1);
    expect(local.getLeaderboard()[0]?.ngPlus).toBe(0);
    // Duplicate permanent ID already prevented
    expect((await local.earnCoins(getActCoinEvent(1))).success).toBe(false);

    // Proxy TOCTOU: 0 `get` trap reads on earnCoins
    let getCalls = 0;
    const proxyEv = new Proxy(getActCoinEvent(2), {
      get(t, p, r) {
        getCalls += 1;
        return Reflect.get(t, p, r);
      }
    });
    const res = await local.earnCoins(proxyEv);
    expect(res.success).toBe(true);
    expect(res.balance).toBe(55);
    expect(getCalls).toBe(0);

    await local.submitScore(999, {
      character: 'elliot',
      act: 'bad' as unknown as number,
      daysUsed: Number.POSITIVE_INFINITY,
      ngPlus: 'nope' as unknown as number
    });
    expect(local.getLeaderboard()[0]?.act).toBe(1);
    expect(local.getLeaderboard()[0]?.daysUsed).toBe(1);
    expect(local.getLeaderboard()[0]?.ngPlus).toBe(0);

    const nullProtoDate = Object.create(null) as unknown as string;
    const badDaily = await local.claimDailyBonus(nullProtoDate);
    expect(badDaily.success).toBe(false);
    local.destroy();
  });

  it('handles cyclic arrays/DAGs in redactMessagePayload, file:// origin, throwing event.data, wrong idempotencyKey, conflicts, contradictory success+error, concurrent init, seq/eventId earn correlation, identity-only SESSION_INFO, non-string setSubPath, and deep-cloned logs', async () => {
    // Cyclic array & object & DAG node budget
    const cycArr: unknown[] = [];
    cycArr.push(cycArr);
    expect(redactMessagePayload(cycArr)).toEqual(['[circular]']);

    const cycObj: Record<string, unknown> = { name: 'ok' };
    cycObj.self = cycObj;
    expect((redactMessagePayload(cycObj) as Record<string, unknown>).self).toBe('[circular]');

    const leaf = Array.from({ length: 20 }, (_, i) => i);
    const l2 = Array.from({ length: 20 }, () => leaf);
    const l3 = Array.from({ length: 20 }, () => l2);
    const dagOut = JSON.stringify(redactMessagePayload(l3));
    expect(dagOut).toContain('[truncated]');

    // file:// opaque origin rejected
    const fileHost = createMockHost('file://');
    const fileAdapter = new ShenanigansAdapter({ win: fileHost.win, handshakeTimeoutMs: 50 });
    await expect(fileAdapter.init()).rejects.toThrow(/opaque/i);
    fileAdapter.destroy();

    // Concurrent init() sends only 1 REQUEST_SESSION
    const host = createMockHost();
    let reqCount = 0;
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        reqCount += 1;
        setTimeout(() => {
          host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: 't1', balance: 100 });
        }, 15);
      }
    });
    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 300, requestTimeoutMs: 250 });
    const [id1, id2] = await Promise.all([adapter.init(), adapter.init()]);
    expect(reqCount).toBe(1);
    expect(id1).toEqual(id2);

    // Throwing event.data getter safe on both bad origin and valid origin
    const throwingEvent = {
      origin: 'https://evil.example',
      source: {},
      get data() {
        throw new Error('data boom');
      }
    };
    const evilWin = createMockHost();
    const listeners: Array<(e: MessageEventLike) => void> = [];
    const wrappedWin: WindowLike = {
      ...evilWin.win,
      addEventListener(_t, cb) {
        listeners.push(cb);
      }
    };
    const throwingAdapter = new ShenanigansAdapter({ win: wrappedWin, handshakeTimeoutMs: 100 });
    expect(() => listeners.forEach((cb) => cb(throwingEvent))).not.toThrow();
    expect(() =>
      listeners.forEach((cb) =>
        cb({
          origin: 'https://shenanigans.example',
          source: wrappedWin.parent,
          get data() {
            throw new Error('valid-origin data boom');
          }
        })
      )
    ).not.toThrow();
    throwingAdapter.destroy();

    // Explicit wrong idempotencyKey MUST NOT fall through to item_id matching; item_id vs itemId conflict fails closed; contradictory {success:true,error} fails closed
    host.setResponder((msg) => {
      if (msg.type === 'spendCoins') {
        if (msg.idempotencyKey === 'k_wrong_key') {
          host.dispatchFromParent({
            type: 'spendCoinsResult',
            success: true,
            total_coins: 10,
            item_id: msg.item_id,
            idempotencyKey: 'totally_different_key'
          });
        } else if (msg.idempotencyKey === 'k_conflict') {
          host.dispatchFromParent({
            type: 'spendCoinsResult',
            success: true,
            total_coins: 10,
            item_id: msg.item_id,
            itemId: 'cosmetic_other_hat',
            idempotencyKey: msg.idempotencyKey
          });
        } else if (msg.idempotencyKey === 'k_contradict') {
          host.dispatchFromParent({
            type: 'spendCoinsResult',
            success: true,
            error: 'Insufficient coins',
            item_id: msg.item_id,
            idempotencyKey: msg.idempotencyKey
          });
        } else if (msg.idempotencyKey === 'k_num_err') {
          host.dispatchFromParent({
            type: 'spendCoinsResult',
            success: true,
            error: 123,
            item_id: msg.item_id,
            idempotencyKey: msg.idempotencyKey
          });
        }
      } else if (msg.type === 'SHENANIGANS_SEND_NOTIFICATION') {
        host.dispatchFromParent({ type: 'SHENANIGANS_NOTIFICATION_RESULT', success: true, ok: true, error: 'Blocked' });
      }
    });
    expect((await adapter.spendCoins(VALID_HAT, 'k_wrong_key')).success).toBe(false);
    expect((await adapter.spendCoins(VALID_HAT, 'k_conflict')).success).toBe(false);
    expect((await adapter.spendCoins(VALID_HAT, 'k_contradict')).success).toBe(false);
    expect((await adapter.spendCoins(VALID_HAT, 'k_num_err')).success).toBe(false);
    expect(await adapter.getOwnedCosmetics()).toEqual([]);
    expect(await adapter.notify({ title: 'Hi', body: 'There' })).toBe(false);

    // Uncorrelated earnCoinsResult (missing eventId & seq), conflicting eventId w/ seq, and identity-only SESSION_INFO do NOT resolve pending earnCoins; matching seq & contradictory error tested
    let seqSeen = 0;
    host.setResponder((msg) => {
      if (msg.type === 'earnCoins') {
        seqSeen = Number(msg.seq);
        if (msg.eventId === 'act_complete_1') {
          // Send identity-only SESSION_INFO, missing-id reply, conflicting eventId reply -> all dropped; then contradictory error reply
          host.dispatchFromParent({ type: 'SESSION_INFO', user: { displayName: 'NewName' } });
          host.dispatchFromParent({ type: 'earnCoinsResult', success: true, balance: 999 });
          host.dispatchFromParent({ type: 'earnCoinsResult', seq: seqSeen, eventId: 'wrong_ev', success: true, balance: 888 });
          setTimeout(() => {
            host.dispatchFromParent({ type: 'earnCoinsResult', seq: seqSeen, success: true, error: 'Denied' });
          }, 10);
        } else if (msg.eventId === 'act_complete_2') {
          host.dispatchFromParent({ type: 'earnCoinsResult', seq: seqSeen, success: true, balance: 155 });
        }
      } else if (msg.type === 'getCoins') {
        host.dispatchFromParent({ type: 'coinsUpdated', balance: 100 });
      }
    });
    const earnFail = await adapter.earnCoins(getActCoinEvent(1));
    expect(earnFail.success).toBe(false);
    expect(await adapter.getBalance()).not.toBe(999);
    const earnOk = await adapter.earnCoins(getActCoinEvent(2));
    expect(earnOk.success).toBe(true);
    expect(earnOk.balance).toBe(155);

    // submitScore finite int guards, non-string setSubPath, deep-cloned getRecentPostMessages
    host.setResponder((msg) => {
      if (msg.type === 'SUBMIT_SCORE') {
        const meta = msg.meta as Record<string, unknown>;
        expect(meta.act).toBe(1);
        expect(meta.daysUsed).toBe(1);
        expect(meta.ngPlus).toBe(0);
        host.dispatchFromParent({ type: 'scoreSubmitted', success: true });
      }
    });
    await adapter.submitScore(100, {
      character: 'asher',
      act: 'x' as unknown as number,
      daysUsed: Number.NaN,
      ngPlus: 'y' as unknown as number
    });
    expect(() => adapter.setSubPath(123 as unknown as string)).not.toThrow();

    const logs1 = adapter.getRecentPostMessages();
    const firstPayload = logs1[0]?.payload as Record<string, unknown>;
    if (firstPayload && typeof firstPayload === 'object') {
      firstPayload.tampered = true;
    }
    const logs2 = adapter.getRecentPostMessages();
    expect((logs2[0]?.payload as Record<string, unknown>)?.tampered).toBeUndefined();
    adapter.destroy();
  });
});

describe('M1 Iteration 4 platform & adapter regression suite', () => {
  it('blocks consecutive malicious bidi/control avatar URLs (no /g lastIndex bypass) and bounds redactMessagePayload', () => {
    const badUrls = [
      'https://example.com/\u200Favatar.png',
      'https://example.com/\u202Eavatar.png',
      'https://example.com/\x00avatar.png',
      'https://example.com/\u200Fsecond.png',
      'https://example.com/\u202Ethird.png',
      'https://example.com/\x00fourth.png'
    ];
    for (const url of badUrls) {
      expect(sanitizeAvatarUrl(url), `Should reject ${JSON.stringify(url)}`).toBeUndefined();
    }

    // Wide flat object hits MAX_REDACT_NODES and breaks early
    const wide: Record<string, string> = {};
    for (let i = 0; i < 650; i += 1) {
      wide[`k_${i}`] = `v_${i}`;
    }
    const redactedWide = redactMessagePayload(wide, -5) as Record<string, unknown>;
    expect(Object.keys(redactedWide).length).toBeLessThanOrEqual(505);
    const nanDepth = redactMessagePayload({ ok: 'yes' }, Number.NaN) as Record<string, unknown>;
    expect(nanDepth.ok).toBe('yes');
  });

  it('hardens LocalMockAdapter.loadWallet() max UTC date from processedEventIds, tail retention, and null meta submitScore', async () => {
    const storage = createMemoryStorage();
    const stale3000 = Array.from({ length: 3000 }, (_, i) => `daily_bounty_2025-01-01_s_${i}`);
    const fresh100 = Array.from({ length: 100 }, (_, i) => `daily_bounty_2026-12-29_f_${i}`);
    storage.setItem(
      LOCAL_PLATFORM_STORAGE_KEY,
      JSON.stringify({
        balance: 50,
        ledger: {
          processedEventIds: [...stale3000, ...fresh100],
          dailyBonusDates: [],
          dailyBountyCounts: {},
          dailyBountyCoins: {},
          lastSeenUtcDate: '9999-99-99',
          totalEarned: 0
        },
        processedSpendKeys: {},
        ownedCosmetics: [],
        leaderboard: []
      })
    );
    const local1 = new LocalMockAdapter({ storage, now: () => new Date('2026-12-28T12:00:00Z') });
    await local1.init();
    // Rollback to 2026-12-28 MUST be blocked because processedEventIds contained 2026-12-29
    expect((await local1.claimDailyBonus('2026-12-28')).success).toBe(false);
    // Fresh ID from 2026-12-29 MUST be retained
    expect((await local1.earnCoins({ eventId: 'daily_bounty_2026-12-29_f_99', amount: 10, reason: 'Dup', category: 'daily' })).success).toBe(false);
    await expect(local1.submitScore(500, null as unknown as { character: string; act: number; daysUsed: number; ngPlus: number })).resolves.toBeUndefined();
    expect(local1.getLeaderboard()[0]?.score).toBe(500);
    local1.destroy();

    // 2600 perm + 100 fresh retains newest tail
    const perm2600 = Array.from({ length: 2600 }, (_, i) => `quest_main_p_${i}`);
    storage.setItem(
      LOCAL_PLATFORM_STORAGE_KEY,
      JSON.stringify({
        balance: 0,
        ledger: {
          processedEventIds: [...perm2600, ...fresh100],
          dailyBonusDates: [],
          dailyBountyCounts: {},
          dailyBountyCoins: {},
          lastSeenUtcDate: '2026-01-01',
          totalEarned: 0
        },
        processedSpendKeys: {},
        ownedCosmetics: [],
        leaderboard: []
      })
    );
    const local2 = new LocalMockAdapter({ storage });
    await local2.init();
    expect((await local2.claimDailyBonus('2026-12-28')).success).toBe(false);
    const persisted = JSON.parse(storage.getItem(LOCAL_PLATFORM_STORAGE_KEY) || '{}');
    // Save by checking persisted wallet preserves ALL 2600 permanent IDs + fresh daily IDs
    expect(persisted.ledger.processedEventIds.length).toBe(2700);
    expect(persisted.ledger.processedEventIds).toContain('quest_main_p_0');
    expect(persisted.ledger.processedEventIds).toContain('quest_main_p_2599');
    expect((await local2.earnCoins({ eventId: 'daily_bounty_2026-12-29_f_99', amount: 10, reason: 'Dup', category: 'daily' })).success).toBe(false);
    local2.destroy();
  });

  it('hardens ShenanigansAdapter error non-mutation, SESSION_INFO guards, seq/eventId/key correlation, getter throws, origin allowlist, cloned init(), init retry, setSubPath(123), and wrong-key timeout error', async () => {
    // Origin allowlist blocks file:///..., FILE://, data:..., blob:...
    for (const badOrigin of ['file:///etc/passwd', 'FILE://', 'data:text/html,hi', 'blob:https://example.com/1', 'https://' + ['user:pass', 'example.com'].join('@')]) {
      const badHost = createMockHost(badOrigin);
      const badAdapter = new ShenanigansAdapter({ win: badHost.win, handshakeTimeoutMs: 50 });
      await expect(badAdapter.init(), badOrigin).rejects.toThrow(/opaque/i);
      badAdapter.destroy();
    }

    // init() retry after timeout succeeds + concurrent init() returns distinct cloned objects
    const retryHost = createMockHost();
    let allowHandshake = false;
    retryHost.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION' && allowHandshake) {
        setTimeout(() => {
          retryHost.dispatchFromParent({
            type: 'SESSION_INFO',
            sessionToken: 'tok_init',
            balance: 100,
            user: { id: 'u1', username: 'kid', displayName: 'Kid' }
          });
        }, 10);
      }
    });
    const adapter = new ShenanigansAdapter({ win: retryHost.win, handshakeTimeoutMs: 40, requestTimeoutMs: 60 });
    await expect(adapter.init()).rejects.toThrow(/timed out/i);
    allowHandshake = true;
    const [id1, id2] = await Promise.all([adapter.init(), adapter.init()]);
    expect(id1).toEqual(id2);
    expect(id1).not.toBe(id2);
    id1.displayName = 'Mutated';
    expect(id2.displayName).toBe('Kid');

    // Error payloads MUST NOT mutate balance or sessionToken
    const tokensSeen: unknown[] = [];
    retryHost.setResponder((msg) => {
      if (msg.type === 'earnCoins') {
        tokensSeen.push(msg.session_token);
        if (msg.eventId === 'act_complete_1') {
          retryHost.dispatchFromParent({
            type: 'earnCoinsResult',
            eventId: msg.eventId,
            success: false,
            error: 'Denied',
            balance: 9999,
            sessionToken: 'tok_bad_earn'
          });
        } else if (msg.eventId === 'act_complete_2') {
          // Unsolicited SESSION_INFO with user.coins MUST NOT resolve earnCoins as success
          retryHost.dispatchFromParent({
            type: 'SESSION_INFO',
            user: { coins: 100 }
          });
        } else if (msg.eventId === 'act_complete_3') {
          // Non-string eventId and conflicting seq MUST be dropped
          retryHost.dispatchFromParent({ type: 'earnCoinsResult', seq: msg.seq, eventId: 12345, success: true, balance: 888 });
          retryHost.dispatchFromParent({ type: 'earnCoinsResult', seq: Number(msg.seq) + 99, eventId: msg.eventId, success: true, balance: 777 });
          setTimeout(() => {
            retryHost.dispatchFromParent({ type: 'earnCoinsResult', seq: msg.seq, eventId: msg.eventId, success: true, balance: 170, sessionToken: 'tok_good' });
          }, 10);
        }
      } else if (msg.type === 'spendCoins') {
        tokensSeen.push(msg.session_token);
        if (msg.idempotencyKey === 'k_err_nomut') {
          retryHost.dispatchFromParent({
            type: 'spendCoinsResult',
            idempotencyKey: msg.idempotencyKey,
            item_id: msg.item_id,
            success: false,
            error: 'Nope',
            balance: 5,
            sessionToken: 'tok_bad_spend'
          });
        } else if (msg.idempotencyKey === 'k_bad_key_type') {
          // Non-string / empty keys MUST NOT fall through to FIFO item_id match
          retryHost.dispatchFromParent({ type: 'spendCoinsResult', idempotencyKey: 123, item_id: msg.item_id, success: true, balance: 1 });
          retryHost.dispatchFromParent({ type: 'spendCoinsResult', requestId: {}, item_id: msg.item_id, success: true, balance: 2 });
          retryHost.dispatchFromParent({ type: 'spendCoinsResult', idempotencyKey: '', item_id: msg.item_id, success: true, balance: 3 });
        } else if (msg.idempotencyKey === 'k_wrong_key') {
          retryHost.dispatchFromParent({
            type: 'spendCoinsResult',
            idempotencyKey: 'different_key',
            item_id: msg.item_id,
            success: true,
            balance: 1
          });
        }
      } else if (msg.type === 'SUBMIT_SCORE') {
        // Identity-only SESSION_INFO must NOT resolve scoreWaiter immediately
        retryHost.dispatchFromParent({ type: 'SESSION_INFO', user: { displayName: 'StillKid' } });
        setTimeout(() => {
          retryHost.dispatchFromParent({ type: 'scoreSubmitted', success: true, sessionToken: 'tok_after_score' });
        }, 15);
      } else if (msg.type === 'getCoins') {
        retryHost.dispatchFromParent({ type: 'coinsUpdated', balance: 100 });
      }
    });

    const e1 = await adapter.earnCoins(getActCoinEvent(1));
    expect(e1.success).toBe(false);
    expect(e1.balance).toBe(100);

    const e2 = await adapter.earnCoins(getActCoinEvent(2));
    expect(e2.success).toBe(false);
    expect(e2.error).toMatch(/timed out/i);

    const sErr = await adapter.spendCoins(VALID_HAT, 'k_err_nomut');
    expect(sErr.success).toBe(false);
    expect(sErr.balance).toBe(100);

    const sBadType = await adapter.spendCoins(VALID_HAT, 'k_bad_key_type');
    expect(sBadType.success).toBe(false);
    expect(sBadType.error).toMatch(/timed out/i);

    const sWrong = await adapter.spendCoins(VALID_HAT, 'k_wrong_key');
    expect(sWrong.success).toBe(false);
    expect(sWrong.error).toMatch(/timed out/i);

    const e3 = await adapter.earnCoins(getActCoinEvent(3));
    expect(e3.success).toBe(true);
    expect(e3.balance).toBe(170);
    // All ops until e3 succeeded still carried 'tok_init' (error payloads never rotated token!)
    expect(tokensSeen.every((t) => t === 'tok_init')).toBe(true);

    // Identity-only SESSION_INFO does not resolve scoreWaiter prematurely
    const tStart = Date.now();
    await adapter.submitScore(400, { character: 'asher', act: 1, daysUsed: 2, ngPlus: 0 });
    expect(Date.now() - tStart).toBeGreaterThanOrEqual(10);

    // setSubPath(123) posts zero SHENANIGANS_SET_SUBPATH messages
    const beforeSub = retryHost.outgoing.filter((o) => o.msg.type === 'SHENANIGANS_SET_SUBPATH').length;
    adapter.setSubPath(123 as unknown as string);
    expect(retryHost.outgoing.filter((o) => o.msg.type === 'SHENANIGANS_SET_SUBPATH').length).toBe(beforeSub);
    adapter.destroy();

    // Throwing event.source, event.origin read count === 1, throwing win.location.origin, valid-origin event.data throw logged
    let originReads = 0;
    const listeners: Array<(e: MessageEventLike) => void> = [];
    const customWin: WindowLike = {
      location: { origin: 'https://shenanigans.example' },
      parent: { postMessage() {} },
      addEventListener(_t, cb) {
        listeners.push(cb);
      },
      removeEventListener() {}
    };
    const obs = new ShenanigansAdapter({ win: customWin, handshakeTimeoutMs: 50 });
    const countedEvent = {
      get origin() {
        originReads += 1;
        return 'https://shenanigans.example';
      },
      source: customWin.parent,
      data: { type: 'arcadePowerup' }
    } as unknown as MessageEventLike;
    listeners.forEach((cb) => cb(countedEvent));
    expect(originReads).toBe(1);

    const throwingSourceEvent = {
      origin: 'https://shenanigans.example',
      get source() {
        throw new Error('source boom');
      },
      data: { type: 'coinsUpdated', balance: 999 }
    } as unknown as MessageEventLike;
    expect(() => listeners.forEach((cb) => cb(throwingSourceEvent))).not.toThrow();

    const throwingDataEvent = {
      origin: 'https://shenanigans.example',
      source: customWin.parent,
      get data() {
        throw new Error('data boom');
      }
    } as unknown as MessageEventLike;
    expect(() => listeners.forEach((cb) => cb(throwingDataEvent))).not.toThrow();
    expect(obs.getRecentPostMessages().some((l) => l.direction === 'dropped' && l.type === 'unreadable')).toBe(true);
    obs.destroy();

    // Throwing win.location.origin in handleIncoming
    const badLocListeners: Array<(e: MessageEventLike) => void> = [];
    const badLocWin = {
      location: {
        get origin() {
          throw new Error('origin boom');
        }
      },
      parent: { postMessage() {} },
      addEventListener(_t: 'message', cb: (e: MessageEventLike) => void) {
        badLocListeners.push(cb);
      },
      removeEventListener() {}
    } as unknown as WindowLike;
    const badLocAdapter = new ShenanigansAdapter({ win: badLocWin, handshakeTimeoutMs: 50 });
    expect(() =>
      badLocListeners.forEach((cb) =>
        cb({ origin: 'https://shenanigans.example', source: badLocWin.parent, data: { type: 'toggleAudio', muted: true } })
      )
    ).not.toThrow();
    badLocAdapter.destroy();
  });

  it('hardens Iteration 5 SESSION_INFO/coinsUpdated/scoreSubmitted errors, backslash origin, whitespace error, null meta submitScore, getter isolation, single-read keys, and adapter URL/redaction bounds', async () => {
    // 1. Backslash origin bypass rejected
    const badOriginHost = createMockHost('https://shenanigans.example\\evil');
    const badOriginAdapter = new ShenanigansAdapter({ win: badOriginHost.win, handshakeTimeoutMs: 40 });
    await expect(badOriginAdapter.init()).rejects.toThrow();
    badOriginAdapter.destroy();

    // 2. Main adapter tests
    const host = createMockHost('https://shenanigans.example');
    const tokensSeen: unknown[] = [];
    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({
          type: 'SESSION_INFO',
          sessionToken: 'tok_v1',
          user: { id: 'u1', username: 'kid', displayName: 'Kid', coins: 120 }
        });
      } else if (msg.type === 'earnCoins') {
        tokensSeen.push(msg.session_token);
        // Uncorrelated error SESSION_INFO must NOT mutate identity/token/balance or resolve earnWaiter
        host.dispatchFromParent({
          type: 'SESSION_INFO',
          success: false,
          error: '   ',
          sessionToken: 'tok_bad_sess',
          user: { id: 'evil', username: 'evil', displayName: 'Evil', coins: 9999 },
          ownedCosmetics: ['cosmetic_hacked']
        });
        // Whitespace-only error on earnCoinsResult fails closed
        setTimeout(() => {
          host.dispatchFromParent({
            type: 'earnCoinsResult',
            eventId: msg.eventId,
            seq: msg.seq,
            error: '   ',
            balance: 8888,
            sessionToken: 'tok_ws_err'
          });
        }, 15);
      } else if (msg.type === 'SUBMIT_SCORE') {
        tokensSeen.push(msg.session_token);
        // Verify null meta did not throw and sanitized meta was posted
        expect(msg.meta).toBeDefined();
        // Uncorrelated SESSION_INFO with balance must NOT resolve scoreWaiter
        host.dispatchFromParent({ type: 'SESSION_INFO', user: { coins: 120 } });
        setTimeout(() => {
          // Error scoreSubmitted must NOT rotate token
          host.dispatchFromParent({
            type: 'scoreSubmitted',
            success: false,
            error: 'score denied',
            sessionToken: 'tok_bad_score'
          });
        }, 15);
      } else if (msg.type === 'getCoins') {
        // Error coinsUpdated must be ignored without corrupting balance
        host.dispatchFromParent({ type: 'coinsUpdated', success: false, balance: 99999 });
        host.dispatchFromParent({ type: 'coinsUpdated', error: '   ', balance: 77777 });
        setTimeout(() => {
          host.dispatchFromParent({ type: 'coinsUpdated', balance: 120 });
        }, 15);
      } else if (msg.type === 'spendCoins') {
        // Single-read check for idempotencyKey and requestId
        let idempReads = 0;
        let reqReads = 0;
        const reply: Record<string, unknown> = {
          type: 'spendCoinsResult',
          success: true,
          balance: 70,
          item_id: msg.item_id
        };
        Object.defineProperty(reply, 'idempotencyKey', {
          enumerable: true,
          get() {
            idempReads += 1;
            return msg.idempotencyKey;
          }
        });
        Object.defineProperty(reply, 'requestId', {
          enumerable: true,
          get() {
            reqReads += 1;
            return msg.idempotencyKey;
          }
        });
        host.dispatchFromParent(reply);
        expect(idempReads).toBe(1);
        expect(reqReads).toBe(1);
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 100, requestTimeoutMs: 150 });
    await adapter.init();

    const earnRes = await adapter.earnCoins(getActCoinEvent(1));
    expect(earnRes.success).toBe(false);
    expect(earnRes.balance).toBe(120);
    expect(await adapter.getOwnedCosmetics()).toEqual([]);

    const scoreStart = Date.now();
    await adapter.submitScore(500, null as unknown as { character: string; act: number; daysUsed: number; ngPlus: number });
    expect(Date.now() - scoreStart).toBeGreaterThanOrEqual(10);

    expect(await adapter.getBalance()).toBe(120);
    const spendRes = await adapter.spendCoins(VALID_HAT, 'k_single_read');
    expect(spendRes.success).toBe(true);
    expect(spendRes.balance).toBe(70);
    expect(tokensSeen.every((t) => t === 'tok_v1')).toBe(true);

    // safeType does NOT invoke own getter; applyIdentityFrom survives throwing user.id getter
    let typeGetterCalled = false;
    const getterTypePayload = {};
    Object.defineProperty(getterTypePayload, 'type', {
      enumerable: true,
      get() {
        typeGetterCalled = true;
        return 'toggleAudio';
      }
    });
    host.dispatchFromParent(getterTypePayload);
    expect(typeGetterCalled).toBe(false);

    const throwingUser = {};
    Object.defineProperty(throwingUser, 'id', {
      enumerable: true,
      get() {
        throw new Error('user.id boom');
      }
    });
    expect(() =>
      host.dispatchFromParent({ type: 'SESSION_INFO', user: throwingUser })
    ).not.toThrow();

    adapter.destroy();

    // 3. adapter.ts: zero-width space & relative '..' traversal rejected, MAX_REDACT_NODES stops <= 500
    expect(sanitizeAvatarUrl('https://example.com/\u200Bavatar.png')).toBeUndefined();
    expect(sanitizeAvatarUrl('/avatars/../../secret')).toBeUndefined();
    expect(sanitizeAvatarUrl('/avatars/%2e%2e/secret')).toBeUndefined();
    expect(sanitizeAvatarUrl('/avatars/kid.png')).toBe('/avatars/kid.png');

    const wide: Record<string, number> = {};
    for (let i = 0; i < 600; i += 1) {
      wide[`k_${i}`] = i;
    }
    const redactedWide = redactMessagePayload(wide) as Record<string, unknown>;
    expect(Object.keys(redactedWide).length).toBeLessThanOrEqual(500);
  });

  it('hardens Iteration 6 localMock ledger caps/sort, SDK/USER_CONTEXT errors, inherited safeType getter, single-read snapshots, and SESSION_INFO error rejection', async () => {
    // 1. LocalMockAdapter: dailyBonusDates sort + slice(-500), 2450+100 <= 2500, corrupt daily_* filtered, 2500+100 overflow
    const oldDates500 = Array.from({ length: 500 }, (_, i) => {
      const y = 2020 + Math.floor(i / 250);
      const d = (i % 250) + 1;
      const m = Math.floor((d - 1) / 28) + 1;
      const day = ((d - 1) % 28) + 1;
      return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    });
    const perm2450 = Array.from({ length: 2450 }, (_, i) => `quest_main_b_${i}`);
    const fresh100 = Array.from({ length: 100 }, (_, i) => `daily_bounty_2026-12-29_n_${i}`);
    const storage1 = createMemoryStorage();
    storage1.setItem(
      LOCAL_PLATFORM_STORAGE_KEY,
      JSON.stringify({
        balance: 0,
        ledger: {
          processedEventIds: [...perm2450, ...fresh100],
          dailyBonusDates: ['2026-12-29', ...oldDates500],
          dailyBountyCounts: {},
          dailyBountyCoins: {},
          lastSeenUtcDate: '2026-12-29',
          totalEarned: 0
        },
        processedSpendKeys: {},
        ownedCosmetics: [],
        leaderboard: []
      })
    );
    const local1 = new LocalMockAdapter({ storage: storage1 });
    await local1.init();
    expect((await local1.claimDailyBonus('2026-12-29')).success).toBe(false);
    await local1.submitScore(100, { character: 'asher', act: 1, daysUsed: 1, ngPlus: 0 });
    const p1 = JSON.parse(storage1.getItem(LOCAL_PLATFORM_STORAGE_KEY) || '{}');
    expect(p1.ledger.dailyBonusDates).toHaveLength(500);
    expect(p1.ledger.dailyBonusDates).toContain('2026-12-29');
    expect(p1.ledger.dailyBonusDates).not.toContain('2020-01-01');
    expect(p1.ledger.processedEventIds).toHaveLength(2500);
    expect(p1.ledger.processedEventIds).toContain('quest_main_b_0');
    expect(p1.ledger.processedEventIds).not.toContain('daily_bounty_2026-12-29_n_0');
    expect(p1.ledger.processedEventIds).toContain('daily_bounty_2026-12-29_n_50');
    expect(p1.ledger.processedEventIds).toContain('daily_bounty_2026-12-29_n_99');
    local1.destroy();

    const perm2499 = Array.from({ length: 2499 }, (_, i) => `quest_main_c_${i}`);
    const storage2 = createMemoryStorage();
    storage2.setItem(
      LOCAL_PLATFORM_STORAGE_KEY,
      JSON.stringify({
        balance: 0,
        ledger: {
          processedEventIds: [
            ...perm2499,
            'daily_bounty_2026-12-29_valid_1',
            'daily_junk_abc',
            'daily_bounty_9999-99-99_s_1'
          ],
          dailyBonusDates: [],
          dailyBountyCounts: {},
          dailyBountyCoins: {},
          lastSeenUtcDate: '2026-12-29',
          totalEarned: 0
        },
        processedSpendKeys: {},
        ownedCosmetics: [],
        leaderboard: []
      })
    );
    const local2 = new LocalMockAdapter({ storage: storage2 });
    await local2.init();
    expect(
      (await local2.earnCoins({ eventId: 'daily_bounty_2026-12-29_valid_1', amount: 10, reason: 'Dup', category: 'daily' })).success
    ).toBe(false);
    await local2.submitScore(100, { character: 'asher', act: 1, daysUsed: 1, ngPlus: 0 });
    const p2 = JSON.parse(storage2.getItem(LOCAL_PLATFORM_STORAGE_KEY) || '{}');
    expect(p2.ledger.processedEventIds).toContain('daily_bounty_2026-12-29_valid_1');
    expect(p2.ledger.processedEventIds).not.toContain('daily_junk_abc');
    expect(p2.ledger.processedEventIds).not.toContain('daily_bounty_9999-99-99_s_1');
    expect(p2.ledger.processedEventIds).toHaveLength(2500);
    local2.destroy();

    const perm2500 = Array.from({ length: 2500 }, (_, i) => `quest_main_o_${i}`);
    const storage3 = createMemoryStorage();
    storage3.setItem(
      LOCAL_PLATFORM_STORAGE_KEY,
      JSON.stringify({
        balance: 0,
        ledger: {
          processedEventIds: [...perm2500, 'daily_junk_x', ...fresh100],
          dailyBonusDates: [],
          dailyBountyCounts: {},
          dailyBountyCoins: {},
          lastSeenUtcDate: '2026-12-29',
          totalEarned: 0
        },
        processedSpendKeys: {},
        ownedCosmetics: [],
        leaderboard: []
      })
    );
    const local3 = new LocalMockAdapter({ storage: storage3 });
    await local3.init();
    await local3.submitScore(100, { character: 'asher', act: 1, daysUsed: 1, ngPlus: 0 });
    const p3 = JSON.parse(storage3.getItem(LOCAL_PLATFORM_STORAGE_KEY) || '{}');
    expect(p3.ledger.processedEventIds).toHaveLength(2600);
    expect(p3.ledger.processedEventIds).toContain('quest_main_o_0');
    expect(p3.ledger.processedEventIds).toContain('daily_bounty_2026-12-29_n_0');
    expect(p3.ledger.processedEventIds).not.toContain('daily_junk_x');
    local3.destroy();

    // 2. SESSION_INFO error rejects init() and createPlatformAdapter falls back cleanly to LocalMockAdapter
    const errSessHost = createMockHost('https://shenanigans.example');
    errSessHost.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        errSessHost.dispatchFromParent({
          type: 'SESSION_INFO',
          success: false,
          error: 'Unauthorized',
          sessionToken: 'tok_never',
          user: { id: 'evil', username: 'evil', displayName: 'Evil' }
        });
      }
    });
    const directErr = new ShenanigansAdapter({ win: errSessHost.win, handshakeTimeoutMs: 100 });
    await expect(directErr.init()).rejects.toThrow(/Unauthorized/i);
    directErr.destroy();

    const fallbackAdapter = await createPlatformAdapter({
      win: errSessHost.win,
      storage: createMemoryStorage(),
      handshakeTimeoutMs: 100
    });
    expect(fallbackAdapter.mode).toBe('local');
    fallbackAdapter.destroy();

    // 3. SDK/USER_CONTEXT error guards, inherited safeType getter, flipping earnCoinsResult error getter, single-read spendCoinsResult item_id/itemId/error
    const host = createMockHost('https://shenanigans.example');
    const seenTokens: unknown[] = [];
    let flipErrorReads = 0;
    let snakeItemReads = 0;
    let camelItemReads = 0;
    let spendErrReads = 0;

    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({
          type: 'SESSION_INFO',
          sessionToken: 'tok_safe',
          balance: 100,
          user: { id: 'u1', username: 'kid', displayName: 'Kid' }
        });
      } else if (msg.type === 'earnCoins') {
        seenTokens.push(msg.session_token);
        const flippingReply: Record<string, unknown> = {
          type: 'earnCoinsResult',
          eventId: msg.eventId,
          seq: msg.seq,
          success: true,
          balance: 9999,
          sessionToken: 'tok_flipped'
        };
        Object.defineProperty(flippingReply, 'error', {
          enumerable: true,
          get() {
            flipErrorReads += 1;
            return flipErrorReads === 1 ? 'Denied' : undefined;
          }
        });
        host.dispatchFromParent(flippingReply);
      } else if (msg.type === 'spendCoins') {
        seenTokens.push(msg.session_token);
        const spendReply: Record<string, unknown> = {
          type: 'spendCoinsResult',
          idempotencyKey: msg.idempotencyKey,
          success: true,
          balance: 50
        };
        Object.defineProperty(spendReply, 'item_id', {
          enumerable: true,
          get() {
            snakeItemReads += 1;
            return msg.item_id;
          }
        });
        Object.defineProperty(spendReply, 'itemId', {
          enumerable: true,
          get() {
            camelItemReads += 1;
            return msg.item_id;
          }
        });
        Object.defineProperty(spendReply, 'error', {
          enumerable: true,
          get() {
            spendErrReads += 1;
            return undefined;
          }
        });
        host.dispatchFromParent(spendReply);
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 100, requestTimeoutMs: 150 });
    await adapter.init();

    // SHENANIGANS_SDK_CONTEXT and SHENANIGANS_USER_CONTEXT with success: false or error must NOT rotate token or mutate identity
    host.dispatchFromParent({
      type: 'SHENANIGANS_SDK_CONTEXT',
      success: false,
      sessionToken: 'tok_evil_1',
      user: { id: 'evil1', username: 'evil1', displayName: 'Evil1' }
    });
    host.dispatchFromParent({
      type: 'SHENANIGANS_USER_CONTEXT',
      error: 'Denied context',
      sessionToken: 'tok_evil_2',
      user: { id: 'evil2', username: 'evil2', displayName: 'Evil2' }
    });

    // Inherited prototype getter for 'type' must NOT be invoked
    let protoTypeGetterCalled = false;
    const proto = {};
    Object.defineProperty(proto, 'type', {
      enumerable: true,
      get() {
        protoTypeGetterCalled = true;
        return 'toggleAudio';
      }
    });
    const derivedPayload = Object.create(proto) as Record<string, unknown>;
    derivedPayload.muted = true;
    const audioChanges: boolean[] = [];
    adapter.onAudioToggle((m) => audioChanges.push(m));
    host.dispatchFromParent(derivedPayload);
    expect(protoTypeGetterCalled).toBe(false);
    expect(audioChanges).toEqual([]);

    // Flipping error getter on earnCoinsResult must be read once and must NOT mutate balance/token on failure
    const earnRes = await adapter.earnCoins(getActCoinEvent(1));
    expect(flipErrorReads).toBe(1);
    expect(earnRes.success).toBe(false);
    expect(earnRes.balance).toBe(100);
    expect(earnRes.error).toBe('Denied');

    // spendCoinsResult reads item_id, itemId, and error exactly once each, and token remained 'tok_safe'
    const spendRes = await adapter.spendCoins(VALID_HAT, 'k_iter6_reads');
    expect(spendRes.success).toBe(true);
    expect(spendRes.balance).toBe(50);
    expect(snakeItemReads).toBe(1);
    expect(camelItemReads).toBe(1);
    expect(spendErrReads).toBe(1);
    expect(seenTokens).toEqual(['tok_safe', 'tok_safe']);

    adapter.destroy();
  });

  it('resolves earnCoins on same-origin SESSION_INFO + coinsUpdated, skips spend trailing coinsUpdated, and rejects unconfirmed/spoofed replies', async () => {
    const host = createMockHost();
    let balance = 150;
    let tokNum = 1;
    let mode: 'normal' | 'reject' = 'normal';

    host.setResponder((msg) => {
      if (msg.type === 'REQUEST_SESSION') {
        host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: `tok_${tokNum}`, balance });
      } else if (msg.type === 'spendCoins') {
        balance -= Number(msg.amount);
        host.dispatchFromParent({
          type: 'spendCoinsResult',
          success: true,
          total_coins: balance,
          item_id: msg.item_id
        });
        // Real/mock Shenanigans host emits a trailing coinsUpdated right after spendCoinsResult
        const spendBal = balance;
        setTimeout(() => {
          host.dispatchFromParent({ type: 'coinsUpdated', coins: spendBal });
        }, 0);
      } else if (msg.type === 'earnCoins') {
        if (mode === 'reject') {
          // Cross-origin spoof must be ignored; same-origin coinsUpdated without SESSION_INFO/delta fails closed
          host.dispatchFromParent({ type: 'coinsUpdated', coins: 9999 }, 'https://evil.example');
          setTimeout(() => {
            host.dispatchFromParent({ type: 'coinsUpdated', coins: balance });
          }, 5);
          return;
        }
        balance += Number(msg.amount);
        tokNum += 1;
        setTimeout(() => {
          host.dispatchFromParent({ type: 'SESSION_INFO', sessionToken: `tok_${tokNum}`, balance });
          host.dispatchFromParent({ type: 'coinsUpdated', coins: balance });
        }, 5);
      } else if (msg.type === 'SUBMIT_SCORE') {
        expect(msg.session_token).toBe(`tok_${tokNum}`);
        host.dispatchFromParent({ type: 'scoreSubmitted', success: true });
      }
    });

    const adapter = new ShenanigansAdapter({ win: host.win, handshakeTimeoutMs: 200, requestTimeoutMs: 400 });
    await adapter.init();

    // Immediately queue spendCoins -> earnCoins -> submitScore so spend's trailing coinsUpdated races earnCoins
    const spendPromise = adapter.spendCoins(VALID_HAT, 'k_trail_1');
    const earnPromise = adapter.earnCoins(getActCoinEvent(1));
    const scorePromise = adapter.submitScore(500, { character: 'asher', act: 1, daysUsed: 2, ngPlus: 0 });
    const [spendRes, earnRes] = await Promise.all([spendPromise, earnPromise, scorePromise]);

    expect(spendRes.success).toBe(true);
    expect(earnRes.success).toBe(true);
    expect(earnRes.balance).toBe(140);
    expect(tokNum).toBe(2);

    mode = 'reject';
    const rejected = await adapter.earnCoins(getActCoinEvent(2));
    expect(rejected.success).toBe(false);
    expect(rejected.balance).toBe(140);

    adapter.destroy();
  });
});
