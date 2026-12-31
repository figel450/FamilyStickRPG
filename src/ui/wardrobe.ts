import { COSMETICS } from '../content/index';
import type { CosmeticCategory, CosmeticItem, GameState } from '../engine/types';
import { el, formatSafeNumber, svgIcon } from './dom';

const CATEGORY_LABELS: Readonly<Record<CosmeticCategory, string>> = {
  hat: 'Hats',
  outfit: 'Outfits',
  trail: 'Trails',
  emote: 'Emotes',
  treehouse_led: 'LEDs',
  treehouse_poster: 'Posters',
  treehouse_decor: 'Decor',
  dog_gear: 'Dog Gear',
  ui_theme: 'UI Themes',
  title_badge: 'Titles'
};

export interface WardrobeDrawerCallbacks {
  state: GameState;
  balance: number;
  ownedIds: readonly string[];
  equippedIds: readonly string[];
  dailyClaimed: boolean;
  inFlightIds: ReadonlySet<string>;
  selectedCategory: CosmeticCategory | 'all';
  feedback: { text: string; kind: 'ok' | 'err' } | null;
  onSelectCategory(cat: CosmeticCategory | 'all'): void;
  onClaimDaily(): void;
  onBuy(item: CosmeticItem): void;
  onEquip(item: CosmeticItem): void;
  onClose(): void;
}

export function isCosmeticBuyDisabled(balance: number, price: number, inFlight: boolean): boolean {
  return (
    typeof balance !== 'number' ||
    typeof price !== 'number' ||
    !Number.isFinite(balance) ||
    !Number.isFinite(price) ||
    balance < 0 ||
    price < 0 ||
    balance < price ||
    inFlight
  );
}

const CATALOG_COSMETIC_IDS = new Set(COSMETICS.map((item) => item.id));

export function renderWardrobeDrawer(cb: WardrobeDrawerCallbacks): HTMLElement {
  const ownedSet = new Set(
    [...cb.state.ownedCosmetics, ...cb.ownedIds].filter((id) => CATALOG_COSMETIC_IDS.has(id))
  );
  const equippedMap = cb.state.equippedCosmetics;

  const bonusBtn = el('button', {
    type: 'button',
    className: 'btn-accent',
    disabled: cb.dailyClaimed,
    ariaLabel: 'Claim Daily Bonus (+25 SC)',
    on: { click: () => cb.onClaimDaily() }
  }, [
    svgIcon('shani_coin', 15),
    cb.dailyClaimed ? 'Daily Bonus Claimed' : 'Claim Daily Bonus (+25 SC)'
  ]);

  const catRow = el('div', { className: 'tab-row', role: 'tablist', ariaLabel: 'Cosmetic categories' });
  const cats: Array<CosmeticCategory | 'all'> = [
    'all',
    'hat',
    'outfit',
    'trail',
    'emote',
    'treehouse_led',
    'treehouse_poster',
    'treehouse_decor',
    'dog_gear',
    'ui_theme',
    'title_badge'
  ];
  for (const cat of cats) {
    catRow.appendChild(
      el('button', {
        type: 'button',
        role: 'tab',
        className: 'btn-sm tab-btn',
        ariaSelected: cb.selectedCategory === cat,
        ariaLabel: `Filter ${cat === 'all' ? 'All cosmetics' : CATEGORY_LABELS[cat]}`,
        on: { click: () => cb.onSelectCategory(cat) }
      }, [cat === 'all' ? `All (${COSMETICS.length})` : CATEGORY_LABELS[cat]])
    );
  }

  // Keep all 48 cards mounted when 'all' is selected (default); filter visually by category tab.
  const visibleItems =
    cb.selectedCategory === 'all'
      ? COSMETICS
      : COSMETICS.filter((item) => item.category === cb.selectedCategory);

  const grid = el('div', { className: 'card-grid-wide' }, visibleItems.map((item) => {
    const owned = ownedSet.has(item.id);
    const equipped = equippedMap[item.category] === item.id;
    const busy = cb.inFlightIds.has(item.id);

    const actionBtn = owned
      ? el('button', {
          type: 'button',
          className: equipped ? 'btn-success btn-sm' : 'btn-primary btn-sm',
          testId: `cosmetic-equip-${item.id}`,
          ariaPressed: equipped,
          ariaLabel: equipped ? `Unequip ${item.name}` : `Equip ${item.name}`,
          attrs: { 'data-cosmetic-id': item.id },
          on: { click: () => cb.onEquip(item) }
        }, [equipped ? 'Equipped' : 'Equip'])
      : el('button', {
          type: 'button',
          className: 'btn-accent btn-sm',
          testId: `cosmetic-buy-${item.id}`,
          disabled: isCosmeticBuyDisabled(cb.balance, item.price, busy),
          ariaLabel: `Buy ${item.name} for ${item.price} Shani Coins`,
          attrs: { 'data-cosmetic-id': item.id },
          on: { click: () => cb.onBuy(item) }
        }, [busy ? 'Buying...' : `Buy ${item.price} SC`]);

    return el('article', {
      className: `item-card ${owned ? 'owned' : ''}`,
      testId: `cosmetic-card-${item.id}`,
      attrs: {
        'data-cosmetic-id': item.id,
        'data-cosmetic-category': item.category,
        'data-category': item.category,
        'data-gameplay-effect': 'null',
        'data-price': String(item.price)
      }
    }, [
      el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' } }, [
        el('span', { className: 'chip', text: CATEGORY_LABELS[item.category] }),
        el('span', { className: 'chip chip-cosmetic', text: 'Cosmetic only' })
      ]),
      el('div', { className: 'item-card-title', text: item.name }),
      el('div', { className: 'item-card-meta', text: item.description }),
      el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', gap: '6px' } }, [
        el('span', { className: 'chip chip-gold', text: `${item.price} SC` }),
        actionBtn
      ])
    ]);
  }));

  const displayBalance =
    typeof cb.balance === 'number' && Number.isFinite(cb.balance) && cb.balance >= 0 ? cb.balance : 0;
  const bodyKids: HTMLElement[] = [
    el('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } }, [
      el('div', { className: 'tag-row' }, [
        el('span', { className: 'chip chip-gold wardrobe-balance-chip', text: `Balance: ${formatSafeNumber(displayBalance)} SC` }),
        el('span', { className: 'chip', text: `Owned: ${ownedSet.size}/${COSMETICS.length}` }),
        el('span', { className: 'chip chip-cosmetic', text: 'Strictly visual style only' })
      ]),
      bonusBtn
    ])
  ];
  if (cb.feedback) {
    bodyKids.push(el('div', {
      className: cb.feedback.kind === 'ok' ? 'ok-banner' : 'alert-banner',
      role: cb.feedback.kind === 'err' ? 'alert' : 'status',
      text: cb.feedback.text
    }));
  }
  bodyKids.push(catRow, grid);

  const card = el('div', {
    className: 'panel-card',
    role: 'dialog',
    ariaModal: true,
    ariaLabel: 'Wardrobe and Shani Coins shop'
  }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title' }, [svgIcon('crown', 18, '#fde047'), 'Wardrobe — Shani Coins Shop']),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close wardrobe', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    el('div', { className: 'panel-body' }, bodyKids)
  ]);

  return el('div', {
    className: 'backdrop-layer',
    testId: 'wardrobe-drawer'
  }, [card]);
}
