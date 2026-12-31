import {
  FUGU_BENTO_PRICE,
  FUGU_CALIFORNIA_ROLL_PRICE,
  FUGU_DUMPLINGS_PRICE,
  FUGU_MYSTERY_ROLL_PRICE,
  LUMBER_PRICE,
  NAIL_PRICE,
  SCREW_PRICE
} from '../engine/economy';
import type { ItemDef, PrintBlueprint } from '../engine/types';

export interface FoodSpotDef {
  readonly id: string;
  readonly name: string;
  readonly category: 'burger' | 'fugu' | 'slurpee' | 'trail';
}

export interface BurgerSpotDetail {
  readonly spotId: string;
  readonly name: string;
  readonly familyScore: number;
  readonly friesScore?: number;
  readonly signatureItem: string;
  readonly note: string;
  readonly hasZucchiniTrap?: boolean;
}

export const AWESOME_SAUCE_SCALE: Readonly<Record<1 | 2 | 3 | 4 | 5, string>> = {
  1: '1 - Would not eat again',
  2: "2 - Would eat if it's the only thing",
  3: '3 - It was fine. No regrets trying.',
  4: '4 - I want that. Keep it in the rotation.',
  5: '5 - Awesome sauce'
};

// --- 43 ItemDef entries: 4 materials + 13 tools/key/gadgets + 9 3D print rewards + 4 Fugu + 13 Freeze-Dried ---

