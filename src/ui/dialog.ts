import {
  BURGER_SPOT_DETAILS,
  ITEMS,
  PRINT_BLUEPRINTS
} from '../content/index';
import {
  get3dPrintSuccessChance,
  getTreehouseStageCost,
  getTreehouseUpgradePrice
} from '../engine/index';
import { FILAMENT_PRICE, HOME_DEPOT_PRICES } from '../minigames/index';
import type { ContentRegistry, EngineAction, GameState } from '../engine/types';
import type { Renderer } from '../render/index';
import { el, formatSafeNumber } from './dom';

export interface ActiveDialogOption {
  id: string;
  label: string;
  disabled?: boolean;
  onSelect(): void;
}

export interface QueuedDialogEntry {
  id: string;
  speaker: string;
  title?: string;
  body: string;
  portrait?: string;
  mood?: 'happy' | 'excited' | 'silly' | 'serious' | 'warning' | 'victory';
  options?: ActiveDialogOption[];
  customBody?: HTMLElement;
  onDismiss?(): void;
}

export interface ShopDialogContext {
  state: GameState;
  content: ContentRegistry;
  homeDepotCart: { nails: number; screws: number; lumber: number; filament: number };
  onUpdateCart(patch: Partial<{ nails: number; screws: number; lumber: number; filament: number }>): void;
  onCheckoutHomeDepot(): void;
  onDispatch(action: EngineAction, opts?: { skipDialog?: boolean; skipAutosave?: boolean }): boolean;
  onBuyDirectItem(itemId: string): boolean;
  onLaunchMinigame(minigameId: string): void;
  onStartBattle(enemyId: string): void;
  onPushDialog(entry: QueuedDialogEntry): void;
  onPushDialogImmediate(entry: QueuedDialogEntry): void;
  onClose(): void;
}

export function renderDialogOverlay(
  entry: QueuedDialogEntry,
  queueLength: number,
  renderer: Renderer,
  state: GameState,
  content: ContentRegistry,
  onAdvanceDefault: () => void,
  onClose: () => void
): HTMLElement {
  const portraitCanvas = el('canvas', {
    className: 'dialog-portrait',
    ariaHidden: true
  }) as HTMLCanvasElement;
  portraitCanvas.width = 64;
  portraitCanvas.height = 64;
  const pCtx = portraitCanvas.getContext('2d');
  if (pCtx && entry.portrait) {
    try {
      renderer.renderPortrait(pCtx, entry.portrait, 64, 64, {
        equippedCosmetics: state.equippedCosmetics,
        mood: entry.mood ?? 'happy',
        content
      });
    } catch {
      // Safe fallback if portrait ID unknown
    }
  }

  const headerKids: HTMLElement[] = [];
  if (entry.portrait) headerKids.push(portraitCanvas);
  headerKids.push(
    el('div', {}, [
      el('h2', { className: 'panel-title', text: entry.title || entry.speaker }),
      entry.title && entry.title !== entry.speaker
        ? el('div', { className: 'item-card-meta', text: entry.speaker })
        : null
    ])
  );

  const bodyKids: HTMLElement[] = [];
  if (entry.body) {
    bodyKids.push(el('p', { className: 'dialog-text', text: entry.body }));
  }
  if (entry.customBody) {
    bodyKids.push(entry.customBody);
  }

  const options = entry.options ?? [];
  const optionsWrap = el('div', { className: 'dialog-options' });
  if (options.length > 0) {
    options.forEach((opt, idx) => {
      optionsWrap.appendChild(
        el('button', {
          type: 'button',
          className: idx === 0 ? 'btn-primary dialog-option-btn' : 'dialog-option-btn',
          testId: `dialog-option-${idx}`,
          disabled: Boolean(opt.disabled),
          ariaLabel: opt.label,
          on: { click: () => opt.onSelect() }
        }, [`${idx + 1}. ${opt.label}`])
      );
    });
  } else if (!entry.customBody) {
    optionsWrap.appendChild(
      el('button', {
        type: 'button',
        className: 'btn-primary dialog-option-btn',
        testId: 'dialog-option-0',
        ariaLabel: queueLength > 1 ? 'Next' : 'OK',
        on: { click: () => onAdvanceDefault() }
      }, [queueLength > 1 ? `Next (${queueLength - 1} more)` : 'OK'])
    );
  }
  if (optionsWrap.childNodes.length > 0) {
    bodyKids.push(optionsWrap);
  }

  const card = el('div', {
    className: entry.customBody ? 'panel-card' : 'panel-card panel-card-narrow',
    role: 'dialog',
    ariaModal: true,
    ariaLabel: entry.title || entry.speaker,
    testId: 'dialog-overlay',
    tabIndex: -1
  }, [
    el('div', { className: 'panel-header' }, [
      el('div', { className: 'dialog-header-main' }, headerKids),
      el('button', {
        type: 'button',
        className: 'btn-sm',
        ariaLabel: 'Close dialog',
        on: { click: () => onClose() }
      }, [queueLength > 1 ? `Skip (${queueLength})` : 'Close'])
    ]),
    el('div', { className: 'panel-body' }, bodyKids)
  ]);

  return el('div', { className: 'backdrop-layer dialog-backdrop' }, [card]);
}

