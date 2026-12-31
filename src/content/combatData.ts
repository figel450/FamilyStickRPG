import type {
  CombatElement,
  EnemyDef,
  MoveDef,
  StatusEffectId
} from '../engine/types';

export interface StatusFlavorInfo {
  readonly id: StatusEffectId;
  readonly label: string;
  readonly shortTag: string;
  readonly description: string;
  readonly isDebuff: boolean;
}

export interface AllyAssistDef {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly element: CombatElement;
  readonly line: string;
}

export interface SupremeCourtDebate {
  readonly id: string;
  readonly exhibitName: string;
  readonly fallacy: string;
  readonly claim: string;
  readonly winningCounter: string;
  readonly smugDropText: string;
}

export const STATUS_FLAVOR_LABELS: Readonly<Record<StatusEffectId, StatusFlavorInfo>> = {
  burn: {
    id: 'burn',
    label: 'Sizzle Burn',
    shortTag: 'BRN',
    description: 'Toasty grill sparks deal 8% max HP each turn.',
    isDebuff: true
  },
  greased: {
    id: 'greased',
    label: 'Griddle Greased',
    shortTag: 'GRS',
    description: 'Slippery Defense lowered by 25%!',
    isDebuff: true
  },
  hyped: {
    id: 'hyped',
    label: 'Crew Hyped',
    shortTag: 'HYP',
    description: 'Big energy! +25% attack damage and +8% crit chance.',
    isDebuff: false
  },
  smug: {
    id: 'smug',
    label: 'Overly Smug',
    shortTag: 'SMG',
    description: 'Inflated confidence grants +10% damage until popped.',
    isDebuff: false
  },
  shielded: {
    id: 'shielded',
    label: 'Tarp Shielded',
    shortTag: 'SHD',
    description: 'Sturdy guard cuts incoming damage by 30%.',
    isDebuff: false
  },
  stunned: {
    id: 'stunned',
    label: 'Brain-Freeze Stun',
    shortTag: 'STN',
    description: 'Skips the next turn before shaking it off!',
    isDebuff: true
  },
  salty: {
    id: 'salty',
    label: 'Too Salty',
    shortTag: 'SLT',
    description: 'Like an over-salted fry basket: -15% outgoing damage.',
    isDebuff: true
  },
  sugar_rush: {
    id: 'sugar_rush',
    label: 'Slurpee Sugar Rush',
    shortTag: 'RSH',
    description: 'Fizzy cherry energy grants +15% attack damage!',
    isDebuff: false
  }
};

export const ALLY_ASSIST_DEFS: readonly AllyAssistDef[] = [
  {
    id: 'mom_kim',
    name: 'Mom (Kim)',
    title: '911 Speed-Dial Hero',
    element: 'heart',
    line: 'Mom steps in with a warm hug pep talk and dials 911 (tap tap tap) if things get smoky!'
  },
  {
    id: 'dad_kyle',
    name: 'Dad (Kyle)',
    title: 'Fusion 360 Tactician',
    element: 'tech',
    line: 'Dad drops a laser-measured bracket right on target (and promises no zucchini).'
  },
  {
    id: 'companion_rohan',
    name: 'Rohan',
    title: 'Backyard Blitz Buddy',
    element: 'sports',
    line: 'Rohan sprints across the yard throwing an unstoppable alley-oop assist!'
  },
  {
    id: 'companion_taj',
    name: 'Taj',
    title: 'Fast-Break Teammate',
    element: 'sports',
    line: 'Taj sets a textbook screen and cranks the hype meter sky-high!'
  },
  {
    id: 'friend_david',
    name: 'David',
    title: 'Epic Brass Legend',
    element: 'comedy',
    line: 'David times a legendary fart trumpet blast that clears the whole room!'
  },
  {
    id: 'friend_will',
    name: 'Will',
    title: 'Pokemon Matchup Ace',
    element: 'comedy',
    line: 'Will calls out the type chart weakness right before the big hit lands!'
  },
  {
    id: 'friend_joey',
    name: 'Joey',
    title: 'Big-Brain Strategist',
    element: 'tech',
    line: 'Joey spots a clever shortcut that cuts straight through enemy defenses!'
  },
  {
    id: 'friend_brian',
    name: 'Brian',
    title: 'Hype Wave Captain',
    element: 'heart',
    line: 'Brian sparks a roaring cheer wave that lifts the whole treehouse crew!'
  },
  {
    id: 'beignet',
    name: 'Beignet',
    title: 'Lunch-Snatching Fluff',
    element: 'wild',
    line: 'Beignet zooms past and swipes the villain’s extra fries right off the plate!'
  },
  {
    id: 'dog_kylo_finn',
    name: 'Kylo & Finn',
    title: 'Turbo Zoomies Pack',
    element: 'wild',
    line: 'Kylo & Finn run dizzying figure-eights around the enemy in peak zoomies mode!'
  },
  {
    id: 'fire_chief',
    name: 'Chief Miller',
    title: 'Siren Squad Captain',
    element: 'fire',
    line: 'Weeeeeeee oooooooooo! Chief Miller blasts a cooling foam burst across the battlefield!'
  }
];

