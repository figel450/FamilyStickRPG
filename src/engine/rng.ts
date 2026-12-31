export interface SeededRng {
  next(): number;
  nextInt(minInclusive: number, maxInclusive: number): number;
  nextRange(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
  getState(): number;
  setState(state: number): void;
}

/**
 * Deterministic 32-bit seed normalizer using FNV-1a for strings.
 */
export function normalizeSeed(seed: number | string | undefined): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const normalized = Math.trunc(seed) >>> 0;
    return normalized === 0 ? 0x6d2b79f5 : normalized;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash === 0 ? 0x6d2b79f5 : hash;
  }
  return 0x517cc1b7;
}

/**
 * Deterministic Mulberry32 PRNG — pure, zero global randomness usage.
 */
export function createRng(seed: number | string | undefined): SeededRng {
  return createRngFromState(normalizeSeed(seed));
}

export function createRngFromState(initialState: number): SeededRng {
  let state = initialState >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const nextInt = (minInclusive: number, maxInclusive: number): number => {
    const lo = Math.ceil(Math.min(minInclusive, maxInclusive));
    const hi = Math.floor(Math.max(minInclusive, maxInclusive));
    if (lo === hi) return lo;
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const nextRange = (min: number, max: number): number => {
    return min + next() * (max - min);
  };

  const chance = (probability: number): boolean => {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return next() < probability;
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new RangeError('Cannot pick from an empty array');
    }
    const idx = Math.floor(next() * items.length);
    const value = items[idx];
    if (value === undefined) {
      throw new RangeError('PRNG pick index out of bounds');
    }
    return value;
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy;
  };

  return {
    next,
    nextInt,
    nextRange,
    chance,
    pick,
    shuffle,
    getState: () => state >>> 0,
    setState: (nextState: number) => {
      state = nextState >>> 0;
    }
  };
}