export function buildHomeDepotEntry(ctx: ShopDialogContext): QueuedDialogEntry {
  const { homeDepotCart: cart, state } = ctx;
  const rows: Array<{
    key: 'nails' | 'screws' | 'lumber' | 'filament';
    label: string;
    price: number;
  }> = [
    { key: 'nails', label: 'Nails', price: HOME_DEPOT_PRICES.nails },
    { key: 'screws', label: 'Screws', price: HOME_DEPOT_PRICES.screws },
    { key: 'lumber', label: 'Lumber', price: HOME_DEPOT_PRICES.lumber },
    { key: 'filament', label: 'Filament', price: FILAMENT_PRICE }
  ];

  const total =
    cart.nails * HOME_DEPOT_PRICES.nails +
    cart.screws * HOME_DEPOT_PRICES.screws +
    cart.lumber * HOME_DEPOT_PRICES.lumber +
    cart.filament * FILAMENT_PRICE;

  const list = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } }, rows.map((r) =>
    el('div', { className: 'shop-row' }, [
      el('div', {}, [
        el('div', { className: 'item-card-title', text: `${r.label} ($${r.price})` }),
        el('div', { className: 'item-card-meta', text: `In cart: ${cart[r.key]}` })
      ]),
      el('div', { className: 'qty-controls' }, [
        el('button', {
          type: 'button',
          className: 'btn-sm btn-ghost',
          disabled: cart[r.key] <= 0,
          ariaLabel: `- ${r.label}`,
          on: { click: () => ctx.onUpdateCart({ [r.key]: Math.max(0, cart[r.key] - 1) }) }
        }, [`- ${r.label}`]),
        el('button', {
          type: 'button',
          className: 'btn-sm btn-primary',
          ariaLabel: `+ ${r.label}`,
          on: { click: () => ctx.onUpdateCart({ [r.key]: cart[r.key] + 1 }) }
        }, [`+ ${r.label}`])
      ])
    ])
  ));

  const customBody = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, [
    el('div', { className: 'tag-row' }, [
      el('span', { className: 'chip chip-gold', text: `Wallet: $${formatSafeNumber(state.dollars)}` }),
      el('span', { className: 'chip', text: `Cart Total: $${total}` })
    ]),
    list,
    el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } }, [
      // Checkout stays ENABLED for non-empty over-budget carts so clicking shows Too Expensive alert with keepOpen!
      el('button', {
        type: 'button',
        className: 'btn-success',
        disabled: total <= 0,
        ariaLabel: 'Checkout / Buy',
        on: { click: () => ctx.onCheckoutHomeDepot() }
      }, [`Checkout / Buy ($${total})`]),
      el('button', {
        type: 'button',
        className: 'btn-accent',
        ariaLabel: 'Work Shift at Home Depot',
        on: { click: () => ctx.onLaunchMinigame('home_depot_shift') }
      }, ['Work Shift'])
    ])
  ]);

  return {
    id: 'shop_home_depot',
    speaker: 'Apron Sam',
    title: 'Home Depot',
    body: 'Stock up on Nails, Screws, Lumber, and Filament for the Shed-Style Treehouse and Bambu lab — or work a shift for pay!',
    portrait: 'home_depot_clerk',
    customBody
  };
}

