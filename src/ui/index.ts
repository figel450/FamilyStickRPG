import type { CanonicalMinigameId } from '../minigames/index';
import { MINIGAME_METADATA } from '../minigames/index';
import type { SaveSlotId, SaveSlotSummary } from '../engine/save';
import type {
  BattleActionInput,
  CharacterId,
  ContentRegistry,
  CosmeticCategory,
  CosmeticItem,
  DistrictId,
  EngineAction,
  GameState,
  MutatorId
} from '../engine/types';
import { getUiThemeVisual, type Renderer } from '../render/index';
import { getTimingRating, renderBattleUi } from './battleUI';
import {
  buildBurgerPalloozaEntry,
  buildFreezeDriedEntry,
  buildFuguExpressEntry,
  buildGaragePrinterEntry,
  buildHomeDepotEntry,
  buildRetroArcadeEntry,
  buildSlurpeeEntry,
  buildTreehouseEntry,
  renderDialogOverlay,
  type QueuedDialogEntry,
  type ShopDialogContext
} from './dialog';
import { clear, el, isTouchViewport, trapFocusOnTab } from './dom';
import {
  renderAchievementsDrawer,
  renderDexDrawer,
  renderInventoryDrawer,
  renderMapDrawer,
  renderQuestsDrawer,
  renderSavesDrawer,
  renderSkillsDrawer,
  type DexTab
} from './drawers';
import { createHud, type DrawerSlug } from './hud';
import {
  renderGameOverScreen,
  renderPauseScreen,
  renderSettingsDrawer,
  renderTitleScreen,
  renderWrappedScreen
} from './screens';
import { createTouchControls, type TouchDirection } from './touchControls';
import { isCosmeticBuyDisabled, renderWardrobeDrawer } from './wardrobe';
export { isCosmeticBuyDisabled };

export type AppScreen = 'title' | 'playing' | 'paused' | 'victory' | 'game_over';

export interface ActiveMinigameOverlayState {
  id: CanonicalMinigameId;
  title: string;
  hudSummary: ReadonlyArray<{ label: string; value: string }>;
}

export interface UiSnapshotState {
  screen: AppScreen;
  state: GameState;
  content: ContentRegistry;
  scBalance: number;
  ownedCosmetics: readonly string[];
  equippedCosmeticIds: readonly string[];
  dailyBonusClaimed: boolean;
  hasAutosave: boolean;
  saveSlots: readonly SaveSlotSummary[];
  saveError: string | null;
  saveStatus: string | null;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  interactLabel: string | null;
  activeMinigame: ActiveMinigameOverlayState | null;
  battleTimingPos: number;
  battleTurnLocked: boolean;
  gameOverReason?: string;
  toasts: readonly string[];
}

export interface UiCallbacks {
  onStartGame(character: CharacterId): void;
  onContinueAutosave(): void;
  onResume(): void;
  onPause(): void;
  onReturnToTitle(): void;
  onRetryGameOver(): void;
  onDispatch(action: EngineAction, opts?: { skipDialog?: boolean; skipAutosave?: boolean }): boolean;
  onBuyDirectItem(itemId: string): boolean;
  onLaunchMinigame(minigameId: string): void;
  onMinigameAction(type: string, payload?: unknown): void;
  onCancelMinigame(): void;
  onStartBattle(enemyId: string): void;
  onBattleAction(action: BattleActionInput): void;
  onFinishBattle(): void;
  onRetryBattle(enemyId: string): void;
  onClaimDailyBonus(): void;
  onBuyCosmetic(item: CosmeticItem): Promise<void>;
  onEquipCosmetic(item: CosmeticItem): void;
  onWardrobeVisibilityChange(open: boolean): void;
  onSaveSlot(slotId: SaveSlotId): void;
  onLoadSlot(slotId: SaveSlotId): void;
  onDeleteSlot(slotId: SaveSlotId): void;
  onExportSave(): void;
  onImportSaveFile(file: File): void;
  onMusicVolume(val: number): void;
  onSfxVolume(val: number): void;
  onToggleMute(): void;
  onStartNgPlus(mutators: MutatorId[], initials: string): void;
  onInteract(): void;
  onTouchDir(dir: TouchDirection, active: boolean): void;
  onTouchActionPress(): void;
  onTouchActionRelease(): void;
}

export interface UiShell {
  render(snap: UiSnapshotState): void;
  pushDialog(entry: QueuedDialogEntry): void;
  pushDialogImmediate(entry: QueuedDialogEntry): void;
  pushDialogsImmediate(entries: QueuedDialogEntry[]): void;
  enqueueDialogs(entries: QueuedDialogEntry[]): void;
  clearDialogs(): void;
  resetShopCart(): void;
  openShop(shopId: string, snap: UiSnapshotState): void;
  openDrawer(slug: DrawerSlug, trigger?: HTMLElement | null): void;
  closeDrawer(): void;
  getOpenDrawer(): DrawerSlug | null;
  getActiveDialogSnapshot(): null | {
    id: string;
    speaker: string;
    title: string;
    body: string;
    optionCount: number;
    queueLength: number;
  };
  handleKeyDown(ev: KeyboardEvent): boolean;
  setWardrobeFeedback(fb: { text: string; kind: 'ok' | 'err' } | null): void;
  updateMinigameHudSummary(summary: ReadonlyArray<{ label: string; value: string }>): void;
  updateToasts(toasts: readonly string[]): void;
  updateBalance(balance: number): void;
  updateBattleTimingCursor(pos: number): void;
  destroy(): void;
}

/**
 * Ensures inFlightCosmetics lock is released whether invoke() throws synchronously or rejects asynchronously.
 */
export function runCosmeticPurchaseWithLock(
  inFlight: Set<string>,
  itemId: string,
  onStart: () => void,
  invoke: () => Promise<void>,
  onSettle: () => void
): Promise<void> | null {
  if (inFlight.has(itemId)) return null;
  inFlight.add(itemId);
  onStart();
  let promise: Promise<void>;
  try {
    promise = Promise.resolve(invoke());
  } catch (err) {
    inFlight.delete(itemId);
    onSettle();
    return Promise.reject(err);
  }
  return promise.finally(() => {
    inFlight.delete(itemId);
    onSettle();
  });
}

export function shouldKeepShopRefresh(queue: ReadonlyArray<{ id: string }>): boolean {
  return queue.some((d) => d.id.startsWith('shop_'));
}

export interface HoldActionTracker {
  start(): void;
  stop(fromPointerEnd?: boolean): void;
  handleClick(burstAction?: string): void;
  cleanup(): void;
  isHeld(): boolean;
  isClickSuppressed(): boolean;
}

/**
 * Tracks pointer-hold actions (e.g., Slurpee pour / fire hose spray) so unmount or
 * touchMode resize releases active holds without spamming idle stops, and clears
 * synthetic click suppression via a cleaned-up macrotask timer.
 */