export const ITEMS: Readonly<Record<string, ItemDef>> = {
  // 4 Materials (all stocked at Home Depot)
  nails: {
    id: 'nails',
    name: 'Box of Nails',
    category: 'material',
    price: NAIL_PRICE,
    description: 'Sturdy framing nails for the 10-stage Shed-Style Treehouse build.',
    homeDepotStock: true
  },
  screws: {
    id: 'screws',
    name: 'Deck Screws',
    category: 'material',
    price: SCREW_PRICE,
    description: 'Outdoor-coated deck screws that keep the treehouse rock steady.',
    homeDepotStock: true
  },
  lumber: {
    id: 'lumber',
    name: 'Pine Lumber Board',
    category: 'material',
    price: LUMBER_PRICE,
    description: 'Straight pine planks ready for joists, walls, and shed roof framing.',
    homeDepotStock: true
  },
  filament: {
    id: 'filament',
    name: 'PLA+ Filament Spool',
    category: 'material',
    price: 12,
    description: 'Crisp spool of filament fed into the Bambu X1C and Elliot A1 mini.',
    homeDepotStock: true
  },

  // 13 Tools / Key Items / Gadgets
  item_salt_pepper: {
    id: 'item_salt_pepper',
    name: 'Trail Salt & Pepper Shaker',
    category: 'gadget',
    price: 18,
    description: 'Mandatory camp upgrade! Unlocks the luxury combo on Freeze-Dried Fettuccine Alfredo.'
  },
  dog_toy: {
    id: 'dog_toy',
    name: '3D Squeaky Dog Toy',
    category: 'dog_gear',
    price: 30,
    description: '3D-printed bone that distracts Beignet, Kylo, or Finn 100% of the time (+10 Fun)!',
    funDelta: 10
  },
  treehouse_key: {
    id: 'treehouse_key',
    name: 'Treehouse Brass Key',
    category: 'key',
    price: 0,
    description: 'Cut after framing the shed roof. Proves you are an official Treehouse Legend.'
  },
  target_badge: {
    id: 'target_badge',
    name: 'Sope Creek Target Badge',
    category: 'key',
    price: 0,
    description: 'Earned by acing the timed Target Program multiplication exam at Sope Creek.'
  },
  slurpee_pass: {
    id: 'slurpee_pass',
    name: 'GA 7/11 Slurpee Stamp Pass',
    category: 'key',
    price: 0,
    description: 'Three stamps: Chickamauga 7-Eleven, Coolidge Park, and Ringgold 7-Eleven!'
  },
  court_gavel: {
    id: 'court_gavel',
    name: 'Plastic Squeak Gavel',
    category: 'gadget',
    price: 25,
    description: 'Official Sibling Supreme Court prop for overruling "Because I Said So" rulings.',
    battleHeal: 25,
    battleStatus: 'hyped',
    battleBuffTurns: 2
  },
  super_power_juice_sample: {
    id: 'super_power_juice_sample',
    name: 'Super Power Juice Sample',
    category: 'gadget',
    price: 45,
    description: 'Fizzy neon bottle studied after Evil Hamburger Part 1. Handle with oven mitts!',
    energyRestore: 30,
    funDelta: 10,
    battleHeal: 40,
    battleStatus: 'sugar_rush',
    battleBuffTurns: 2
  },
  retro_doom_token: {
    id: 'retro_doom_token',
    name: 'Retro Doom Arcade Token',
    category: 'gadget',
    price: 0,
    description: 'Shiny token discovered in the secret raycaster cabinet at the Retro Arcade.'
  },
  fire_extinguisher: {
    id: 'fire_extinguisher',
    name: 'Pocket Foam Extinguisher',
    category: 'gadget',
    price: 35,
    description: 'Compact rescue sprayer issued by Chief Miller after the 911 (tap tap tap) drill.',
    battleHeal: 35,
    battleStatus: 'shielded',
    battleBuffTurns: 2
  },
  barber_cape_pass: {
    id: 'barber_cape_pass',
    name: 'Wahl Barber Cape Pass',
    category: 'key',
    price: 0,
    description: 'Commemorates all five Haircut Chronicles resets without a single itch complaint.'
  },
  braves_ticket: {
    id: 'braves_ticket',
    name: 'Braves Bleacher Stub',
    category: 'key',
    price: 0,
    description: 'Saved from a loud seventh-inning stretch at the Braves Diamond!'
  },
  puttshack_card: {
    id: 'puttshack_card',
    name: 'Puttshack Scorecard',
    category: 'key',
    price: 0,
    description: 'Proof of a wild bank-shot birdie on the glowing neon course.'
  },
  chess_clock: {
    id: 'chess_clock',
    name: 'Gazebo Chess Clock',
    category: 'gadget',
    price: 28,
    description: 'Tick-tock timer that keeps weekend puzzle matches friendly and focused.',
    battleHeal: 20,
    battleStatus: 'shielded',
    battleBuffTurns: 2
  },

  // 9 Additional 3D Print Reward Items
  airless_basketball_item: {
    id: 'airless_basketball_item',
    name: 'Airless Basketball',
    category: 'print_3d',
    price: 65,
    description: 'Printed lattice hoop ball from the Bambu X1C! Smooth bounce and zero flat spots.'
  },
  airless_tennis_2_item: {
    id: 'airless_tennis_2_item',
    name: 'Airless Tennis 2.0',
    category: 'print_3d',
    price: 45,
    description: 'Second-gen honeycomb tennis ball printed on the X1C with snappy flex.'
  },
  shoes_3d_item: {
    id: 'shoes_3d_item',
    name: '3D Printed Shoes',
    category: 'print_3d',
    price: 85,
    description: 'Springy lattice sneakers that keep fence jumps nimble and totally fair.'
  },
  cable_management_clip_item: {
    id: 'cable_management_clip_item',
    name: 'Treehouse Cable Clip Set',
    category: 'print_3d',
    price: 20,
    description: 'Tidy snap-in clips keeping every LED strip and power cord neatly routed.'
  },
  neptune_stand_item: {
    id: 'neptune_stand_item',
    name: 'Neptune & Stand Model',
    category: 'print_3d',
    price: 55,
    description: "Asher's 4th Grade planet display stand — deep royal blue with crisp orbital rings."
  },
  amulet_of_daylight_item: {
    id: 'amulet_of_daylight_item',
    name: 'Amulet of Daylight',
    category: 'print_3d',
    price: 60,
    description: 'Trollhunters tribute medallion with crisp concentric rings straight off the build plate.'
  },
  ams_riser_item: {
    id: 'ams_riser_item',
    name: 'AMS Riser Drawers',
    category: 'print_3d',
    price: 75,
    description: 'The Drawers You Are Looking For! Neat tool storage right beneath the Bambu AMS.'
  },
  robot_head_caleb_haley_item: {
    id: 'robot_head_caleb_haley_item',
    name: 'Robot Head (Caleb & Haley)',
    category: 'print_3d',
    price: 50,
    description: 'Charming gift-print robot head with goofy visor eyes made for Caleb and Haley.'
  },
  bsod_keycap_item: {
    id: 'bsod_keycap_item',
    name: 'Elliot BSOD Keycap',
    category: 'print_3d',
    price: 25,
    description: 'Circular BSOD emblem keycap stamped with Elliot Runs on Tech maker pride.'
  },

  // 4 Fugu Express items (IDs & prices match economy.ts verbatim)
  california_roll: {
    id: 'california_roll',
    name: 'California Roll',
    category: 'food',
    price: FUGU_CALIFORNIA_ROLL_PRICE,
    description: 'Fresh avocado & crab roll with zero cheddar cheese and zero onions. (+25E, +10 Fun)',
    energyRestore: 25,
    funDelta: 10,
    battleHeal: 35
  },
  dumplings: {
    id: 'dumplings',
    name: 'Steamed Dumplings',
    category: 'food',
    price: FUGU_DUMPLINGS_PRICE,
    description: "Asher's signature power plate! +50% stat gains for 4h on Asher (2h on Elliot).",
    energyRestore: 45,
    funDelta: 20,
    buffKey: 'dumplingTimer',
    buffMinutes: 240,
    preferredBy: 'asher',
    battleHeal: 55,
    battleStatus: 'hyped',
    battleBuffTurns: 2
  },
  bento_box: {
    id: 'bento_box',
    name: 'Chef Bento Box',
    category: 'food',
    price: FUGU_BENTO_PRICE,
    description: "Elliot's signature spread! +15% Intel & Crafting until sleep (or +20 Max Energy on Asher).",
    energyRestore: 50,
    funDelta: 20,
    preferredBy: 'elliot',
    battleHeal: 60,
    battleStatus: 'shielded',
    battleBuffTurns: 2
  },
  mystery_roll: {
    id: 'mystery_roll',
    name: 'Mystery Roll',
    category: 'food',
    price: FUGU_MYSTERY_ROLL_PRICE,
    description: '50/50 gamble: pure crispy bliss (+40E, +25 Fun) or surprise cheddar & onions (-30E)!',
    energyRestore: 40,
    funDelta: 25
  },

  // 13 Freeze-Dried Trail Meals (Mountain House & Backpackers Pantry family sheet)
  fd_spaghetti: {
    id: 'fd_spaghetti',
    name: 'Spaghetti with Meat Sauce',
    category: 'freeze_dried',
    price: 22,
    description: 'Beef Marinara crowd-pleaser (4.75/5 family avg). Warm trail comfort.',
    energyRestore: 40,
    funDelta: 16,
    battleHeal: 45
  },
  fd_alfredo: {
    id: 'fd_alfredo',
    name: 'Fettuccine Alfredo with Chicken',
    category: 'freeze_dried',
    price: 26,
    description: 'Top-rated 5.0/5 trail legend! Add salt and pepper for the secret bonus.',
    energyRestore: 45,
    funDelta: 18,
    containsMilk: true,
    synergyItemId: 'item_salt_pepper',
    battleHeal: 55,
    battleStatus: 'hyped',
    battleBuffTurns: 2
  },
  fd_tikka_masala: {
    id: 'fd_tikka_masala',
    name: 'Chicken Tikka Masala',
    category: 'freeze_dried',
    price: 25,
    description: '4.3/5 family avg — Elliot gave it 4.9/5 ("super good!!!"). Big Elliot bonus!',
    energyRestore: 42,
    funDelta: 16,
    preferredBy: 'elliot',
    battleHeal: 50,
    battleStatus: 'hyped',
    battleBuffTurns: 2
  },
  fd_beef_stew: {
    id: 'fd_beef_stew',
    name: 'Hearty Beef Stew',
    category: 'freeze_dried',
    price: 22,
    description: '4.33/5 family favorite after a chilly Fall Creek waterfall climb.',
    energyRestore: 42,
    funDelta: 12,
    battleHeal: 48
  },
  fd_chicken_fried_rice: {
    id: 'fd_chicken_fried_rice',
    name: 'Chicken Fried Rice',
    category: 'freeze_dried',
    price: 21,
    description: '4.25/5 camp pouch staple — light pack weight, fast rehydration.',
    energyRestore: 38,
    funDelta: 14,
    battleHeal: 42
  },
  fd_rice_chicken: {
    id: 'fd_rice_chicken',
    name: 'Rice & Chicken',
    category: 'freeze_dried',
    price: 20,
    description: 'Kids rated this 5/5 (4.0/5 overall). Simple, cozy, zero surprises.',
    energyRestore: 36,
    funDelta: 14,
    battleHeal: 40
  },
  fd_chili_mac: {
    id: 'fd_chili_mac',
    name: 'Chili Mac with Beef',
    category: 'freeze_dried',
    price: 22,
    description: 'Savory campfire classic with elbow noodles and bold chili kick.',
    energyRestore: 40,
    funDelta: 12,
    battleHeal: 44
  },
  fd_korean_beef: {
    id: 'fd_korean_beef',
    name: 'Korean Inspired Beef',
    category: 'freeze_dried',
    price: 24,
    description: 'Sweet-savory garlic beef pouch that powers big summit pushes.',
    energyRestore: 40,
    funDelta: 15,
    battleHeal: 45
  },
  fd_kung_pao: {
    id: 'fd_kung_pao',
    name: 'Kung Pao Chicken',
    category: 'freeze_dried',
    price: 23,
    description: 'Zesty noodle pouch with roasted peanuts and trail-warming zing.',
    energyRestore: 38,
    funDelta: 13,
    battleHeal: 42
  },
  fd_pad_thai: {
    id: 'fd_pad_thai',
    name: 'Pad Thai Trail Pouch',
    category: 'freeze_dried',
    price: 23,
    description: 'Tangy noodle kit with clear dairy label: check "Contains Milk?" before serving!',
    energyRestore: 36,
    funDelta: 12,
    containsMilk: true,
    battleHeal: 38
  },
  fd_biscuits_gravy: {
    id: 'fd_biscuits_gravy',
    name: 'Biscuits & Gravy',
    category: 'freeze_dried',
    price: 20,
    description: 'Sunrise camp breakfast with flaky biscuits and dairy-rich peppered gravy.',
    energyRestore: 42,
    funDelta: 14,
    containsMilk: true,
    battleHeal: 42
  },
  fd_ice_cream_sandwich: {
    id: 'fd_ice_cream_sandwich',
    name: 'Freeze-Dried Ice Cream Sandwich',
    category: 'freeze_dried',
    price: 16,
    description: 'Astronaut crunchy treat! Definitely contains milk and makes the whole tent smile.',
    energyRestore: 22,
    funDelta: 22,
    containsMilk: true,
    battleHeal: 30,
    battleStatus: 'sugar_rush',
    battleBuffTurns: 2
  },
  fd_mango_sticky_rice: {
    id: 'fd_mango_sticky_rice',
    name: 'Mango Sticky Rice',
    category: 'freeze_dried',
    price: 14,
    description: '1.75/5 family flop! Prank pouch that inflicts Salty in battle.',
    energyRestore: 5,
    funDelta: -10,
    isPrank: true,
    prankMessage: "Not worth it, shouldn't be classified as a treat!"
  }
};