export function buildGaragePrinterEntry(ctx: ShopDialogContext): QueuedDialogEntry {
  const { state, content } = ctx;
  const filamentOwned = state.inventory.materials['filament'] ?? 0;
  const cards = Object.values(PRINT_BLUEPRINTS).map((bp) => {
    const done = state.printsCompleted.includes(bp.id);
    const odds = get3dPrintSuccessChance(state, bp, 70, content.skills);
    const canAfford = filamentOwned >= bp.filamentCost;
    return el('article', {
      className: `item-card ${done ? 'unlocked' : ''}`,
      testId: `print-${bp.id}`,
      attrs: { 'data-print-id': bp.id }
    }, [
      el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '4px' } }, [
        el('span', { className: 'chip', text: bp.printer }),
        el('span', { className: 'chip', text: `${Math.round(odds)}% odds` })
      ]),
      el('div', { className: 'item-card-title', text: bp.name }),
      el('div', { className: 'item-card-meta', text: `${bp.filamentCost} filament • ${bp.description}` }),
      el('button', {
        type: 'button',
        className: 'btn-primary btn-sm',
        disabled: !canAfford,
        ariaLabel: `Print ${bp.name}`,
        on: { click: () => ctx.onDispatch({ type: 'print_3d', blueprintId: bp.id, calibrationScore: 80 }) }
      }, [done ? 'Print Again' : `Print (${bp.filamentCost} fil)`])
    ]);
  });

  const juiceReady = Boolean(state.flags['boss_defeated_evil_hamburger_part1']);
  const juiceItem = ITEMS['super_power_juice_sample'];
  const customBody = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, [
    el('div', { className: 'tag-row' }, [
      el('span', { className: 'chip chip-gold', text: `Filament: ${filamentOwned}` }),
      el('span', { className: 'chip', text: `Printed: ${state.printsCompleted.length}/10` }),
      el('button', {
        type: 'button',
        className: 'btn-accent btn-sm',
        ariaLabel: 'Calibrate & Print',
        on: { click: () => ctx.onLaunchMinigame('print_lab') }
      }, ['Calibrate & Print'])
    ]),
    juiceReady && juiceItem
      ? el('div', { className: 'shop-row' }, [
          el('div', {}, [
            el('div', { className: 'item-card-title', text: `${juiceItem.name} ($${juiceItem.price})` }),
            el('div', { className: 'item-card-meta', text: juiceItem.description })
          ]),
          el('button', {
            type: 'button',
            className: 'btn-accent btn-sm',
            disabled: state.dollars < juiceItem.price,
            ariaLabel: `Buy ${juiceItem.name}`,
            on: { click: () => ctx.onBuyDirectItem('super_power_juice_sample') }
          }, [`Buy $${juiceItem.price}`])
        ])
      : null,
    el('div', { className: 'card-grid-wide' }, cards)
  ]);

  return {
    id: 'shop_garage_printer_lab',
    speaker: 'Bambu Workshop',
    title: 'Garage Tech Station — X1C & A1 mini',
    body: 'Calibration and maker skill drive every print on the Bambu X1C and Elliot\'s A1 mini — retry freely anytime to dial in your first layer!',
    portrait: 'dad_kyle',
    customBody
  };
}

export function buildFuguExpressEntry(ctx: ShopDialogContext): QueuedDialogEntry {
  const meals =
    ctx.state.activeSibling === 'asher'
      ? ['california_roll', 'dumplings', 'mystery_roll']
      : ['california_roll', 'bento_box', 'mystery_roll'];
  const list = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } }, meals.map((id) => {
    const def = ITEMS[id];
    if (!def) return null;
    return el('div', { className: 'shop-row' }, [
      el('div', {}, [
        el('div', { className: 'item-card-title', text: `${def.name} — $${def.price}` }),
        el('div', { className: 'item-card-meta', text: def.description })
      ]),
      el('button', {
        type: 'button',
        className: 'btn-primary btn-sm',
        disabled: ctx.state.dollars < def.price,
        ariaLabel: `Order ${def.name} for $${def.price}`,
        on: { click: () => ctx.onDispatch({ type: 'buy_fugu_meal', mealId: id }) }
      }, [`Order $${def.price}`])
    ]);
  }));

  return {
    id: 'shop_fugu_express',
    speaker: 'Chef Kenji',
    title: 'Fugu Express',
    body: 'Fresh sushi rolls — strictly no cheddar, no onions! Asher loves Steamed Dumplings, Elliot loves the Chef Bento Box, and brave siblings can try the Mystery Roll.',
    portrait: 'fugu_chef',
    customBody: el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, [
      el('span', { className: 'chip chip-gold', text: `Wallet: $${formatSafeNumber(ctx.state.dollars)}` }),
      list
    ])
  };
}