export const SUPREME_COURT_DEBATES: readonly SupremeCourtDebate[] = [
  {
    id: 'exhibit_because_i_said_so',
    exhibitName: 'Powdered Wig Decree',
    fallacy: 'Appeal to Authority',
    claim: 'I own the bigger chair, therefore Because I Said So!',
    winningCounter: 'Objection! Larger chairs do not grant extra math truth points.',
    smugDropText: 'PBFFFFFFT! The Smug-o-Meter balloon loses 40% air pressure!'
  },
  {
    id: 'exhibit_too_young',
    exhibitName: 'Propeller Hat Objection',
    fallacy: 'Ad Hominem',
    claim: 'Your opinion does not count because you wear a tiny propeller hat!',
    winningCounter: 'Sustain the facts! Propeller hats improve aerodynamic thinking.',
    smugDropText: 'SQUEEEEEAK! The opposing bench shrinks two full inches!'
  },
  {
    id: 'exhibit_red_herring',
    exhibitName: 'Remember That One Time Scroll',
    fallacy: 'Red Herring',
    claim: 'Wait — remember that one time you spilled syrup on the porch?',
    winningCounter: 'Stay on the docket! Syrup from last summer has zero jurisdiction here.',
    smugDropText: 'WHOOOOOSH! Red Herring tossed straight into the recycle bin!'
  },
  {
    id: 'exhibit_ancient_one',
    exhibitName: 'Ancient One Three-Foot Beard',
    fallacy: 'Age Fallacy',
    claim: 'Look at my grand three-foot beard and wooden cane! I cannot be wrong!',
    winningCounter: 'Respectfully, a beard is just cozy chin insulation, not a citation.',
    smugDropText: 'POOF! The fake cotton beard floats away in giggles!'
  },
  {
    id: 'exhibit_logic_saurus',
    exhibitName: 'Logic-Saurus Pinstripe Brief',
    fallacy: 'Fossil Logic',
    claim: 'ROAR! I am old, therefore I am a Fossil and automatically win!',
    winningCounter: 'Tiny T-Rex arms cannot reach the top shelf of actual evidence!',
    smugDropText: 'HONK-DEFLATE! Even Logic-Saurus starts laughing and bangs a squeaky gavel!'
  }
];

// --- 40 MOVES: 6 Asher + 6 Elliot + 5 shared attacks + 4 shared heal/support/cleanse + 3 tag combos + 16 enemy moves ---
// STRICT RULE: Every enemy move has power > 0, category in 'physical' | 'special' | 'gadget',
// and statusEffect strictly a player debuff ('burn' | 'greased' | 'salty' | 'stunned') or undefined!

