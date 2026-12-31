import { TYPE_CHART } from '../engine/combat';
import type { AchievementDef, CollectibleDef, CombatElement } from '../engine/types';
import { ENEMIES } from './combatData';

export interface BestiaryEntry {
  readonly enemyId: string;
  readonly name: string;
  readonly element: CombatElement;
  readonly isBoss: boolean;
  readonly weakAgainst: readonly CombatElement[];
  readonly resists: readonly CombatElement[];
  readonly tip: string;
}

const ALL_ELEMENTS: readonly CombatElement[] = [
  'burger',
  'fire',
  'tech',
  'snack',
  'sports',
  'comedy',
  'heart',
  'wild'
];

function computeWeaknesses(defendEl: CombatElement): CombatElement[] {
  return ALL_ELEMENTS.filter((atk) => (TYPE_CHART[atk][defendEl] ?? 1) > 1);
}

function computeResists(defendEl: CombatElement): CombatElement[] {
  return ALL_ELEMENTS.filter((atk) => (TYPE_CHART[atk][defendEl] ?? 1) < 1);
}

// Benign family praise titles only (zero minor ages, birthdates, or middle names)
export const ELLIOT_BIRTHDAY_TITLES: readonly string[] = [
  'Engineer Extraordinaire',
  'Lover of AI',
  'Laugh Generator',
  'IT guy',
  'Outstanding Solderer',
  'Troubleshooting Pro'
];

export const WRAPPED_TITLES: readonly string[] = [
  'Comeback Champion',
  'Signature Head-Tilter',
  'Wide-Eyed Mugger',
  'Year-1 Photo Hog',
  'Crowd Cameo Kings',
  'Haircut Chronicles Curator'
];

const BESTIARY_TIPS: Readonly<Record<string, string>> = {
  rogue_fries: 'Bring Burger or Wild moves for super-effective crunch, or dunk through with neutral Sports strikes.',
  cheddar_onion_roll: 'Spot the suspicious yellow wrapper early and stay stocked on fresh rolls.',
  salty_burger_minion: 'Tech gadgets and Heart teamwork cut straight through extra grease.',
  zucchini_ambush: 'Always politely decline the zucchini side at Moxie Burger!',
  smug_o_meter_bot: 'Time your Sports strikes to pop its Smug balloon fast.',
  spaghetti_print_golem: 'Clean your build plate with Sports or Comedy counters.',
  spark_plug_gremlin: 'Double-check every jumper wire before the big flash.',
  slurpee_brainfreeze: 'Slow sips win! Wild foes have no elemental weakness, so lean on neutral Tech or Sports moves, crisp timing, and heals.',
  supreme_court_1: 'Deflate powdered-wig excuses with clear facts and crisp timing.',
  supreme_court_2: 'Logic-Saurus has tiny arms and huge weak spots to Sports moves.',
  evil_hamburger_part1: 'Brace for the TV crash and get ready to tap 911 (tap tap tap) at 25% HP!',
  evil_hamburger_part2: 'Use Sibling Tag Combos and save heals for the Super Power Juice surge!'
};

export const BESTIARY_ENTRIES: readonly BestiaryEntry[] = Object.values(ENEMIES).map((enemy) => ({
  enemyId: enemy.id,
  name: enemy.name,
  element: enemy.element,
  isBoss: enemy.isBoss,
  weakAgainst: computeWeaknesses(enemy.element),
  resists: computeResists(enemy.element),
  tip: BESTIARY_TIPS[enemy.id] ?? enemy.description
}));

// --- 36 COLLECTIBLES: 12 postcards + 8 recipes + 10 print_3d (exact blueprint keys) + 6 lore ---