export function buildBurgerPalloozaEntry(ctx: ShopDialogContext): QueuedDialogEntry {
  const spots = Object.values(BURGER_SPOT_DETAILS);
  const ratedIds = new Set(ctx.state.foodRatings.map((r) => r.spotId));

  const grid = el('div', { className: 'card-grid-wide' }, spots.map((sp) => {
    const rated = ratedIds.has(sp.spotId);
    return el('article', {
      className: `item-card ${rated ? 'unlocked' : ''}`,
      testId: `burger-spot-${sp.spotId}`,
      attrs: { 'data-spot-id': sp.spotId }
    }, [
      el('div', { className: 'item-card-title', text: `${sp.name} (${sp.familyScore}/5)` }),
      el('div', { className: 'item-card-meta', text: `Signature: ${sp.signatureItem}` }),
      el('div', { className: 'item-card-meta', text: sp.note }),
      el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: 'auto' } }, [
        el('button', {
          type: 'button',
          className: 'btn-primary btn-sm',
          ariaLabel: `Rate ${sp.name} 5/5 Awesome sauce`,
          on: {
            click: () =>
              ctx.onDispatch({
                type: 'rate_burger_spot',
                entry: {
                  spotId: sp.spotId,
                  spotName: sp.name,
                  category: 'burger',
                  rating: 5,
                  note: `${sp.signatureItem} — 5/5 Awesome sauce!`
                }
              })
          }
        }, [rated ? 'Rated 5/5' : '5/5 Awesome sauce']),
        sp.hasZucchiniTrap
          ? el('button', {
              type: 'button',
              className: 'btn-accent btn-sm',
              ariaLabel: 'Skip the Zucchini bluff',
              on: {
                click: () =>
                  ctx.onDispatch({
                    type: 'rate_burger_spot',
                    entry: {
                      spotId: sp.spotId,
                      spotName: sp.name,
                      category: 'burger',
                      rating: 4,
                      note: 'Skip the zucchini — adult size burger!',
                      skippedZucchini: true
                    }
                  })
              }
            }, ['Skip the Zucchini'])
          : null
      ])
    ]);
  }));

  return {
    id: 'shop_burger_pallooza',
    speaker: 'Judge Patty',
    title: 'BurgerPallooza HQ',
    body: 'Rate all 10 family burger spots on the official 1-to-5 Awesome sauce scale! Mind Moxie Burger — always skip the zucchini.',
    portrait: 'burger_judge',
    customBody: el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, [
      el('button', {
        type: 'button',
        className: 'btn-accent',
        ariaLabel: 'Launch BurgerPallooza Tour minigame',
        on: { click: () => ctx.onLaunchMinigame('burger_tour') }
      }, ['Start BurgerPallooza Tour']),
      grid
    ])
  };
}