// --- 10 PRINT_BLUEPRINTS (6 X1C + 4 A1 mini, materialKey: 'filament') ---

export const PRINT_BLUEPRINTS: Readonly<Record<string, PrintBlueprint>> = {
  airless_basketball: {
    id: 'airless_basketball',
    name: 'Airless Basketball',
    printer: 'X1C',
    filamentCost: 14,
    materialKey: 'filament',
    difficulty: 18,
    craftMinutes: 120,
    energyCost: 18,
    rewardItemId: 'airless_basketball_item',
    rewardQuantity: 1,
    description: 'Full-scale lattice hoop ball printed smoothly on the Bambu X1C.',
    flagOnComplete: 'printed_airless_basketball'
  },
  airless_tennis_2: {
    id: 'airless_tennis_2',
    name: 'Airless Tennis 2.0',
    printer: 'X1C',
    filamentCost: 8,
    materialKey: 'filament',
    difficulty: 14,
    craftMinutes: 90,
    energyCost: 12,
    rewardItemId: 'airless_tennis_2_item',
    rewardQuantity: 1,
    description: 'Upgraded v2.0 honeycomb tennis ball tuned for crisp bounce.',
    flagOnComplete: 'printed_airless_tennis_2'
  },
  shoes_3d: {
    id: 'shoes_3d',
    name: '3D Printed Shoes',
    printer: 'X1C',
    filamentCost: 18,
    materialKey: 'filament',
    difficulty: 20,
    craftMinutes: 150,
    energyCost: 22,
    rewardItemId: 'shoes_3d_item',
    rewardQuantity: 1,
    description: 'Springy lattice sneakers that keep dog-park jumps light and fair.',
    flagOnComplete: 'printed_shoes_3d'
  },
  dog_toy: {
    id: 'dog_toy',
    name: 'Squeaky Dog Toy',
    printer: 'A1 mini',
    filamentCost: 6,
    materialKey: 'filament',
    difficulty: 8,
    craftMinutes: 45,
    energyCost: 8,
    rewardItemId: 'dog_toy',
    rewardQuantity: 1,
    description: 'Bouncy distraction bone for Beignet, Kylo, and Finn!',
    flagOnComplete: 'printed_dog_toy'
  },
  cable_management_clip: {
    id: 'cable_management_clip',
    name: 'Treehouse Cable Management Clip',
    printer: 'A1 mini',
    filamentCost: 5,
    materialKey: 'filament',
    difficulty: 6,
    craftMinutes: 40,
    energyCost: 8,
    rewardItemId: 'cable_management_clip_item',
    rewardQuantity: 2,
    description: 'Clean snap-on clips that route treehouse LEDs and raise print odds (+3).',
    treehouseUpgrade: 'cable_clips',
    flagOnComplete: 'printed_cable_clips'
  },
  neptune_stand: {
    id: 'neptune_stand',
    name: "Neptune and Stand (Asher's 4th Grade)",
    printer: 'X1C',
    filamentCost: 10,
    materialKey: 'filament',
    difficulty: 12,
    craftMinutes: 90,
    energyCost: 14,
    rewardItemId: 'neptune_stand_item',
    rewardQuantity: 1,
    description: "Asher's iconic classroom astronomy display piece in deep ocean blue.",
    flagOnComplete: 'printed_neptune_stand'
  },
  amulet_of_daylight: {
    id: 'amulet_of_daylight',
    name: 'Trollhunters Amulet of Daylight',
    printer: 'X1C',
    filamentCost: 9,
    materialKey: 'filament',
    difficulty: 15,
    craftMinutes: 100,
    energyCost: 15,
    rewardItemId: 'amulet_of_daylight_item',
    rewardQuantity: 1,
    description: 'Multi-ring metallic tribute print! For the glory of daylight in the treehouse.',
    flagOnComplete: 'printed_amulet_of_daylight'
  },
  ams_riser: {
    id: 'ams_riser',
    name: 'AMS Riser - The Drawers You Are Looking For',
    printer: 'X1C',
    filamentCost: 16,
    materialKey: 'filament',
    difficulty: 16,
    craftMinutes: 120,
    energyCost: 18,
    rewardItemId: 'ams_riser_item',
    rewardQuantity: 1,
    description: 'Clever organizer drawers under the X1C AMS unit! Raises print odds (+4).',
    treehouseUpgrade: 'ams_riser',
    flagOnComplete: 'printed_ams_riser'
  },
  robot_head_caleb_haley: {
    id: 'robot_head_caleb_haley',
    name: 'Robot Head for Caleb and Haley',
    printer: 'A1 mini',
    filamentCost: 7,
    materialKey: 'filament',
    difficulty: 10,
    craftMinutes: 60,
    energyCost: 10,
    rewardItemId: 'robot_head_caleb_haley_item',
    rewardQuantity: 1,
    description: 'Goofy smiling robot bust crafted as a surprise gift for Caleb and Haley!',
    flagOnComplete: 'printed_robot_head'
  },
  bsod_keycap: {
    id: 'bsod_keycap',
    name: 'Elliot Runs on Tech BSOD Keycap',
    printer: 'A1 mini',
    filamentCost: 4,
    materialKey: 'filament',
    difficulty: 8,
    craftMinutes: 45,
    energyCost: 8,
    rewardItemId: 'bsod_keycap_item',
    rewardQuantity: 1,
    description: 'Signature blue-screen circular crest keycap unlocking the A1 mini desk setup!',
    treehouseUpgrade: 'a1_mini_desk',
    flagOnComplete: 'printed_bsod_keycap'
  }
};