export const MOVES: Readonly<Record<string, MoveDef>> = {
  // === 6 Asher Moves ===
  asher_head_tilt_slam: {
    id: 'asher_head_tilt_slam',
    name: 'Head-Tilt Hoop Dunk',
    description: 'Signature -3.5° lean into a soaring dunk that rattles burger confidence!',
    element: 'sports',
    category: 'physical',
    power: 46,
    energyCost: 10,
    accuracy: 0.96,
    character: 'asher',
    soundCue: 'hit_crit'
  },
  asher_dumpling_flurry: {
    id: 'asher_dumpling_flurry',
    name: 'Steamed Dumpling Flurry',
    description: 'Rapid snack-powered barrage that can grease foes (-25% Def), fueled by Fugu Express perfection.',
    element: 'snack',
    category: 'physical',
    power: 52,
    energyCost: 14,
    accuracy: 0.95,
    character: 'asher',
    statusEffect: 'greased',
    statusChance: 0.35,
    statusTurns: 2,
    soundCue: 'hit_normal'
  },
  asher_walking_taco_toss: {
    id: 'asher_walking_taco_toss',
    name: 'Doritos Walking Taco Toss',
    description: 'Crunchy nacho-cheese splash that lowers enemy Defense with grease!',
    element: 'snack',
    category: 'special',
    power: 48,
    energyCost: 12,
    accuracy: 0.95,
    character: 'asher',
    statusEffect: 'greased',
    statusChance: 0.4,
    statusTurns: 2,
    soundCue: 'eat_bite'
  },
  asher_minecraft_pickaxe: {
    id: 'asher_minecraft_pickaxe',
    name: 'Diamond Pickaxe Crit',
    description: 'Jump-crit Minecraft swing straight from the pine desk workstation.',
    element: 'sports',
    category: 'physical',
    power: 58,
    energyCost: 16,
    accuracy: 0.92,
    character: 'asher',
    statusEffect: 'stunned',
    statusChance: 0.25,
    statusTurns: 1,
    soundCue: 'hammer_build'
  },
  asher_pokemon_type_call: {
    id: 'asher_pokemon_type_call',
    name: 'Super-Effective Read',
    description: 'Applies Asher’s RPG stats chart to nail the exact element weakness!',
    element: 'comedy',
    category: 'special',
    power: 50,
    energyCost: 13,
    accuracy: 0.98,
    character: 'asher',
    soundCue: 'ui_select'
  },
  asher_comeback_rally: {
    id: 'asher_comeback_rally',
    name: 'Comeback Champion Smash',
    description: 'Wildly enthusiastic wide-eyed rally strike that punches way above its weight.',
    element: 'heart',
    category: 'physical',
    power: 64,
    energyCost: 18,
    accuracy: 0.93,
    character: 'asher',
    statusEffect: 'burn',
    statusChance: 0.3,
    statusTurns: 2,
    soundCue: 'hit_crit'
  },

  // === 6 Elliot Moves ===
  elliot_solder_zap: {
    id: 'elliot_solder_zap',
    name: 'Precision Solder Zap',
    description: 'Clean glowing joint pulse from the Outstanding Solderer himself!',
    element: 'tech',
    category: 'gadget',
    power: 50,
    energyCost: 12,
    accuracy: 0.96,
    character: 'elliot',
    statusEffect: 'burn',
    statusChance: 0.35,
    statusTurns: 2,
    soundCue: 'hit_normal'
  },
  elliot_bento_slice: {
    id: 'elliot_bento_slice',
    name: 'Bento Box Precision',
    description: 'Balanced 0.0° level-head strike packed with crisp focus and power.',
    element: 'snack',
    category: 'special',
    power: 52,
    energyCost: 13,
    accuracy: 0.97,
    character: 'elliot',
    soundCue: 'hit_normal'
  },
  elliot_bsod_beam: {
    id: 'elliot_bsod_beam',
    name: 'Circular BSOD Pulse',
    description: 'Reboots enemy logic with a bright blue-screen burst — chance to stun!',
    element: 'tech',
    category: 'gadget',
    power: 60,
    energyCost: 16,
    accuracy: 0.92,
    character: 'elliot',
    statusEffect: 'stunned',
    statusChance: 0.3,
    statusTurns: 1,
    soundCue: 'phase_shift'
  },
  elliot_a1_mini_drop: {
    id: 'elliot_a1_mini_drop',
    name: 'A1 Mini Macro Drop',
    description: 'Fires a fresh PLA+ gear cluster straight off the heated build plate.',
    element: 'tech',
    category: 'gadget',
    power: 55,
    energyCost: 14,
    accuracy: 0.95,
    character: 'elliot',
    statusEffect: 'greased',
    statusChance: 0.35,
    statusTurns: 2,
    soundCue: 'printer_done'
  },
  elliot_ai_debug_roast: {
    id: 'elliot_ai_debug_roast',
    name: 'AI Stack-Trace Roast',
    description: 'Troubleshooting Pro dissects every silly excuse until the foe turns Salty!',
    element: 'comedy',
    category: 'special',
    power: 49,
    energyCost: 12,
    accuracy: 0.98,
    character: 'elliot',
    statusEffect: 'salty',
    statusChance: 0.45,
    statusTurns: 2,
    soundCue: 'fart_brass'
  },
  elliot_doom_rayblast: {
    id: 'elliot_doom_rayblast',
    name: 'Raycaster Pixel Blast',
    description: 'Classic retro arcade beam inspired by the secret Doom cabinet.',
    element: 'fire',
    category: 'gadget',
    power: 66,
    energyCost: 19,
    accuracy: 0.92,
    character: 'elliot',
    statusEffect: 'burn',
    statusChance: 0.4,
    statusTurns: 2,
    soundCue: 'hit_crit'
  },

  // === 5 Shared Attack Moves ===
  shared_airless_bounce: {
    id: 'shared_airless_bounce',
    name: 'Airless Bounce Shot',
    description: 'Ricochets a 3D-printed lattice ball straight off the enemy noggin!',
    element: 'sports',
    category: 'physical',
    power: 42,
    energyCost: 8,
    accuracy: 0.97,
    character: 'both',
    soundCue: 'hit_normal'
  },
  shared_awesome_verdict: {
    id: 'shared_awesome_verdict',
    name: '1-Star Review Slam',
    description: 'Stamps "Would not eat again!" right across the target.',
    element: 'comedy',
    category: 'special',
    power: 44,
    energyCost: 9,
    accuracy: 0.96,
    character: 'both',
    statusEffect: 'salty',
    statusChance: 0.3,
    statusTurns: 2,
    soundCue: 'fart_brass'
  },
  shared_foam_blast: {
    id: 'shared_foam_blast',
    name: 'Firehouse Foam Spray',
    description: 'Cool rescue jet designed to douse blazing burgers.',
    element: 'tech',
    category: 'gadget',
    power: 46,
    energyCost: 11,
    accuracy: 0.95,
    character: 'both',
    statusEffect: 'greased',
    statusChance: 0.25,
    statusTurns: 2,
    soundCue: 'shield_hit'
  },
  shared_treehouse_plank: {
    id: 'shared_treehouse_plank',
    name: 'Home Depot 2x4 Bonk',
    description: 'Certified framing-lumber swing with satisfying cartoon echo.',
    element: 'sports',
    category: 'physical',
    power: 48,
    energyCost: 12,
    accuracy: 0.94,
    character: 'both',
    soundCue: 'hammer_build'
  },
  shared_amulet_glint: {
    id: 'shared_amulet_glint',
    name: 'Amulet of Daylight Flash',
    description: 'Crisp radiant pulse straight from the 3D print showcase shelf.',
    element: 'heart',
    category: 'special',
    power: 50,
    energyCost: 13,
    accuracy: 0.96,
    character: 'both',
    statusEffect: 'burn',
    statusChance: 0.25,
    statusTurns: 2,
    soundCue: 'collectible_chime'
  },

  // === 4 Shared Heal / Support / Cleanse Moves ===
  shared_mom_hug_heal: {
    id: 'shared_mom_hug_heal',
    name: 'Mom Hug & Snack',
    description: 'Big comforting reset that restores HP and clears burn, grease, and salt!',
    element: 'heart',
    category: 'heal',
    power: 0,
    energyCost: 12,
    accuracy: 1,
    character: 'both',
    healAmount: 38,
    cleanseSelf: true,
    soundCue: 'heal_chime'
  },
  shared_slurpee_sip: {
    id: 'shared_slurpee_sip',
    name: '7/11 Slurpee Rush',
    description: 'Chilled cherry-blue swirl cleanses Burn, Salty, and Grease while boosting outgoing attack power for 3 turns!',
    element: 'snack',
    category: 'support',
    power: 0,
    energyCost: 10,
    accuracy: 1,
    character: 'both',
    statusEffect: 'sugar_rush',
    statusTurns: 3,
    cleanseSelf: true,
    soundCue: 'buff_up'
  },
  shared_tarp_guard: {
    id: 'shared_tarp_guard',
    name: 'Treehouse Tarp Shield',
    description: 'Raises a weather-tight shield reducing incoming damage by 30%.',
    element: 'tech',
    category: 'support',
    power: 0,
    energyCost: 9,
    accuracy: 1,
    character: 'both',
    statusEffect: 'shielded',
    statusTurns: 3,
    soundCue: 'shield_up'
  },
  shared_crew_hype: {
    id: 'shared_crew_hype',
    name: 'Brian Hype Chant',
    description: 'Channels Sunday School cheer to become Hyped (+25% dmg, +8% crit)!',
    element: 'comedy',
    category: 'support',
    power: 0,
    energyCost: 10,
    accuracy: 1,
    character: 'both',
    statusEffect: 'hyped',
    statusTurns: 3,
    soundCue: 'buff_up'
  },

  // === 3 Dual-Sibling Tag Combos ===
  combo_treehouse_slam: {
    id: 'combo_treehouse_slam',
    name: 'Treehouse Legends Tag Slam',
    description: 'Asher throws the lob, Elliot triggers the LED drop — pure sibling teamwork!',
    element: 'heart',
    category: 'tag_combo',
    power: 95,
    energyCost: 0,
    accuracy: 1,
    character: 'both',
    requiresAlly: true,
    isTagCombo: true,
    soundCue: 'tag_combo_hit'
  },
  combo_bambu_dual_barrage: {
    id: 'combo_bambu_dual_barrage',
    name: 'Dual Bambu Print Barrage',
    description: 'X1C and A1 mini fire airless balls, clips, and a BSOD blast simultaneously!',
    element: 'tech',
    category: 'tag_combo',
    power: 98,
    energyCost: 0,
    accuracy: 1,
    character: 'both',
    requiresAlly: true,
    isTagCombo: true,
    soundCue: 'tag_combo_hit'
  },
  combo_supreme_gavel_drop: {
    id: 'combo_supreme_gavel_drop',
    name: 'Overruled! Double Mic Drop',
    description: 'Pops every Smug-o-Meter balloon across Marietta in one booming punchline.',
    element: 'comedy',
    category: 'tag_combo',
    power: 92,
    energyCost: 0,
    accuracy: 1,
    character: 'both',
    requiresAlly: true,
    isTagCombo: true,
    soundCue: 'tag_combo_hit'
  },

  // === 16 Enemy Moves (ALL power > 0, category physical/special/gadget, debuff-only status!) ===
  enm_fry_flick: {
    id: 'enm_fry_flick',
    name: 'Skinny Fry Flick',
    description: 'Zings a surprisingly pointy golden fry!',
    element: 'snack',
    category: 'physical',
    power: 24,
    energyCost: 0,
    accuracy: 0.92,
    statusEffect: 'salty',
    statusChance: 0.3,
    statusTurns: 2
  },
  enm_oil_splash: {
    id: 'enm_oil_splash',
    name: 'Basket Oil Splash',
    description: 'Coats boots in fryer grease.',
    element: 'burger',
    category: 'special',
    power: 26,
    energyCost: 0,
    accuracy: 0.9,
    statusEffect: 'greased',
    statusChance: 0.4,
    statusTurns: 2
  },
  enm_cheddar_bomb: {
    id: 'enm_cheddar_bomb',
    name: 'Surprise Cheddar Bomb',
    description: 'Wait — who put cheddar in this sushi roll?!',
    element: 'snack',
    category: 'special',
    power: 28,
    energyCost: 0,
    accuracy: 0.9,
    statusEffect: 'greased',
    statusChance: 0.35,
    statusTurns: 2
  },
  enm_onion_whiff: {
    id: 'enm_onion_whiff',
    name: 'Diced Onion Whiff',
    description: 'Eye-watering crunch straight out of the mystery wrapper.',
    element: 'snack',
    category: 'special',
    power: 25,
    energyCost: 0,
    accuracy: 0.92,
    statusEffect: 'salty',
    statusChance: 0.35,
    statusTurns: 2
  },
  enm_salt_shaker_slam: {
    id: 'enm_salt_shaker_slam',
    name: 'Extra-Salty Slam',
    description: 'Heavy butterburger thump inspired by a 2.5/5 review.',
    element: 'burger',
    category: 'physical',
    power: 30,
    energyCost: 0,
    accuracy: 0.9,
    statusEffect: 'salty',
    statusChance: 0.4,
    statusTurns: 2
  },
  enm_zucchini_toss: {
    id: 'enm_zucchini_toss',
    name: 'Sneaky Zucchini Toss',
    description: 'Kyle swears it tastes different this time! Spoiler: nope.',
    element: 'wild',
    category: 'physical',
    power: 27,
    energyCost: 0,
    accuracy: 0.92,
    statusEffect: 'salty',
    statusChance: 0.3,
    statusTurns: 2
  },
  enm_spaghetti_tangle: {
    id: 'enm_spaghetti_tangle',
    name: 'PLA Spaghetti Snare',
    description: 'Tangled failed print filament wraps tightly around ankles!',
    element: 'tech',
    category: 'gadget',
    power: 29,
    energyCost: 0,
    accuracy: 0.9,
    statusEffect: 'stunned',
    statusChance: 0.25,
    statusTurns: 1
  },
  enm_static_shock: {
    id: 'enm_static_shock',
    name: 'Breadboard Spark',
    description: 'Tiny zap from an ungrounded jumper wire.',
    element: 'tech',
    category: 'gadget',
    power: 31,
    energyCost: 0,
    accuracy: 0.92,
    statusEffect: 'burn',
    statusChance: 0.3,
    statusTurns: 2
  },
  enm_brainfreeze_wave: {
    id: 'enm_brainfreeze_wave',
    name: 'Chilly Brain-Freeze Wave',
    description: 'Too big a sip from the Ringgold 7/11 dome cup!',
    element: 'wild',
    category: 'special',
    power: 28,
    energyCost: 0,
    accuracy: 0.9,
    statusEffect: 'stunned',
    statusChance: 0.3,
    statusTurns: 1
  },
  enm_because_i_said_so: {
    id: 'enm_because_i_said_so',
    name: 'Because I Said So!',
    description: 'Giant powdered wig gavel slams down across the pavilion.',
    element: 'comedy',
    category: 'special',
    power: 34,
    energyCost: 0,
    accuracy: 0.93,
    statusEffect: 'salty',
    statusChance: 0.35,
    statusTurns: 2
  },
  enm_fossil_stomp: {
    id: 'enm_fossil_stomp',
    name: 'Logic-Saurus Fossil Stomp',
    description: 'Suit-wearing T-Rex pounds the floor claiming ancient seniority.',
    element: 'comedy',
    category: 'physical',
    power: 38,
    energyCost: 0,
    accuracy: 0.92,
    statusEffect: 'stunned',
    statusChance: 0.22,
    statusTurns: 1
  },
  enm_couch_bounce: {
    id: 'enm_couch_bounce',
    name: 'Evil Couch Ambush',
    description: 'The hamburger leaps off the brand-new Treehouse Couch!',
    element: 'burger',
    category: 'physical',
    power: 38,
    energyCost: 0,
    accuracy: 0.94,
    statusEffect: 'greased',
    statusChance: 0.4,
    statusTurns: 2
  },
  enm_tv_crash: {
    id: 'enm_tv_crash',
    name: 'TV Static Crash',
    description: 'Evil Hamburger broke the TV in a shower of pixels!',
    element: 'tech',
    category: 'gadget',
    power: 42,
    energyCost: 0,
    accuracy: 0.92,
    statusEffect: 'stunned',
    statusChance: 0.25,
    statusTurns: 1
  },
  enm_grill_flame: {
    id: 'enm_grill_flame',
    name: 'Treehouse Grill Flare',
    description: 'Blazing char-grill roar that scorches the porch railing!',
    element: 'fire',
    category: 'special',
    power: 44,
    energyCost: 0,
    accuracy: 0.92,
    statusEffect: 'burn',
    statusChance: 0.45,
    statusTurns: 2
  },
  enm_juice_splash: {
    id: 'enm_juice_splash',
    name: 'Super Power Juice Splash',
    description: 'Over-charged neon fizz blasts off the skillet.',
    element: 'fire',
    category: 'special',
    power: 48,
    energyCost: 0,
    accuracy: 0.93,
    statusEffect: 'burn',
    statusChance: 0.4,
    statusTurns: 2
  },
  enm_mega_sesame_slam: {
    id: 'enm_mega_sesame_slam',
    name: 'Mega Sesame Bun Slam',
    description: 'Colossal finale slam shaking every plank of the Shed-Style Treehouse!',
    element: 'burger',
    category: 'physical',
    power: 52,
    energyCost: 0,
    accuracy: 0.91,
    statusEffect: 'greased',
    statusChance: 0.45,
    statusTurns: 2
  }
};

