import {
  ACHIEVEMENTS,
  ACT_DEFINITIONS,
  BESTIARY_ENTRIES,
  CAST_PROFILES,
  COLLECTIBLES,
  ELLIOT_BIRTHDAY_TITLES,
  FAST_TRAVEL_PINS,
  ITEMS,
  SKILLS,
  SKILL_TREE_META
} from '../content/index';
import type { SaveSlotId, SaveSlotSummary } from '../engine/save';
import type { ContentRegistry, DistrictId, GameState, SkillTreeId } from '../engine/types';
import { el, formatSafeNumber, svgIcon } from './dom';

export interface QuestsDrawerCallbacks {
  state: GameState;
  content: ContentRegistry;
  onClaimBounty(bountyId: string): void;
  onTurnInQuest(questId: string): void;
  onClose(): void;
}

export function renderQuestsDrawer(cb: QuestsDrawerCallbacks): HTMLElement {
  const s = cb.state;
  const acts = ACT_DEFINITIONS.map((act) => {
    const done = s.completedActs.includes(act.act);
    return el('div', { className: `item-card ${done ? 'unlocked' : ''}` }, [
      el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '6px' } }, [
        el('div', { className: 'item-card-title', text: `Act ${act.act}: ${act.title}` }),
        el('span', { className: 'chip', text: done ? 'Done' : s.currentAct === act.act ? 'Active' : 'Upcoming' })
      ]),
      el('div', { className: 'item-card-meta', text: act.subtitle }),
      el('div', { className: 'item-card-meta', text: act.summary })
    ]);
  });

  const activeQuests = Object.values(cb.content.quests)
    .filter((q) => {
      const p = s.quests[q.id];
      return p && (p.status === 'active' || p.status === 'ready');
    })
    .slice(0, 10)
    .map((q) => {
      const p = s.quests[q.id]!;
      return el('div', { className: 'shop-row' }, [
        el('div', { style: { minWidth: '0', flex: '1 1 180px' } }, [
          el('div', { className: 'item-card-title', text: q.title }),
          el('div', { className: 'item-card-meta', text: q.description })
        ]),
        p.status === 'ready'
          ? el('button', {
              type: 'button',
              className: 'btn-success btn-sm',
              ariaLabel: `Turn in ${q.title}`,
              on: { click: () => cb.onTurnInQuest(q.id) }
            }, ['Turn In'])
          : el('span', { className: 'chip', text: 'In Progress' })
      ]);
    });

  const bountyNodes = s.dailyBounties.map((b) => {
    const canClaim = !b.claimed && b.progress >= b.target;
    return el('div', { className: `shop-row ${b.claimed ? 'owned' : ''}` }, [
      el('div', { style: { minWidth: '0', flex: '1 1 180px' } }, [
        el('div', { className: 'item-card-title', text: `${b.title} (${formatSafeNumber(b.progress)}/${formatSafeNumber(b.target)})` }),
        el('div', { className: 'item-card-meta', text: `${b.description} • Reward: +10 SC, $${b.rewardDollars}, +${b.rewardXp} XP` })
      ]),
      el('button', {
        type: 'button',
        className: b.claimed ? 'btn-ghost btn-sm' : canClaim ? 'btn-accent btn-sm' : 'btn-sm',
        testId: `bounty-claim-${b.id}`,
        disabled: b.claimed || !canClaim,
        ariaLabel: `Claim bounty ${b.title} (+10 SC, $${b.rewardDollars}, +${b.rewardXp} XP)`,
        on: { click: () => cb.onClaimBounty(b.id) }
      }, [b.claimed ? 'Claimed (+10 SC)' : canClaim ? 'Claim (+10 SC)' : `+10 SC / $${b.rewardDollars}`])
    ]);
  });

  const card = el('div', { className: 'panel-card', role: 'dialog', ariaModal: true, ariaLabel: 'Quests and Daily Bounties' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title' }, [svgIcon('star', 18), 'Quests & 5-Act Story']),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close quests', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    el('div', { className: 'panel-body' }, [
      el('h3', { className: 'panel-title', text: `Daily Bounties (Day ${formatSafeNumber(s.day, 1)})` }),
      ...(bountyNodes.length > 0 ? bountyNodes : [el('div', { className: 'item-card-meta', text: 'Bounties refresh each morning.' })]),
      el('h3', { className: 'panel-title', text: 'Story Acts' }),
      el('div', { className: 'card-grid-wide' }, acts),
      el('h3', { className: 'panel-title', text: 'Active Quests' }),
      ...(activeQuests.length > 0 ? activeQuests : [el('div', { className: 'item-card-meta', text: 'Explore the neighborhood or talk to family for your next quest!' })])
    ])
  ]);
  return el('div', { className: 'backdrop-layer', testId: 'quests-drawer' }, [card]);
}