export function createHoldActionTracker(
  startAction: string,
  stopAction: string,
  onEmit: (type: string, payload?: unknown) => void
): HoldActionTracker {
  let held = false;
  let disposed = false;
  let suppressClick = false;
  let clearTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  const clearTimerNow = (): void => {
    if (clearTimer !== null) {
      globalThis.clearTimeout(clearTimer);
      clearTimer = null;
    }
  };

  const start = (): void => {
    if (disposed) return;
    clearTimerNow();
    held = true;
    suppressClick = false;
    onEmit(startAction);
  };

  const stop = (fromPointerEnd = false): void => {
    if (disposed || !held) return;
    held = false;
    if (fromPointerEnd) {
      suppressClick = true;
      clearTimerNow();
      clearTimer = globalThis.setTimeout(() => {
        clearTimer = null;
        suppressClick = false;
      }, 0);
    }
    onEmit(stopAction);
  };

  const handleClick = (burstAction?: string): void => {
    if (disposed) return;
    if (suppressClick) {
      suppressClick = false;
      clearTimerNow();
      return;
    }
    if (burstAction) {
      onEmit(burstAction, undefined);
    }
  };

  const cleanup = (): void => {
    if (disposed) return;
    clearTimerNow();
    suppressClick = false;
    stop(false);
    disposed = true;
  };

  return {
    start,
    stop,
    handleClick,
    cleanup,
    isHeld: () => held,
    isClickSuppressed: () => suppressClick
  };
}

