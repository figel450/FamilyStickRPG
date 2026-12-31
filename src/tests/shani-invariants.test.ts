import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_COIN_REWARDS,
  ACT_COIN_REWARDS,
  applyShaniCoinEvent,
  assertCosmeticsOnlyCatalog,
  BOSS_COIN_REWARDS,
  calculateCampaignBudget,
  CAMPAIGN_BUDGET_MAX,
  CAMPAIGN_BUDGET_MIN,
  COLLECTIBLE_COIN_REWARDS,
  COSMETIC_CATEGORIES,
  createInitialCoinLedger,
  DAILY_BONUS_COINS,
  DAILY_BOUNTY_COINS,
  getAchievementCoinEvent,
  getActCoinEvent,
  getBossCoinEvent,
  getCollectibleCoinEvent,
  getDailyBonusCoinEvent,
  getDailyBountyCoinEvent,
  getMinigameFirstClearCoinEvent,
  getNgPlusClearCoinEvent,
  getQuestCoinEvent,
  isValidUtcDate,
  MAIN_QUEST_COINS,
  MAX_DAILY_BOUNTIES_PER_DAY,
  MAX_DAILY_BOUNTY_COINS_PER_DAY,
  MAX_PROCESSED_EVENT_IDS,
  MINIGAME_FIRST_CLEAR_COINS,
  NG_PLUS_CLEAR_COINS,
  sanitizeCosmeticItem,
  SIDE_QUEST_COINS,
  validateCosmeticItem,
  validateOwnedCosmetics,
  validateShaniCoinEvent
} from '../engine/shaniCoins';
import type { CosmeticItem } from '../engine/types';

function makeValidCosmetic(overrides: Partial<CosmeticItem> = {}): CosmeticItem {
  return {
    id: 'cosmetic_propeller_hat',
    name: 'Propeller Hat',
    category: 'hat',
    price: 75,
    description: 'Spins happily in the backyard breeze. Purely visual!',
    previewToken: 'hat_propeller',
    gameplayEffect: null,
    ...overrides
  };
}

describe('Shani Coins 5h campaign budget invariants', () => {
  it('keeps min, typical, and max 5h run budgets strictly inside [700, 950] SC', () => {
    const maxBudget = calculateCampaignBudget({
      mainQuests: 25,
      sideQuests: 20,
      postcards: 12,
      foodRatings: 15,
      prints3d: 10,
      minigames: 12,
      bronzeAchievements: 10,
      silverAchievements: 12,
      goldAchievements: 8,
      includeDayOneBonus: true,
      dayOneBounties: 3
    });
    expect(maxBudget.acts).toBe(350);
    expect(maxBudget.mainQuests).toBe(100);
    expect(maxBudget.sideQuests).toBe(100);
    expect(maxBudget.bosses).toBe(90);
    expect(maxBudget.collectibles).toBe(133);
    expect(maxBudget.minigames).toBe(24);
    expect(maxBudget.achievements).toBe(96);
    expect(maxBudget.campaignSubtotal).toBe(893);
    expect(maxBudget.total).toBe(948);
    expect(maxBudget.total).toBeLessThanOrEqual(CAMPAIGN_BUDGET_MAX);
    expect(maxBudget.total).toBeGreaterThanOrEqual(CAMPAIGN_BUDGET_MIN);

    const typicalBudget = calculateCampaignBudget({
      mainQuests: 25,
      sideQuests: 14,
      postcards: 9,
      foodRatings: 10,
      prints3d: 8,
      minigames: 10,
      bronzeAchievements: 8,
      silverAchievements: 8,
      goldAchievements: 4,
      includeDayOneBonus: true,
      dayOneBounties: 2
    });
    expect(typicalBudget.total).toBeGreaterThanOrEqual(CAMPAIGN_BUDGET_MIN);
    expect(typicalBudget.total).toBeLessThanOrEqual(CAMPAIGN_BUDGET_MAX);

    const minFullStory = calculateCampaignBudget({
      mainQuests: 25,
      sideQuests: 8,
      postcards: 5,
      foodRatings: 6,
      prints3d: 4,
      minigames: 6,
      bronzeAchievements: 6,
      silverAchievements: 5,
      goldAchievements: 3,
      includeDayOneBonus: true,
      dayOneBounties: 1
    });
    expect(minFullStory.total).toBeGreaterThanOrEqual(CAMPAIGN_BUDGET_MIN);
    expect(minFullStory.total).toBeLessThanOrEqual(CAMPAIGN_BUDGET_MAX);
  });

  it('uses identical character-independent reward builders (strictly equal Asher vs Elliot)', () => {
    expect(getActCoinEvent.length).toBe(1);
    expect(getQuestCoinEvent.length).toBe(2);
    expect(getBossCoinEvent.length).toBe(1);
    expect(getCollectibleCoinEvent.length).toBe(2);
    expect(getMinigameFirstClearCoinEvent.length).toBe(1);
    expect(getAchievementCoinEvent.length).toBe(2);
    expect(getNgPlusClearCoinEvent.length).toBe(1);

    expect(ACT_COIN_REWARDS[5]).toBe(100);
    expect(MAIN_QUEST_COINS).toBe(4);
    expect(SIDE_QUEST_COINS).toBe(5);
    expect(BOSS_COIN_REWARDS.evil_hamburger_part2).toBe(35);
    expect(COLLECTIBLE_COIN_REWARDS.postcard).toBe(4);
    expect(MINIGAME_FIRST_CLEAR_COINS).toBe(2);
    expect(ACHIEVEMENT_COIN_REWARDS.gold).toBe(5);
    expect(NG_PLUS_CLEAR_COINS).toBe(100);
  });
});