export function buildFreezeDriedEntry(ctx: ShopDialogContext): QueuedDialogEntry {
  const { state } = ctx;
  const spItem = ITEMS['item_salt_pepper']!;
  const hasSp = (state.inventory.items['item_salt_pepper'] ?? 0) > 0;
  const meals = [
    'fd_spaghetti',
    'fd_alfredo',
    'fd_tikka_masala',
    'fd_beef_stew',
    'fd_chicken_fried_rice',
    'fd_rice_chicken',
    'fd_pad_thai',
    'fd_biscuits_gravy',
    'fd_mango_sticky_rice'
  ];

  const rows = meals.map((id) => {
    const def = ITEMS[id];
    if (!def) return null;
    const isMango = id === 'fd_mango_sticky_rice' || Boolean(def.isPrank);
    const ownedQty = state.inventory.items[id] ?? 0;
    const canAffordOrOwn = ownedQty > 0 || state.dollars >= def.price;
    const mainBtn = el('button', {
      type: 'button',
      className: isMango ? 'btn-danger btn-sm' : 'btn-primary btn-sm',
      disabled: !canAffordOrOwn,
      ariaLabel: isMango
        ? 'Taste Mango Sticky Rice'
        : ownedQty > 0
          ? `Eat ${def.name}`
          : `Buy and try ${def.name}`,
      on: {
        click: () => {
          if (ownedQty <= 0) {
            const bought = ctx.onBuyDirectItem(id);
            if (!bought) return;
          }
          const ok = ctx.onDispatch(
            { type: 'eat_freeze_dried', mealId: id },
            isMango ? { skipDialog: true } : undefined
          );
          if (isMango && ok) {
            ctx.onPushDialogImmediate({
              id: 'mango_prank_alert',
              speaker: 'Ranger Dana',
              title: 'NOT A TREAT!',
              body: 'Mango Sticky Rice: NOT A TREAT! Everyone laughs and warns Elliot not to count it as dessert.',
              portrait: 'ranger_dana',
              mood: 'silly'
            });
          }
        }
      }
    }, [isMango ? 'Mango Sticky Rice' : ownedQty > 0 ? `Eat (${ownedQty} owned)` : `Buy & Try ($${def.price})`]);
    const actionControl = isMango
      ? el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, [
          mainBtn,
          el('button', {
            type: 'button',
            className: 'btn-accent btn-sm',
            testId: `buy-bag-${id}`,
            disabled: state.dollars < def.price,
            ariaLabel: `Buy ${def.name} to bag for $${def.price}`,
            on: {
              click: () => {
                ctx.onBuyDirectItem(id);
              }
            }
          }, [`Buy ${def.name} (Bag) — $${def.price}`])
        ])
      : mainBtn;
    return el('div', { className: 'shop-row' }, [
      el('div', { style: { flex: '1 1 200px', minWidth: '0' } }, [
        el('div', { className: 'item-card-title', text: `${def.name}${def.containsMilk ? ' (Contains milk)' : ''} — $${def.price}` }),
        el('div', { className: 'item-card-meta', text: isMango ? '1.75/5 — NOT A TREAT! Try at your own risk.' : def.description })
      ]),
      actionControl
    ]);
  });

  const spRow = el('div', { className: 'shop-row' }, [
    el('div', { style: { flex: '1 1 200px', minWidth: '0' } }, [
      el('div', { className: 'item-card-title', text: `${spItem.name} — $${spItem.price}` }),
      el('div', { className: 'item-card-meta', text: 'Essential trail upgrade! Pair Salt & Pepper with Fettuccine Alfredo for a bonus.' })
    ]),
    el('button', {
      type: 'button',
      className: hasSp ? 'btn-success btn-sm' : 'btn-accent btn-sm',
      disabled: hasSp || state.dollars < spItem.price,
      ariaLabel: `Buy ${spItem.name} for $${spItem.price}`,
      on: { click: () => ctx.onBuyDirectItem('item_salt_pepper') }
    }, [hasSp ? 'Owned' : `Buy $${spItem.price}`])
  ]);

  return {
    id: 'shop_freeze_dried',
    speaker: 'Ranger Dana',
    title: 'Basecamp Supply Outpost',
    body: 'Mountain House & Backpackers Pantry trail rations! Watch for milk labels (Pad Thai, Alfredo, Biscuits), pack Salt & Pepper, and remember Elliot rates Tikka Masala 4.9/5.',
    portrait: 'ranger_dana',
    customBody: el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } }, [
      el('span', { className: 'chip chip-gold', text: `Wallet: $${formatSafeNumber(state.dollars)}` }),
      spRow,
      ...rows
    ])
  };
}