export function createUiShell(
  root: HTMLElement,
  renderer: Renderer,
  cb: UiCallbacks
): UiShell {
  const hud = createHud({
    onOpenDrawer: (slug, trigger) => openDrawer(slug, trigger),
    onPause: () => cb.onPause(),
    onInteract: () => cb.onInteract(),
    onSwitchSibling: () => {
      if (lastSnap) {
        const next = lastSnap.state.activeSibling === 'asher' ? 'elliot' : 'asher';
        cb.onDispatch({ type: 'switch_sibling', sibling: next });
      }
    }
  });

  const touch = createTouchControls({
    onDirectionChange: (dir, active) => cb.onTouchDir(dir, active),
    onActionPress: () => cb.onTouchActionPress(),
    onActionRelease: () => cb.onTouchActionRelease()
  });

  const screenLayer = el('div', { className: 'ui-layer-screen' });
  const battleLayer = el('div', { className: 'ui-layer-battle' });
  const minigameLayer = el('div', { className: 'ui-layer-minigame' });
  const drawerLayer = el('div', { className: 'ui-layer-drawer' });
  const dialogLayer = el('div', { className: 'ui-layer-dialog' });
  const toastLayer = el('div', { className: 'toast-stack', ariaHidden: false });

  root.appendChild(hud.element);
  root.appendChild(hud.minimapWrap);
  root.appendChild(hud.interactButton);
  root.appendChild(touch.element);
  root.appendChild(minigameLayer);
  root.appendChild(battleLayer);
  root.appendChild(drawerLayer);
  root.appendChild(screenLayer);
  root.appendChild(dialogLayer);
  root.appendChild(toastLayer);

  let destroyed = false;
  let lastSnap: UiSnapshotState | null = null;
  let openDrawerSlug: DrawerSlug | null = null;
  let returnFocusEl: HTMLElement | null = null;
  let activeDexTab: DexTab = 'cast';
  let selectedCosmeticCat: CosmeticCategory | 'all' = 'all';
  let wardrobeFeedback: { text: string; kind: 'ok' | 'err' } | null = null;
  const inFlightCosmetics = new Set<string>();
  let battleSubMenu: 'none' | 'item' | 'ally' = 'none';
  let wrappedInitials = '';
  let selectedMutators: MutatorId[] = [];
  let mathInputVal = '';
  const homeDepotCart = { nails: 0, screws: 0, lumber: 0, filament: 0 };

  const dialogQueue: QueuedDialogEntry[] = [];
  let lastShopRefreshId: string | null = null;
  let lastShopRenderKey = '';
  let lastRenderedThemeId = '';
  let mountedMinigameId: CanonicalMinigameId | null = null;
  let mountedMinigameTouchMode = false;
  let minigamePillsEl: HTMLElement | null = null;
  let lastMinigameSummaryKey = '';
  let minigameHoldCleanup: (() => void) | null = null;
  let lastDrawerKey = '';
  let lastBattleKey = '';
  let lastScreenKey = '';
  let lastToastsKey = '';

  function unmountMinigameHoldListeners(): void {
    if (minigameHoldCleanup) {
      minigameHoldCleanup();
      minigameHoldCleanup = null;
    }
  }

  function syncModalVisibility(): void {
    if (!lastSnap) return;
    const modalOpen = dialogQueue.length > 0 || Boolean(openDrawerSlug);
    const inOngoingBattle = lastSnap.state.activeBattle?.status === 'ongoing';
    const showWorldHud = lastSnap.screen === 'playing' && !lastSnap.activeMinigame && !lastSnap.state.activeBattle;
    hud.setVisible(lastSnap.screen === 'playing' && !lastSnap.activeMinigame, showWorldHud, !inOngoingBattle);
    hud.update(lastSnap.state, lastSnap.content, lastSnap.scBalance, showWorldHud && !modalOpen ? lastSnap.interactLabel : null);
    touch.setMinigameMode(Boolean(lastSnap.activeMinigame));
    touch.setVisible(lastSnap.screen === 'playing' && !lastSnap.state.activeBattle && !modalOpen);
  }

  function formatSummaryKey(summary: ReadonlyArray<{ label: string; value: string }>): string {
    return summary.map((item) => `${item.label}:${item.value}`).join('\u0000');
  }

  function updateMinigameHudSummary(summary: ReadonlyArray<{ label: string; value: string }>): void {
    if (destroyed || !minigamePillsEl) return;
    const nextKey = formatSummaryKey(summary);
    if (nextKey === lastMinigameSummaryKey) return;
    lastMinigameSummaryKey = nextKey;
    clear(minigamePillsEl);
    for (const item of summary) {
      minigamePillsEl.appendChild(
        el('span', { className: 'minigame-pill', text: `${item.label}: ${item.value}` })
      );
    }
  }

  function updateToasts(toasts: readonly string[]): void {
    if (destroyed) return;
    const nextKey = toasts.join('\u0000');
    if (nextKey === lastToastsKey) return;
    lastToastsKey = nextKey;
    clear(toastLayer);
    for (const msg of toasts) {
      toastLayer.appendChild(el('div', { className: 'toast-item', role: 'status', text: msg }));
    }
  }

  function updateBalance(balance: number): void {
    if (destroyed) return;
    const finiteBalance = typeof balance === 'number' && Number.isFinite(balance) && balance >= 0;
    const displayBalance = finiteBalance ? Math.round(balance) : 0;
    if (lastSnap) {
      lastSnap = { ...lastSnap, scBalance: finiteBalance ? balance : 0 };
    }
    hud.updateBalance(finiteBalance ? balance : 0);
    if (openDrawerSlug === 'wardrobe') {
      const balChip = drawerLayer.querySelector<HTMLElement>('.wardrobe-balance-chip');
      if (balChip) {
        balChip.textContent = `Balance: ${displayBalance} SC`;
      }
      const cards = drawerLayer.querySelectorAll<HTMLElement>('[data-testid^="cosmetic-card-"]');
      for (const card of Array.from(cards)) {
        const id = card.getAttribute('data-cosmetic-id');
        const price = Number(card.getAttribute('data-price') ?? '0');
        if (!id) continue;
        const buyBtn = card.querySelector<HTMLButtonElement>(`[data-testid="cosmetic-buy-${id}"]`);
        if (buyBtn) {
          buyBtn.disabled = isCosmeticBuyDisabled(balance, price, inFlightCosmetics.has(id));
        }
      }
    }
    if (lastSnap?.screen === 'victory') {
      const scVal = screenLayer.querySelector<HTMLElement>('.wrapped-sc-value');
      if (scVal) {
        scVal.textContent = `${displayBalance} SC`;
      }
    }
  }

  function getShopRenderKey(shopId: string, snap: UiSnapshotState): string {
    const s = snap.state;
    const invKeys = Object.keys(s.inventory.items).sort().map((k) => `${k}:${s.inventory.items[k]}`).join(',');
    const th = s.treehouse;
    const cartKey = `${homeDepotCart.nails},${homeDepotCart.screws},${homeDepotCart.lumber},${homeDepotCart.filament}`;
    return `${shopId}|${Math.round(s.dollars)}|${s.activeSibling}|${s.inventory.nails},${s.inventory.screws},${s.inventory.lumber},${s.inventory.materials['filament'] ?? 0}|${invKeys}|${s.printsCompleted.join(',')}|${th.stage},${th.hasCouch},${th.hasTV},${th.hasLEDs},${th.hasCableClips},${th.hasAmsRiser},${th.hasA1MiniDesk}|${s.foodRatings.map((r) => `${r.spotId}:${r.rating}`).join(',')}|${Boolean(s.flags['boss_defeated_evil_hamburger_part1'])}|${cartKey}`;
  }

  function getDrawerRenderKey(slug: DrawerSlug, snap: UiSnapshotState): string {
    const s = snap.state;
    switch (slug) {
      case 'wardrobe':
        return [
          'wardrobe',
          selectedCosmeticCat,
          snap.dailyBonusClaimed ? 1 : 0,
          wardrobeFeedback?.kind ?? '',
          wardrobeFeedback?.text ?? '',
          Array.from(inFlightCosmetics).sort().join(','),
          Array.from(new Set([...s.ownedCosmetics, ...snap.ownedCosmetics])).sort().join(','),
          [...snap.equippedCosmeticIds].sort().join(',')
        ].join('|');
      case 'quests':
        return `quests|${s.day}|${s.currentAct}|${s.completedActs.join(',')}|${Object.entries(s.quests).map(([k, v]) => `${k}:${v.status}`).join(',')}|${s.dailyBounties.map((b) => `${b.id}:${b.progress}:${b.claimed ? 1 : 0}`).join(',')}`;
      case 'skills':
        return `skills|${s.level}|${s.skillPoints}|${s.unlockedSkills.join(',')}`;
      case 'map':
        return `map|${s.district}|${s.completedActs.join(',')}`;
      case 'inventory':
        return `inventory|${s.inventory.nails},${s.inventory.screws},${s.inventory.lumber}|${Object.entries(s.inventory.materials).sort().map(([k, v]) => `${k}:${v}`).join(',')}|${Object.entries(s.inventory.items).sort().map(([k, v]) => `${k}:${v}`).join(',')}|${s.buffs.dogToyCooldownMinutes}`;
      case 'dex':
        return `dex|${activeDexTab}|${s.collectibles.join(',')}|${s.printsCompleted.join(',')}|${s.foodRatings.length}|${s.talkedNpcs.length}|${s.defeatedEnemies.join(',')}`;
      case 'achievements':
        return `achievements|${s.achievements.join(',')}|${s.statsHistory.totalBattlesWon}|${s.printsCompleted.length}`;
      case 'saves':
        return `saves|${snap.screen !== 'title' ? 1 : 0}|${snap.saveError ?? ''}|${snap.saveStatus ?? ''}|${snap.saveSlots.map((sl) => `${sl.slotId}:${sl.empty ? 0 : 1}:${sl.corrupt ? 1 : 0}:${sl.savedAtUtc ?? ''}:${sl.day ?? 0}:${sl.level ?? 0}`).join(',')}`;
      case 'settings':
        return `settings|${snap.musicVolume}|${snap.sfxVolume}|${snap.muted ? 1 : 0}`;
    }
  }

  function getBattleRenderKey(snap: UiSnapshotState): string {
    const b = snap.state.activeBattle;
    if (snap.screen !== 'playing' || !b || snap.activeMinigame) return 'none';
    const invKey = Object.entries(snap.state.inventory.items).sort().map(([k, v]) => `${k}:${v}`).join(',');
    return [
      b.enemyId,
      b.status,
      b.turn,
      b.activeSibling,
      Math.round(b.player.hp),
      Math.round(b.player.energy),
      Math.round(b.player.maxEnergy),
      Math.round(b.enemy.hp),
      b.tagGauge,
      b.allyCharges,
      b.pendingCrewCutscene ? 1 : 0,
      b.pendingMinigameHook ?? '',
      snap.battleTurnLocked ? 1 : 0,
      battleSubMenu,
      b.player.statuses.map((st) => `${st.id}:${st.turns}`).join(','),
      b.enemy.statuses.map((st) => `${st.id}:${st.turns}`).join(','),
      b.log.length,
      battleSubMenu === 'item' ? invKey : ''
    ].join('|');
  }

  function getScreenRenderKey(snap: UiSnapshotState): string {
    if (snap.screen === 'title') return `title|${snap.hasAutosave ? 1 : 0}`;
    if (snap.screen === 'game_over') return `game_over|${snap.state.day}|${snap.state.level}|${snap.gameOverReason ?? ''}`;
    if (snap.screen === 'victory') return `victory|${snap.state.day}|${snap.state.level}|${snap.state.treehouse.stage}|${snap.state.ngPlusLevel}|${selectedMutators.join(',')}`;
    return snap.screen;
  }

  function applyTheme(state: GameState, content: ContentRegistry): void {
    const themeId = state.equippedCosmetics.ui_theme ?? 'default';
    if (themeId === lastRenderedThemeId) return;
    lastRenderedThemeId = themeId;
    const spec = getUiThemeVisual(themeId, content.cosmetics);
    const style = document.documentElement.style;
    style.setProperty('--ui-panel-bg', spec.panelBg);
    style.setProperty('--ui-panel-border', spec.panelBorder);
    style.setProperty('--ui-accent', spec.accent);
    style.setProperty('--ui-text', spec.text);
    style.setProperty('--ui-glow', spec.glow);
  }

  function makeShopCtx(snap: UiSnapshotState): ShopDialogContext {
    return {
      state: snap.state,
      content: snap.content,
      homeDepotCart,
      onUpdateCart: (patch) => {
        Object.assign(homeDepotCart, patch);
        refreshShopDialog();
      },
      onCheckoutHomeDepot: () => {
        const total =
          homeDepotCart.nails * 2 +
          homeDepotCart.screws * 2 +
          homeDepotCart.lumber * 6 +
          homeDepotCart.filament * 12;
        if (total <= 0) return;
        const curState = lastSnap?.state ?? snap.state;
        if (curState.dollars < total) {
          // Bug #7 keepOpen: show alert dialog whose dismissal reopens Home Depot with cart intact!
          const cartSnapshot = { ...homeDepotCart };
          dialogQueue.shift();
          dialogQueue.unshift({
            id: 'home_depot_too_expensive',
            speaker: 'Apron Sam',
            title: 'Too Expensive!',
            body: `Not enough dollars! Cart total is $${total}, but you only have $${Math.round(curState.dollars)}. Adjust your cart or work a shift!`,
            portrait: 'home_depot_clerk',
            mood: 'warning',
            onDismiss: () => {
              Object.assign(homeDepotCart, cartSnapshot);
              if (lastSnap) {
                openShop('home_depot', lastSnap);
              }
            }
          });
          renderDialogLayer();
          return;
        }
        const items: Record<string, number> = {};
        if (homeDepotCart.filament > 0) items['filament'] = homeDepotCart.filament;
        const ok = cb.onDispatch({
          type: 'buy_home_depot_cart',
          cart: {
            nails: homeDepotCart.nails,
            screws: homeDepotCart.screws,
            lumber: homeDepotCart.lumber,
            items
          }
        });
        if (ok) {
          homeDepotCart.nails = 0;
          homeDepotCart.screws = 0;
          homeDepotCart.lumber = 0;
          homeDepotCart.filament = 0;
        }
        refreshShopDialog();
      },
      onDispatch: (action, opts) => {
        const ok = cb.onDispatch(action, opts);
        if (lastShopRefreshId) {
          refreshShopDialog();
        }
        return ok;
      },
      onBuyDirectItem: (itemId) => {
        const ok = cb.onBuyDirectItem(itemId);
        if (lastShopRefreshId) refreshShopDialog();
        return ok;
      },
      onLaunchMinigame: (minigameId) => {
        clearDialogs();
        cb.onLaunchMinigame(minigameId);
      },
      onStartBattle: (enemyId) => {
        clearDialogs();
        cb.onStartBattle(enemyId);
      },
      onPushDialog: (entry) => pushDialog(entry),
      onPushDialogImmediate: (entry) => pushDialogImmediate(entry),
      onClose: () => dismissCurrentDialog()
    };
  }

  function buildShopEntryById(shopId: string, snap: UiSnapshotState): QueuedDialogEntry | null {
    const ctx = makeShopCtx(snap);
    switch (shopId) {
      case 'home_depot': return buildHomeDepotEntry(ctx);
      case 'garage_printer_lab': return buildGaragePrinterEntry(ctx);
      case 'fugu_express': return buildFuguExpressEntry(ctx);
      case 'burger_pallooza': return buildBurgerPalloozaEntry(ctx);
      case 'freeze_dried_shop': return buildFreezeDriedEntry(ctx);
      case 'treehouse_build': return buildTreehouseEntry(ctx);
      case 'retro_arcade': return buildRetroArcadeEntry(ctx);
      case 'slurpee_shop': return buildSlurpeeEntry(ctx);
      default: return null;
    }
  }

  function refreshShopDialog(force = false): void {
    if (!lastSnap || !lastShopRefreshId) return;
    if (dialogQueue.length === 0) return;
    const head = dialogQueue[0]!;
    if (!head.id.startsWith('shop_')) return;
    const nextKey = getShopRenderKey(lastShopRefreshId, lastSnap);
    if (!force && nextKey === lastShopRenderKey && dialogLayer.firstChild) return;
    lastShopRenderKey = nextKey;
    const rebuilt = buildShopEntryById(lastShopRefreshId, lastSnap);
    if (rebuilt) {
      dialogQueue[0] = rebuilt;
      renderDialogLayer();
    }
  }

  function openShop(shopId: string, snap: UiSnapshotState): void {
    if (destroyed) return;
    lastSnap = snap;
    lastShopRefreshId = shopId;
    lastShopRenderKey = getShopRenderKey(shopId, snap);
    const entry = buildShopEntryById(shopId, snap);
    if (!entry) return;
    dialogQueue.length = 0;
    dialogQueue.push(entry);
    renderDialogLayer();
    syncModalVisibility();
  }

  function pushDialog(entry: QueuedDialogEntry): void {
    if (destroyed) return;
    dialogQueue.push(entry);
    renderDialogLayer();
    syncModalVisibility();
  }

  function pushDialogImmediate(entry: QueuedDialogEntry): void {
    if (destroyed) return;
    dialogQueue.unshift(entry);
    renderDialogLayer();
    syncModalVisibility();
  }

  function pushDialogsImmediate(entries: QueuedDialogEntry[]): void {
    if (destroyed || entries.length === 0) return;
    dialogQueue.unshift(...entries);
    renderDialogLayer();
    syncModalVisibility();
  }

  function resetShopCart(): void {
    homeDepotCart.nails = 0;
    homeDepotCart.screws = 0;
    homeDepotCart.lumber = 0;
    homeDepotCart.filament = 0;
  }

  function enqueueDialogs(entries: QueuedDialogEntry[]): void {
    if (destroyed || entries.length === 0) return;
    dialogQueue.push(...entries);
    renderDialogLayer();
    syncModalVisibility();
  }

  function dismissCurrentDialog(): void {
    if (dialogQueue.length === 0) return;
    const finished = dialogQueue.shift()!;
    if (!shouldKeepShopRefresh(dialogQueue)) {
      lastShopRefreshId = null;
      lastShopRenderKey = '';
    }
    if (finished.onDismiss) {
      finished.onDismiss();
    }
    if (dialogQueue.length > 0 && lastShopRefreshId && dialogQueue[0]?.id.startsWith('shop_')) {
      refreshShopDialog(true);
    } else {
      renderDialogLayer();
    }
    syncModalVisibility();
    if (dialogQueue.length === 0 && returnFocusEl) {
      try {
        returnFocusEl.focus();
      } catch {
        // ignore detached node
      }
      returnFocusEl = null;
    }
  }

  function clearDialogs(): void {
    if (destroyed) return;
    dialogQueue.length = 0;
    lastShopRefreshId = null;
    lastShopRenderKey = '';
    renderDialogLayer();
    syncModalVisibility();
  }

  function openDrawer(slug: DrawerSlug, trigger?: HTMLElement | null): void {
    if (destroyed) return;
    if (
      lastSnap?.state.activeBattle?.status === 'ongoing' &&
      (slug === 'map' || slug === 'wardrobe')
    ) {
      return;
    }
    const wasWardrobe = openDrawerSlug === 'wardrobe';
    openDrawerSlug = slug;
    lastDrawerKey = '';
    if (trigger) returnFocusEl = trigger;
    if (slug === 'wardrobe' && !wasWardrobe) {
      cb.onWardrobeVisibilityChange(true);
    } else if (slug !== 'wardrobe' && wasWardrobe) {
      cb.onWardrobeVisibilityChange(false);
    }
    if (lastSnap) {
      lastDrawerKey = getDrawerRenderKey(slug, lastSnap);
      renderDrawerLayer(lastSnap);
    }
    syncModalVisibility();
  }

  function closeDrawer(): void {
    if (destroyed || !openDrawerSlug) return;
    const wasWardrobe = openDrawerSlug === 'wardrobe';
    openDrawerSlug = null;
    lastDrawerKey = '';
    wardrobeFeedback = null;
    if (wasWardrobe) {
      cb.onWardrobeVisibilityChange(false);
    }
    clear(drawerLayer);
    syncModalVisibility();
    if (returnFocusEl) {
      try {
        returnFocusEl.focus();
      } catch {
        // ignore detached node
      }
      returnFocusEl = null;
    }
  }

  function renderDialogLayer(): void {
    clear(dialogLayer);
    if (!lastSnap || dialogQueue.length === 0) return;
    const current = dialogQueue[0]!;
    const overlay = renderDialogOverlay(
      current,
      dialogQueue.length,
      renderer,
      lastSnap.state,
      lastSnap.content,
      () => dismissCurrentDialog(),
      () => dismissCurrentDialog()
    );
    dialogLayer.appendChild(overlay);
    const dlgEl = overlay.querySelector<HTMLElement>('[data-testid="dialog-overlay"]');
    if (dlgEl) {
      const firstBtn = dlgEl.querySelector<HTMLElement>('button:not([disabled])');
      if (firstBtn && !current.customBody) {
        firstBtn.focus();
      } else {
        dlgEl.focus();
      }
    }
  }

  function renderMinigameLayer(snap: UiSnapshotState): void {
    if (snap.screen !== 'playing' || !snap.activeMinigame) {
      unmountMinigameHoldListeners();
      mountedMinigameId = null;
      mountedMinigameTouchMode = false;
      mathInputVal = '';
      minigamePillsEl = null;
      lastMinigameSummaryKey = '';
      clear(minigameLayer);
      return;
    }
    const mg = snap.activeMinigame;
    const meta = MINIGAME_METADATA[mg.id];
    const touchMode = isTouchViewport();

    // Keep controls & inputs mounted while active minigame ID and touch mode are unchanged!
    if (
      mountedMinigameId === mg.id &&
      mountedMinigameTouchMode === touchMode &&
      minigameLayer.firstChild &&
      minigamePillsEl
    ) {
      updateMinigameHudSummary(mg.hudSummary);
      return;
    }

    const switchingMinigame = mountedMinigameId !== null && mountedMinigameId !== mg.id;
    unmountMinigameHoldListeners();
    if (switchingMinigame) {
      mathInputVal = '';
    }
    clear(minigameLayer);
    mountedMinigameId = mg.id;
    mountedMinigameTouchMode = touchMode;
    lastMinigameSummaryKey = '';

    const pills = el('div', { className: 'minigame-pills' });
    minigamePillsEl = pills;
    updateMinigameHudSummary(mg.hudSummary);

    const headerBar = el('div', { className: 'minigame-bar' }, [
      el('div', { className: 'minigame-title', text: mg.title }),
      pills,
      el('button', {
        type: 'button',
        className: 'btn-danger btn-sm',
        ariaLabel: 'Exit minigame',
        on: { click: () => cb.onCancelMinigame() }
      }, ['Exit'])
    ]);

    const holdCleanups: Array<() => void> = [];
    const registerWindowRelease = (handler: () => void): void => {
      if (typeof window === 'undefined') return;
      window.addEventListener('pointerup', handler);
      window.addEventListener('pointercancel', handler);
      holdCleanups.push(() => {
        window.removeEventListener('pointerup', handler);
        window.removeEventListener('pointercancel', handler);
      });
    };

    const controlsKids: HTMLElement[] = [];
    if (mg.id === 'dog_chase') {
      controlsKids.push(
        el('button', {
          type: 'button',
          className: 'btn-primary btn-sm',
          ariaLabel: 'Jump over fence',
          on: { click: () => cb.onMinigameAction('jump') }
        }, ['Jump']),
        el('button', {
          type: 'button',
          className: 'btn-accent btn-sm',
          testId: 'mg-dogtoy-throw',
          ariaLabel: 'Throw Squeaky Dog Toy',
          on: { click: () => cb.onMinigameAction('throw_toy') }
        }, ['Throw Dog Toy'])
      );
    } else if (mg.id === 'fire_rescue') {
      const sprayHold = createHoldActionTracker('spray_start', 'spray_stop', (t, p) =>
        cb.onMinigameAction(t, p)
      );
      registerWindowRelease(() => sprayHold.stop(false));
      holdCleanups.push(() => sprayHold.cleanup());
      controlsKids.push(
        el('button', {
          type: 'button',
          className: 'btn-danger btn-sm',
          testId: 'mg-911-tap',
          ariaLabel: 'Dial 911 tap',
          on: { click: () => cb.onMinigameAction('tap_911') }
        }, ['911 Tap!']),
        el('button', {
          type: 'button',
          className: 'btn-primary btn-sm',
          ariaLabel: 'Spray hose burst',
          on: {
            pointerdown: () => sprayHold.start(),
            pointerup: () => sprayHold.stop(true),
            pointerleave: () => sprayHold.stop(false),
            pointercancel: () => sprayHold.stop(false),
            click: () => sprayHold.handleClick('spray_burst')
          }
        }, ['Spray Hose'])
      );
    } else if (mg.id === 'target_math') {
      const numInput = el('input', {
        type: 'number',
        value: mathInputVal,
        placeholder: 'Answer',
        testId: 'mg-math-input',
        ariaLabel: 'Math answer',
        style: { width: '100px' },
        on: {
          input: (ev) => {
            mathInputVal = (ev.target as HTMLInputElement).value;
          },
          keydown: (ev) => {
            const ke = ev as KeyboardEvent;
            if (ke.key === 'Enter') {
              ke.preventDefault();
              cb.onMinigameAction('answer', mathInputVal);
              mathInputVal = '';
              (ev.target as HTMLInputElement).value = '';
            }
          }
        }
      });
      controlsKids.push(
        numInput,
        el('button', {
          type: 'button',
          className: 'btn-success btn-sm',
          ariaLabel: 'Submit math answer',
          on: {
            click: () => {
              cb.onMinigameAction('answer', mathInputVal);
              mathInputVal = '';
              (numInput as HTMLInputElement).value = '';
            }
          }
        }, ['Submit']),
        ...[0, 1, 2, 3].map((idx) =>
          el('button', {
            type: 'button',
            className: 'btn-sm',
            ariaLabel: `Choice ${idx + 1}`,
            on: { click: () => cb.onMinigameAction('select_choice', idx) }
          }, [`#${idx + 1}`])
        )
      );
    } else if (mg.id === 'basketball') {
      controlsKids.push(
        el('button', {
          type: 'button',
          className: 'btn-accent btn-sm',
          ariaLabel: 'Shoot basketball',
          on: { click: () => cb.onMinigameAction('shoot') }
        }, ['Shoot!'])
      );
    } else if (mg.id === 'home_depot_shift') {
      for (const bin of ['nails', 'screws', 'lumber', 'filament'] as const) {
        controlsKids.push(
          el('button', {
            type: 'button',
            className: 'btn-sm',
            ariaLabel: `Pick ${bin} bin`,
            on: { click: () => cb.onMinigameAction('pick_bin', bin) }
          }, [bin.charAt(0).toUpperCase() + bin.slice(1)])
        );
      }
    } else if (mg.id === 'burger_tour') {
      controlsKids.push(
        el('button', {
          type: 'button',
          className: 'btn-primary btn-sm',
          ariaLabel: 'Rate 5/5 Awesome sauce',
          on: { click: () => cb.onMinigameAction('rate', 5) }
        }, ['Rate 5/5']),
        el('button', {
          type: 'button',
          className: 'btn-accent btn-sm',
          ariaLabel: 'Skip the Zucchini bluff',
          on: { click: () => cb.onMinigameAction('start_bluff') }
        }, ['Zucchini Bluff']),
        el('button', {
          type: 'button',
          className: 'btn-success btn-sm',
          ariaLabel: 'Finish Burger Tour',
          on: { click: () => cb.onMinigameAction('finish_tour') }
        }, ['Finish Tour'])
      );
    } else if (mg.id === 'slurpee_run') {
      const pourHold = createHoldActionTracker('pour_start', 'pour_stop', (t, p) =>
        cb.onMinigameAction(t, p)
      );
      registerWindowRelease(() => pourHold.stop(false));
      holdCleanups.push(() => pourHold.cleanup());
      controlsKids.push(
        el('button', {
          type: 'button',
          className: 'btn-primary btn-sm',
          ariaLabel: 'Hold to pour Slurpee',
          on: {
            pointerdown: () => pourHold.start(),
            pointerup: () => pourHold.stop(false),
            pointerleave: () => pourHold.stop(false),
            pointercancel: () => pourHold.stop(false)
          }
        }, ['Hold Pour']),
        el('button', {
          type: 'button',
          className: 'btn-accent btn-sm',
          ariaLabel: 'Next Slurpee flavor',
          on: { click: () => cb.onMinigameAction('next_flavor') }
        }, ['Next Flavor'])
      );
    } else if (mg.id === 'print_lab') {
      controlsKids.push(
        el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Next screw', on: { click: () => cb.onMinigameAction('next_screw') } }, ['Next Screw']),
        el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Decrease nozzle temp', on: { click: () => cb.onMinigameAction('adjust_temp', -5) } }, ['- Temp']),
        el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Increase nozzle temp', on: { click: () => cb.onMinigameAction('adjust_temp', 5) } }, ['+ Temp']),
        el('button', { type: 'button', className: 'btn-success btn-sm', ariaLabel: 'Confirm calibration step', on: { click: () => cb.onMinigameAction('confirm') } }, ['Confirm'])
      );
    } else if (mg.id === 'circuit_puzzle') {
      controlsKids.push(
        el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Toggle selected node', on: { click: () => cb.onMinigameAction('toggle_selected') } }, ['Toggle']),
        el('button', { type: 'button', className: 'btn-success btn-sm', ariaLabel: 'Test circuit', on: { click: () => cb.onMinigameAction('test_circuit') } }, ['Test Circuit']),
        el('button', { type: 'button', className: 'btn-ghost btn-sm', ariaLabel: 'Reset stage', on: { click: () => cb.onMinigameAction('reset_stage') } }, ['Reset'])
      );
    } else if (mg.id === 'supreme_court') {
      for (let i = 0; i < 3; i += 1) {
        controlsKids.push(
          el('button', {
            type: 'button',
            className: 'btn-primary btn-sm',
            ariaLabel: `Rebuttal option ${i + 1}`,
            on: { click: () => cb.onMinigameAction('select_rebuttal', i) }
          }, [`Rebuttal ${i + 1}`])
        );
      }
    } else if (mg.id === 'park_games') {
      controlsKids.push(
        el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Play Braves Batting', on: { click: () => cb.onMinigameAction('select_game', 'braves') } }, ['Braves']),
        el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Play Puttshack Golf', on: { click: () => cb.onMinigameAction('select_game', 'puttshack') } }, ['Puttshack']),
        el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Play Chess Gazebo', on: { click: () => cb.onMinigameAction('select_game', 'chess') } }, ['Chess']),
        el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Play Voxel Dig', on: { click: () => cb.onMinigameAction('select_game', 'minecraft') } }, ['Voxel']),
        el('button', { type: 'button', className: 'btn-accent btn-sm', ariaLabel: 'Swing bat', on: { click: () => cb.onMinigameAction('swing') } }, ['Swing']),
        el('button', { type: 'button', className: 'btn-primary btn-sm', ariaLabel: 'Putt golf ball', on: { click: () => cb.onMinigameAction('putt') } }, ['Putt']),
        el('button', { type: 'button', className: 'btn-success btn-sm', ariaLabel: 'Finish Park Hub', on: { click: () => cb.onMinigameAction('finish_hub') } }, ['Finish'])
      );
    } else if (mg.id === 'retro_doom_egg') {
      controlsKids.push(
        el('button', { type: 'button', className: 'btn-danger btn-sm', ariaLabel: 'Fire blaster', on: { click: () => cb.onMinigameAction('fire') } }, ['Fire']),
        el('button', { type: 'button', className: 'btn-primary btn-sm', ariaLabel: 'Swap ammo', on: { click: () => cb.onMinigameAction('switch_ammo') } }, ['Swap Ammo'])
      );
    }

    // Strict T2_MGCL_03: omit "Press SPACE" text in touch mode!
    const rawHint = touchMode ? meta.controlsHintTouch : meta.controlsHintDesktop;
    const safeHint = touchMode ? rawHint.replace(/press\s+space/gi, 'Tap') : rawHint;
    controlsKids.push(el('div', { className: 'minigame-hint', text: safeHint }));

    const overlay = el('section', {
      className: touchMode ? 'minigame-overlay has-touch-controls' : 'minigame-overlay',
      testId: 'minigame-overlay',
      role: 'region',
      ariaLabel: `${mg.title} minigame`
    }, [headerBar, el('div', { className: 'minigame-controls' }, controlsKids)]);

    if (holdCleanups.length > 0) {
      minigameHoldCleanup = () => {
        for (const fn of holdCleanups) fn();
      };
    }

    minigameLayer.appendChild(overlay);
  }

  function renderDrawerLayer(snap: UiSnapshotState): void {
    if (destroyed) return;
    clear(drawerLayer);
    if (!openDrawerSlug) return;
    switch (openDrawerSlug) {
      case 'quests':
        drawerLayer.appendChild(renderQuestsDrawer({
          state: snap.state,
          content: snap.content,
          onClaimBounty: (bountyId) => cb.onDispatch({ type: 'claim_daily_bounty', bountyId }),
          onTurnInQuest: (questId) => cb.onDispatch({ type: 'turn_in_quest', questId }),
          onClose: () => closeDrawer()
        }));
        break;
      case 'skills':
        drawerLayer.appendChild(renderSkillsDrawer({
          state: snap.state,
          onUnlockSkill: (skillId) => cb.onDispatch({ type: 'unlock_skill', skillId }),
          onClose: () => closeDrawer()
        }));
        break;
      case 'map':
        drawerLayer.appendChild(renderMapDrawer({
          state: snap.state,
          content: snap.content,
          onFastTravel: (pinId) => {
            cb.onDispatch({ type: 'fast_travel', pinId });
            closeDrawer();
          },
          onDistrictTravel: (district: DistrictId) => {
            const dDef = snap.content.districts[district];
            if (dDef) {
              cb.onDispatch({ type: 'transfer_district', district, x: dDef.spawnX, y: dDef.spawnY });
            }
            closeDrawer();
          },
          onClose: () => closeDrawer()
        }));
        break;
      case 'inventory':
        drawerLayer.appendChild(renderInventoryDrawer({
          state: snap.state,
          onUseDogToy: () => cb.onDispatch({ type: 'use_dog_toy' }),
          onClose: () => closeDrawer()
        }));
        break;
      case 'dex':
        drawerLayer.appendChild(renderDexDrawer({
          state: snap.state,
          activeTab: activeDexTab,
          onSelectTab: (tab) => {
            activeDexTab = tab;
            if (lastSnap) renderDrawerLayer(lastSnap);
          },
          onClose: () => closeDrawer()
        }));
        break;
      case 'achievements':
        drawerLayer.appendChild(renderAchievementsDrawer({
          state: snap.state,
          onClose: () => closeDrawer()
        }));
        break;
      case 'wardrobe':
        drawerLayer.appendChild(renderWardrobeDrawer({
          state: snap.state,
          balance: snap.scBalance,
          ownedIds: snap.ownedCosmetics,
          equippedIds: snap.equippedCosmeticIds,
          dailyClaimed: snap.dailyBonusClaimed,
          inFlightIds: inFlightCosmetics,
          selectedCategory: selectedCosmeticCat,
          feedback: wardrobeFeedback,
          onSelectCategory: (cat) => {
            selectedCosmeticCat = cat;
            if (lastSnap) renderDrawerLayer(lastSnap);
          },
          onClaimDaily: () => cb.onClaimDailyBonus(),
          onBuy: (item) => {
            const p = runCosmeticPurchaseWithLock(
              inFlightCosmetics,
              item.id,
              () => {
                if (!destroyed && lastSnap && openDrawerSlug === 'wardrobe') {
                  lastDrawerKey = getDrawerRenderKey('wardrobe', lastSnap);
                  renderDrawerLayer(lastSnap);
                }
              },
              () => cb.onBuyCosmetic(item),
              () => {
                if (!destroyed && lastSnap && openDrawerSlug === 'wardrobe') {
                  lastDrawerKey = getDrawerRenderKey('wardrobe', lastSnap);
                  renderDrawerLayer(lastSnap);
                }
              }
            );
            if (p) {
              void p.catch(() => {
                // Keep UI responsive even if purchase callback throws synchronously
              });
            }
          },
          onEquip: (item) => cb.onEquipCosmetic(item),
          onClose: () => closeDrawer()
        }));
        break;
      case 'saves':
        drawerLayer.appendChild(renderSavesDrawer({
          slots: snap.saveSlots,
          hasActiveGame: snap.screen !== 'title',
          error: snap.saveError,
          statusMsg: snap.saveStatus,
          onSaveSlot: (slotId) => cb.onSaveSlot(slotId),
          onLoadSlot: (slotId) => cb.onLoadSlot(slotId),
          onDeleteSlot: (slotId) => cb.onDeleteSlot(slotId),
          onExport: () => cb.onExportSave(),
          onImportFile: (file) => cb.onImportSaveFile(file),
          onClose: () => closeDrawer()
        }));
        break;
      case 'settings':
        drawerLayer.appendChild(renderSettingsDrawer({
          musicVolume: snap.musicVolume,
          sfxVolume: snap.sfxVolume,
          muted: snap.muted,
          onMusicChange: (v) => cb.onMusicVolume(v),
          onSfxChange: (v) => cb.onSfxVolume(v),
          onToggleMute: () => cb.onToggleMute(),
          onClose: () => closeDrawer()
        }));
        break;
    }
  }

  function render(snap: UiSnapshotState): void {
    if (destroyed) return;
    const safeBalance =
      typeof snap.scBalance === 'number' && Number.isFinite(snap.scBalance) && snap.scBalance >= 0
        ? snap.scBalance
        : 0;
    const safeSnap = safeBalance === snap.scBalance ? snap : { ...snap, scBalance: safeBalance };
    snap = safeSnap;
    lastSnap = safeSnap;
    applyTheme(snap.state, snap.content);
    touch.syncTouchMode();

    const inOngoingBattle = snap.state.activeBattle?.status === 'ongoing';
    if (inOngoingBattle && (openDrawerSlug === 'map' || openDrawerSlug === 'wardrobe')) {
      closeDrawer();
    }
    const modalOpen = dialogQueue.length > 0 || Boolean(openDrawerSlug);
    const showWorldHud = snap.screen === 'playing' && !snap.activeMinigame && !snap.state.activeBattle;
    hud.setVisible(snap.screen === 'playing' && !snap.activeMinigame, showWorldHud, !inOngoingBattle);
    hud.update(snap.state, snap.content, snap.scBalance, showWorldHud && !modalOpen ? snap.interactLabel : null);
    touch.setMinigameMode(Boolean(snap.activeMinigame));
    touch.setVisible(snap.screen === 'playing' && !snap.state.activeBattle && !modalOpen);

    renderMinigameLayer(snap);

    const battleKey = getBattleRenderKey(snap);
    if (battleKey !== lastBattleKey) {
      lastBattleKey = battleKey;
      clear(battleLayer);
      if (battleKey !== 'none' && snap.state.activeBattle) {
        battleLayer.appendChild(renderBattleUi({
          state: snap.state,
          battle: snap.state.activeBattle,
          timingPos: snap.battleTimingPos,
          turnLocked: snap.battleTurnLocked,
          subMenu: battleSubMenu,
          onSetSubMenu: (m) => {
            battleSubMenu = m;
            if (lastSnap) render(lastSnap);
          },
          onAction: (action) => cb.onBattleAction(action),
          onFinishBattle: () => cb.onFinishBattle(),
          onRetryBattle: (enemyId) => cb.onRetryBattle(enemyId),
          onLaunchMinigameHook: (mgId) => cb.onLaunchMinigame(mgId)
        }));
      }
    }

    if (openDrawerSlug) {
      const nextDrawerKey = getDrawerRenderKey(openDrawerSlug, snap);
      if (nextDrawerKey !== lastDrawerKey || !drawerLayer.firstChild) {
        lastDrawerKey = nextDrawerKey;
        renderDrawerLayer(snap);
      } else if (openDrawerSlug === 'wardrobe') {
        updateBalance(snap.scBalance);
      }
    } else if (drawerLayer.firstChild) {
      lastDrawerKey = '';
      clear(drawerLayer);
    }

    const screenKey = getScreenRenderKey(snap);
    if (screenKey !== lastScreenKey || (snap.screen !== 'playing' && !screenLayer.firstChild)) {
      lastScreenKey = screenKey;
      clear(screenLayer);
      if (snap.screen === 'title') {
        screenLayer.appendChild(renderTitleScreen({
          hasAutosave: snap.hasAutosave,
          onStart: (char) => cb.onStartGame(char),
          onContinue: () => cb.onContinueAutosave(),
          onOpenSettings: () => openDrawer('settings'),
          onOpenSaves: () => openDrawer('saves')
        }));
      } else if (snap.screen === 'paused') {
        screenLayer.appendChild(renderPauseScreen({
          onResume: () => cb.onResume(),
          onHelp: () =>
            pushDialog({
              id: 'pause_help_guide',
              speaker: 'Treehouse Guide',
              title: 'How to Play',
              body: 'Move with WASD or Arrow keys and press E/Space/Enter to interact! Visit Mom (Kim) on the Front Porch for hugs & snacks, Dad (Kyle) inside GP Center for maker blueprints, and Grace Marietta Church on weekends with David, Will, Joey & Brian. Shani Coins are strictly cosmetics only!'
            }),
          onSettings: () => openDrawer('settings'),
          onSaves: () => openDrawer('saves'),
          onReturnToTitle: () => {
            closeDrawer();
            clearDialogs();
            cb.onReturnToTitle();
          }
        }));
      } else if (snap.screen === 'game_over') {
        screenLayer.appendChild(renderGameOverScreen({
          reason: snap.gameOverReason,
          day: snap.state.day,
          level: snap.state.level,
          onRetry: () => cb.onRetryGameOver(),
          onReturnToTitle: () => cb.onReturnToTitle()
        }));
      } else if (snap.screen === 'victory') {
        screenLayer.appendChild(renderWrappedScreen({
          state: snap.state,
          scBalance: snap.scBalance,
          initials: wrappedInitials,
          selectedMutators,
          onInitialsChange: (val) => { wrappedInitials = val; },
          onToggleMutator: (id, checked) => {
            selectedMutators = checked
              ? [...new Set([...selectedMutators, id])]
              : selectedMutators.filter((m) => m !== id);
          },
          onStartNgPlus: () => cb.onStartNgPlus(selectedMutators, wrappedInitials),
          onReturnToTitle: () => cb.onReturnToTitle()
        }));
      }
    } else if (snap.screen === 'victory') {
      const scVal = screenLayer.querySelector<HTMLElement>('.wrapped-sc-value');
      if (scVal) {
        scVal.textContent = `${Math.round(Number.isFinite(snap.scBalance) ? snap.scBalance : 0)} SC`;
      }
    }

    if (dialogQueue.length > 0 && lastShopRefreshId && dialogQueue[0]?.id.startsWith('shop_')) {
      refreshShopDialog();
    } else if (dialogQueue.length > 0) {
      // Keep active dialog alive without resetting scroll/input unless queue changed
      if (!dialogLayer.firstChild) renderDialogLayer();
    } else {
      clear(dialogLayer);
    }

    updateToasts(snap.toasts);
  }

  function handleKeyDown(ev: KeyboardEvent): boolean {
    const active = document.activeElement as HTMLElement | null;
    const typingInField =
      active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');

    // 1. Dialog focus trap & hotkeys (1-9, E, Q, Enter, Escape)
    if (dialogQueue.length > 0) {
      const dlgEl = dialogLayer.querySelector<HTMLElement>('[data-testid="dialog-overlay"]');
      if (ev.key === 'Tab' && dlgEl) {
        trapFocusOnTab(ev, dlgEl);
        return true;
      }
      if (ev.key === 'Escape' || ev.key.toLowerCase() === 'q') {
        ev.preventDefault();
        dismissCurrentDialog();
        return true;
      }
      if (!typingInField && ev.key >= '1' && ev.key <= '9') {
        const idx = Number(ev.key) - 1;
        const entry = dialogQueue[0];
        const opt = entry?.options?.[idx];
        if (opt && !opt.disabled) {
          ev.preventDefault();
          opt.onSelect();
          return true;
        }
      }
      if (!typingInField && (ev.key === 'Enter' || ev.key.toLowerCase() === 'e')) {
        const entry = dialogQueue[0];
        if (entry && (!entry.options || entry.options.length === 0) && !entry.customBody) {
          ev.preventDefault();
          dismissCurrentDialog();
          return true;
        }
        if (entry && entry.customBody && entry.id === 'home_depot_too_expensive') {
          ev.preventDefault();
          dismissCurrentDialog();
          return true;
        }
      }
      return true;
    }

    // 2. Drawer Escape close
    if (openDrawerSlug) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeDrawer();
        return true;
      }
      const drawerEl = drawerLayer.querySelector<HTMLElement>('[role="dialog"]');
      if (ev.key === 'Tab' && drawerEl) {
        trapFocusOnTab(ev, drawerEl);
        return true;
      }
      return false;
    }

    // 3. Minigame Escape exit
    if (lastSnap?.activeMinigame && ev.key === 'Escape') {
      ev.preventDefault();
      cb.onCancelMinigame();
      return true;
    }

    // 4. Global Escape pause toggle
    if (!typingInField && ev.key === 'Escape' && lastSnap) {
      if (lastSnap.screen === 'playing' && !lastSnap.state.activeBattle) {
        ev.preventDefault();
        cb.onPause();
        return true;
      }
      if (lastSnap.screen === 'paused') {
        ev.preventDefault();
        cb.onResume();
        return true;
      }
    }

    return false;
  }

  function updateBattleTimingCursor(pos: number): void {
    if (destroyed) return;
    const cursor = battleLayer.querySelector<HTMLElement>('.timing-cursor');
    if (cursor) {
      cursor.style.left = `${Math.min(98, Math.max(0, pos * 100))}%`;
    }
    const label = battleLayer.querySelector<HTMLElement>('.timing-bar-wrap .item-card-meta');
    if (label) {
      label.textContent = `Timing (${getTimingRating(pos).toUpperCase()}):`;
    }
  }

  return {
    render,
    pushDialog,
    pushDialogImmediate,
    pushDialogsImmediate,
    enqueueDialogs,
    clearDialogs,
    resetShopCart,
    openShop,
    openDrawer,
    closeDrawer,
    getOpenDrawer: () => openDrawerSlug,
    getActiveDialogSnapshot: () => {
      const head = dialogQueue[0];
      if (!head) return null;
      return {
        id: head.id,
        speaker: head.speaker,
        title: head.title || head.speaker,
        body: head.body,
        optionCount: head.options?.length ?? (head.customBody ? 0 : 1),
        queueLength: dialogQueue.length
      };
    },
    handleKeyDown,
    setWardrobeFeedback: (fb) => {
      if (destroyed) return;
      wardrobeFeedback = fb;
      if (lastSnap && openDrawerSlug === 'wardrobe') {
        lastDrawerKey = getDrawerRenderKey('wardrobe', lastSnap);
        renderDrawerLayer(lastSnap);
      }
    },
    updateMinigameHudSummary,
    updateToasts,
    updateBalance,
    updateBattleTimingCursor,
    destroy: () => {
      destroyed = true;
      openDrawerSlug = null;
      lastSnap = null;
      lastDrawerKey = '';
      dialogQueue.length = 0;
      lastShopRefreshId = null;
      lastShopRenderKey = '';
      minigamePillsEl = null;
      unmountMinigameHoldListeners();
      touch.destroy();
      clear(root);
    }
  };
}