export interface SkillsDrawerCallbacks {
  state: GameState;
  onUnlockSkill(skillId: string): void;
  onClose(): void;
}

export function renderSkillsDrawer(cb: SkillsDrawerCallbacks): HTMLElement {
  const s = cb.state;
  const trees: SkillTreeId[] = ['maker', 'athletics', 'comedy'];

  const treeSections = trees.map((tree) => {
    const meta = SKILL_TREE_META[tree];
    const perks = Object.values(SKILLS).filter((sk) => sk.tree === tree);
    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } }, [
      el('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' } }, [
        el('h3', { className: 'panel-title', text: meta.name }),
        el('span', { className: 'chip', text: meta.subtitle })
      ]),
      el('div', { className: 'card-grid-wide' }, perks.map((sk) => {
        const unlocked = s.unlockedSkills.includes(sk.id);
        const prereqMet = !sk.prerequisiteId || s.unlockedSkills.includes(sk.prerequisiteId);
        const canUnlock = !unlocked && prereqMet && s.skillPoints >= sk.cost;
        return el('article', {
          className: `item-card ${unlocked ? 'unlocked' : ''}`,
          attrs: {
            'data-skill-id': sk.id,
            'data-skill-tier': String(sk.tier)
          }
        }, [
          el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '4px' } }, [
            el('span', { className: 'chip', text: `Tier ${sk.tier}` }),
            el('span', { className: 'chip chip-gold', text: `${sk.cost} SP` })
          ]),
          el('div', { className: 'item-card-title', text: sk.name }),
          el('div', { className: 'item-card-meta', text: sk.description }),
          el('button', {
            type: 'button',
            testId: `skill-perk-${sk.id}`,
            attrs: {
              'data-skill-id': sk.id,
              'data-skill-tier': String(sk.tier)
            },
            className: unlocked ? 'btn-success btn-sm' : canUnlock ? 'btn-primary btn-sm' : 'btn-ghost btn-sm',
            disabled: unlocked || !canUnlock,
            ariaLabel: unlocked
              ? `${sk.name} (Tier ${sk.tier}) unlocked`
              : `Unlock ${sk.name} (Tier ${sk.tier}, ${sk.cost} SP)`,
            on: { click: () => cb.onUnlockSkill(sk.id) }
          }, [unlocked ? 'Unlocked' : prereqMet ? `Unlock (${sk.cost} SP)` : 'Needs Prereq'])
        ]);
      }))
    ]);
  });

  const card = el('div', { className: 'panel-card', role: 'dialog', ariaModal: true, ariaLabel: 'Skill Trees' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title' }, [svgIcon('star', 18), `Skills (${formatSafeNumber(s.skillPoints)} SP available)`]),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close skills', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    el('div', { className: 'panel-body' }, treeSections)
  ]);
  return el('div', { className: 'backdrop-layer', testId: 'skills-drawer' }, [card]);
}

