import type { SkillDef, SkillTreeId } from '../engine/types';

export interface SkillTreeMeta {
  readonly id: SkillTreeId;
  readonly name: string;
  readonly subtitle: string;
  readonly color: string;
}

export const SKILL_TREE_META: Readonly<Record<SkillTreeId, SkillTreeMeta>> = {
  maker: {
    id: 'maker',
    name: 'Maker & Tech',
    subtitle: 'Bambu tuning, soldering precision, and Home Depot savvy',
    color: '#3b82f6'
  },
  athletics: {
    id: 'athletics',
    name: 'Athletics & Grit',
    subtitle: 'Court arcs, Fall Creek stamina, and dog-park sprints',
    color: '#22c55e'
  },
  comedy: {
    id: 'comedy',
    name: 'Comedy & Vibes',
    subtitle: 'Head-tilt charm, courtroom zingers, and pure Fun momentum',
    color: '#a78bfa'
  }
};

// 24 perks (8 per tree), total SP cost = 30 (10 per tree <= 32 SP earned L1..L30)
// Caps verified:
//   energyDiscount sum = 0.27 (<= 0.30)
//   printBonus sum = 12
//   combatDamageBonus sum = 0.52
//   combatDefenseBonus sum = 10
//   dollarsBonus sum = 28
export const SKILLS: Readonly<Record<string, SkillDef>> = {
  // --- MAKER TREE (8 perks, 10 SP) ---
  mkr_pine_desk_notes: {
    id: 'mkr_pine_desk_notes',
    name: 'Pine Desk Blueprints',
    tree: 'maker',
    tier: 1,
    cost: 1,
    description: 'Color-coded notes on the L-shaped pine desk grant +5% Crafting gains.',
    statGainBonus: 0.05,
    targetStat: 'crafting'
  },
  mkr_first_layer_squish: {
    id: 'mkr_first_layer_squish',
    name: 'Perfect First Layer',
    tree: 'maker',
    tier: 1,
    cost: 1,
    description: 'Dial in bed leveling early for +4% 3D print success odds.',
    printBonus: 4
  },
  mkr_home_depot_aisles: {
    id: 'mkr_home_depot_aisles',
    name: 'Aisle 7 Speed Runner',
    tree: 'maker',
    tier: 1,
    cost: 1,
    description: 'Know where every bolt lives at Home Depot for +$8 shift pay bonus.',
    dollarsBonus: 8
  },
  mkr_solder_steady: {
    id: 'mkr_solder_steady',
    name: 'Outstanding Solderer',
    tree: 'maker',
    tier: 2,
    cost: 1,
    prerequisiteId: 'mkr_pine_desk_notes',
    description: 'Clean shiny joints on every board boost Intel gains by +8%.',
    statGainBonus: 0.08,
    targetStat: 'intel'
  },
  mkr_ams_auto_swap: {
    id: 'mkr_ams_auto_swap',
    name: 'AMS Filament Rhythm',
    tree: 'maker',
    tier: 2,
    cost: 1,
    prerequisiteId: 'mkr_first_layer_squish',
    description: 'Smooth spool swaps grant +4% 3D print odds and -5% energy cost.',
    printBonus: 4,
    energyDiscount: 0.05
  },
  mkr_fusion_scripts: {
    id: 'mkr_fusion_scripts',
    name: 'Fusion 360 Macros',
    tree: 'maker',
    tier: 2,
    cost: 1,
    prerequisiteId: 'mkr_home_depot_aisles',
    description: "Automate Dad's parametric brackets for +$12 extra shift pay bonus.",
    dollarsBonus: 12
  },
  mkr_bambu_dual_rig: {
    id: 'mkr_bambu_dual_rig',
    name: 'X1C & A1 Mini Harmony',
    tree: 'maker',
    tier: 3,
    cost: 2,
    prerequisiteId: 'mkr_ams_auto_swap',
    description: 'Run both Bambu printers smoothly: +4% print odds and +4 battle Defense.',
    printBonus: 4,
    combatDefenseBonus: 4
  },
  mkr_elliot_it_guru: {
    id: 'mkr_elliot_it_guru',
    name: 'Troubleshooting Pro',
    tree: 'maker',
    tier: 3,
    cost: 2,
    prerequisiteId: 'mkr_solder_steady',
    description: 'Debug anything on the fly: +10% battle damage and +6% Crafting gains.',
    combatDamageBonus: 0.1,
    statGainBonus: 0.06,
    targetStat: 'crafting'
  },

  // --- ATHLETICS TREE (8 perks, 10 SP) ---
  ath_warm_up_laps: {
    id: 'ath_warm_up_laps',
    name: 'Yard Warm-Up Laps',
    tree: 'athletics',
    tier: 1,
    cost: 1,
    description: 'Easy morning stretches reduce action energy costs by -5%.',
    energyDiscount: 0.05
  },
  ath_swish_rhythm: {
    id: 'ath_swish_rhythm',
    name: 'High-Arc Follow-Through',
    tree: 'athletics',
    tier: 1,
    cost: 1,
    description: 'Consistent hoop form grants +6% Strength gains.',
    statGainBonus: 0.06,
    targetStat: 'strength'
  },
  ath_fence_hops: {
    id: 'ath_fence_hops',
    name: 'Springy Park Footwork',
    tree: 'athletics',
    tier: 1,
    cost: 1,
    description: 'Quick reflexes around Beignet, Kylo & Finn add +2 battle Defense.',
    combatDefenseBonus: 2
  },
  ath_target_focus: {
    id: 'ath_target_focus',
    name: 'Target Quiz Sprint',
    tree: 'athletics',
    tier: 2,
    cost: 1,
    prerequisiteId: 'ath_warm_up_laps',
    description: 'Calm breathing under the timer gives -5% energy cost and +6% Intel gains.',
    energyDiscount: 0.05,
    statGainBonus: 0.06,
    targetStat: 'intel'
  },
  ath_airless_arc: {
    id: 'ath_airless_arc',
    name: 'Airless Power Shot',
    tree: 'athletics',
    tier: 2,
    cost: 1,
    prerequisiteId: 'ath_swish_rhythm',
    description: 'Snap crisp timing strikes for +8% battle damage.',
    combatDamageBonus: 0.08
  },
  ath_dog_dash: {
    id: 'ath_dog_dash',
    name: 'Zoomies Sidestep',
    tree: 'athletics',
    tier: 2,
    cost: 1,
    prerequisiteId: 'ath_fence_hops',
    description: 'Light feet add +2 battle Defense and -4% energy cost.',
    combatDefenseBonus: 2,
    energyDiscount: 0.04
  },
  ath_fall_creek_lungs: {
    id: 'ath_fall_creek_lungs',
    name: 'Waterfall Trail Stamina',
    tree: 'athletics',
    tier: 3,
    cost: 2,
    prerequisiteId: 'ath_target_focus',
    description: 'Built for 12-hour hikes: -4% energy cost and +8% Strength gains.',
    energyDiscount: 0.04,
    statGainBonus: 0.08,
    targetStat: 'strength'
  },
  ath_comeback_champ: {
    id: 'ath_comeback_champ',
    name: 'Comeback Champion Surge',
    tree: 'athletics',
    tier: 3,
    cost: 2,
    prerequisiteId: 'ath_airless_arc',
    description: 'Never count the Thomas siblings out: +14% battle damage and +2 Defense.',
    combatDamageBonus: 0.14,
    combatDefenseBonus: 2
  },

  // --- COMEDY TREE (8 perks, 10 SP) ---
  com_head_tilt: {
    id: 'com_head_tilt',
    name: 'Signature -3.5° Tilt',
    tree: 'comedy',
    tier: 1,
    cost: 1,
    description: 'Instant wholesome grin that cheers up every room (+6 Fun note).',
    funBonus: 6
  },
  com_dad_joke_shield: {
    id: 'com_dad_joke_shield',
    name: 'Groan-Proof Chuckles',
    tree: 'comedy',
    tier: 1,
    cost: 1,
    description: 'Shrug off zucchini puns with ease for -4% action energy cost.',
    energyDiscount: 0.04
  },
  com_tip_jar_charm: {
    id: 'com_tip_jar_charm',
    name: 'Wide-Eyed Mugger Smile',
    tree: 'comedy',
    tier: 1,
    cost: 1,
    description: 'Charming photo face adds +$8 to Home Depot shift tips.',
    dollarsBonus: 8
  },
  com_food_banter: {
    id: 'com_food_banter',
    name: 'Awesome Sauce Critic',
    tree: 'comedy',
    tier: 2,
    cost: 1,
    prerequisiteId: 'com_head_tilt',
    description: 'Crispy food puns deliver +6% battle damage (+8 Fun note).',
    funBonus: 8,
    combatDamageBonus: 0.06
  },
  com_smug_deflator: {
    id: 'com_smug_deflator',
    name: 'Smug-o-Meter Pop',
    tree: 'comedy',
    tier: 2,
    cost: 1,
    prerequisiteId: 'com_dad_joke_shield',
    description: 'Deflate pompous courtroom arguments for +6% battle damage.',
    combatDamageBonus: 0.06
  },
  com_sleepover_hype: {
    id: 'com_sleepover_hype',
    name: 'Sunday Crew Energy',
    tree: 'comedy',
    tier: 2,
    cost: 1,
    prerequisiteId: 'com_tip_jar_charm',
    description: 'Carry Grace Marietta cheer everywhere: +5% all-stat gains (+6 Fun note).',
    statGainBonus: 0.05,
    funBonus: 6
  },
  com_fart_trumpet_encore: {
    id: 'com_fart_trumpet_encore',
    name: 'David Brass Encore',
    tree: 'comedy',
    tier: 3,
    cost: 2,
    prerequisiteId: 'com_smug_deflator',
    description: 'Unbeatable timing on the comedic horn adds +8% battle damage.',
    combatDamageBonus: 0.08
  },
  com_mic_drop: {
    id: 'com_mic_drop',
    name: 'Supreme Court Mic Drop',
    tree: 'comedy',
    tier: 3,
    cost: 2,
    prerequisiteId: 'com_food_banter',
    description: '+8% all-stat gains and unforgettable courtroom mic drops (+10 Fun note).',
    statGainBonus: 0.08,
    funBonus: 10
  }
};
