import { createAudioEngine, type AudioEngine } from '../audio/index';
import { GAME_CONTENT } from '../content/index';
import {
  createInitialState,
  createRng,
  deleteSlot,
  exportSave,
  findInteractTarget,
  getActCoinEvent,
  getCollectibleCoinEvent,
  hydrateStarterQuests,
  importSave,
  listSlots,
  loadFromSlot,
  reduce,
  refreshDailyBounties,
  saveToSlot,
  type SaveSlotId,
  type SeededRng
} from '../engine/index';
import type {
  BattleActionInput,
  CharacterId,
  CosmeticItem,
  DialogueNode,
  EngineAction,
  EngineResult,
  GameState,
  MinigameResult,
  MutatorId,
  ShaniCoinEvent,
  StorageLike
} from '../engine/types';
import {
  createMinigame,
  hasMinigame,
  type CanonicalMinigameId,
  type MinigameController,
  type MinigameInputState
} from '../minigames/index';
import { createPlatformAdapter, type PlatformAdapter } from '../platform/index';
import {
  computeCanvasBackingSize,
  createRenderer,
  type Renderer
} from '../render/index';
import type { QueuedDialogEntry } from '../ui/dialog';
import { isTouchViewport } from '../ui/dom';
import { createUiShell, type AppScreen, type UiShell } from '../ui/index';
import type { TouchDirection } from '../ui/touchControls';
import {
  buildDebugSnapshot,
  installTestHooks,
  parseLaunchFlags,
  resolveDebugWarp
} from './testHooks';

const MAX_DT_SEC = 0.05;
const STANDALONE_LOCAL_BALANCE = 100;
const BATTLE_TURN_LOCK_MS = 280;
const DIRECT_ITEM_STACK_CAP = 99;
const DIRECT_PURCHASE_ALLOWLIST = new Set([
  'item_salt_pepper',
  'super_power_juice_sample',
  'fd_spaghetti',
  'fd_alfredo',
  'fd_tikka_masala',
  'fd_beef_stew',
  'fd_chicken_fried_rice',
  'fd_rice_chicken',
  'fd_chili_mac',
  'fd_korean_beef',
  'fd_kung_pao',
  'fd_pad_thai',
  'fd_biscuits_gravy',
  'fd_ice_cream_sandwich',
  'fd_mango_sticky_rice'
]);
const SCENIC_OVERLOOK_POSTCARD_ID = 'postcard_olympic_seattle_wa';
const FALL_CREEK_POSTCARD_ID = 'postcard_north_ga_mtns';

/**
 * Emits CSS-pixel coordinates plus viewport width/height to match minigame screenToLogical().
 */
export function buildCanvasPointerTapPayload(
  px: number,
  py: number,
  width: number,
  height: number
): { x: number; y: number; width: number; height: number; nx: number; ny: number } {
  const safeW = Number.isFinite(width) && width > 0 ? width : 1;
  const safeH = Number.isFinite(height) && height > 0 ? height : 1;
  const safeX = Number.isFinite(px) ? px : 0;
  const safeY = Number.isFinite(py) ? py : 0;
  return {
    x: safeX,
    y: safeY,
    width: safeW,
    height: safeH,
    nx: safeX / safeW,
    ny: safeY / safeH
  };
}

export function sanitizeDistrictSubPath(district: string): string {
  const clean = String(district || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return clean ? `/${clean}` : '/home';
}

export function getOfficePrimaryActionLabel(sibling: CharacterId): string {
  return sibling === 'asher' ? 'Study / Code (Minecraft Kit)' : 'Code & Tinker (Maker Kit)';
}

export function applyWrappedFinaleState(prev: GameState): GameState {
  return {
    ...prev,
    mode: 'victory',
    completedActs: Array.from(new Set([...prev.completedActs, 1, 2, 3, 4, 5])),
    treehouse: {
      ...prev.treehouse,
      stage: 10,
      hasCouch: true,
      hasTV: true,
      hasLEDs: true,
      evilHamburgerPart2Defeated: true
    },
    activeBattle: null,
    activeMinigame: null
  };
}

export function applyRetryGameOverState(prev: GameState): GameState {
  const safeLimit = Math.max(1, Number.isFinite(prev.daysLimit) ? Math.floor(prev.daysLimit) : 30);
  const safeDay = Number.isFinite(prev.day) ? Math.floor(prev.day) : 1;
  return {
    ...prev,
    mode: 'playing',
    day: Math.min(Math.max(1, safeDay), safeLimit),
    energy: Math.max(50, Math.round(prev.maxEnergy * 0.6)),
    clockMinutes: 420,
    activeBattle: null,
    activeMinigame: null
  };
}

export interface RafScheduler {
  start(onFrame: (nowMs: number) => void): void;
  stop(): void;
  isRunning(): boolean;
  getActiveId(): number | null;
}

/**
 * Guarantees strictly 1 active requestAnimationFrame callback at any time.
 */
export function createRafScheduler(
  rAF: (cb: FrameRequestCallback) => number,
  cAF: (id: number) => void
): RafScheduler {
  let activeId: number | null = null;
  let running = false;
  let frameFn: ((nowMs: number) => void) | null = null;

  const step = (nowMs: number): void => {
    activeId = null;
    if (!running || !frameFn) return;
    frameFn(nowMs);
    if (running && activeId === null) {
      activeId = rAF(step);
    }
  };

  return {
    start(onFrame: (nowMs: number) => void): void {
      frameFn = onFrame;
      if (running && activeId !== null) return;
      running = true;
      if (activeId !== null) {
        cAF(activeId);
        activeId = null;
      }
      activeId = rAF(step);
    },
    stop(): void {
      running = false;
      frameFn = null;
      if (activeId !== null) {
        cAF(activeId);
        activeId = null;
      }
    },
    isRunning: () => running,
    getActiveId: () => activeId
  };
}

export function shouldConsumeDogToyForResult(
  minigameId: string,
  result: Pick<MinigameResult, 'summaryText'>
): boolean {
  if (minigameId !== 'dog_chase') return false;
  return typeof result.summaryText === 'string' && /outcome:\s*distracted|\bdistracted\b/i.test(result.summaryText);
}

function resolveBrowserStorage(): StorageLike {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private browsing fallback
  }
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    }
  };
}

function mapDistrictMusicTrack(district: string, screen: AppScreen, inBattle: boolean): string {
  if (screen === 'title') return 'home_cozy';
  if (screen === 'victory') return 'victory_fanfare';
  if (inBattle) return 'boss_synth';
  switch (district) {
    case 'downtown': return 'town_upbeat';
    case 'sports': return 'roadtrip_groove';
    case 'wilderness': return 'wilderness_breeze';
    default: return 'home_cozy';
  }
}

export interface AppController {
  boot(): Promise<void>;
  destroy(): void;
}