export interface MapDrawerCallbacks {
  state: GameState;
  content: ContentRegistry;
  onFastTravel(pinId: string): void;
  onDistrictTravel(district: DistrictId): void;
  onClose(): void;
}

export function renderMapDrawer(cb: MapDrawerCallbacks): HTMLElement {
  const s = cb.state;
  const districtIds: DistrictId[] = ['home', 'downtown', 'sports', 'wilderness'];
  const districtLabels: Record<DistrictId, string> = {
    home: 'Home',
    downtown: 'Downtown',
    sports: 'Sports',
    wilderness: 'Wilderness'
  };

  const quickBar = el('div', { className: 'tab-row' }, districtIds.map((dId) =>
    el('button', {
      type: 'button',
      className: s.district === dId ? 'btn-primary btn-sm' : 'btn-sm',
      ariaLabel: `Travel to ${districtLabels[dId]} district`,
      on: { click: () => cb.onDistrictTravel(dId) }
    }, [districtLabels[dId]])
  ));

  const pinSections = districtIds.map((dId) => {
    const pins = FAST_TRAVEL_PINS.filter((p) => p.district === dId);
    return el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } }, [
      el('h3', { className: 'panel-title', text: `${districtLabels[dId]} District` }),
      el('div', { className: 'card-grid' }, pins.map((pin) => {
        const slug = pin.id.replace(/^pin_/, '');
        return el('button', {
          type: 'button',
          className: 'btn-ghost btn-sm',
          testId: `map-pin-${slug}`,
          ariaLabel: `Fast travel to ${pin.name} (${pin.travelMinutes}m)`,
          style: { flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', padding: '8px' },
          on: { click: () => cb.onFastTravel(pin.id) }
        }, [
          el('span', { text: pin.name, style: { fontWeight: '800', fontSize: '0.82rem' } }),
          el('span', { text: `${pin.travelMinutes} min`, style: { fontSize: '0.72rem', opacity: '0.8' } })
        ]);
      }))
    ]);
  });

  const card = el('div', { className: 'panel-card', role: 'dialog', ariaModal: true, ariaLabel: 'World Map' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title' }, [svgIcon('map_pin', 18), 'Marietta & Beyond World Map']),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close map', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    el('div', { className: 'panel-body' }, [quickBar, ...pinSections])
  ]);
  return el('div', { className: 'backdrop-layer', testId: 'map-drawer' }, [card]);
}

export interface InventoryDrawerCallbacks {
  state: GameState;
  onUseDogToy(): void;
  onClose(): void;
}

export function renderInventoryDrawer(cb: InventoryDrawerCallbacks): HTMLElement {
  const s = cb.state;
  const inv = s.inventory;
  const matRows = [
    ['Nails', inv.nails],
    ['Screws', inv.screws],
    ['Lumber', inv.lumber],
    ['Filament Spools', inv.materials['filament'] ?? 0]
  ];

  const itemsList = Object.entries(inv.items)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => {
      const def = ITEMS[id];
      return el('div', { className: 'shop-row' }, [
        el('div', {}, [
          el('div', { className: 'item-card-title', text: `${def?.name ?? id} × ${formatSafeNumber(qty)}` }),
          el('div', { className: 'item-card-meta', text: def?.description ?? 'Family adventure item' })
        ]),
        id === 'dog_toy'
          ? el('button', { type: 'button', className: 'btn-accent btn-sm', ariaLabel: 'Use Squeaky Dog Toy', on: { click: () => cb.onUseDogToy() } }, ['Squeak!'])
          : el('span', { className: 'chip', text: def?.category ?? 'item' })
      ]);
    });

  const card = el('div', { className: 'panel-card', role: 'dialog', ariaModal: true, ariaLabel: 'Inventory and Materials' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title' }, [svgIcon('lumber', 18), 'Backpack & Workshop Materials']),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close inventory', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    el('div', { className: 'panel-body' }, [
      el('div', { className: 'card-grid' }, matRows.map(([k, v]) =>
        el('div', { className: 'item-card' }, [
          el('div', { className: 'item-card-meta', text: String(k) }),
          el('div', { className: 'item-card-title', text: formatSafeNumber(v) })
        ])
      )),
      el('h3', { className: 'panel-title', text: 'Items & Gear' }),
      ...(itemsList.length > 0 ? itemsList : [el('div', { className: 'item-card-meta', text: 'Visit Home Depot, Fugu Express, or the Garage Printer Lab to stock up!' })])
    ])
  ]);
  return el('div', { className: 'backdrop-layer', testId: 'inventory-drawer' }, [card]);
}

