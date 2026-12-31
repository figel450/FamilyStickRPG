import type { StorageLike } from '../engine/types';
import type { PlatformAdapter } from './adapter';
import { LocalMockAdapter } from './localMock';
import {
  ShenanigansAdapter,
  ShenanigansUnavailableError,
  type WindowLike
} from './shenanigans';

export * from './adapter';
export * from './localMock';
export * from './shenanigans';

export interface CreatePlatformAdapterOptions {
  win?: WindowLike;
  storage?: StorageLike;
  handshakeTimeoutMs?: number;
  requestTimeoutMs?: number;
  initialLocalBalance?: number;
  forceMode?: 'local' | 'shenanigans';
  catalogPrices?: ReadonlyMap<string, number>;
}

/**
 * Auto-detects same-origin Shenanigans iframe handshake and cleanly falls back
 * to LocalMockAdapter when standalone or when the host shell does not respond.
 */
export async function createPlatformAdapter(
  options: CreatePlatformAdapterOptions = {}
): Promise<PlatformAdapter> {
  if (options.forceMode === 'local') {
    const local = new LocalMockAdapter({
      storage: options.storage,
      initialBalance: options.initialLocalBalance,
      catalogPrices: options.catalogPrices
    });
    await local.init();
    return local;
  }

  const win = options.win ?? (typeof window !== 'undefined' ? (window as unknown as WindowLike) : undefined);
  let inIframe = false;
  if (win) {
    try {
      inIframe = (win.parent as unknown) !== (win as unknown);
    } catch {
      inIframe = false;
      if (options.forceMode === 'shenanigans') {
        throw new ShenanigansUnavailableError('Unable to access parent window');
      }
    }
  }

  if (options.forceMode === 'shenanigans' || inIframe) {
    let adapter: ShenanigansAdapter | null = null;
    try {
      adapter = new ShenanigansAdapter({
        win,
        handshakeTimeoutMs: options.handshakeTimeoutMs,
        requestTimeoutMs: options.requestTimeoutMs,
        catalogPrices: options.catalogPrices
      });
      await adapter.init();
      return adapter;
    } catch (err) {
      try {
        adapter?.destroy();
      } catch {
        // Ignore teardown failures during fallback
      }
      if (options.forceMode === 'shenanigans') {
        throw err;
      }
    }
  }

  const fallback = new LocalMockAdapter({
    storage: options.storage,
    initialBalance: options.initialLocalBalance,
    catalogPrices: options.catalogPrices
  });
  await fallback.init();
  return fallback;
}