export function createAppController(
  canvas: HTMLCanvasElement,
  uiRoot: HTMLElement
): AppController {
  const flags = parseLaunchFlags(typeof window !== 'undefined' ? window.location.search : '');
  const storage = resolveBrowserStorage();
  const content = GAME_CONTENT;
  const validCosmeticIds = new Set(content.cosmetics.map((c) => c.id));
  const catalogPrices = new Map(content.cosmetics.map((c) => [c.id, c.price]));
  const renderer: Renderer = createRenderer();
  let uiInitialized = false;
  let destroyed = false;
  const audio: AudioEngine = createAudioEngine({
    storage,
    onSettingsChange: () => {
      if (!destroyed && uiInitialized) {
        syncUi();
      }
    }
  });
  const raf = createRafScheduler(
    (cb) => window.requestAnimationFrame(cb),
    (id) => window.cancelAnimationFrame(id)
  );

  let platform: PlatformAdapter | null = null;
  let unsubAudioToggle: (() => void) | null = null;
  let unsubBalance: (() => void) | null = null;
  let platformQueue: Promise<void> = Promise.resolve();
  let lastReportedDistrict = '';
  let dailyBonusInFlight = false;
  const pendingPurchaseKeys = new Map<string, string>();
  let purchaseIntentSeq = 0;

  function createFreshRunState(character: CharacterId): GameState {
    const base = createInitialState(character, flags.seed);
    const withQuests = hydrateStarterQuests(base, content);
    return refreshDailyBounties(withQuests, content.dailyBounties, rng);
  }

  let rng: SeededRng = createRng(flags.seed);
  let state: GameState = createFreshRunState('asher');
  let screen: AppScreen = 'title';
  let scBalance = 0;
  let ownedCosmetics: string[] = [];
  let dailyBonusClaimed = false;

  function syncOwnedCosmeticsIntoState(target: GameState, authoritative = false): GameState {
    const platformOwned = ownedCosmetics.filter((id) =>
      validCosmeticIds.size === 0 || validCosmeticIds.has(id)
    );
    const nextOwned = authoritative
      ? Array.from(new Set(platformOwned))
      : Array.from(new Set([...target.ownedCosmetics, ...platformOwned]));
    const ownedSet = new Set(nextOwned);
    const nextEquipped = { ...target.equippedCosmetics };
    let clearedLed = false;
    for (const [cat, id] of Object.entries(nextEquipped)) {
      if (id && !ownedSet.has(id)) {
        nextEquipped[cat as keyof typeof nextEquipped] = null;
        if (cat === 'treehouse_led') clearedLed = true;
      }
    }
    const nextPosterIds = target.treehouse.posterIds.filter((id) => ownedSet.has(id));
    const nextDecorIds = target.treehouse.decorIds.filter((id) => ownedSet.has(id));
    const postersOrDecorChanged =
      nextPosterIds.length !== target.treehouse.posterIds.length ||
      nextDecorIds.length !== target.treehouse.decorIds.length;
    const ledNeedsReset =
      clearedLed ||
      (target.treehouse.ledTheme !== 'default_warm' &&
        target.treehouse.ledTheme !== 'warm_white' &&
        !ownedSet.has(target.treehouse.ledTheme));
    const nextTreehouse =
      ledNeedsReset || postersOrDecorChanged
        ? {
            ...target.treehouse,
            ...(ledNeedsReset ? { ledTheme: 'default_warm' } : {}),
            posterIds: nextPosterIds,
            decorIds: nextDecorIds
          }
        : target.treehouse;
    return {
      ...target,
      ownedCosmetics: nextOwned,
      equippedCosmetics: nextEquipped,
      treehouse: nextTreehouse
    };
  }
  let saveError: string | null = null;
  let saveStatus: string | null = null;
  let gameOverReason: string | undefined;
  let toasts: string[] = [];
  let toastTimers: number[] = [];

  let activeMinigame: MinigameController | null = null;
  let activeMinigameId: CanonicalMinigameId | null = null;
  let lastMinigameHudKey = '';
  let pendingDebugEncounter: null | { kind: 'battle'; enemyId: string } | { kind: 'minigame'; minigameId: CanonicalMinigameId } = null;
  let pendingDogId = 'beignet';
  let battleTurnLocked = false;
  let battleTurnLockTimer: number | null = null;
  let battleTimingPos = 0.5;
  let battleTimingDir = 1;
  let lastFrameMs = 0;
  let elapsedSec = 0;

  const heldKeys = new Set<string>();
  const touchDirs = new Set<TouchDirection>();
  let actionJustPressed = false;
  let secondaryJustPressed = false;
  let cancelJustPressed = false;
  let touchActionHeld = false;
  let pointerX: number | undefined;
  let pointerY: number | undefined;
  let pointerDown = false;
  let currentTrack = '';

  const ctx2d = canvas.getContext('2d');

  function clearBattleTurnLock(): void {
    if (battleTurnLockTimer !== null) {
      window.clearTimeout(battleTurnLockTimer);
      battleTurnLockTimer = null;
    }
    battleTurnLocked = false;
  }

  function syncPlatformSubPath(force = false): void {
    if (!platform) return;
    if (!force && state.district === lastReportedDistrict) return;
    lastReportedDistrict = state.district;
    platform.setSubPath(sanitizeDistrictSubPath(state.district));
  }

  function getOrCreatePurchaseKey(itemId: string): string {
    let key = pendingPurchaseKeys.get(itemId);
    if (!key) {
      purchaseIntentSeq += 1;
      key = `buy:${itemId}:${purchaseIntentSeq}`;
      pendingPurchaseKeys.set(itemId, key);
    }
    return key;
  }

  function pushMinigameHudSummaryIfChanged(): void {
    if (!activeMinigame) return;
    const summary = activeMinigame.getHudSummary?.() ?? [];
    const key = summary.map((item) => `${item.label}:${item.value}`).join('\u0000');
    if (key !== lastMinigameHudKey) {
      lastMinigameHudKey = key;
      ui.updateMinigameHudSummary(summary);
    }
  }

  function addToast(msg: string): void {
    if (destroyed) return;
    toasts = [...toasts.slice(-3), msg];
    if (uiInitialized) ui.updateToasts(toasts);
    const tId = window.setTimeout(() => {
      toasts = toasts.filter((t) => t !== msg);
      if (!destroyed && uiInitialized) ui.updateToasts(toasts);
    }, 3200);
    toastTimers.push(tId);
  }

  function enqueuePlatformWork(fn: () => Promise<void>): Promise<void> {
    platformQueue = platformQueue
      .then(() => fn())
      .catch(() => {
        // Keep queue alive even if an individual mock/host call fails
      });
    return platformQueue;
  }

  const isValidBalance = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0;

  function queueCoinEvents(events: readonly ShaniCoinEvent[]): void {
    if (destroyed || !platform || events.length === 0) return;
    const adapter = platform;
    for (const ev of events) {
      void enqueuePlatformWork(async () => {
        if (destroyed) return;
        const res = await adapter.earnCoins(ev);
        if (destroyed) return;
        if (isValidBalance(res.balance)) {
          scBalance = res.balance;
          if (uiInitialized) ui.updateBalance(scBalance);
        }
      });
    }
  }

  function queueScoreSubmission(score: number): void {
    if (destroyed || !platform) return;
    const adapter = platform;
    const snapState = state;
    void enqueuePlatformWork(async () => {
      if (destroyed) return;
      await adapter.submitScore(Math.max(0, Math.round(score)), {
        character: snapState.activeSibling,
        act: snapState.currentAct,
        daysUsed: snapState.day,
        ngPlus: snapState.ngPlusLevel,
        summary: `Treehouse Stage ${snapState.treehouse.stage}, Level ${snapState.level}`
      });
    });
  }

  function syncMusic(): void {
    const desired = mapDistrictMusicTrack(state.district, screen, Boolean(state.activeBattle));
    if (desired !== currentTrack) {
      currentTrack = desired;
      audio.playMusic(desired);
    }
  }

  function playSfxCues(res: EngineResult): void {
    for (const cue of res.soundCues) {
      audio.playSfx(cue.id, { volume: cue.volume, pitch: cue.pitch });
    }
  }

  function saveAutosave(): void {
    try {
      saveToSlot(storage, 'autosave', state);
    } catch {
      // Ignore quota errors
    }
  }

  function getEquippedCosmeticIds(): string[] {
    return Object.values(state.equippedCosmetics).filter(
      (id): id is string => typeof id === 'string' && id.length > 0
    );
  }

  function computeInteractLabel(): string | null {
    if (screen !== 'playing' || state.activeBattle || activeMinigame) return null;
    if (pendingDebugEncounter) {
      return pendingDebugEncounter.kind === 'battle'
        ? `Interact: Battle (${pendingDebugEncounter.enemyId})`
        : `Interact: Play ${pendingDebugEncounter.minigameId}`;
    }
    const dist = content.districts[state.district];
    if (!dist) return null;
    const target = findInteractTarget(state, dist);
    if (target.kind === 'npc' && target.npc) return `Talk to ${target.npc.name} (E)`;
    if (target.kind === 'zone' && target.zone) return `Enter ${target.zone.name} (E)`;
    return null;
  }

  function getUiSnapshot() {
    const slots = listSlots(storage);
    const hasAutosave = slots.some((sl) => sl.slotId === 'autosave' && !sl.empty && !sl.corrupt);
    const filteredOwnedCosmetics =
      validCosmeticIds.size === 0
        ? ownedCosmetics
        : ownedCosmetics.filter((id) => validCosmeticIds.has(id));
    return {
      screen,
      state,
      content,
      scBalance,
      ownedCosmetics: filteredOwnedCosmetics,
      equippedCosmeticIds: getEquippedCosmeticIds(),
      dailyBonusClaimed,
      hasAutosave,
      saveSlots: slots,
      saveError,
      saveStatus,
      musicVolume: audio.getMusicVolume(),
      sfxVolume: audio.getSfxVolume(),
      muted: audio.isMuted(),
      interactLabel: computeInteractLabel(),
      activeMinigame: activeMinigame && activeMinigameId
        ? {
            id: activeMinigameId,
            title: activeMinigame.title,
            hudSummary: activeMinigame.getHudSummary?.() ?? []
          }
        : null,
      battleTimingPos,
      battleTurnLocked,
      gameOverReason,
      toasts
    };
  }

  function buildDialogEntriesFromNode(nodeId: string, visited = new Set<string>()): QueuedDialogEntry[] {
    const node: DialogueNode | undefined = content.dialogues?.[nodeId];
    if (!node || visited.has(nodeId)) return [];
    visited.add(nodeId);

    const choices = (node.choices ?? []).filter((ch) => {
      if (ch.requireFlag && !state.flags[ch.requireFlag]) return false;
      return true;
    });

    const entry: QueuedDialogEntry = {
      id: node.id,
      speaker: node.speaker,
      body: node.text,
      portrait: node.portrait,
      mood: 'happy'
    };

    if (choices.length > 0) {
      entry.options = choices.map((ch) => ({
        id: ch.id,
        label: ch.label,
        onSelect: () => {
          if (ch.setFlag) {
            dispatch({ type: 'set_flag', key: ch.setFlag, value: true }, { skipDialog: true });
          }
          if (ch.funDelta || ch.energyCost || ch.dollarsDelta) {
            dispatch(
              {
                type: 'stat_delta',
                delta: {
                  fun: ch.funDelta,
                  energy: ch.energyCost ? -ch.energyCost : undefined,
                  dollars: ch.dollarsDelta
                },
                source: node.id
              },
              { skipDialog: true }
            );
          }
          if (node.id === 'dlg_mom_kim' && ch.id === 'c_mom_cuddle') {
            // funDelta: 10 is already applied from c_mom_cuddle above; apply energy only here!
            dispatch({ type: 'stat_delta', delta: { energy: 25 }, source: 'mom_cuddles' }, { skipDialog: true });
            const nextList = buildDialogEntriesFromNode('dlg_mom_cuddles', new Set());
            // Guarantee >= 2 FIFO entries for Mom Cuddles!
            if (nextList.length < 2) {
              nextList.push({
                id: 'dlg_mom_cuddles_followup',
                speaker: 'Mom (Kim)',
                body: 'You are doing awesome! Come back anytime for snacks and hugs.',
                portrait: 'mom_kim',
                mood: 'happy'
              });
            }
            ui.clearDialogs();
            ui.enqueueDialogs(nextList);
            return;
          }
          if (ch.nextId) {
            const followups = buildDialogEntriesFromNode(ch.nextId, new Set());
            ui.clearDialogs();
            ui.enqueueDialogs(followups);
          } else {
            ui.clearDialogs();
          }
        }
      }));
      return [entry];
    }

    const out: QueuedDialogEntry[] = [entry];
    if (node.nextId) {
      out.push(...buildDialogEntriesFromNode(node.nextId, visited));
    }
    return out;
  }

  function unmountActiveMinigame(): void {
    touchActionHeld = false;
    if (activeMinigame) {
      activeMinigame.unmount();
      activeMinigame = null;
      activeMinigameId = null;
      lastMinigameHudKey = '';
    }
  }

  function dispatch(action: EngineAction, opts?: { skipDialog?: boolean; skipAutosave?: boolean }): EngineResult {
    const utcDate = new Date().toISOString().slice(0, 10);
    const res = reduce(state, action, content, rng, { utcDate });
    state = res.state;
    playSfxCues(res);
    queueCoinEvents(res.coinEvents);

    for (const ev of res.events) {
      if (ev.type === 'level_up' || ev.type === 'achievement_unlocked' || ev.type === 'act_completed' || ev.type === 'collectible_unlocked') {
        addToast(ev.message);
      } else if (ev.type === 'error' && action.type !== 'move') {
        addToast(ev.message);
      }
    }

    const enteredGameOver = state.mode === 'game_over' && screen === 'playing';
    if (enteredGameOver) {
      unmountActiveMinigame();
      ui.clearDialogs();
      ui.closeDrawer();
      screen = 'game_over';
      gameOverReason = res.events.find((e) => e.type === 'game_over')?.message;
    }

    if (!opts?.skipDialog && !enteredGameOver && res.dialogRequests.length > 0 && action.type !== 'interact') {
      const filtered =
        state.mode === 'game_over' || screen === 'game_over'
          ? res.dialogRequests.filter((d) => !d.id.startsWith('game_over_'))
          : res.dialogRequests;
      if (filtered.length > 0) {
        const entries = filtered.map((d) => ({
          id: d.id,
          speaker: d.speaker,
          body: d.text,
          portrait: d.portrait,
          mood: d.mood
        }));
        const activeDlg = ui.getActiveDialogSnapshot();
        const showImmediate =
          action.type === 'buy_fugu_meal' ||
          action.type === 'buy_home_depot_cart' ||
          action.type === 'eat_freeze_dried' ||
          action.type === 'print_3d' ||
          action.type === 'rate_burger_spot' ||
          Boolean(activeDlg && activeDlg.id.startsWith('shop_'));
        if (showImmediate) {
          ui.pushDialogsImmediate(entries);
        } else {
          ui.enqueueDialogs(entries);
        }
      }
    }

    if (!opts?.skipAutosave && ['sleep', 'buy_home_depot_cart', 'print_3d', 'upgrade_treehouse_stage', 'complete_minigame', 'finish_battle', 'claim_daily_bounty', 'unlock_skill', 'start_ng_plus', 'equip_cosmetic', 'transfer_district', 'fast_travel'].includes(action.type)) {
      saveAutosave();
    }

    syncPlatformSubPath();
    syncMusic();
    syncUi();
    return res;
  }

  function buyDirectItem(itemId: string): boolean {
    if (!DIRECT_PURCHASE_ALLOWLIST.has(itemId) || state.mode === 'game_over') return false;
    const itemDef = content.items[itemId];
    if (!itemDef || !Number.isFinite(itemDef.price) || itemDef.price < 0) return false;
    if (itemId === 'super_power_juice_sample' && !state.flags['boss_defeated_evil_hamburger_part1']) {
      ui.pushDialogImmediate({
        id: 'direct_buy_err',
        speaker: 'Bambu Workshop',
        title: 'Item Locked',
        body: 'Defeat Evil Hamburger Part 1 first to study the Super Power Juice sample!'
      });
      return false;
    }
    const prevQty = state.inventory.items[itemId] ?? 0;
    if (itemId === 'item_salt_pepper' && prevQty >= 1) return false;
    if (prevQty >= DIRECT_ITEM_STACK_CAP) {
      ui.pushDialogImmediate({
        id: 'direct_buy_err',
        speaker: 'Shopkeeper',
        title: 'Stack Limit Reached',
        body: `You already carry the maximum ${DIRECT_ITEM_STACK_CAP} ${itemDef.name}.`
      });
      return false;
    }
    if (!Number.isFinite(state.dollars) || state.dollars < itemDef.price) {
      ui.pushDialogImmediate({
        id: 'direct_buy_err',
        speaker: 'Shopkeeper',
        title: 'Not Enough Dollars',
        body: `${itemDef.name} costs $${itemDef.price}, and you have $${Math.round(Number.isFinite(state.dollars) ? state.dollars : 0)}.`
      });
      return false;
    }
    state = {
      ...state,
      dollars: state.dollars - itemDef.price,
      inventory: {
        ...state.inventory,
        items: {
          ...state.inventory.items,
          [itemId]: prevQty + 1
        }
      },
      statsHistory: {
        ...state.statsHistory,
        totalDollarsSpent: state.statsHistory.totalDollarsSpent + itemDef.price
      }
    };
    audio.playSfx('cash_register');
    addToast(`Bought ${itemDef.name} ($${itemDef.price})`);
    saveAutosave();
    syncUi();
    return true;
  }

  function launchMinigame(minigameId: string, extraMeta?: Record<string, string | number | boolean>): void {
    if (!hasMinigame(minigameId)) return;
    // Prevent double-launch stacking!
    if (activeMinigame) {
      activeMinigame.unmount();
      activeMinigame = null;
      activeMinigameId = null;
    }
    ui.clearDialogs();
    ui.closeDrawer();

    const ctrl = createMinigame(minigameId);
    activeMinigame = ctrl;
    activeMinigameId = minigameId;
    lastMinigameHudKey = '';
    const isTouch =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 768 ||
        Boolean(window.matchMedia?.('(pointer: coarse)').matches));
    const mergedMeta: Record<string, string | number | boolean> = {
      touch: isTouch,
      inputMode: isTouch ? 'touch' : 'keyboard',
      ...(minigameId === 'dog_chase' ? { dogId: pendingDogId } : {}),
      ...(extraMeta ?? {})
    };
    dispatch({ type: 'start_minigame', minigameId, meta: mergedMeta }, { skipDialog: true, skipAutosave: true });

    ctrl.mount({
      state,
      content,
      rng,
      character: state.activeSibling,
      meta: mergedMeta,
      emitSound: (cue) => audio.playSfx(cue.id, { volume: cue.volume, pitch: cue.pitch }),
      finish: (result) => completeMinigame(minigameId, result),
      cancel: () => cancelMinigame()
    });

    if (minigameId === 'retro_doom_egg') {
      addToast('Secret Retro Doom cabinet loaded!');
    }
    syncUi();
  }

  function completeMinigame(minigameId: CanonicalMinigameId, result: MinigameResult): void {
    touchActionHeld = false;
    if (activeMinigame) {
      activeMinigame.unmount();
      activeMinigame = null;
      activeMinigameId = null;
      lastMinigameHudKey = '';
    }
    // M4-6: consume squeaky dog toy cleanly when Dog Chase ends distracted!
    if (shouldConsumeDogToyForResult(minigameId, result)) {
      dispatch({ type: 'dog_encounter', dogId: pendingDogId, outcome: 'distracted' }, { skipDialog: true, skipAutosave: true });
    }
    dispatch({ type: 'complete_minigame', result });
    if (result.summaryText) {
      addToast(result.summaryText);
    }
    syncUi();
  }

  function cancelMinigame(): void {
    touchActionHeld = false;
    if (activeMinigame) {
      activeMinigame.unmount();
      activeMinigame = null;
      activeMinigameId = null;
      lastMinigameHudKey = '';
    }
    dispatch({ type: 'cancel_minigame' }, { skipDialog: true, skipAutosave: true });
    syncUi();
  }

  function handleInteract(): void {
    if (screen !== 'playing' || state.activeBattle || activeMinigame) return;

    if (pendingDebugEncounter) {
      const enc = pendingDebugEncounter;
      pendingDebugEncounter = null;
      if (enc.kind === 'battle') {
        dispatch({ type: 'start_battle', enemyId: enc.enemyId }, { skipDialog: true });
      } else {
        launchMinigame(enc.minigameId);
      }
      return;
    }

    const district = content.districts[state.district];
    if (!district) return;
    const target = findInteractTarget(state, district);

    if (target.kind === 'npc' && target.npc) {
      const npc = target.npc;
      dispatch({ type: 'interact', targetNpcId: npc.id }, { skipDialog: true, skipAutosave: true });
      if (npc.id === 'trail_guide_scout') {
        dispatch({ type: 'unlock_collectible', kind: 'postcard', id: SCENIC_OVERLOOK_POSTCARD_ID }, { skipDialog: true });
      }
      if (npc.id === 'home_depot_clerk') {
        ui.openShop('home_depot', getUiSnapshot());
        return;
      }
      if (npc.id === 'fugu_chef') {
        ui.openShop('fugu_express', getUiSnapshot());
        return;
      }
      if (npc.id === 'burger_judge') {
        ui.openShop('burger_pallooza', getUiSnapshot());
        return;
      }
      if (npc.id === 'ranger_dana') {
        ui.openShop('freeze_dried_shop', getUiSnapshot());
        return;
      }
      if (npc.id === 'arcade_wizard') {
        ui.openShop('retro_arcade', getUiSnapshot());
        return;
      }
      if (npc.dialogId && content.dialogues?.[npc.dialogId]) {
        const entries = buildDialogEntriesFromNode(npc.dialogId);
        ui.clearDialogs();
        ui.enqueueDialogs(entries);
      } else {
        ui.pushDialog({
          id: `npc_${npc.id}`,
          speaker: npc.name,
          body: npc.bio ?? `${npc.name} says hello!`,
          portrait: npc.id
        });
      }
      return;
    }

    if (target.kind === 'zone' && target.zone) {
      const z = target.zone;
      dispatch({ type: 'interact', targetZoneId: z.id }, { skipDialog: true, skipAutosave: true });

      if (z.id === 'treehouse' && !state.flags['flag_treehouse_blueprint_inspected']) {
        dispatch({ type: 'set_flag', key: 'flag_treehouse_blueprint_inspected', value: true }, { skipDialog: true, skipAutosave: true });
        dispatch({ type: 'stat_delta', delta: { xp: 15, crafting: 1, fun: 4 }, source: 'treehouse_blueprint_check', skipFunMultiplier: true }, { skipDialog: true });
        addToast('Checked Shed-Style Treehouse blueprints! (+15 XP, +1 Craft)');
      }
      if (z.shopId) {
        ui.openShop(z.shopId, getUiSnapshot());
        return;
      }
      if (z.id === 'retro_arcade') {
        ui.openShop('retro_arcade', getUiSnapshot());
        return;
      }
      if (z.id === 'gp_center') {
        const dadEntries = buildDialogEntriesFromNode('dlg_dad_kyle');
        if (dadEntries.length > 0) {
          ui.clearDialogs();
          ui.enqueueDialogs(dadEntries);
        } else {
          ui.pushDialog({
            id: 'zone_gp_center',
            speaker: 'Dad (Kyle)',
            title: 'GP Center',
            body: 'Welcome inside GP Center! Help Kyle with Fusion 360 scripts or ask about RGB LED strips for the Treehouse.',
            portrait: 'dad_kyle'
          });
        }
        return;
      }
      if (z.id === 'bedroom') {
        ui.pushDialog({
          id: 'zone_bedroom',
          speaker: 'Bedroom',
          body: 'Cozy bunk beds! Sleep opens at 7:00 PM for full energy recovery and starts the next morning.',
          options: [
            {
              id: 'sleep_now',
              label: 'Sleep until Morning',
              onSelect: () => {
                ui.clearDialogs();
                dispatch({ type: 'sleep' });
              }
            }
          ]
        });
        return;
      }
      if (z.id === 'sope_creek') {
        ui.pushDialog({
          id: 'zone_sope_creek',
          speaker: 'Sope Creek Elementary',
          title: 'Sope Creek Target Math',
          body: 'Pass the 3-question Target Exam (3/3) to earn your Target Badge, or tackle the 6-question Target Blitz!',
          options: [
            {
              id: 'sope_exam',
              label: 'Target Exam (3/3 to Pass)',
              onSelect: () => launchMinigame('target_math', { mode: 'exam' })
            },
            {
              id: 'sope_blitz',
              label: 'Target Blitz (6 Questions)',
              onSelect: () => launchMinigame('target_math', { mode: 'blitz' })
            }
          ]
        });
        return;
      }
      if (z.id === 'office') {
        const isAsher = state.activeSibling === 'asher';
        ui.pushDialog({
          id: 'zone_office',
          speaker: 'Office & Tech Desk',
          body: isAsher
            ? "Asher's L-shaped pine desk: Minecraft Redstone studio, Comeback Champion sketches, Free TV, and a suspicious Retro Doom cabinet."
            : "Elliot's L-shaped pine desk: soldering & circuit bench, BSOD Maker Terminal, Free TV, and a suspicious Retro Doom cabinet.",
          options: [
            {
              id: isAsher ? 'off_minecraft' : 'off_solder',
              label: getOfficePrimaryActionLabel(state.activeSibling),
              onSelect: () => {
                dispatch(
                  {
                    type: 'stat_delta',
                    delta: { intel: 2, crafting: isAsher ? 1 : 2, energy: -8, fun: isAsher ? 5 : 4, xp: 30 },
                    source: 'office_desk'
                  },
                  { skipDialog: true }
                );
                ui.clearDialogs();
              }
            },
            { id: 'off_circuit', label: 'Start Circuit & Redstone Lab', onSelect: () => launchMinigame('circuit_puzzle') },
            { id: 'off_math', label: 'Target Math Practice', onSelect: () => launchMinigame('target_math') },
            { id: 'off_doom', label: 'Play Secret Retro Doom Cabinet', onSelect: () => launchMinigame('retro_doom_egg') }
          ]
        });
        return;
      }
      if (z.id === 'grace_marietta') {
        ui.pushDialog({
          id: 'zone_church',
          speaker: 'Grace Marietta Church',
          body: 'Weekend hangout with David, Will, Joey, and Brian!',
          options: [
            {
              id: 'ch_visit',
              label: 'Hang Out with Crew',
              onSelect: () => {
                ui.clearDialogs();
                dispatch({ type: 'church_visit', sleepover: false, friendIds: ['friend_david', 'friend_will', 'friend_joey', 'friend_brian'] });
              }
            },
            {
              id: 'ch_sleep',
              label: 'Church Sleepover!',
              onSelect: () => {
                ui.clearDialogs();
                dispatch({ type: 'church_visit', sleepover: true, friendIds: ['friend_david', 'friend_will', 'friend_joey', 'friend_brian'] });
              }
            }
          ]
        });
        return;
      }
      if (z.id === 'rohan_taj_house') {
        ui.pushDialog({
          id: 'zone_neighbors',
          speaker: "Rohan & Taj's House",
          body: 'Recruit a neighbor squad buddy for +50% stat gains for 5 hours!',
          options: [
            {
              id: 'rec_rohan',
              label: 'Recruit Rohan',
              onSelect: () => {
                ui.clearDialogs();
                dispatch({
                  type: 'set_companion',
                  companion: { id: 'rohan', name: 'Rohan', remainingMinutes: 300, statGainBonus: 0.5, energyDiscount: 0.1 }
                });
              }
            },
            {
              id: 'rec_taj',
              label: 'Recruit Taj',
              onSelect: () => {
                ui.clearDialogs();
                dispatch({
                  type: 'set_companion',
                  companion: { id: 'taj', name: 'Taj', remainingMinutes: 300, statGainBonus: 0.5, energyDiscount: 0.1 }
                });
              }
            }
          ]
        });
        return;
      }
      if (z.id === 'sports_complex') {
        launchMinigame('basketball');
        return;
      }
      if (z.id === 'braves_diamond') {
        ui.pushDialog({
          id: 'zone_braves_diamond',
          speaker: 'Coach Chen',
          title: 'Braves Diamond',
          body: 'Fresh chalk lines and batting cages! Grab your bat and swing for the fences in Park Games.',
          portrait: 'coach_chen',
          options: [
            {
              id: 'braves_swing',
              label: 'Swing Bat (Launch Park Games)',
              onSelect: () => launchMinigame('park_games')
            }
          ]
        });
        return;
      }
      if (z.id === 'puttshack' || z.id === 'chess_gazebo') {
        launchMinigame('park_games');
        return;
      }
      if (z.id === 'supreme_court_pavilion') {
        ui.pushDialog({
          id: 'zone_supreme_court',
          speaker: 'Sibling Supreme Court',
          body: 'Powdered wigs, propeller hats, and the Smug-o-Meter!',
          options: [
            { id: 'sc_mg', label: 'Debate Minigame', onSelect: () => launchMinigame('supreme_court') },
            { id: 'sc_b1', label: 'Battle Judge Logic-ator', onSelect: () => { ui.clearDialogs(); dispatch({ type: 'start_battle', enemyId: 'supreme_court_1' }); } },
            { id: 'sc_b2', label: 'Battle Supreme Logic-Saurus', onSelect: () => { ui.clearDialogs(); dispatch({ type: 'start_battle', enemyId: 'supreme_court_2' }); } }
          ]
        });
        return;
      }
      if (z.id === 'dog_park') {
        launchMinigame('dog_chase');
        return;
      }
      if (z.id === 'fall_creek_falls') {
        ui.pushDialog({
          id: 'zone_fall_creek',
          speaker: 'Fall Creek Falls',
          body: 'The waterfall round-trip hike takes 12 hours (720 minutes). Pack freeze-dried rations!',
          options: [
            {
              id: 'hike_go',
              label: 'Hike Waterfall Trail (12h)',
              onSelect: () => {
                ui.clearDialogs();
                dispatch({ type: 'advance_time', minutes: 720 });
                dispatch({ type: 'unlock_collectible', kind: 'postcard', id: FALL_CREEK_POSTCARD_ID });
              }
            }
          ]
        });
        return;
      }
      if (z.id === 'scenic_overlook') {
        const res = dispatch({ type: 'unlock_collectible', kind: 'postcard', id: SCENIC_OVERLOOK_POSTCARD_ID }, { skipDialog: true });
        ui.pushDialog({
          id: 'zone_scenic_overlook',
          speaker: 'Scenic Overlook',
          body: res.events.some((e) => e.type === 'collectible_unlocked')
            ? 'Panoramic mountain ridge! Unlocked postcard: Olympic NP & Seattle, WA!'
            : 'Panoramic mountain ridge stretching toward Chattanooga! (Postcard already collected.)',
          portrait: 'trail_guide_scout'
        });
        return;
      }
      if (z.id === 'fire_tower') {
        launchMinigame('fire_rescue');
        return;
      }
      if (z.minigameId && hasMinigame(z.minigameId)) {
        launchMinigame(z.minigameId);
      }
      return;
    }
  }

  function handleBattleAction(action: BattleActionInput): void {
    if (battleTurnLocked || !state.activeBattle || state.activeBattle.status !== 'ongoing') return;
    battleTurnLocked = true;
    let shouldHoldLock = false;
    try {
      dispatch({ type: 'battle_action', action }, { skipDialog: true });
      shouldHoldLock = !destroyed && Boolean(state.activeBattle && state.activeBattle.status === 'ongoing');
    } finally {
      if (battleTurnLockTimer !== null) {
        window.clearTimeout(battleTurnLockTimer);
        battleTurnLockTimer = null;
      }
      if (shouldHoldLock) {
        battleTurnLockTimer = window.setTimeout(() => {
          battleTurnLockTimer = null;
          battleTurnLocked = false;
          if (!destroyed && uiInitialized) syncUi();
        }, BATTLE_TURN_LOCK_MS);
      } else {
        battleTurnLocked = false;
      }
      syncUi();
    }
  }

  function executeDebugWarp(district: string, zoneAlias: string): boolean {
    const resolved = resolveDebugWarp(district, zoneAlias, content);
    if (!resolved) return false;

    clearBattleTurnLock();
    ui.clearDialogs();
    ui.closeDrawer();
    if (activeMinigame) {
      activeMinigame.unmount();
      activeMinigame = null;
      activeMinigameId = null;
      lastMinigameHudKey = '';
    }
    pendingDebugEncounter = null;

    if (resolved.kind === 'zone') {
      const dDef = content.districts[resolved.district];
      const zone = dDef.zones.find((z) => z.id === resolved.zoneId);
      if (!zone) return false;
      const doorX = zone.door ? zone.door.x : zone.bounds.x + zone.bounds.w / 2;
      const doorY = zone.door ? zone.door.y : zone.bounds.y + zone.bounds.h;
      const x = resolved.xOverride ?? doorX;
      // Offset slightly outside solid zone wall so player is clear and moving W interacts/collides properly
      const y = resolved.yOverride ?? (zone.solid ? doorY + 18 : doorY + 4);
      state = {
        ...state,
        mode: 'playing',
        district: resolved.district,
        x,
        y,
        activeBattle: null,
        activeMinigame: null
      };
      screen = 'playing';
      saveAutosave();
      syncPlatformSubPath();
      syncMusic();
      syncUi();
      return true;
    }

    switch (resolved.demo) {
      case 'dog_chase_demo': {
        const dp = content.districts['sports'].zones.find((z) => z.id === 'dog_park');
        const hasToy = (state.inventory.items['dog_toy'] ?? 0) > 0;
        const dpX = dp?.door ? dp.door.x : 700;
        const dpY = dp?.door ? dp.door.y + 10 : 850;
        state = {
          ...state,
          mode: 'playing',
          district: 'sports',
          x: dpX,
          y: dpY,
          inventory: hasToy
            ? state.inventory
            : { ...state.inventory, items: { ...state.inventory.items, dog_toy: 1 } },
          activeBattle: null,
          activeMinigame: null
        };
        pendingDogId = 'beignet';
        pendingDebugEncounter = { kind: 'minigame', minigameId: 'dog_chase' };
        screen = 'playing';
        saveAutosave();
        syncPlatformSubPath();
        syncUi();
        return true;
      }
      case 'combat_demo':
        state = { ...state, mode: 'playing', activeBattle: null, activeMinigame: null };
        pendingDebugEncounter = { kind: 'battle', enemyId: 'rogue_fries' };
        screen = 'playing';
        syncUi();
        return true;
      case 'boss_evil_hamburger_p1':
        state = { ...state, mode: 'playing', activeBattle: null, activeMinigame: null };
        pendingDebugEncounter = { kind: 'battle', enemyId: 'evil_hamburger_part1' };
        screen = 'playing';
        syncUi();
        return true;
      case 'boss_evil_hamburger_p2':
        state = { ...state, mode: 'playing', activeBattle: null, activeMinigame: null };
        pendingDebugEncounter = { kind: 'battle', enemyId: 'evil_hamburger_part2' };
        screen = 'playing';
        syncUi();
        return true;
      case 'combat_defeat_demo': {
        // Trigger defeat directly with free retry (zero fatal host event, revivePurchaseAllowed: false!)
        const started = reduce(state, { type: 'start_battle', enemyId: 'rogue_fries' }, content, rng);
        state = started.state;
        if (state.activeBattle) {
          state = {
            ...state,
            mode: 'playing',
            activeBattle: {
              ...state.activeBattle,
              player: { ...state.activeBattle.player, hp: 0 },
              status: 'defeat',
              outcome: {
                status: 'defeat',
                canRetry: true,
                revivePurchaseAllowed: false,
                rewardDollars: 0,
                rewardXp: 0,
                rewardFun: 0,
                summary: 'Demo defeat — retrying is always 100% free!'
              },
              log: [
                ...state.activeBattle.log,
                { turn: state.activeBattle.turn, actor: 'system', message: 'Knockout! Retry freely with zero cost.' }
              ]
            }
          };
        }
        screen = 'playing';
        syncMusic();
        syncUi();
        return true;
      }
      case 'blackout_demo': {
        state = { ...state, mode: 'playing', energy: 0 };
        dispatch({ type: 'blackout', reason: 'Too tired — cozy bedtime recovery triggered!' }, { skipDialog: false });
        return true;
      }
      case 'max_level_demo': {
        state = {
          ...state,
          level: 30,
          maxEnergy: Math.max(state.maxEnergy, 200),
          energy: Math.max(state.energy, 150),
          skillPoints: Math.max(state.skillPoints, 20)
        };
        syncUi();
        return true;
      }
      case 'wrapped_finale': {
        screen = 'victory';
        state = applyWrappedFinaleState(state);
        // Sequentially enqueue >= 1 earnCoins + 1 submitScore so session_token rotates cleanly!
        let coinEvent: ShaniCoinEvent | null = null;
        try {
          coinEvent = getActCoinEvent(5);
        } catch {
          coinEvent = null;
        }
        if (coinEvent) {
          const applied = reduce(state, { type: 'apply_coin_event', event: coinEvent }, content, rng);
          state = applied.state;
          if (applied.coinEvents.length > 0) {
            queueCoinEvents(applied.coinEvents);
          } else {
            // Route fallback through engine reducer ledger if Act 5 was already credited
            try {
              const fallback = getCollectibleCoinEvent('print_3d', 'airless_basketball');
              const fbApplied = reduce(state, { type: 'apply_coin_event', event: fallback }, content, rng);
              state = fbApplied.state;
              if (fbApplied.coinEvents.length > 0) {
                queueCoinEvents(fbApplied.coinEvents);
              }
            } catch {
              // Non-canonical event ignored cleanly
            }
          }
        }
        queueScoreSubmission(state.level * 100 + state.dollars + state.treehouse.stage * 50);
        syncMusic();
        syncUi();
        return true;
      }
    }
  }

  function executeFastForward(minutesOrStep: number | { minutes?: number }): boolean {
    const raw =
      typeof minutesOrStep === 'number'
        ? minutesOrStep
        : minutesOrStep && typeof minutesOrStep.minutes === 'number'
          ? minutesOrStep.minutes
          : 60;
    if (!Number.isFinite(raw) || raw <= 0) return false;
    dispatch({ type: 'advance_time', minutes: raw }, { skipDialog: true });
    return true;
  }

  const ui: UiShell = createUiShell(uiRoot, renderer, {
    onStartGame: (character: CharacterId) => {
      audio.unlock();
      audio.playSfx('ui_select');
      clearBattleTurnLock();
      ui.resetShopCart();
      rng = createRng(flags.seed);
      state = syncOwnedCosmeticsIntoState(
        createFreshRunState(character),
        platform?.mode === 'shenanigans'
      );
      screen = 'playing';
      gameOverReason = undefined;
      pendingDebugEncounter = null;
      saveAutosave();
      syncPlatformSubPath();
      syncMusic();
      syncUi();
    },
    onContinueAutosave: () => {
      audio.unlock();
      clearBattleTurnLock();
      const loaded = loadFromSlot(storage, 'autosave', { validCosmeticIds });
      if (loaded.ok && loaded.data) {
        state = syncOwnedCosmeticsIntoState(
          loaded.data,
          platform?.mode === 'shenanigans'
        );
        screen = 'playing';
        saveError = null;
        syncPlatformSubPath();
        syncMusic();
        syncUi();
      }
    },
    onResume: () => {
      if (screen === 'paused') {
        screen = 'playing';
        syncMusic();
        syncUi();
      }
    },
    onPause: () => {
      if (screen === 'playing' && !state.activeBattle) {
        touchActionHeld = false;
        screen = 'paused';
        syncUi();
      }
    },
    onReturnToTitle: () => {
      clearBattleTurnLock();
      unmountActiveMinigame();
      pendingDebugEncounter = null;
      ui.clearDialogs();
      ui.closeDrawer();
      ui.resetShopCart();
      screen = 'title';
      syncMusic();
      syncUi();
    },
    onRetryGameOver: () => {
      clearBattleTurnLock();
      unmountActiveMinigame();
      ui.clearDialogs();
      ui.closeDrawer();
      ui.resetShopCart();
      state = applyRetryGameOverState(state);
      screen = 'playing';
      gameOverReason = undefined;
      saveAutosave();
      syncMusic();
      syncUi();
    },
    onDispatch: (action, opts) => {
      const res = dispatch(action, opts);
      if (action.type === 'buy_home_depot_cart' || action.type === 'eat_freeze_dried') {
        return res.events.some((e) => e.type === 'purchase');
      }
      return !res.events.some((e) => e.type === 'error');
    },
    onBuyDirectItem: (itemId) => buyDirectItem(itemId),
    onLaunchMinigame: (mgId) => launchMinigame(mgId),
    onMinigameAction: (type, payload) => {
      if (activeMinigame) {
        activeMinigame.handleAction(type, payload);
        if (activeMinigame) {
          pushMinigameHudSummaryIfChanged();
        }
      }
    },
    onCancelMinigame: () => cancelMinigame(),
    onStartBattle: (enemyId) => {
      clearBattleTurnLock();
      dispatch({ type: 'start_battle', enemyId }, { skipDialog: true });
    },
    onBattleAction: (action) => handleBattleAction(action),
    onFinishBattle: () => {
      clearBattleTurnLock();
      dispatch({ type: 'finish_battle' }, { skipDialog: true });
    },
    onRetryBattle: (enemyId) => {
      clearBattleTurnLock();
      dispatch({ type: 'finish_battle' }, { skipDialog: true, skipAutosave: true });
      state = { ...state, energy: Math.max(state.energy, 60) };
      dispatch({ type: 'start_battle', enemyId }, { skipDialog: true });
    },
    onClaimDailyBonus: () => {
      if (destroyed || !platform || dailyBonusClaimed || dailyBonusInFlight) return;
      dailyBonusInFlight = true;
      const adapter = platform;
      void enqueuePlatformWork(async () => {
        try {
          if (destroyed) return;
          const res = await adapter.claimDailyBonus();
          if (destroyed) return;
          if (res.success) {
            if (isValidBalance(res.balance)) {
              scBalance = res.balance;
            }
            dailyBonusClaimed = true;
            ui.setWardrobeFeedback({ text: 'Claimed +25 Shani Coins daily bonus!', kind: 'ok' });
          } else {
            dailyBonusClaimed = res.error?.toLowerCase().includes('already') ?? dailyBonusClaimed;
            ui.setWardrobeFeedback({ text: res.error || 'Daily bonus already claimed today.', kind: 'err' });
          }
          syncUi();
        } finally {
          dailyBonusInFlight = false;
        }
      });
    },
    onBuyCosmetic: async (item: CosmeticItem) => {
      if (destroyed || !platform || item.gameplayEffect !== null) return;
      const adapter = platform;
      const idempKey = getOrCreatePurchaseKey(item.id);
      await enqueuePlatformWork(async () => {
        let keepKeyForRetry = false;
        try {
          if (destroyed) return;
          const res = await adapter.spendCoins(item, idempKey);
          if (destroyed) return;
          if (res.success) {
            if (isValidBalance(res.balance)) {
              scBalance = res.balance;
            }
            if (!ownedCosmetics.includes(item.id)) {
              ownedCosmetics = [...ownedCosmetics, item.id];
            }
            dispatch({ type: 'grant_cosmetic', itemId: item.id }, { skipDialog: true });
            ui.setWardrobeFeedback({ text: `Unlocked ${item.name}! (Cosmetic only)`, kind: 'ok' });
          } else {
            if (/timed?\s*out/i.test(res.error ?? '')) {
              keepKeyForRetry = true;
            }
            ui.setWardrobeFeedback({ text: res.error || 'Could not purchase cosmetic.', kind: 'err' });
          }
          syncUi();
        } finally {
          if (!keepKeyForRetry) {
            pendingPurchaseKeys.delete(item.id);
          }
        }
      });
    },
    onEquipCosmetic: (item: CosmeticItem) => {
      const currentlyEquipped = state.equippedCosmetics[item.category] === item.id;
      dispatch({
        type: 'equip_cosmetic',
        category: item.category,
        itemId: currentlyEquipped ? null : item.id
      }, { skipDialog: true });
      syncUi();
    },
    onWardrobeVisibilityChange: (open) => {
      platform?.setShellOverlayState(open ? 'menu' : 'playing');
    },
    onSaveSlot: (slotId: SaveSlotId) => {
      const res = saveToSlot(storage, slotId, state);
      if (res.ok) {
        saveError = null;
        saveStatus = `Saved to ${slotId.replace('_', ' ')}!`;
      } else {
        saveError = res.error ?? 'Save failed.';
        saveStatus = null;
      }
      syncUi();
    },
    onLoadSlot: (slotId: SaveSlotId) => {
      const res = loadFromSlot(storage, slotId, { validCosmeticIds });
      if (res.ok && res.data) {
        clearBattleTurnLock();
        state = syncOwnedCosmeticsIntoState(
          res.data,
          platform?.mode === 'shenanigans'
        );
        screen = 'playing';
        saveError = null;
        saveStatus = `Loaded ${slotId.replace('_', ' ')}!`;
        ui.closeDrawer();
        syncPlatformSubPath();
        syncMusic();
      } else {
        saveError = res.ok ? 'Empty save slot.' : res.error ?? 'Load failed.';
        saveStatus = null;
      }
      syncUi();
    },
    onDeleteSlot: (slotId: SaveSlotId) => {
      deleteSlot(storage, slotId);
      saveError = null;
      saveStatus = `Deleted ${slotId.replace('_', ' ')}.`;
      syncUi();
    },
    onExportSave: () => {
      const res = exportSave(state, 'slot_1');
      if (!res.ok || !res.data) {
        saveError = res.error ?? 'Could not export save JSON.';
        saveStatus = null;
        syncUi();
        return;
      }
      const blob = new Blob([res.data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `family-stick-rpg-day-${state.day}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      saveStatus = 'Exported save JSON!';
      saveError = null;
      syncUi();
    },
    onImportSaveFile: (file: File) => {
      if (file.size > 262_144) {
        saveError = 'Save file rejected: exceeds 256 KB maximum size.';
        saveStatus = null;
        syncUi();
        return;
      }
      void file.text().then(async (raw) => {
        if (destroyed) return;
        const res = importSave(raw, { validCosmeticIds });
        if (res.ok && res.data) {
          clearBattleTurnLock();
          if (platform?.mode === 'shenanigans') {
            try {
              const hostOwned = await platform.getOwnedCosmetics();
              if (destroyed) return;
              ownedCosmetics = hostOwned;
            } catch {
              // Keep last known host-owned set
            }
            state = syncOwnedCosmeticsIntoState(res.data.state, true);
          } else {
            state = syncOwnedCosmeticsIntoState(res.data.state, false);
          }
          screen = 'playing';
          saveError = null;
          saveStatus = 'Imported save JSON successfully!';
          saveAutosave();
          syncPlatformSubPath();
          syncMusic();
        } else {
          saveError = res.ok ? 'Invalid save envelope.' : `Import rejected: ${res.error ?? 'Invalid JSON'}`;
          saveStatus = null;
        }
        syncUi();
      }).catch(() => {
        if (destroyed) return;
        saveError = 'Could not read save file.';
        saveStatus = null;
        syncUi();
      });
    },
    onMusicVolume: (val) => {
      audio.setMusicVolume(val);
      syncUi();
    },
    onSfxVolume: (val) => {
      audio.setSfxVolume(val);
      syncUi();
    },
    onToggleMute: () => {
      audio.setMuted(!audio.isMuted());
      syncUi();
    },
    onStartNgPlus: (mutators: MutatorId[]) => {
      clearBattleTurnLock();
      ui.clearDialogs();
      ui.closeDrawer();
      ui.resetShopCart();
      dispatch({ type: 'start_ng_plus', mutators }, { skipDialog: true });
      state = syncOwnedCosmeticsIntoState(state, platform?.mode === 'shenanigans');
      screen = 'playing';
      syncPlatformSubPath();
      syncMusic();
      syncUi();
    },
    onInteract: () => handleInteract(),
    onTouchDir: (dir, active) => {
      if (active) touchDirs.add(dir);
      else touchDirs.delete(dir);
    },
    onTouchActionPress: () => {
      audio.unlock();
      if (activeMinigame) {
        if (activeMinigameId === 'dog_chase') {
          activeMinigame.handleAction('jump');
        } else {
          actionJustPressed = true;
        }
        touchActionHeld = true;
      } else if (screen === 'playing' && !state.activeBattle) {
        handleInteract();
      }
    },
    onTouchActionRelease: () => {
      touchActionHeld = false;
    }
  });
  uiInitialized = true;

  function syncUi(): void {
    if (destroyed) return;
    ui.render(getUiSnapshot());
  }

  function resizeAndRender(dt: number): void {
    if (!ctx2d) return;
    const cssW = Math.max(1, window.innerWidth || canvas.clientWidth || 390);
    const cssH = Math.max(1, window.innerHeight || canvas.clientHeight || 844);
    const sizing = computeCanvasBackingSize(cssW, cssH, window.devicePixelRatio || 1);
    if (canvas.width !== sizing.width) canvas.width = sizing.width;
    if (canvas.height !== sizing.height) canvas.height = sizing.height;

    if (activeMinigame) {
      ctx2d.setTransform(sizing.dpr, 0, 0, sizing.dpr, 0, 0);
      ctx2d.clearRect(0, 0, sizing.cssW, sizing.cssH);
      activeMinigame.render(ctx2d, sizing.cssW, sizing.cssH);
    } else {
      renderer.renderFrame(
        ctx2d,
        state,
        content,
        {
          viewportWidth: sizing.cssW,
          viewportHeight: sizing.cssH,
          dpr: sizing.dpr,
          timeSec: elapsedSec,
          isMoving: isPlayerMoving(),
          touchMode: isTouchViewport(),
          interactHintLabel: computeInteractLabel(),
          battleTimingCursor: battleTimingPos
        },
        dt
      );
    }
  }

  function isPlayerMoving(): boolean {
    return (
      heldKeys.has('arrowup') ||
      heldKeys.has('arrowdown') ||
      heldKeys.has('arrowleft') ||
      heldKeys.has('arrowright') ||
      heldKeys.has('w') ||
      heldKeys.has('a') ||
      heldKeys.has('s') ||
      heldKeys.has('d') ||
      touchDirs.size > 0
    );
  }

  function tick(nowMs: number): void {
    if (destroyed) return;
    const rawDt = lastFrameMs > 0 ? (nowMs - lastFrameMs) / 1000 : 1 / 60;
    lastFrameMs = nowMs;
    const dt = Math.min(MAX_DT_SEC, Math.max(0, Number.isFinite(rawDt) ? rawDt : 1 / 60));
    elapsedSec += dt;

    if (screen === 'playing' && activeMinigame) {
      const input: MinigameInputState = {
        up: heldKeys.has('arrowup') || heldKeys.has('w') || touchDirs.has('up'),
        down: heldKeys.has('arrowdown') || heldKeys.has('s') || touchDirs.has('down'),
        left: heldKeys.has('arrowleft') || heldKeys.has('a') || touchDirs.has('left'),
        right: heldKeys.has('arrowright') || heldKeys.has('d') || touchDirs.has('right'),
        action: heldKeys.has(' ') || touchActionHeld,
        actionJustPressed,
        secondaryJustPressed,
        cancelJustPressed,
        pointerX,
        pointerY,
        pointerDown
      };
      actionJustPressed = false;
      secondaryJustPressed = false;
      cancelJustPressed = false;
      activeMinigame.update(dt, input);
      if (activeMinigame) {
        pushMinigameHudSummaryIfChanged();
      }
    } else if (screen === 'playing' && state.activeBattle && state.activeBattle.status === 'ongoing') {
      battleTimingPos += battleTimingDir * dt * 0.85;
      if (battleTimingPos >= 1) {
        battleTimingPos = 1;
        battleTimingDir = -1;
      } else if (battleTimingPos <= 0) {
        battleTimingPos = 0;
        battleTimingDir = 1;
      }
      ui.updateBattleTimingCursor(battleTimingPos);
    } else if (screen === 'playing' && !ui.getOpenDrawer() && !ui.getActiveDialogSnapshot()) {
      let dx = 0;
      let dy = 0;
      if (heldKeys.has('arrowleft') || heldKeys.has('a') || touchDirs.has('left')) dx -= 1;
      if (heldKeys.has('arrowright') || heldKeys.has('d') || touchDirs.has('right')) dx += 1;
      if (heldKeys.has('arrowup') || heldKeys.has('w') || touchDirs.has('up')) dy -= 1;
      if (heldKeys.has('arrowdown') || heldKeys.has('s') || touchDirs.has('down')) dy += 1;
      if (dx !== 0 || dy !== 0) {
        const res = reduce(state, { type: 'move', dx, dy, dt }, content, rng);
        state = res.state;
        syncPlatformSubPath();
        syncUi();
      }
    }

    resizeAndRender(dt);
  }

  const onFirstGesture = (): void => {
    if (!audio.isUnlocked()) {
      audio.unlock();
      syncMusic();
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    onFirstGesture();
    const key = ev.key.toLowerCase();
    if (ui.handleKeyDown(ev)) return;

    const target = ev.target as HTMLElement | null;
    const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
    if (inField) return;

    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      ev.preventDefault();
    }

    const wasHeld = heldKeys.has(key);
    heldKeys.add(key);

    if (activeMinigame) {
      if (!wasHeld && key === ' ') actionJustPressed = true;
      if (!wasHeld && (key === 'shift' || key === 'e')) secondaryJustPressed = true;
      if (!wasHeld && key === 'escape') cancelJustPressed = true;
      return;
    }

    if (!wasHeld && screen === 'playing' && !state.activeBattle && (key === 'e' || key === ' ' || key === 'enter')) {
      handleInteract();
    }
  };

  const onKeyUp = (ev: KeyboardEvent): void => {
    heldKeys.delete(ev.key.toLowerCase());
  };

  const onPointerDown = (ev: PointerEvent): void => {
    onFirstGesture();
    pointerDown = true;
    const rect = canvas.getBoundingClientRect();
    pointerX = ev.clientX - rect.left;
    pointerY = ev.clientY - rect.top;
    if (activeMinigame && rect.width > 0 && rect.height > 0) {
      activeMinigame.handleAction(
        'pointer_tap',
        buildCanvasPointerTapPayload(pointerX, pointerY, rect.width, rect.height)
      );
      if (activeMinigame) {
        pushMinigameHudSummaryIfChanged();
      }
    }
  };

  const onPointerUp = (): void => {
    pointerDown = false;
  };

  const onResize = (): void => {
    resizeAndRender(0);
    syncUi();
  };

  async function boot(): Promise<void> {
    installTestHooks(flags.debugEnabled, {
      getSnapshot: () =>
        buildDebugSnapshot({
          screen,
          platformMode: platform?.mode ?? 'local',
          state,
          scBalance,
          ownedIds: ownedCosmetics,
          equippedIds: getEquippedCosmeticIds(),
          activeDialog: ui.getActiveDialogSnapshot(),
          recentPostMessages: platform?.getRecentPostMessages() ?? []
        }),
      isAudioMuted: () => audio.isMuted(),
      warpToZone: executeDebugWarp,
      setFastForward: executeFastForward
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    document.addEventListener('click', onFirstGesture, { passive: true });

    syncUi();
    raf.start(tick);

    const adapter = await createPlatformAdapter({
      initialLocalBalance: STANDALONE_LOCAL_BALANCE,
      catalogPrices
    });
    if (destroyed) {
      adapter.destroy();
      return;
    }
    platform = adapter;
    syncPlatformSubPath(true);
    unsubAudioToggle = audio.bindPlatformAudioToggle(platform);
    unsubBalance = platform.onBalanceChange((bal) => {
      if (destroyed || !isValidBalance(bal)) return;
      scBalance = bal;
      if (uiInitialized) ui.updateBalance(scBalance);
    });
    try {
      const fetchedBalance = await platform.getBalance();
      if (destroyed) return;
      if (isValidBalance(fetchedBalance)) {
        scBalance = fetchedBalance;
      }
      const fetchedOwned = await platform.getOwnedCosmetics();
      if (destroyed) return;
      ownedCosmetics = fetchedOwned;
    } catch {
      if (destroyed) return;
      scBalance = 0;
    } finally {
      if (!destroyed) {
        state = syncOwnedCosmeticsIntoState(state, platform.mode === 'shenanigans');
      }
    }
    syncUi();
  }

  function destroy(): void {
    destroyed = true;
    clearBattleTurnLock();
    raf.stop();
    for (const t of toastTimers) window.clearTimeout(t);
    toastTimers = [];
    if (ui.getOpenDrawer() === 'wardrobe') {
      platform?.setShellOverlayState('playing');
    }
    lastReportedDistrict = '';
    if (activeMinigame) {
      activeMinigame.unmount();
      activeMinigame = null;
      activeMinigameId = null;
      lastMinigameHudKey = '';
    }
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('click', onFirstGesture);
    unsubAudioToggle?.();
    unsubBalance?.();
    platform?.destroy();
    audio.dispose();
    renderer.dispose();
    ui.destroy();
  }

  return { boot, destroy };
}