export const COLLECTIBLES: Readonly<Record<string, CollectibleDef>> = {
  // === 12 Travel Memory Postcards ===
  postcard_flagstaff_az: {
    id: 'postcard_flagstaff_az',
    title: 'Flagstaff, AZ',
    kind: 'postcard',
    region: 'Southwest Pines',
    description: 'High-altitude pines, starry skies, and where the big family travel arc begins.',
    hint: 'Found while checking in with Mom on the Front Porch during Act 1.'
  },
  postcard_orlando_sanford_fl: {
    id: 'postcard_orlando_sanford_fl',
    title: 'Orlando / Sanford, FL',
    kind: 'postcard',
    region: 'Sunshine Chapter',
    description: 'Theme-park warmth, lake breezes, and quick beach detours over to Daytona Beach!',
    hint: 'Unlocked along the Act 2 Downtown food & roadtrip run.'
  },
  postcard_metro_atlanta_ga: {
    id: 'postcard_metro_atlanta_ga',
    title: 'Metro Atlanta, GA',
    kind: 'postcard',
    region: 'Home Base',
    description: 'Sope Creek mornings, Marietta Square, Braves baseball, and the Shed-Style Treehouse!',
    hint: 'Stamp awarded in Act 3 as the Treehouse rises tall.'
  },
  postcard_olympic_seattle_wa: {
    id: 'postcard_olympic_seattle_wa',
    title: 'Olympic NP & Seattle, WA',
    kind: 'postcard',
    region: 'Pacific Northwest',
    description: 'Misty evergreen rainforests, ferry views, and giant mossy spruce giants.',
    hint: 'Scout shares this card at the Scenic Overlook.'
  },
  postcard_las_vegas_nv: {
    id: 'postcard_las_vegas_nv',
    title: 'Las Vegas, NV',
    kind: 'postcard',
    region: 'Desert Glow',
    description: 'Dazzling neon skyline lights that inspired the Treehouse RGB LED themes!',
    hint: 'Tucked beside the glowing Retro Arcade cabinets.'
  },
  postcard_denver_co: {
    id: 'postcard_denver_co',
    title: 'Denver, CO',
    kind: 'postcard',
    region: 'Mile-High Peaks',
    description: 'Crisp mountain air, snow-dusted vistas, and giant trail-mix smiles.',
    hint: 'Awarded after packing up at Basecamp Supply Outpost.'
  },
  postcard_chicago_naperville_il: {
    id: 'postcard_chicago_naperville_il',
    title: 'Chicago / Naperville, IL',
    kind: 'postcard',
    region: 'Midwest Riverwalk',
    description: 'Riverwalk strolls, windy-city laughs, and cozy pizza booth memories.',
    hint: 'Shared at the Chess Gazebo over a friendly puzzle match.'
  },
  postcard_louisville_ky: {
    id: 'postcard_louisville_ky',
    title: 'Louisville, KY',
    kind: 'postcard',
    region: 'Bluegrass Stop',
    description: 'Friendly ballpark vibes and bridge sunsets on the road south.',
    hint: 'Earned visiting Coach Chen at the Braves Diamond.'
  },
  postcard_naples_fl: {
    id: 'postcard_naples_fl',
    title: 'Naples, FL',
    kind: 'postcard',
    region: 'Gulf Coast Sunset',
    description: 'Seashell hunts, gentle pier waves, and tangerine ocean horizons.',
    hint: 'Unlocked along the Ringgold 7-Eleven Slurpee route.'
  },
  postcard_chattanooga_tn: {
    id: 'postcard_chattanooga_tn',
    title: 'Chattanooga, TN',
    kind: 'postcard',
    region: 'Riverfront Stop',
    description: 'Coolidge Park carousel spins paired with double-swirl Slurpee cups!',
    hint: 'Grabbed right beside the Coolidge Park Slurpee Stand.'
  },
  postcard_smoky_mtns_nc: {
    id: 'postcard_smoky_mtns_nc',
    title: 'Smoky Mountains, NC',
    kind: 'postcard',
    region: 'Blue Ridge Mist',
    description: 'Rolling blue ridges, winding overlooks, and campfire storytelling.',
    hint: 'Found on the Ranger Fire Tower lookout map.'
  },
  postcard_north_ga_mtns: {
    id: 'postcard_north_ga_mtns',
    title: 'North Georgia Mountains',
    kind: 'postcard',
    region: 'Appalachian Trails',
    description: 'Golden autumn leaves, waterfall trails, and cozy freeze-dried dinners.',
    hint: 'Reward for completing the Fall Creek Falls waterfall hike.'
  },

  // === 8 Family Recipes ===
  recipe_fugu_clean_roll: {
    id: 'recipe_fugu_clean_roll',
    title: 'Chef Kenji Clean Roll',
    kind: 'recipe',
    region: 'Fugu Express',
    description: 'Step 1: Avocado & crab. Step 2: Double-check zero cheddar cheese and zero onions!'
  },
  recipe_dumpling_steam: {
    id: 'recipe_dumpling_steam',
    title: 'Asher Power Dumplings',
    kind: 'recipe',
    region: 'Fugu Express',
    description: 'Fluffy pleated dumplings that power 4-hour comeback energy.'
  },
  recipe_bento_grid: {
    id: 'recipe_bento_grid',
    title: 'Elliot Precision Bento',
    kind: 'recipe',
    region: 'Fugu Express',
    description: 'Neatly divided compartments built for soldering focus.'
  },
  recipe_walking_taco: {
    id: 'recipe_walking_taco',
    title: 'Doritos Walkin Taco',
    kind: 'recipe',
    region: 'Cookout',
    description: 'Crush lightly, open top, spoon toppings — officially better than onion rings!'
  },
  recipe_alfredo_camp: {
    id: 'recipe_alfredo_camp',
    title: 'Trail Alfredo Supreme',
    kind: 'recipe',
    region: 'Fall Creek Falls',
    description: 'Boil water, stir Fettuccine Alfredo pouch, ALWAYS add salt and pepper!'
  },
  recipe_tikka_49: {
    id: 'recipe_tikka_49',
    title: 'Elliot 4.9 Tikka Masala',
    kind: 'recipe',
    region: 'Fall Creek Falls',
    description: 'Camp-stove legend officially stamped "super good!!!" in the family sheet.'
  },
  recipe_no_zucchini_burger: {
    id: 'recipe_no_zucchini_burger',
    title: 'Skip-the-Zucchini Burger',
    kind: 'recipe',
    region: 'Moxie Burger',
    description: 'Adult-size patty, crispy bun, strictly ZERO experimental zucchini sides.'
  },
  recipe_mango_warning_card: {
    id: 'recipe_mango_warning_card',
    title: 'Mango Rice Warning Label',
    kind: 'recipe',
    region: 'Basecamp Prank File',
    description: 'Reminder: "Not worth it, shouldn\'t be classified as a treat!"'
  },

  // === 10 3D Print Collectibles (EXACT 1:1 ID MATCH WITH PRINT_BLUEPRINTS KEYS) ===
  airless_basketball: {
    id: 'airless_basketball',
    title: 'Airless Basketball',
    kind: 'print_3d',
    region: 'Garage Bambu X1C',
    description: 'Iconic hollow-lattice hoop ball straight off the X1C build plate.'
  },
  airless_tennis_2: {
    id: 'airless_tennis_2',
    title: 'Airless Tennis 2.0',
    kind: 'print_3d',
    region: 'Garage Bambu X1C',
    description: 'Refined second-edition honeycomb bounce ball.'
  },
  shoes_3d: {
    id: 'shoes_3d',
    title: '3D Printed Shoes',
    kind: 'print_3d',
    region: 'Garage Bambu X1C',
    description: 'Flexible lattice kicks engineered for smooth dog-park jumps.'
  },
  dog_toy: {
    id: 'dog_toy',
    title: 'Squeaky Dog Toy',
    kind: 'print_3d',
    region: 'Garage A1 mini',
    description: 'Beignet, Kylo & Finn’s undisputed favorite distraction bone!'
  },
  cable_management_clip: {
    id: 'cable_management_clip',
    title: 'Treehouse Cable Management Clip',
    kind: 'print_3d',
    region: 'Garage A1 mini',
    description: 'Snap-fit clip keeping the RGB LEDs tidy along pine rafters.'
  },
  neptune_stand: {
    id: 'neptune_stand',
    title: "Neptune and Stand (Asher's 4th Grade)",
    kind: 'print_3d',
    region: 'Garage Bambu X1C',
    description: 'Ocean-blue classroom showcase planet balanced on a custom base.'
  },
  amulet_of_daylight: {
    id: 'amulet_of_daylight',
    title: 'Trollhunters Amulet of Daylight',
    kind: 'print_3d',
    region: 'Garage Bambu X1C',
    description: 'Concentric daylight amulet glowing beneath the treehouse lamp.'
  },
  ams_riser: {
    id: 'ams_riser',
    title: 'AMS Riser - The Drawers You Are Looking For',
    kind: 'print_3d',
    region: 'Garage Bambu X1C',
    description: 'Handy under-AMS drawers keeping scrapers and nozzles within arm’s reach.'
  },
  robot_head_caleb_haley: {
    id: 'robot_head_caleb_haley',
    title: 'Robot Head for Caleb and Haley',
    kind: 'print_3d',
    region: 'Garage A1 mini',
    description: 'Cheery visor-eyed desk buddy printed as a gift for Caleb and Haley.'
  },
  bsod_keycap: {
    id: 'bsod_keycap',
    title: 'Elliot Runs on Tech BSOD Keycap',
    kind: 'print_3d',
    region: 'Garage A1 mini',
    description: 'Circular BSOD logo cap celebrating Elliot’s tech lab desk.'
  },

  // === 6 Lore Notes ===
  note_haircut_chronicles: {
    id: 'note_haircut_chronicles',
    title: 'The Haircut Chronicles',
    kind: 'lore',
    region: 'Family Wrapped',
    description: 'All 5 legendary cuts: First Big Curl Chop, Caught in the Wahl Barber Cape, The Bathtub Buzz Cut, Lockdown Curls to First Buzz, and Back-to-School Shag Reset!'
  },
  note_daytona_beach_detour: {
    id: 'note_daytona_beach_detour',
    title: 'Daytona Beach Detour Note',
    kind: 'lore',
    region: 'Florida Memories',
    description: 'Extra sandcastle afternoon squeezed in alongside Orlando and Sanford sunny days.'
  },
  note_original_bits_currency: {
    id: 'note_original_bits_currency',
    title: 'Legacy "Bits" Archive',
    kind: 'lore',
    region: 'GP Center',
    description: 'Before Dollars rolled in, Dad’s first Stick RPG prototype paid out shiny "Bits"!'
  },
  note_elliot_runs_on_tech: {
    id: 'note_elliot_runs_on_tech',
    title: 'Elliot Runs on Tech Plaque',
    kind: 'lore',
    region: 'Garage',
    description: 'Blue-screen circular emblem marking Elliot’s A1 mini corner and coding workshop.'
  },
  note_asher_pokemon_notebook: {
    id: 'note_asher_pokemon_notebook',
    title: 'Asher RPG Stat Notebook',
    kind: 'lore',
    region: 'Bedroom',
    description: 'Notes asking to make moves add attack power for punchier, clearer hit feedback!'
  },
  note_twin_niece_scrapbook: {
    id: 'note_twin_niece_scrapbook',
    title: 'Lois & Faye Porch Scrapbook',
    kind: 'lore',
    region: 'Front Porch',
    description: 'Sweet sunny sketches drawn by visiting twin nieces Lois and Faye cheering on the treehouse.'
  }
};