describe('Ledger idempotency, daily caps, binge play & clock-rollback defense', () => {
  it('allows full one-time campaign milestones in a single UTC day (binge 5h session)', () => {
    let ledger = createInitialCoinLedger();
    const today = '2026-12-29';

    const events = [
      getActCoinEvent(1),
      getActCoinEvent(2),
      getActCoinEvent(3),
      getActCoinEvent(4),
      getActCoinEvent(5),
      getBossCoinEvent('supreme_court_1'),
      getBossCoinEvent('supreme_court_2'),
      getBossCoinEvent('evil_hamburger_part1'),
      getBossCoinEvent('evil_hamburger_part2'),
      getQuestCoinEvent('main', 'q1'),
      getQuestCoinEvent('side', 's1'),
      getCollectibleCoinEvent('postcard', 'flagstaff'),
      getMinigameFirstClearCoinEvent('basketball'),
      getAchievementCoinEvent('gold', 'treehouse_king')
    ];

    for (const ev of events) {
      const res = applyShaniCoinEvent(ledger, ev, today);
      expect(res.applied, ev.eventId).toBe(true);
      ledger = res.ledger;
    }

    // Replaying any eventId is strictly ignored
    for (const ev of events) {
      const dup = applyShaniCoinEvent(ledger, ev, today);
      expect(dup.applied).toBe(false);
    }

    expect(ledger.totalEarned).toBe(460);
  });

  it('enforces +25/day daily bonus, 3x10=30/day bounty cap, and blocks clock rollback', () => {
    let ledger = createInitialCoinLedger();
    const day1 = '2026-12-29';
    const day0 = '2026-12-28';

    expect(isValidUtcDate(day1)).toBe(true);
    expect(isValidUtcDate('2026-02-30')).toBe(false);

    // Daily bonus once per day
    const b1 = applyShaniCoinEvent(ledger, getDailyBonusCoinEvent(day1), day1);
    expect(b1.applied).toBe(true);
    expect(b1.ledger.totalEarned).toBe(DAILY_BONUS_COINS);
    ledger = b1.ledger;

    const b1Dup = applyShaniCoinEvent(ledger, getDailyBonusCoinEvent(day1), day1);
    expect(b1Dup.applied).toBe(false);

    // 3 daily bounties allowed (30 SC max), 4th rejected
    for (let i = 1; i <= MAX_DAILY_BOUNTIES_PER_DAY; i += 1) {
      const ev = getDailyBountyCoinEvent(day1, `bounty_${i}`);
      expect(ev.amount).toBe(DAILY_BOUNTY_COINS);
      const r = applyShaniCoinEvent(ledger, ev, day1);
      expect(r.applied).toBe(true);
      ledger = r.ledger;
    }
    expect(ledger.dailyBountyCoins[day1]).toBe(MAX_DAILY_BOUNTY_COINS_PER_DAY);

    const fourth = applyShaniCoinEvent(ledger, getDailyBountyCoinEvent(day1, 'bounty_4'), day1);
    expect(fourth.applied).toBe(false);

    // Clock rollback to yesterday rejected!
    const rollback = applyShaniCoinEvent(ledger, getDailyBonusCoinEvent(day0), day0);
    expect(rollback.applied).toBe(false);
    expect(rollback.reason).toContain('rollback');
  });

  it('prunes ONLY expired daily_* IDs beyond 2000 entries and preserves permanent milestones', () => {
    let ledger = createInitialCoinLedger();
    const perm = getActCoinEvent(1);
    ledger = applyShaniCoinEvent(ledger, perm, '2026-01-01').ledger;

    // Fill ledger with 2050 expired daily IDs
    const oldDailyIds = Array.from(
      { length: MAX_PROCESSED_EVENT_IDS + 50 },
      (_, i) => `daily_bounty_2025-01-01_old_${i}`
    );
    ledger = {
      ...ledger,
      processedEventIds: [...ledger.processedEventIds, ...oldDailyIds],
      lastSeenUtcDate: '2026-12-29'
    };

    const next = applyShaniCoinEvent(ledger, getActCoinEvent(2), '2026-12-29');
    expect(next.applied).toBe(true);
    expect(next.ledger.processedEventIds.length).toBeLessThanOrEqual(MAX_PROCESSED_EVENT_IDS);
    // Permanent Act 1 ID MUST still be present!
    expect(next.ledger.processedEventIds).toContain(perm.eventId);
    expect(next.ledger.processedEventIds).toContain('act_complete_2');

    // Trying to replay Act 1 must still fail!
    expect(applyShaniCoinEvent(next.ledger, perm, '2026-12-29').applied).toBe(false);
  });

  it('validates event categories, amounts, and NG+ tiers (1..99)', () => {
    expect(validateShaniCoinEvent(getNgPlusClearCoinEvent(1)).valid).toBe(true);
    expect(() => getNgPlusClearCoinEvent(0)).toThrow();
    expect(() => getNgPlusClearCoinEvent(100)).toThrow();
    expect(validateShaniCoinEvent({ eventId: 'act_complete_1', amount: 999, reason: 'Cheat', category: 'act' }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'bad id!', amount: 5, reason: 'x', category: 'quest' }).valid).toBe(false);
  });
});