// --- 12 ENEMIES: 8 regular + 4 multi-phase bosses ---

export const ENEMIES: Readonly<Record<string, EnemyDef>> = {
  // === 8 Regular Enemies ===
  rogue_fries: {
    id: 'rogue_fries',
    name: 'Rogue Skinny Fries',
    title: 'Crispy Carton Mischief',
    element: 'snack',
    isBoss: false,
    maxHp: 95,
    attack: 10,
    special: 9,
    defense: 8,
    speed: 11,
    moveIds: ['enm_fry_flick', 'enm_oil_splash'],
    rewardDollars: 24,
    rewardXp: 40,
    rewardFun: 10,
    description: 'Fun to look at, mildly chaotic to fight, straight 3/5 taste rating.',
    spriteId: 'enemy_rogue_fries'
  },
  cheddar_onion_roll: {
    id: 'cheddar_onion_roll',
    name: 'Cheddar & Onion Roll',
    title: 'Fugu Express Impostor',
    element: 'snack',
    isBoss: false,
    maxHp: 115,
    attack: 11,
    special: 12,
    defense: 9,
    speed: 9,
    moveIds: ['enm_cheddar_bomb', 'enm_onion_whiff'],
    rewardDollars: 30,
    rewardXp: 48,
    rewardFun: 12,
    description: 'Exactly the roll Chef Kenji warned you to avoid today.',
    spriteId: 'enemy_cheddar_onion_roll'
  },
  salty_burger_minion: {
    id: 'salty_burger_minion',
    name: 'Salty Patty Squaddie',
    title: 'Grease-Bucket Recruit',
    element: 'burger',
    isBoss: false,
    maxHp: 130,
    attack: 13,
    special: 10,
    defense: 11,
    speed: 8,
    moveIds: ['enm_salt_shaker_slam', 'enm_oil_splash'],
    rewardDollars: 34,
    rewardXp: 54,
    rewardFun: 12,
    description: 'Way too salty and greasy — straight out of the Evil Hamburger scout platoon.',
    spriteId: 'enemy_salty_burger'
  },
  zucchini_ambush: {
    id: 'zucchini_ambush',
    name: 'Moxie Zucchini Ambush',
    title: 'Dad Optimism Hazard',
    element: 'wild',
    isBoss: false,
    maxHp: 125,
    attack: 12,
    special: 11,
    defense: 10,
    speed: 10,
    moveIds: ['enm_zucchini_toss', 'enm_onion_whiff'],
    rewardDollars: 32,
    rewardXp: 52,
    rewardFun: 14,
    description: 'Even if Kyle insists it will be different this time, do not believe the garnish.',
    spriteId: 'enemy_zucchini'
  },
  smug_o_meter_bot: {
    id: 'smug_o_meter_bot',
    name: 'Smug-o-Meter Bot',
    title: 'Inflated Argument Drone',
    element: 'comedy',
    isBoss: false,
    maxHp: 135,
    attack: 11,
    special: 14,
    defense: 11,
    speed: 12,
    moveIds: ['enm_because_i_said_so', 'enm_salt_shaker_slam'],
    rewardDollars: 36,
    rewardXp: 58,
    rewardFun: 15,
    description: 'Pumps out wild balloons full of hot air until a crisp joke pops it.',
    spriteId: 'enemy_smug_bot'
  },
  spaghetti_print_golem: {
    id: 'spaghetti_print_golem',
    name: 'Spaghetti Print Golem',
    title: 'Failed Layer Monstrosity',
    element: 'tech',
    isBoss: false,
    maxHp: 145,
    attack: 14,
    special: 13,
    defense: 12,
    speed: 8,
    moveIds: ['enm_spaghetti_tangle', 'enm_static_shock'],
    rewardDollars: 40,
    rewardXp: 64,
    rewardFun: 14,
    description: 'Born whenever someone forgets to clean the Bambu build plate.',
    spriteId: 'enemy_spaghetti_golem'
  },
  spark_plug_gremlin: {
    id: 'spark_plug_gremlin',
    name: 'Loose Wire Gremlin',
    title: 'Breadboard Trickster',
    element: 'tech',
    isBoss: false,
    maxHp: 140,
    attack: 13,
    special: 15,
    defense: 11,
    speed: 13,
    moveIds: ['enm_static_shock', 'enm_spaghetti_tangle'],
    rewardDollars: 42,
    rewardXp: 66,
    rewardFun: 14,
    description: 'Loves hiding the one resistor you needed to finish the office circuit.',
    spriteId: 'enemy_spark_gremlin'
  },
  slurpee_brainfreeze: {
    id: 'slurpee_brainfreeze',
    name: 'Mega Brain-Freeze Blob',
    title: '7/11 Roadtrip Chill',
    element: 'wild',
    isBoss: false,
    maxHp: 150,
    attack: 12,
    special: 16,
    defense: 12,
    speed: 11,
    moveIds: ['enm_brainfreeze_wave', 'enm_fry_flick'],
    rewardDollars: 45,
    rewardXp: 70,
    rewardFun: 18,
    description: 'Half cherry, half blue raspberry, 100% forehead tingle if sipped too fast!',
    spriteId: 'enemy_brainfreeze'
  },

  // === 4 Multi-Phase Bosses ===
  supreme_court_1: {
    id: 'supreme_court_1',
    name: 'Judge Logic-ator',
    title: 'Sibling Supreme Court: Round 1',
    element: 'comedy',
    isBoss: true,
    bossCoinId: 'supreme_court_1',
    maxHp: 220,
    attack: 14,
    special: 16,
    defense: 13,
    speed: 10,
    moveIds: ['enm_because_i_said_so', 'enm_salt_shaker_slam'],
    phases: [
      {
        id: 'sc1_phase_wig',
        name: 'Powdered Wig Authority',
        hpThresholdRatio: 0.7,
        dialogue: 'Order! I hereby cite Exhibit A: Because I Said So!',
        moveIds: ['enm_because_i_said_so', 'enm_onion_whiff'],
        buffStatus: 'smug'
      },
      {
        id: 'sc1_phase_propeller',
        name: 'Propeller Hat Cross-Exam',
        hpThresholdRatio: 0.35,
        dialogue: 'Wait — remember that one time you lost the TV remote?! RED HERRING!',
        moveIds: ['enm_because_i_said_so', 'enm_zucchini_toss'],
        buffStatus: 'shielded'
      }
    ],
    rewardDollars: 80,
    rewardXp: 150,
    rewardFun: 25,
    rewardFlag: 'boss_defeated_supreme_court_1',
    description: 'Wields a tiny scepter, powdered wig, and balloon-powered Smug-o-Meter.',
    spriteId: 'boss_logic_ator'
  },
  supreme_court_2: {
    id: 'supreme_court_2',
    name: 'Supreme Logic-Saurus',
    title: 'Sibling Supreme Court: Round 2',
    element: 'comedy',
    isBoss: true,
    bossCoinId: 'supreme_court_2',
    maxHp: 260,
    attack: 16,
    special: 18,
    defense: 14,
    speed: 11,
    moveIds: ['enm_fossil_stomp', 'enm_because_i_said_so'],
    phases: [
      {
        id: 'sc2_phase_ancient',
        name: 'Ancient One Three-Foot Beard',
        hpThresholdRatio: 0.68,
        dialogue: 'Tremble before my mighty cotton beard and wooden cane!',
        moveIds: ['enm_because_i_said_so', 'enm_fossil_stomp'],
        buffStatus: 'smug'
      },
      {
        id: 'sc2_phase_fossil',
        name: 'Fossil Logic Finale',
        hpThresholdRatio: 0.32,
        dialogue: 'ROAR! I am old, therefore I am a Fossil! Objection DENIED!',
        moveIds: ['enm_fossil_stomp', 'enm_salt_shaker_slam'],
        buffStatus: 'hyped'
      }
    ],
    rewardDollars: 100,
    rewardXp: 190,
    rewardFun: 30,
    rewardFlag: 'boss_defeated_supreme_court_2',
    description: 'Pinstripe-suited T-Rex presiding over the grand rematch of sibling logic.',
    spriteId: 'boss_logic_saurus'
  },
  evil_hamburger_part1: {
    id: 'evil_hamburger_part1',
    name: 'The Evil Hamburger (Part 1)',
    title: 'Couch-Crashing Kitchen Menace',
    element: 'burger',
    isBoss: true,
    bossCoinId: 'evil_hamburger_part1',
    maxHp: 320,
    attack: 17,
    special: 18,
    defense: 14,
    speed: 11,
    moveIds: ['enm_couch_bounce', 'enm_salt_shaker_slam'],
    phases: [
      {
        id: 'eh1_phase_couch',
        name: 'Hamburger On The Couch!',
        hpThresholdRatio: 0.75,
        dialogue: 'The evil hamburger was on the couch! Haha, try catching me now!',
        moveIds: ['enm_couch_bounce', 'enm_oil_splash'],
        buffStatus: 'smug'
      },
      {
        id: 'eh1_phase_tv',
        name: 'Broke The Treehouse TV!',
        hpThresholdRatio: 0.5,
        dialogue: 'CRASH! The evil hamburger broke the TV and ran away!',
        moveIds: ['enm_tv_crash', 'enm_couch_bounce'],
        buffStatus: 'hyped'
      },
      {
        id: 'eh1_phase_fire',
        name: 'Mom Called 911 (tap tap tap)!',
        hpThresholdRatio: 0.25,
        dialogue: 'Then the evil hamburger lighted the house on fire! Mom called 911 (tap tap tap)! Weeeeeeee oooooooooo!',
        moveIds: ['enm_grill_flame', 'enm_tv_crash'],
        buffStatus: 'sugar_rush',
        pendingMinigameHook: 'fire_rescue',
        triggerFireDamage: true
      }
    ],
    rewardDollars: 140,
    rewardXp: 260,
    rewardFun: 35,
    rewardFlag: 'boss_defeated_evil_hamburger_part1',
    description: 'Once there was a boy who had a hamburger. That day, the hamburger came to life he was evil!',
    spriteId: 'boss_evil_hamburger_1'
  },
  evil_hamburger_part2: {
    id: 'evil_hamburger_part2',
    name: 'Evil Hamburger (Part 2)',
    title: 'Super Power Juice Grand Rematch',
    element: 'fire',
    isBoss: true,
    bossCoinId: 'evil_hamburger_part2',
    maxHp: 400,
    attack: 19,
    special: 21,
    defense: 15,
    speed: 12,
    moveIds: ['enm_juice_splash', 'enm_mega_sesame_slam'],
    phases: [
      {
        id: 'eh2_phase_juice',
        name: 'Super Power Juice Charged',
        hpThresholdRatio: 0.75,
        dialogue: 'Welcome to the sequel: the evil hamburger and the super power juice!',
        moveIds: ['enm_juice_splash', 'enm_couch_bounce'],
        buffStatus: 'sugar_rush'
      },
      {
        id: 'eh2_phase_blaze',
        name: 'Treehouse Inferno Encore',
        hpThresholdRatio: 0.5,
        dialogue: 'DOUBLE FLAME GRILL! Even more sizzling sparks across the deck!',
        moveIds: ['enm_grill_flame', 'enm_juice_splash'],
        buffStatus: 'hyped',
        triggerFireDamage: true
      },
      {
        id: 'eh2_phase_crew',
        name: 'Crew Rescue & Siren Finale',
        hpThresholdRatio: 0.25,
        dialogue: 'Weeeeeeee oooooooooo! The whole crew and the firemen rush the Treehouse! "Yay!" everyone shouted!',
        moveIds: ['enm_mega_sesame_slam', 'enm_grill_flame'],
        buffStatus: 'shielded',
        pendingMinigameHook: 'fire_rescue',
        summonCrewCutscene: true
      }
    ],
    rewardDollars: 220,
    rewardXp: 360,
    rewardFun: 50,
    rewardFlag: 'boss_defeated_evil_hamburger_part2',
    description: 'Powered by fizzing neon Super Power Juice for the ultimate Treehouse Legends finale!',
    spriteId: 'boss_evil_hamburger_2'
  }
};