// --- EXACTLY 15 FOOD_SPOTS (10 BurgerPallooza + 5 bonus, all keys match SPOT_ID_REGEX) ---

export const FOOD_SPOTS: Readonly<Record<string, FoodSpotDef>> = {
  // 10 BurgerPallooza
  wendys_baseline: { id: 'wendys_baseline', name: "Wendy's (Baseline)", category: 'burger' },
  chick_fil_a: { id: 'chick_fil_a', name: 'Chick-fil-A', category: 'burger' },
  limerick_junction: { id: 'limerick_junction', name: 'Limerick Junction', category: 'burger' },
  moxie_burger: { id: 'moxie_burger', name: 'Moxie Burger', category: 'burger' },
  freddys: { id: 'freddys', name: "Freddy's Frozen Custard & Steakburgers", category: 'burger' },
  cookout: { id: 'cookout', name: 'Cookout', category: 'burger' },
  hardees: { id: 'hardees', name: "Hardee's", category: 'burger' },
  marietta_melt_yard: { id: 'marietta_melt_yard', name: 'Marietta Melt Yard', category: 'burger' },
  del_taco: { id: 'del_taco', name: 'Del Taco', category: 'burger' },
  culvers: { id: 'culvers', name: "Culver's", category: 'burger' },

  // 5 Bonus Spots
  fugu_express: { id: 'fugu_express', name: 'Fugu Express', category: 'fugu' },
  chickamauga_7_eleven: { id: 'chickamauga_7_eleven', name: 'Chickamauga 7-Eleven', category: 'slurpee' },
  coolidge_park_slurpee: { id: 'coolidge_park_slurpee', name: 'Coolidge Park Slurpee Stand', category: 'slurpee' },
  ringgold_7_eleven: { id: 'ringgold_7_eleven', name: 'Ringgold 7-Eleven', category: 'slurpee' },
  fall_creek_trail_kitchen: { id: 'fall_creek_trail_kitchen', name: 'Fall Creek Trail Kitchen', category: 'trail' }
};