describe('Hard cosmetics-only validator', () => {
  it('accepts valid strictly-cosmetic items across all 10 categories', () => {
    const catalog = COSMETIC_CATEGORIES.map((category, idx) =>
      makeValidCosmetic({
        id: `cosmetic_test_${idx}`,
        category,
        previewToken: `tok_${category}_${idx}`
      })
    );
    expect(() => assertCosmeticsOnlyCatalog(catalog)).not.toThrow();
  });

  it('rejects non-null gameplayEffect values (undefined, false, 0, empty string, "null", {})', () => {
    for (const bad of [undefined, false, 0, '', 'null', {}, [], 1]) {
      const item = { ...makeValidCosmetic(), gameplayEffect: bad };
      const res = validateCosmeticItem(item);
      expect(res.valid, `Should reject gameplayEffect=${String(bad)}`).toBe(false);
    }
  });

  it('rejects missing cosmetic_ prefix, bad price, control chars, unsafe previewToken & duplicates', () => {
    expect(validateCosmeticItem(makeValidCosmetic({ id: 'propeller_hat' })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ id: 'cosmetic_UPPER' })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ price: 0 })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ price: 10.5 })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ price: 99999 })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ name: 'Bad\nName' })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ previewToken: '../evil' })).valid).toBe(false);

    const dup = [makeValidCosmetic(), makeValidCosmetic()];
    expect(() => assertCosmeticsOnlyCatalog(dup)).toThrow(/Duplicate/);
  });

  it('blocks extra forbidden keys, non-enumerable smuggling, Symbols, getters & non-plain prototypes', () => {
    const extraKey = { ...makeValidCosmetic(), statBonus: 5 };
    const rExtra = validateCosmeticItem(extraKey);
    expect(rExtra.valid).toBe(false);
    expect(rExtra.errors.join(' ')).toContain('statBonus');

    const hidden = makeValidCosmetic();
    Object.defineProperty(hidden, 'damageBonus', { value: 99, enumerable: false });
    const rHidden = validateCosmeticItem(hidden);
    expect(rHidden.valid).toBe(false);
    expect(rHidden.errors.join(' ')).toContain('damageBonus');

    const sym = makeValidCosmetic();
    (sym as unknown as Record<symbol, unknown>)[Symbol('secret')] = true;
    expect(validateCosmeticItem(sym).valid).toBe(false);

    const getterItem = makeValidCosmetic();
    Object.defineProperty(getterItem, 'gameplayEffect', {
      get: () => null,
      enumerable: true
    });
    expect(validateCosmeticItem(getterItem).valid).toBe(false);

    class FakeCosmetic {
      id = 'cosmetic_fake';
      name = 'Fake';
      category = 'hat';
      price = 10;
      description = 'Desc';
      previewToken = 'tok';
      gameplayEffect = null;
    }
    expect(validateCosmeticItem(new FakeCosmetic()).valid).toBe(false);

    const ownedCheck = validateOwnedCosmetics(['cosmetic_a', 'cosmetic_a', 'revive_token']);
    expect(ownedCheck.valid).toBe(false);
    expect(ownedCheck.sanitized).toEqual(['cosmetic_a']);
    expect(ownedCheck.rejected).toEqual(['revive_token']);
  });

  it('blocks prototype categories, leading-zero NG+, fractional NG+, ID collisions, cross-category daily_, bad prefixes, null-proto values, BiDi, and Proxy TOCTOU', () => {
    // Prototype-inherited category keys
    for (const badCat of ['toString', 'constructor', 'valueOf']) {
      expect(
        validateShaniCoinEvent({ eventId: 'act_complete_1', amount: 100, reason: 'Evil', category: badCat }).valid
      ).toBe(false);
    }

    // Leading-zero NG+ replay & fractional tier
    expect(
      validateShaniCoinEvent({ eventId: 'ngplus_clear_01', amount: 100, reason: 'Replay', category: 'ngplus' }).valid
    ).toBe(false);
    expect(() => getNgPlusClearCoinEvent(1.5)).toThrow();

    // Empty / punctuation-only ID parts throw; distinct dirty inputs do not collide
    expect(() => getQuestCoinEvent('main', '   ')).toThrow();
    expect(() => getQuestCoinEvent('main', '!!!')).toThrow();
    expect(getQuestCoinEvent('main', 'a/b').eventId).not.toBe(getQuestCoinEvent('main', 'a_b').eventId);
    expect(getQuestCoinEvent('main', 'A_b').eventId).not.toBe(getQuestCoinEvent('main', 'a_b').eventId);
    const long1 = `${'x'.repeat(80)}1`;
    const long2 = `${'x'.repeat(80)}2`;
    expect(getMinigameFirstClearCoinEvent(long1).eventId).not.toBe(getMinigameFirstClearCoinEvent(long2).eventId);

    // Cross-category daily_ poisoning
    expect(
      validateShaniCoinEvent({
        eventId: 'daily_bonus_2026-12-29',
        amount: 2,
        reason: 'Poison',
        category: 'minigame'
      }).valid
    ).toBe(false);

    // Exact prefixes and amounts
    expect(validateShaniCoinEvent(getQuestCoinEvent('main', 'q_test')).valid).toBe(true);
    expect(validateShaniCoinEvent({ ...getQuestCoinEvent('main', 'q_test'), amount: 5 }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'quest_bad_1', amount: 4, reason: 'Bad', category: 'quest' }).valid).toBe(false);

    expect(validateShaniCoinEvent(getCollectibleCoinEvent('postcard', 'pc_1')).valid).toBe(true);
    expect(validateShaniCoinEvent({ ...getCollectibleCoinEvent('food_rating', 'fr_1'), amount: 4 }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'collectible_other_1', amount: 3, reason: 'Bad', category: 'collectible' }).valid).toBe(false);

    expect(validateShaniCoinEvent({ eventId: 'minigame_other_1', amount: 2, reason: 'Bad', category: 'minigame' }).valid).toBe(false);
    expect(validateShaniCoinEvent(getMinigameFirstClearCoinEvent('basketball')).valid).toBe(true);
    expect(validateShaniCoinEvent({ ...getMinigameFirstClearCoinEvent('basketball'), amount: 1 }).valid).toBe(false);
    for (const fakeId of [
      'minigame_first_fake_1',
      'minigame_first_hoops',
      'minigame_first_fire_rescue_911',
      'minigame_first_basketball\n',
      'minigame_first_BASKETBALL'
    ]) {
      expect(
        validateShaniCoinEvent({ eventId: fakeId, amount: MINIGAME_FIRST_CLEAR_COINS, reason: 'Fake', category: 'minigame' }).valid,
        fakeId
      ).toBe(false);
    }

    expect(validateShaniCoinEvent(getAchievementCoinEvent('silver', 'ach_1')).valid).toBe(true);
    expect(validateShaniCoinEvent({ ...getAchievementCoinEvent('bronze', 'ach_1'), amount: 5 }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'achievement_platinum_1', amount: 5, reason: 'Bad', category: 'achievement' }).valid).toBe(false);

    // Object.create(null) must not throw TypeError
    const nullProto = Object.create(null) as unknown;
    expect(validateOwnedCosmetics([nullProto]).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ id: nullProto as unknown as string })).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'act_complete_1', amount: 40, reason: 'ok', category: nullProto }).valid).toBe(false);

    // BiDi override characters rejected
    expect(validateShaniCoinEvent({ ...getActCoinEvent(1), reason: 'Act \u202E1' }).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ name: 'Hat\u2066!' })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ description: 'Desc\u202E!' })).valid).toBe(false);

    // Proxy TOCTOU: sanitizeCosmeticItem invokes 0 Proxy `get` traps and returns frozen snapshot
    let getCalls = 0;
    const base = makeValidCosmetic();
    const proxy = new Proxy(base, {
      get(target, prop, receiver) {
        getCalls += 1;
        return Reflect.get(target, prop, receiver);
      }
    });
    const res = sanitizeCosmeticItem(proxy);
    expect(res.valid).toBe(true);
    expect(getCalls).toBe(0);
    expect(Object.isFrozen(res.item)).toBe(true);
    expect(res.item?.gameplayEffect).toBeNull();
  });

  it('rejects LRM/RLM/ALM BiDi, all-underscore/dash IDs, underpaid daily bounties, and invalid act/boss builders', () => {
    for (const ch of ['\u200E', '\u200F', '\u061C']) {
      expect(validateShaniCoinEvent({ ...getActCoinEvent(1), reason: `Act ${ch}1` }).valid).toBe(false);
      expect(validateCosmeticItem(makeValidCosmetic({ name: `Hat${ch}` })).valid).toBe(false);
      expect(validateCosmeticItem(makeValidCosmetic({ description: `Desc${ch}` })).valid).toBe(false);
    }

    expect(validateShaniCoinEvent({ eventId: 'quest_main_____', amount: 4, reason: 'x', category: 'quest' }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'collectible_postcard_____', amount: 4, reason: 'x', category: 'collectible' }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'minigame_first_____', amount: 2, reason: 'x', category: 'minigame' }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'achievement_gold_____', amount: 5, reason: 'x', category: 'achievement' }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'daily_bounty_2026-12-29_____', amount: 10, reason: 'x', category: 'daily' }).valid).toBe(false);
    expect(validateShaniCoinEvent({ eventId: 'daily_bounty_2026-12-29_---', amount: 10, reason: 'x', category: 'daily' }).valid).toBe(false);

    // daily_bounty_ must equal exact DAILY_BOUNTY_COINS (10)
    expect(
      validateShaniCoinEvent({
        eventId: 'daily_bounty_2026-12-29_b1',
        amount: DAILY_BOUNTY_COINS - 1,
        reason: 'Underpaid',
        category: 'daily'
      }).valid
    ).toBe(false);

    // getActCoinEvent & getBossCoinEvent validate runtime inputs
    expect(() => getActCoinEvent(99 as unknown as 1)).toThrow(RangeError);
    expect(() => getActCoinEvent(1.5 as unknown as 1)).toThrow(RangeError);
    expect(() => getBossCoinEvent('toString' as unknown as 'evil_hamburger_part1')).toThrow(RangeError);
    expect(() => getBossCoinEvent('fake_boss' as unknown as 'evil_hamburger_part1')).toThrow(RangeError);
  });

  it('rejects prototype/invalid kind & tier in coin event builders and rejects cosmetic____ (Iter 4)', () => {
    expect(() => getQuestCoinEvent('__proto__' as unknown as 'main', 'q1')).toThrow(RangeError);
    expect(() => getQuestCoinEvent('toString' as unknown as 'main', 'q1')).toThrow(RangeError);
    expect(() => getCollectibleCoinEvent('__proto__' as unknown as 'postcard', 'c1')).toThrow(RangeError);
    expect(() => getCollectibleCoinEvent('constructor' as unknown as 'postcard', 'c1')).toThrow(RangeError);
    expect(() => getAchievementCoinEvent('__proto__' as unknown as 'bronze', 'a1')).toThrow(RangeError);
    expect(() => getAchievementCoinEvent('platinum' as unknown as 'bronze', 'a1')).toThrow(RangeError);

    expect(validateCosmeticItem(makeValidCosmetic({ id: 'cosmetic____' })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ id: 'cosmetic_' })).valid).toBe(false);
    expect(validateCosmeticItem(makeValidCosmetic({ id: 'cosmetic_1' })).valid).toBe(true);
  });
});