export function buildTreehouseEntry(ctx: ShopDialogContext): QueuedDialogEntry {
  const th = ctx.state.treehouse;
  const nextStage = th.stage < 10 ? th.stage + 1 : 10;
  const cost = getTreehouseStageCost(nextStage);
  const upgrades: Array<{
    key: 'couch' | 'tv' | 'leds' | 'cable_clips' | 'ams_riser' | 'a1_mini_desk';
    label: string;
    owned: boolean;
  }> = [
    { key: 'couch', label: 'Couch', owned: th.hasCouch },
    { key: 'tv', label: 'Free TV', owned: th.hasTV },
    { key: 'leds', label: 'RGB LEDs', owned: th.hasLEDs },
    { key: 'cable_clips', label: 'Cable Clips', owned: th.hasCableClips },
    { key: 'ams_riser', label: 'AMS Riser', owned: th.hasAmsRiser },
    { key: 'a1_mini_desk', label: 'A1 mini Desk', owned: th.hasA1MiniDesk }
  ];

  const upgradeRows = upgrades.map((u) => {
    const price = getTreehouseUpgradePrice(ctx.state, u.key);
    const requiresTen = u.key === 'couch' || u.key === 'tv' || u.key === 'leds';
    const disabled = u.owned || (requiresTen && th.stage < 10) || ctx.state.dollars < price;
    return el('div', { className: 'shop-row' }, [
      el('div', {}, [
        el('div', { className: 'item-card-title', text: u.label }),
        el('div', {
          className: 'item-card-meta',
          text: u.owned ? 'Installed!' : requiresTen && th.stage < 10 ? `Requires Stage 10 ($${price})` : `Price: $${price}`
        })
      ]),
      el('button', {
        type: 'button',
        className: u.owned ? 'btn-success btn-sm' : 'btn-primary btn-sm',
        disabled,
        ariaLabel: u.label,
        on: { click: () => ctx.onDispatch({ type: 'buy_treehouse_upgrade', upgrade: u.key }) }
      }, [u.owned ? 'Installed' : `Install $${price}`])
    ]);
  });

  return {
    id: 'shop_treehouse_build',
    speaker: 'Backyard Build Site',
    title: `Shed-Style Treehouse (Stage ${th.stage}/10)`,
    body: th.stage >= 10
      ? 'Framing complete! Install the Couch, Free TV, and RGB LEDs — then watch out for Evil Hamburger!'
      : `Next stage needs ${cost.nails} Nails, ${cost.screws} Screws, and ${cost.lumber} Lumber.`,
    customBody: el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, [
      el('div', { className: 'tag-row' }, [
        el('span', { className: 'chip', text: `Nails: ${ctx.state.inventory.nails}` }),
        el('span', { className: 'chip', text: `Screws: ${ctx.state.inventory.screws}` }),
        el('span', { className: 'chip', text: `Lumber: ${ctx.state.inventory.lumber}` }),
        el('span', { className: 'chip chip-gold', text: `$${formatSafeNumber(ctx.state.dollars)}` })
      ]),
      th.stage < 10
        ? el('button', {
            type: 'button',
            className: 'btn-accent',
            ariaLabel: `Upgrade Treehouse to Stage ${nextStage}`,
            on: { click: () => ctx.onDispatch({ type: 'upgrade_treehouse_stage' }) }
          }, [`Upgrade to Stage ${nextStage}`])
        : el('span', { className: 'ok-banner', text: 'Stage 10 Complete!' }),
      ...upgradeRows
    ])
  };
}

export function buildRetroArcadeEntry(ctx: ShopDialogContext): QueuedDialogEntry {
  return {
    id: 'shop_retro_arcade',
    speaker: 'Pixel Pat',
    title: 'Retro Arcade',
    body: 'Glowing CRT cabinets line the wall — including the secret Retro Doom raycaster tucked behind the skeeball machine!',
    portrait: 'arcade_wizard',
    customBody: el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } }, [
      el('button', {
        type: 'button',
        className: 'btn-accent',
        testId: 'retro-doom-btn',
        ariaLabel: 'Launch Retro Doom secret raycaster',
        on: { click: () => ctx.onLaunchMinigame('retro_doom_egg') }
      }, ['Play Secret Retro Doom'])
    ])
  };
}

export function buildSlurpeeEntry(ctx: ShopDialogContext): QueuedDialogEntry {
  return {
    id: 'shop_slurpee',
    speaker: '7-Eleven Slurpee Roadtrip',
    title: 'GA 7/11 Slurpee Run',
    body: 'Layer Mom, Dad, Asher, and Elliot colors across Chickamauga 7-Eleven, Coolidge Park, and Ringgold 7-Eleven!',
    portrait: 'slurpee_clerk_north',
    options: [
      {
        id: 'slurpee_go',
        label: 'Start Slurpee Run Minigame',
        onSelect: () => ctx.onLaunchMinigame('slurpee_run')
      }
    ]
  };
}
