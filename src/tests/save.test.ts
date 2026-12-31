import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  createMemoryStorage,
  DEFAULT_SAVED_AT_UTC,
  deleteSlot,
  exportSave,
  fnv1aHex,
  importSave,
  listSlots,
  loadFromSlot,
  MAX_PROCESSED_EVENT_IDS,
  MAX_SAVE_BYTES,
  migrateLegacyV0,
  SAVE_SCHEMA_VERSION,
  saveToSlot,
  utf8ByteLength
} from '../engine';

describe('Save system (slots, export/import, security & migration)', () => {
  it('isolates autosave and 3 manual slots cleanly', () => {
    const storage = createMemoryStorage();
    const sAuto = { ...createInitialState('asher', 1), dollars: 111 };
    const s1 = { ...createInitialState('elliot', 2), dollars: 222, day: 5 };
    const s2 = { ...createInitialState('asher', 3), dollars: 333, day: 9 };
    const s3 = { ...createInitialState('elliot', 4), dollars: 444, day: 12 };

    expect(saveToSlot(storage, 'autosave', sAuto).ok).toBe(true);
    expect(saveToSlot(storage, 'slot_1', s1).ok).toBe(true);
    expect(saveToSlot(storage, 'slot_2', s2).ok).toBe(true);
    expect(saveToSlot(storage, 'slot_3', s3).ok).toBe(true);

    expect(loadFromSlot(storage, 'autosave').data?.dollars).toBe(111);
    expect(loadFromSlot(storage, 'slot_1').data?.dollars).toBe(222);
    expect(loadFromSlot(storage, 'slot_2').data?.dollars).toBe(333);
    expect(loadFromSlot(storage, 'slot_3').data?.dollars).toBe(444);

    const summaries = listSlots(storage);
    expect(summaries.length).toBe(4);
    expect(summaries.every((s) => !s.empty && !s.corrupt)).toBe(true);

    expect(deleteSlot(storage, 'slot_2').ok).toBe(true);
    expect(loadFromSlot(storage, 'slot_2').errorCode).toBe('SLOT_EMPTY');
    expect(loadFromSlot(storage, 'slot_1').ok).toBe(true);
  });

  it('round-trips JSON export/import and detects checksum tampering', () => {
    const original = {
      ...createInitialState('elliot', 99),
      dollars: 777,
      crafting: 15,
      ownedCosmetics: ['cosmetic_bsod_hoodie'],
      equippedCosmetics: { outfit: 'cosmetic_bsod_hoodie' as const }
    };
    const exported = exportSave(original, 'slot_1', '2026-12-29T00:00:00.000Z');
    expect(exported.ok).toBe(true);

    const imported = importSave(exported.data!);
    expect(imported.ok).toBe(true);
    expect(imported.data?.state.dollars).toBe(777);
    expect(imported.data?.state.crafting).toBe(15);
    expect(imported.data?.state.ownedCosmetics).toEqual(['cosmetic_bsod_hoodie']);

    // Tamper state payload -> checksum mismatch
    const parsedEnv = JSON.parse(exported.data!) as { state: { dollars: number } };
    parsedEnv.state.dollars = 99999;
    const tampered = JSON.stringify(parsedEnv);
    const bad = importSave(tampered);
    expect(bad.ok).toBe(false);
    expect(bad.errorCode).toBe('CORRUPT_CHECKSUM');
  });

  it('rejects corrupt, empty, truncated, array, oversized & future-schema payloads', () => {
    expect(importSave('').errorCode).toBe('INVALID_JSON');
    expect(importSave('{broken').errorCode).toBe('INVALID_JSON');
    expect(importSave('null').errorCode).toBe('INVALID_JSON');
    expect(importSave('[]').errorCode).toBe('INVALID_JSON');

    const huge = JSON.stringify({ pad: 'a'.repeat(MAX_SAVE_BYTES + 10) });
    expect(importSave(huge).errorCode).toBe('PAYLOAD_TOO_LARGE');

    const future = JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION + 5,
      state: createInitialState('asher', 1)
    });
    expect(importSave(future).errorCode).toBe('UNSUPPORTED_SCHEMA');
  });

  it('blocks prototype pollution at root and nested levels', () => {
    const rootPollution = '{"__proto__":{"polluted":true},"schemaVersion":1,"state":{}}';
    expect(importSave(rootPollution).errorCode).toBe('PROTOTYPE_POLLUTION_BLOCKED');

    const nestedCtor = '{"schemaVersion":1,"state":{"flags":{"constructor":true}}}';
    expect(importSave(nestedCtor).errorCode).toBe('PROTOTYPE_POLLUTION_BLOCKED');

    const nestedProto = '{"schemaVersion":1,"state":{"inventory":{"prototype":{"x":1}}}}';
    expect(importSave(nestedProto).errorCode).toBe('PROTOTYPE_POLLUTION_BLOCKED');
  });

  it('clamps numeric anomalies and rejects non-cosmetic injected items', () => {
    const state = {
      ...createInitialState('asher', 1),
      fun: 5000,
      energy: -50,
      clockMinutes: 2500,
      treehouse: { ...createInitialState('asher', 1).treehouse, stage: 99 },
      level: 999
    };
    const rawWithChecksum = JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION,
      checksum: fnv1aHex(JSON.stringify(state)),
      state
    });
    const res = importSave(rawWithChecksum);
    expect(res.ok).toBe(true);
    expect(res.data?.state.fun).toBe(100);
    expect(res.data?.state.energy).toBe(0);
    expect(res.data?.state.clockMinutes).toBeGreaterThanOrEqual(0);
    expect(res.data?.state.clockMinutes).toBeLessThan(1440);
    expect(res.data?.state.treehouse.stage).toBe(10);
    expect(res.data?.state.level).toBe(30);

    // Inject non-cosmetic item into ownedCosmetics
    const injectedState = { ...createInitialState('asher', 1), ownedCosmetics: ['stat_boost_cheat'] };
    const injected = JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION,
      checksum: fnv1aHex(JSON.stringify(injectedState)),
      state: injectedState
    });
    const badCosm = importSave(injected);
    expect(badCosm.ok).toBe(false);
    expect(badCosm.errorCode).toBe('INVALID_COSMETIC_DETECTED');
  });

  it('migrates legacy v0 saves (bits -> dollars, daysRemaining -> day, initializes crafting/buffs/ledger)', () => {
    const legacy = {
      character: 'elliot',
      bits: 325,
      daysRemaining: 22,
      daysLimit: 30,
      time: 14,
      intel: 12,
      strength: 7,
      nails: 10,
      screws: 8,
      lumber: 4,
      treehouseStage: 3,
      hasCouch: true
    };
    const migrated = migrateLegacyV0(legacy);
    expect(migrated.ok).toBe(true);
    expect(migrated.data?.dollars).toBe(325);
    expect(migrated.data?.day).toBe(9); // 30 - 22 + 1
    expect(migrated.data?.clockMinutes).toBe(840);
    expect(migrated.data?.crafting).toBe(6); // Elliot preset initialized
    expect(migrated.data?.buffs.hasBentoBonus).toBe(false);
    expect(migrated.data?.buffs.dumplingTimer).toBe(0);
    expect(migrated.data?.treehouse.stage).toBe(3);
    expect(migrated.data?.treehouse.hasCouch).toBe(true);
    expect(migrated.data?.printProgress).toEqual({});
    expect(migrated.data?.coinLedger.processedEventIds).toEqual([]);
    expect(migrated.data?.buffs.maxEnergyBuffAmount).toBe(0);
  });

  it('rejects missing/null/empty/numeric checksums and v0 envelope downgrades', () => {
    const state = createInitialState('asher', 1);
    for (const badChecksum of [undefined, null, '', '   ', 12345]) {
      const payload: Record<string, unknown> = { schemaVersion: SAVE_SCHEMA_VERSION, state };
      if (badChecksum !== undefined) payload.checksum = badChecksum;
      const res = importSave(JSON.stringify(payload));
      expect(res.ok).toBe(false);
      expect(res.errorCode).toBe('CORRUPT_CHECKSUM');
    }

    // v0 downgrade attack with envelope-shaped payload
    expect(importSave(JSON.stringify({ state })).errorCode).toBe('UNSUPPORTED_SCHEMA');
    expect(importSave(JSON.stringify({ schemaVersion: 0, state, checksum: 'abc' })).errorCode).toBe(
      'UNSUPPORTED_SCHEMA'
    );
  });

  it('fails exportSave & saveToSlot on invalid cosmetics without overwriting existing slot', () => {
    const storage = createMemoryStorage();
    const valid = createInitialState('asher', 1);
    expect(saveToSlot(storage, 'slot_1', valid).ok).toBe(true);

    const bad = { ...valid, ownedCosmetics: ['powerup_cheat'] };
    expect(exportSave(bad, 'slot_1').errorCode).toBe('INVALID_COSMETIC_DETECTED');
    const overwriteAttempt = saveToSlot(storage, 'slot_1', bad);
    expect(overwriteAttempt.ok).toBe(false);
    expect(overwriteAttempt.errorCode).toBe('INVALID_COSMETIC_DETECTED');
    expect(loadFromSlot(storage, 'slot_1').data?.ownedCosmetics).toEqual([]);
  });

  it('strips unowned equippedCosmetics, rejects non-cosmetic category, sanitizes items/ledger/ledTheme/day & is deterministic', () => {
    const base = createInitialState('elliot', 7);
    // Reject unknown non-cosmetic category
    const badCatState = {
      ...base,
      equippedCosmetics: { powerup: 'powerup_revive' } as unknown as typeof base.equippedCosmetics
    };
    const badCat = importSave(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        checksum: fnv1aHex(JSON.stringify(badCatState)),
        state: badCatState
      })
    );
    expect(badCat.ok).toBe(false);
    expect(badCat.errorCode).toBe('INVALID_COSMETIC_DETECTED');

    // Sanitize unowned equipped cosmetic, float item qty, bad date, >2000 processedEventIds, invalid ledTheme, day > daysLimit
    const oldDaily = Array.from(
      { length: MAX_PROCESSED_EVENT_IDS + 20 },
      (_, i) => `daily_bounty_2025-01-01_old_${i}`
    );
    const weirdState = {
      ...base,
      day: 99,
      daysLimit: 30,
      mode: 'playing' as const,
      ownedCosmetics: ['cosmetic_hat_a'],
      equippedCosmetics: { hat: 'cosmetic_not_owned' },
      inventory: { ...base.inventory, items: { dog_toy: 1.5 } },
      treehouse: { ...base.treehouse, ledTheme: 'cosmetic_unowned_led' },
      dailyBounties: [
        {
          id: 'b1',
          title: 'Hoops',
          description: 'Play',
          dayGenerated: 1,
          progress: 0,
          target: 1,
          claimed: false,
          rewardDollars: 20,
          rewardXp: 20,
          actionType: 'minigame' as const
        }
      ],
      coinLedger: {
        ...base.coinLedger,
        lastSeenUtcDate: '9999-99-99',
        processedEventIds: ['act_complete_1', ...oldDaily]
      }
    };
    // Run pruning test with a valid lastSeenUtcDate as well
    const importedBadDate = importSave(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        checksum: fnv1aHex(JSON.stringify(weirdState)),
        state: weirdState
      })
    );
    expect(importedBadDate.ok).toBe(true);
    expect(importedBadDate.data?.savedAtUtc).toBe(DEFAULT_SAVED_AT_UTC);
    expect(importedBadDate.data?.state.equippedCosmetics.hat).toBeUndefined();
    expect(importedBadDate.data?.state.inventory.items.dog_toy).toBe(1);
    expect(importedBadDate.data?.state.coinLedger.lastSeenUtcDate).toBe('2025-01-01');
    expect(importedBadDate.data?.state.treehouse.ledTheme).toBe('default_warm');
    expect(importedBadDate.data?.state.day).toBe(31);
    expect(importedBadDate.data?.state.mode).toBe('game_over');
    expect(importedBadDate.data?.state.dailyBounties[0]?.actionType).toBe('minigame');

    expect(importSave('{}').ok).toBe(false);
    expect(importSave('{"junk":1}').ok).toBe(false);

    const withValidDate = {
      ...weirdState,
      coinLedger: {
        ...weirdState.coinLedger,
        lastSeenUtcDate: '2026-12-29'
      }
    };
    const importedPruned = importSave(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        checksum: fnv1aHex(JSON.stringify(withValidDate)),
        state: withValidDate
      })
    );
    expect(importedPruned.ok).toBe(true);
    expect(importedPruned.data?.state.coinLedger.processedEventIds.length).toBeLessThanOrEqual(
      MAX_PROCESSED_EVENT_IDS
    );
    expect(importedPruned.data?.state.coinLedger.processedEventIds).toContain('act_complete_1');
  });

  it('computes utf8ByteLength for lone high surrogates matching Buffer.byteLength', () => {
    const samples = ['hello', '😀', '\ud800', '\ud800a', '\ud800\ud800', 'a\ud800😀b'];
    for (const sample of samples) {
      expect(utf8ByteLength(sample)).toBe(Buffer.byteLength(sample, 'utf8'));
    }
  });

  it('derives max valid lastSeenUtcDate on corrupt value, prunes before capping at 2500, validates spotId, and handles null-proto slotId', () => {
    const base = createInitialState('asher', 1);
    const oldDaily = Array.from(
      { length: 2550 },
      (_, i) => `daily_bounty_2025-01-01_old_${i}`
    );
    const state = {
      ...base,
      foodRatings: [
        { spotId: 'bp_valid', spotName: 'Valid', category: 'burger', rating: 5 as const, note: 'good', visits: 1, dayRated: 1 },
        { spotId: 'BAD SPOT!', spotName: 'Bad', category: 'burger', rating: 5 as const, note: 'bad', visits: 1, dayRated: 1 },
        { spotId: '__proto__', spotName: 'Proto', category: 'burger', rating: 5 as const, note: 'bad', visits: 1, dayRated: 1 }
      ],
      coinLedger: {
        processedEventIds: [...oldDaily, 'act_complete_1'],
        dailyBonusDates: ['2026-12-20'],
        dailyBountyCounts: { '2026-12-25': 1 },
        dailyBountyCoins: { '2026-12-29': 10 },
        lastSeenUtcDate: '9999-99-99',
        totalEarned: 100
      }
    };
    const res = importSave(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        checksum: fnv1aHex(JSON.stringify(state)),
        state
      })
    );
    expect(res.ok).toBe(true);
    expect(res.data?.state.coinLedger.lastSeenUtcDate).toBe('2026-12-29');
    expect(res.data?.state.coinLedger.processedEventIds.length).toBeLessThanOrEqual(2500);
    expect(res.data?.state.coinLedger.processedEventIds).toContain('act_complete_1');
    expect(res.data?.state.foodRatings.map((f) => f.spotId)).toEqual(['bp_valid']);

    const storage = createMemoryStorage();
    const nullProtoSlot = Object.create(null) as unknown as 'slot_1';
    expect(loadFromSlot(storage, nullProtoSlot).ok).toBe(false);
    expect(deleteSlot(storage, nullProtoSlot).ok).toBe(false);
  });

  it('derives max valid UTC date from processedEventIds & earlier valid dates, filters dailyBonusDates before cap, and keeps newest tail (Iter 4)', () => {
    const base = createInitialState('asher', 1);
    const stale3000 = Array.from({ length: 3000 }, (_, i) => `daily_bounty_2025-01-01_s_${i}`);
    const fresh100 = Array.from({ length: 100 }, (_, i) => `daily_bounty_2026-12-29_f_${i}`);
    const invalidDates = Array.from({ length: 500 }, (_, i) => `bad-${i}`);

    const s1 = {
      ...base,
      coinLedger: {
        processedEventIds: [...stale3000, ...fresh100],
        dailyBonusDates: [...invalidDates, '2026-12-29'],
        dailyBountyCounts: {},
        dailyBountyCoins: {},
        lastSeenUtcDate: '9999-99-99',
        totalEarned: 0
      }
    };
    const r1 = importSave(
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, checksum: fnv1aHex(JSON.stringify(s1)), state: s1 })
    );
    expect(r1.ok).toBe(true);
    expect(r1.data?.state.coinLedger.lastSeenUtcDate).toBe('2026-12-29');
    expect(r1.data?.state.coinLedger.dailyBonusDates).toEqual(['2026-12-29']);
    expect(r1.data?.state.coinLedger.processedEventIds.length).toBeLessThanOrEqual(2500);
    expect(r1.data?.state.coinLedger.processedEventIds).toContain('daily_bounty_2026-12-29_f_99');
    expect(r1.data?.state.coinLedger.processedEventIds).toContain('daily_bounty_2026-12-29_f_0');

    // Empty date maps + corrupt lastSeenUtcDate derives solely from processedEventIds
    const s2 = {
      ...base,
      coinLedger: {
        processedEventIds: [...stale3000, ...fresh100],
        dailyBonusDates: [],
        dailyBountyCounts: {},
        dailyBountyCoins: {},
        lastSeenUtcDate: '9999-99-99',
        totalEarned: 0
      }
    };
    const r2 = importSave(
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, checksum: fnv1aHex(JSON.stringify(s2)), state: s2 })
    );
    expect(r2.ok).toBe(true);
    expect(r2.data?.state.coinLedger.lastSeenUtcDate).toBe('2026-12-29');
    expect(r2.data?.state.coinLedger.processedEventIds).toContain('daily_bounty_2026-12-29_f_0');

    // Earlier valid lastSeenUtcDate advances to recorded max; 2600 perm + 100 fresh keeps ALL permanent IDs + fresh daily IDs
    const perm2600 = Array.from({ length: 2600 }, (_, i) => `quest_main_p_${i}`);
    const s3 = {
      ...base,
      coinLedger: {
        processedEventIds: [...perm2600, ...fresh100],
        dailyBonusDates: [],
        dailyBountyCounts: {},
        dailyBountyCoins: {},
        lastSeenUtcDate: '2026-01-01',
        totalEarned: 0
      }
    };
    const r3 = importSave(
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, checksum: fnv1aHex(JSON.stringify(s3)), state: s3 })
    );
    expect(r3.ok).toBe(true);
    expect(r3.data?.state.coinLedger.lastSeenUtcDate).toBe('2026-12-29');
    expect(r3.data?.state.coinLedger.processedEventIds.length).toBe(2700);
    expect(r3.data?.state.coinLedger.processedEventIds).toContain('quest_main_p_0');
    expect(r3.data?.state.coinLedger.processedEventIds).toContain('quest_main_p_2599');
    expect(r3.data?.state.coinLedger.processedEventIds).toContain('daily_bounty_2026-12-29_f_99');
    expect(r3.data?.state.coinLedger.processedEventIds).toContain('daily_bounty_2026-12-29_f_0');
  });

  it('sorts dailyBonusDates before slice(-500), keeps perm + fresh near boundary, and blocks toString/valueOf/hasOwnProperty keys (Iter 5)', () => {
    const base = createInitialState('asher', 1);
    const oldDates500 = Array.from({ length: 500 }, (_, i) => {
      const y = 2020 + Math.floor(i / 250);
      const d = (i % 250) + 1;
      const m = Math.floor((d - 1) / 28) + 1;
      const day = ((d - 1) % 28) + 1;
      return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    });
    const unsortedDates = ['2026-12-29', ...oldDates500];
    const perm2450 = Array.from({ length: 2450 }, (_, i) => `quest_main_b_${i}`);
    const fresh100 = Array.from({ length: 100 }, (_, i) => `daily_bounty_2026-12-29_n_${i}`);
    const s = {
      ...base,
      coinLedger: {
        processedEventIds: [...perm2450, ...fresh100],
        dailyBonusDates: unsortedDates,
        dailyBountyCounts: {},
        dailyBountyCoins: {},
        lastSeenUtcDate: '2026-12-29',
        totalEarned: 0
      }
    };
    const res = importSave(
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, checksum: fnv1aHex(JSON.stringify(s)), state: s })
    );
    expect(res.ok).toBe(true);
    expect(res.data?.state.coinLedger.dailyBonusDates).toHaveLength(500);
    expect(res.data?.state.coinLedger.dailyBonusDates).toContain('2026-12-29');
    expect(res.data?.state.coinLedger.dailyBonusDates).not.toContain('2020-01-01');
    expect(res.data?.state.coinLedger.processedEventIds).toHaveLength(2500);
    expect(res.data?.state.coinLedger.processedEventIds).toContain('quest_main_b_0');
    expect(res.data?.state.coinLedger.processedEventIds).not.toContain('daily_bounty_2026-12-29_n_0');
    expect(res.data?.state.coinLedger.processedEventIds).toContain('daily_bounty_2026-12-29_n_50');
    expect(res.data?.state.coinLedger.processedEventIds).toContain('daily_bounty_2026-12-29_n_99');

    for (const badKey of ['toString', 'valueOf', 'hasOwnProperty']) {
      const payload = `{"schemaVersion":1,"checksum":"00000000","state":{"inventory":{"items":{"${badKey}":1}}}}`;
      expect(importSave(payload).errorCode).toBe('PROTOTYPE_POLLUTION_BLOCKED');
    }
  });

  it('drops corrupt daily_* IDs, caps perm < 2500 strictly at 2500 prioritizing fresh IDs, and allows overflow only at perm >= 2500 (Iter 6)', () => {
    const base = createInitialState('asher', 1);

    // 2499 perm + 1 valid fresh + corrupt daily_junk_* and daily_bounty_9999-99-99_s_*
    const perm2499 = Array.from({ length: 2499 }, (_, i) => `quest_main_c_${i}`);
    const s1 = {
      ...base,
      coinLedger: {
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
      }
    };
    const r1 = importSave(
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, checksum: fnv1aHex(JSON.stringify(s1)), state: s1 })
    );
    expect(r1.ok).toBe(true);
    const ids1 = r1.data?.state.coinLedger.processedEventIds ?? [];
    expect(ids1).toHaveLength(2500);
    expect(ids1).toContain('daily_bounty_2026-12-29_valid_1');
    expect(ids1).not.toContain('daily_junk_abc');
    expect(ids1).not.toContain('daily_bounty_9999-99-99_s_1');

    // 2400 perm + 100 fresh + 50 expired (placed after fresh) -> keeps all 2400 perm + all 100 fresh, drops expired
    const perm2400 = Array.from({ length: 2400 }, (_, i) => `quest_main_d_${i}`);
    const fresh100 = Array.from({ length: 100 }, (_, i) => `daily_bounty_2026-12-29_f_${i}`);
    const expired50 = Array.from({ length: 50 }, (_, i) => `daily_bounty_2025-01-01_e_${i}`);
    const s2 = {
      ...base,
      coinLedger: {
        processedEventIds: [...perm2400, ...fresh100, ...expired50],
        dailyBonusDates: [],
        dailyBountyCounts: {},
        dailyBountyCoins: {},
        lastSeenUtcDate: '2026-12-29',
        totalEarned: 0
      }
    };
    const r2 = importSave(
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, checksum: fnv1aHex(JSON.stringify(s2)), state: s2 })
    );
    expect(r2.ok).toBe(true);
    const ids2 = r2.data?.state.coinLedger.processedEventIds ?? [];
    expect(ids2).toHaveLength(2500);
    expect(ids2).toContain('daily_bounty_2026-12-29_f_0');
    expect(ids2).toContain('daily_bounty_2026-12-29_f_99');
    expect(ids2).not.toContain('daily_bounty_2025-01-01_e_49');

    // 2500 perm + 50 fresh + corrupt -> preserves all 2500 perm + 50 fresh, drops corrupt
    const perm2500 = Array.from({ length: 2500 }, (_, i) => `quest_main_e_${i}`);
    const fresh50 = Array.from({ length: 50 }, (_, i) => `daily_bounty_2026-12-29_o_${i}`);
    const s3 = {
      ...base,
      coinLedger: {
        processedEventIds: [...perm2500, 'daily_junk_bad', 'daily_bounty_9999-99-99_bad', ...fresh50],
        dailyBonusDates: [],
        dailyBountyCounts: {},
        dailyBountyCoins: {},
        lastSeenUtcDate: '2026-12-29',
        totalEarned: 0
      }
    };
    const r3 = importSave(
      JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, checksum: fnv1aHex(JSON.stringify(s3)), state: s3 })
    );
    expect(r3.ok).toBe(true);
    const ids3 = r3.data?.state.coinLedger.processedEventIds ?? [];
    expect(ids3).toHaveLength(2550);
    expect(ids3).toContain('quest_main_e_0');
    expect(ids3).toContain('quest_main_e_2499');
    expect(ids3).toContain('daily_bounty_2026-12-29_o_0');
    expect(ids3).not.toContain('daily_junk_bad');
    expect(ids3).not.toContain('daily_bounty_9999-99-99_bad');
  });

  it('rejects versioned non-envelope payloads from legacy v0 migration and omits undefined optional keys (M5 W4)', () => {
    for (const payload of [
      { version: 99, character: 'asher', day: 2, dollars: 50 },
      { version: 2, character: 'asher', day: 2, dollars: 50 },
      { version: 2, schemaVersion: 0, character: 'asher', dollars: 50 },
      { version: 0, character: 'asher', dollars: 50 }
    ]) {
      const res = importSave(JSON.stringify(payload));
      expect(res.ok, JSON.stringify(payload)).toBe(false);
      expect(res.errorCode, JSON.stringify(payload)).toBe('UNSUPPORTED_SCHEMA');
    }

    // Legitimate version-less legacy v0 payload still migrates cleanly
    const legRes = importSave(JSON.stringify({ character: 'asher', day: 2, dollars: 75 }));
    expect(legRes.ok).toBe(true);
    expect(legRes.data?.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(legRes.data?.state.dollars).toBe(75);

    // Valid v1 envelope with version: 1 and schemaVersion: 1 still imports cleanly
    const validExp = exportSave(createInitialState('elliot', 5), 'slot_1');
    expect(validExp.ok).toBe(true);
    expect(importSave(validExp.data!).ok).toBe(true);

    // Optional foodRatings fields omitted when absent -> structuredClone === JSON roundtrip
    const base = createInitialState('asher', 3);
    const withRating = {
      ...base,
      foodRatings: [
        {
          spotId: 'bp_clone_check',
          spotName: 'Clone Burger',
          category: 'burger',
          rating: 4 as const,
          note: 'Good',
          visits: 1,
          dayRated: 2
        }
      ]
    };
    const ratingExp = JSON.stringify({
      schemaVersion: SAVE_SCHEMA_VERSION,
      checksum: fnv1aHex(JSON.stringify(withRating)),
      state: withRating
    });
    const ratingImp = importSave(ratingExp);
    expect(ratingImp.ok).toBe(true);
    const importedRating = ratingImp.data!.state.foodRatings[0]!;
    expect(Object.prototype.hasOwnProperty.call(importedRating, 'favoriteItem')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(importedRating, 'skippedZucchini')).toBe(false);
    expect(structuredClone(ratingImp.data!.state)).toStrictEqual(
      JSON.parse(JSON.stringify(ratingImp.data!.state))
    );

    // Direct migrateLegacyV0 omits own-property lastSavedUtc -> structuredClone === JSON roundtrip
    const directLeg = migrateLegacyV0({ character: 'asher', bits: 10 });
    expect(directLeg.ok).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(directLeg.data!, 'lastSavedUtc')).toBe(false);
    expect(structuredClone(directLeg.data!)).toStrictEqual(
      JSON.parse(JSON.stringify(directLeg.data!))
    );
  });
});