export type DexTab = 'cast' | 'postcards' | 'prints';

export interface DexDrawerCallbacks {
  state: GameState;
  activeTab: DexTab;
  onSelectTab(tab: DexTab): void;
  onClose(): void;
}

export function renderDexDrawer(cb: DexDrawerCallbacks): HTMLElement {
  const s = cb.state;
  const tabRow = el('div', { className: 'tab-row', role: 'tablist', ariaLabel: 'Scrapbook tabs' }, [
    el('button', {
      type: 'button',
      role: 'tab',
      className: 'btn-sm tab-btn',
      ariaSelected: cb.activeTab === 'cast',
      ariaLabel: 'Cast and Bestiary',
      on: { click: () => cb.onSelectTab('cast') }
    }, ['Cast & Bestiary']),
    el('button', {
      type: 'button',
      role: 'tab',
      className: 'btn-sm tab-btn',
      ariaSelected: cb.activeTab === 'postcards',
      ariaLabel: 'Postcards',
      on: { click: () => cb.onSelectTab('postcards') }
    }, ['Postcards']),
    el('button', {
      type: 'button',
      role: 'tab',
      className: 'btn-sm tab-btn',
      ariaSelected: cb.activeTab === 'prints',
      ariaLabel: 'Recipes and 3D Prints',
      on: { click: () => cb.onSelectTab('prints') }
    }, ['Recipes & 3D'])
  ]);

  let contentNode: HTMLElement;
  if (cb.activeTab === 'postcards') {
    const postcards = Object.values(COLLECTIBLES).filter((c) => c.kind === 'postcard');
    contentNode = el('div', { className: 'card-grid-wide' }, postcards.map((pc) => {
      const unlocked = s.collectibles.includes(pc.id);
      return el('article', {
        className: `item-card ${unlocked ? 'unlocked' : ''}`,
        testId: `postcard-${pc.id}`
      }, [
        el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '4px' } }, [
          el('span', { className: 'chip', text: pc.region ?? 'Memory' }),
          el('span', { className: 'chip', text: unlocked ? 'Collected' : 'Locked' })
        ]),
        el('div', { className: 'item-card-title', text: pc.title }),
        el('div', { className: 'item-card-meta', text: pc.description }),
        pc.hint ? el('div', { className: 'item-card-meta', text: `Hint: ${pc.hint}` }) : null
      ]);
    }));
  } else if (cb.activeTab === 'prints') {
    const others = Object.values(COLLECTIBLES).filter((c) => c.kind !== 'postcard');
    contentNode = el('div', { className: 'card-grid-wide' }, others.map((c) => {
      const unlocked = s.collectibles.includes(c.id) || s.printsCompleted.includes(c.id);
      return el('article', { className: `item-card ${unlocked ? 'unlocked' : ''}` }, [
        el('span', { className: 'chip', text: c.kind === 'print_3d' ? '3D Print' : c.kind === 'recipe' ? 'Recipe' : 'Lore' }),
        el('div', { className: 'item-card-title', text: c.title }),
        el('div', { className: 'item-card-meta', text: c.description })
      ]);
    }));
  } else {
    const castCards = Object.values(CAST_PROFILES).map((p) =>
      el('div', { className: 'item-card' }, [
        el('div', { className: 'item-card-title', text: p.name }),
        el('div', { className: 'item-card-meta', text: p.role }),
        el('div', { className: 'item-card-meta', text: p.favoriteDetail })
      ])
    );
    const enemyCards = BESTIARY_ENTRIES.map((en) => {
      const beaten = s.defeatedEnemies.includes(en.enemyId);
      return el('div', { className: `item-card ${beaten ? 'unlocked' : ''}` }, [
        el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '4px' } }, [
          el('span', { className: 'chip', text: en.element.toUpperCase() }),
          el('span', { className: 'chip', text: en.isBoss ? 'BOSS' : beaten ? 'Defeated' : 'Foe' })
        ]),
        el('div', { className: 'item-card-title', text: en.name }),
        el('div', { className: 'item-card-meta', text: en.tip })
      ]);
    });
    contentNode = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, [
      el('h3', { className: 'panel-title', text: 'Family & Neighborhood Cast' }),
      el('div', { className: 'card-grid-wide' }, castCards),
      el('h3', { className: 'panel-title', text: 'Bestiary' }),
      el('div', { className: 'card-grid-wide' }, enemyCards)
    ]);
  }

  const card = el('div', { className: 'panel-card', role: 'dialog', ariaModal: true, ariaLabel: 'Cast, Bestiary and Postcards' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title' }, [svgIcon('postcard', 18), 'Family Dex & Scrapbook']),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close dex', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    el('div', { className: 'panel-body' }, [tabRow, contentNode])
  ]);
  return el('div', { className: 'backdrop-layer', testId: 'dex-drawer' }, [card]);
}