export const BURGER_SPOT_DETAILS: Readonly<Record<string, BurgerSpotDetail>> = {
  wendys_baseline: {
    spotId: 'wendys_baseline',
    name: "Wendy's (Baseline)",
    familyScore: 3.0,
    friesScore: 3.0,
    signatureItem: 'Classic Baseline Combo',
    note: 'Official straight 3s baseline across the board. No regrets trying!'
  },
  chick_fil_a: {
    spotId: 'chick_fil_a',
    name: 'Chick-fil-A',
    familyScore: 5.0,
    friesScore: 4.25,
    signatureItem: 'Original Chicken Sandwich & Waffle Fries',
    note: 'Burger 5/5 Awesome sauce, Fries 4.25/5! Kyle, Kim, Elliot, and Asher all love it.'
  },
  limerick_junction: {
    spotId: 'limerick_junction',
    name: 'Limerick Junction',
    familyScore: 5.0,
    friesScore: 5.0,
    signatureItem: 'House Pub Burger & Fries',
    note: '5/5 burger and 5/5 fries — Kim & Kyle gold-standard date-night pick!'
  },
  moxie_burger: {
    spotId: 'moxie_burger',
    name: 'Moxie Burger',
    familyScore: 4.25,
    signatureItem: 'Adult Size Burger',
    note: 'skip the zucchini even if kyle says it will be different this time — and Elliot wants an adult size burger.',
    hasZucchiniTrap: true
  },
  freddys: {
    spotId: 'freddys',
    name: "Freddy's Frozen Custard & Steakburgers",
    familyScore: 3.5,
    friesScore: 3.0,
    signatureItem: 'Fun Skinny Fries',
    note: 'Asher loves the fun skinny fries, though they officially taste a 3.'
  },
  cookout: {
    spotId: 'cookout',
    name: 'Cookout',
    familyScore: 4.25,
    signatureItem: 'Doritos walkin taco',
    note: 'Asher loves the Doritos walkin taco over onion rings and burger! (v2 note: Elliot was at David’s.)'
  },
  hardees: {
    spotId: 'hardees',
    name: "Hardee's",
    familyScore: 4.0,
    signatureItem: 'Egg and Cheese Biscuit',
    note: 'Biscuits are great! Bacon was not cooked, but the egg and cheese biscuit was amazing.'
  },
  marietta_melt_yard: {
    spotId: 'marietta_melt_yard',
    name: 'Marietta Melt Yard',
    familyScore: 4.0,
    signatureItem: 'Loaded Melty Patty',
    note: 'Toasty local stop near the square — definitely stays in the rotation.'
  },
  del_taco: {
    spotId: 'del_taco',
    name: 'Del Taco',
    familyScore: 3.25,
    signatureItem: 'Crispy Taco & Crinkle Fries',
    note: 'Quick roadtrip taco curveball whenever crinkle fries call.'
  },
  culvers: {
    spotId: 'culvers',
    name: "Culver's",
    familyScore: 2.5,
    signatureItem: 'ButterBurger',
    note: 'Family verdict: burger too salty and greasy on the last round.'
  }
};