// --- EXACTLY 30 ACHIEVEMENTS: 10 bronze (20 SC) + 12 silver (36 SC) + 8 gold (40 SC) = 96 SC ---
// Stat keys strictly limited to 'intel' | 'strength' | 'crafting' | 'dollars' | 'fun'

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // === 10 Bronze (2 SC each = 20 SC) ===
  {
    id: 'ach_first_plank',
    title: 'First Plank Nailed',
    description: 'Complete Stage 1 of the Shed-Style Treehouse.',
    tier: 'bronze',
    conditionType: 'treehouse_stage',
    threshold: 1
  },
  {
    id: 'ach_first_print',
    title: 'First Layer Squish',
    description: 'Successfully complete your first Bambu 3D print.',
    tier: 'bronze',
    conditionType: 'prints_count',
    threshold: 1
  },
  {
    id: 'ach_burger_rookie',
    title: 'BurgerPallooza Rookie',
    description: 'Rate 3 food spots on the Awesome sauce scale.',
    tier: 'bronze',
    conditionType: 'food_ratings_count',
    threshold: 3
  },
  {
    id: 'ach_postcard_starter',
    title: 'Scrapbook Starter',
    description: 'Collect 3 family memory collectibles.',
    tier: 'bronze',
    conditionType: 'collectibles_count',
    threshold: 3
  },
  {
    id: 'ach_quest_helper',
    title: 'Neighborhood Helper',
    description: 'Finish 5 quests around Marietta.',
    tier: 'bronze',
    conditionType: 'quests_completed',
    threshold: 5
  },
  {
    id: 'ach_fun_times',
    title: 'Head-Tilt Grin',
    description: 'Reach 50 Fun momentum at once.',
    tier: 'bronze',
    conditionType: 'stat',
    conditionKey: 'fun',
    threshold: 50
  },
  {
    id: 'ach_level_5',
    title: 'Rising Builder',
    description: 'Reach character Level 5.',
    tier: 'bronze',
    conditionType: 'level',
    threshold: 5
  },
  {
    id: 'ach_minigame_trio',
    title: 'Arcade Sampler',
    description: 'Clear 3 distinct minigames.',
    tier: 'bronze',
    conditionType: 'minigames_count',
    threshold: 3
  },
  {
    id: 'ach_act_1_clear',
    title: 'Backyard Blueprints Complete',
    description: 'Finish Act 1 of Family Stick RPG.',
    tier: 'bronze',
    conditionType: 'acts_completed',
    threshold: 1
  },
  {
    id: 'ach_piggy_bank',
    title: 'Pine Desk Saver',
    description: 'Hold $150 in your pocket at once.',
    tier: 'bronze',
    conditionType: 'stat',
    conditionKey: 'dollars',
    threshold: 150
  },

  // === 12 Silver (3 SC each = 36 SC) ===
  {
    id: 'ach_treehouse_halfway',
    title: 'Halfway Up the Ladder',
    description: 'Build the Treehouse up to Stage 5.',
    tier: 'silver',
    conditionType: 'treehouse_stage',
    threshold: 5
  },
  {
    id: 'ach_maker_five',
    title: 'Garage Maker Crew',
    description: 'Finish 5 different 3D prints across X1C and A1 mini.',
    tier: 'silver',
    conditionType: 'prints_count',
    threshold: 5
  },
  {
    id: 'ach_food_critic_ten',
    title: 'Awesome Sauce Critic',
    description: 'Rate 10 spots across the BurgerPallooza & Roadtrip list.',
    tier: 'silver',
    conditionType: 'food_ratings_count',
    threshold: 10
  },
  {
    id: 'ach_collectibles_dozen',
    title: 'Roadtrip Archivist',
    description: 'Gather 12 collectibles in the family binder.',
    tier: 'silver',
    conditionType: 'collectibles_count',
    threshold: 12
  },
  {
    id: 'ach_quests_twenty',
    title: 'Quest Board Regular',
    description: 'Complete 20 total main or side quests.',
    tier: 'silver',
    conditionType: 'quests_completed',
    threshold: 20
  },
  {
    id: 'ach_boss_sc1',
    title: 'Overruled the Logic-ator',
    description: 'Defeat Judge Logic-ator in Sibling Supreme Court Round 1.',
    tier: 'silver',
    conditionType: 'flag',
    conditionKey: 'boss_defeated_supreme_court_1',
    threshold: 1
  },
  {
    id: 'ach_boss_sc2',
    title: 'Fossil Logic Busted',
    description: 'Defeat Supreme Logic-Saurus in Round 2.',
    tier: 'silver',
    conditionType: 'flag',
    conditionKey: 'boss_defeated_supreme_court_2',
    threshold: 1
  },
  {
    id: 'ach_intel_50',
    title: 'Target Program Star',
    description: 'Reach 50 Intel through school, soldering, or Joey tips.',
    tier: 'silver',
    conditionType: 'stat',
    conditionKey: 'intel',
    threshold: 50
  },
  {
    id: 'ach_strength_50',
    title: 'Hoop & Trail Power',
    description: 'Reach 50 Strength at the Sports Complex and Fall Creek.',
    tier: 'silver',
    conditionType: 'stat',
    conditionKey: 'strength',
    threshold: 50
  },
  {
    id: 'ach_crafting_40',
    title: 'Filament Whisperer',
    description: 'Reach 40 Crafting building the Treehouse and 3D prints.',
    tier: 'silver',
    conditionType: 'stat',
    conditionKey: 'crafting',
    threshold: 40
  },
  {
    id: 'ach_minigame_eight',
    title: 'Multi-Genre Champ',
    description: 'Complete 8 distinct minigames.',
    tier: 'silver',
    conditionType: 'minigames_count',
    threshold: 8
  },
  {
    id: 'ach_early_nap',
    title: 'Who Needs Coffee?',
    description: 'Discover the cozy recovery warning of passing out once.',
    tier: 'silver',
    conditionType: 'blackouts',
    threshold: 1
  },

  // === 8 Gold (5 SC each = 40 SC) ===
  {
    id: 'ach_treehouse_stage_10',
    title: 'Shed-Style Masterpiece',
    description: 'Complete all 10 stages of the Backyard Treehouse!',
    tier: 'gold',
    conditionType: 'treehouse_stage',
    threshold: 10
  },
  {
    id: 'ach_all_10_prints',
    title: 'Dual-Bambu Completionist',
    description: 'Complete all 10 X1C and A1 mini blueprints.',
    tier: 'gold',
    conditionType: 'prints_count',
    threshold: 10
  },
  {
    id: 'ach_all_15_food_spots',
    title: 'Grand BurgerPallooza Judge',
    description: 'Rate all 15 BurgerPallooza, Fugu, Slurpee, and Trail spots!',
    tier: 'gold',
    conditionType: 'food_ratings_count',
    threshold: 15
  },
  {
    id: 'ach_boss_eh1',
    title: '911 (Tap Tap Tap) Hero',
    description: 'Defeat The Evil Hamburger (Part 1) and rescue the Treehouse!',
    tier: 'gold',
    conditionType: 'flag',
    conditionKey: 'boss_defeated_evil_hamburger_part1',
    threshold: 1
  },
  {
    id: 'ach_boss_eh2',
    title: 'Super Power Juice Vanquished',
    description: 'Defeat Evil Hamburger (Part 2) in the grand Act 5 finale!',
    tier: 'gold',
    conditionType: 'flag',
    conditionKey: 'boss_defeated_evil_hamburger_part2',
    threshold: 1
  },
  {
    id: 'ach_all_12_minigames',
    title: 'Minigame Hall of Fame',
    description: 'Clear every single one of the 12 canonical minigames.',
    tier: 'gold',
    conditionType: 'minigames_count',
    threshold: 12
  },
  {
    id: 'ach_all_5_acts',
    title: 'Treehouse Legends Champion',
    description: 'Complete all 5 Story Acts!',
    tier: 'gold',
    conditionType: 'acts_completed',
    threshold: 5
  },
  {
    id: 'ach_ng_plus_hero',
    title: 'Rematch Legend (NG+)',
    description: 'Start a New Game+ run with custom mutators.',
    tier: 'gold',
    conditionType: 'ng_plus',
    threshold: 1
  }
];