export interface AchievementsDrawerCallbacks {
  state: GameState;
  onClose(): void;
}

export function renderAchievementsDrawer(cb: AchievementsDrawerCallbacks): HTMLElement {
  const s = cb.state;
  const titlesBar = el('div', { className: 'tag-row' }, ELLIOT_BIRTHDAY_TITLES.map((t) =>
    el('span', { className: 'chip chip-gold', text: t })
  ));
  const grid = el('div', { className: 'card-grid-wide' }, ACHIEVEMENTS.map((ach) => {
    const unlocked = s.achievements.includes(ach.id);
    return el('article', {
      className: `item-card ${unlocked ? 'unlocked' : ''}`,
      testId: `achievement-${ach.id}`
    }, [
      el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '4px' } }, [
        el('span', { className: 'chip', text: ach.tier.toUpperCase() }),
        el('span', { className: 'chip', text: unlocked ? 'Earned' : 'Locked' })
      ]),
      el('div', { className: 'item-card-title', text: ach.title }),
      el('div', { className: 'item-card-meta', text: ach.description })
    ]);
  }));

  const card = el('div', { className: 'panel-card', role: 'dialog', ariaModal: true, ariaLabel: 'Achievements and Praise Titles' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title' }, [svgIcon('trophy', 18, '#fde047'), `Achievements (${s.achievements.length}/${ACHIEVEMENTS.length})`]),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close achievements', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    el('div', { className: 'panel-body' }, [
      el('div', { className: 'item-card-meta', text: 'Elliot Birthday Praise Titles:' }),
      titlesBar,
      grid
    ])
  ]);
  return el('div', { className: 'backdrop-layer', testId: 'achievements-drawer' }, [card]);
}

export interface SavesDrawerCallbacks {
  slots: readonly SaveSlotSummary[];
  hasActiveGame: boolean;
  error: string | null;
  statusMsg: string | null;
  onSaveSlot(slotId: SaveSlotId): void;
  onLoadSlot(slotId: SaveSlotId): void;
  onDeleteSlot(slotId: SaveSlotId): void;
  onExport(): void;
  onImportFile(file: File): void;
  onClose(): void;
}

export function renderSavesDrawer(cb: SavesDrawerCallbacks): HTMLElement {
  const slotIds: Array<{ id: SaveSlotId; num: number }> = [
    { id: 'slot_1', num: 1 },
    { id: 'slot_2', num: 2 },
    { id: 'slot_3', num: 3 }
  ];

  const rows = slotIds.map(({ id, num }) => {
    const info = cb.slots.find((sl) => sl.slotId === id);
    const empty = !info || info.empty;
    const summaryText = empty
      ? 'Empty slot — click to save current game'
      : info.corrupt
        ? 'Corrupted save data detected'
        : `${info.character === 'elliot' ? 'Elliot' : 'Asher'} • Day ${info.day ?? 1} • Lv ${info.level ?? 1} • Act ${info.act ?? 1} • $${info.dollars ?? 0}`;

    return el('div', { className: 'shop-row' }, [
      el('button', {
        type: 'button',
        className: 'btn-ghost',
        testId: `save-slot-${num}`,
        disabled: !cb.hasActiveGame,
        ariaLabel: `Save to slot ${num}`,
        style: { flex: '1 1 220px', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left' },
        on: { click: () => cb.onSaveSlot(id) }
      }, [
        el('span', { text: `Slot ${num}${empty ? ' (Empty)' : ''}`, style: { fontWeight: '800' } }),
        el('span', { text: summaryText, style: { fontSize: '0.78rem', opacity: '0.85' } })
      ]),
      el('div', { className: 'qty-controls' }, [
        el('button', {
          type: 'button',
          className: 'btn-primary btn-sm',
          testId: `save-load-${num}`,
          disabled: empty || Boolean(info?.corrupt),
          ariaLabel: `Load slot ${num}`,
          on: { click: () => cb.onLoadSlot(id) }
        }, ['Load']),
        el('button', {
          type: 'button',
          className: 'btn-danger btn-sm',
          testId: `save-delete-${num}`,
          disabled: empty,
          ariaLabel: `Delete slot ${num}`,
          on: { click: () => cb.onDeleteSlot(id) }
        }, ['Delete'])
      ])
    ]);
  });

  const fileInput = el('input', {
    type: 'file',
    accept: '.json,application/json',
    testId: 'save-import-input',
    ariaLabel: 'Import save JSON file',
    on: {
      change: (ev) => {
        const input = ev.target as HTMLInputElement;
        const file = input.files?.[0];
        if (file) cb.onImportFile(file);
        input.value = '';
      }
    }
  });

  const bodyKids: HTMLElement[] = [];
  if (cb.error) {
    bodyKids.push(el('div', { className: 'alert-banner', testId: 'save-error', role: 'alert', text: cb.error }));
  }
  if (cb.statusMsg) {
    bodyKids.push(el('div', { className: 'ok-banner', role: 'status', text: cb.statusMsg }));
  }
  bodyKids.push(...rows);
  bodyKids.push(
    el('div', { className: 'shop-row' }, [
      el('button', {
        type: 'button',
        className: 'btn-accent btn-sm',
        testId: 'save-export',
        disabled: !cb.hasActiveGame,
        ariaLabel: 'Export save as JSON',
        on: { click: () => cb.onExport() }
      }, ['Export JSON']),
      el('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, [
        el('span', { className: 'item-card-meta', text: 'Import JSON:' }),
        fileInput
      ])
    ])
  );

  const card = el('div', { className: 'panel-card panel-card-narrow', role: 'dialog', ariaModal: true, ariaLabel: 'Save Slots' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title' }, [svgIcon('backpack', 18), 'Save & Load Slots']),
      el('button', { type: 'button', className: 'btn-sm', ariaLabel: 'Close saves', on: { click: () => cb.onClose() } }, ['Close'])
    ]),
    el('div', { className: 'panel-body' }, bodyKids)
  ]);
  return el('div', { className: 'backdrop-layer', testId: 'saves-drawer' }, [card]);
}
