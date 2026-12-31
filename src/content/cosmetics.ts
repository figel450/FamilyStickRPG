import type { CosmeticItem } from '../engine/types';

// Strictly cosmetics-only Shani Coins catalog (48 items spanning ALL 10 categories).
// Exact 7 allowed keys only, integer prices in [15, 400], literal gameplayEffect: null.
// Zero stat, combat, energy, speed, revive, or progression wording inside IDs or previewTokens.

const COSMETIC_ITEMS: readonly CosmeticItem[] = [
  // === hats (8) ===
  {
    id: 'cosmetic_hat_backward_cap_red',
    name: 'Red Backward Cap',
    category: 'hat',
    price: 25,
    description: 'Classic crimson cap flipped backward in crisp signature style.',
    previewToken: 'hat_backward_cap_red',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_hat_propeller_rainbow',
    name: 'Propeller Court Hat',
    category: 'hat',
    price: 45,
    description: 'Spinning rainbow beanie inspired by Sibling Supreme Court exhibits.',
    previewToken: 'hat_propeller_rainbow',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_hat_powdered_wig',
    name: 'Powdered Judge Wig',
    category: 'hat',
    price: 75,
    description: 'Fluffy curled wig strictly for yelling "Because I Said So!" in style.',
    previewToken: 'hat_powdered_wig',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_hat_slurpee_dome',
    name: '7/11 Dome Lid Hat',
    category: 'hat',
    price: 35,
    description: 'Clear bubbly dome topper celebrating the GA Slurpee Roadtrip.',
    previewToken: 'hat_slurpee_dome',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_hat_fire_helmet',
    name: 'Chief Rescue Helmet',
    category: 'hat',
    price: 60,
    description: 'Bright glossy red helmet with yellow front shield for dramatic sirens.',
    previewToken: 'hat_fire_helmet',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_hat_dino_hood',
    name: 'Logic-Saurus Hood',
    category: 'hat',
    price: 90,
    description: 'Green T-Rex plush hood paired with a tiny painted necktie.',
    previewToken: 'hat_dino_hood',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_hat_space_neptune',
    name: 'Neptune Orbit Halo',
    category: 'hat',
    price: 120,
    description: 'Deep blue orbiting ring crown modeled after the 4th grade science model.',
    previewToken: 'hat_space_neptune',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_hat_treehouse_crown',
    name: 'Pinewood Legend Crown',
    category: 'hat',
    price: 300,
    description: 'Carved golden-painted timber crown for backyard builders.',
    previewToken: 'hat_treehouse_crown',
    gameplayEffect: null
  },

  // === outfits (6) ===
  {
    id: 'cosmetic_outfit_bsod_hoodie',
    name: 'BSOD Tech Hoodie',
    category: 'outfit',
    price: 110,
    description: 'Royal blue fleece featuring the circular Elliot Runs on Tech crest.',
    previewToken: 'outfit_bsod_hoodie',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_outfit_pine_flannel',
    name: 'Lumber Aisle Flannel',
    category: 'outfit',
    price: 55,
    description: 'Cozy orange-and-pine plaid shirt ready for Saturday carpentry.',
    previewToken: 'outfit_pine_flannel',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_outfit_barber_cape',
    name: 'Wahl Barber Cape',
    category: 'outfit',
    price: 40,
    description: 'Striped salon cape honoring every chapter of the Haircut Chronicles.',
    previewToken: 'outfit_barber_cape',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_outfit_judge_robe',
    name: 'Supreme Court Robe',
    category: 'outfit',
    price: 135,
    description: 'Sweeping purple-trimmed robe made for dramatic courtroom giggles.',
    previewToken: 'outfit_judge_robe',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_outfit_ranger_vest',
    name: 'Fall Creek Ranger Vest',
    category: 'outfit',
    price: 80,
    description: 'Forest-green trail vest embroidered with waterfall waves.',
    previewToken: 'outfit_ranger_vest',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_outfit_crew_jacket',
    name: 'Varsity Treehouse Jacket',
    category: 'outfit',
    price: 260,
    description: 'Four-color sleeve jacket repping blue, red, purple, and green crew pride.',
    previewToken: 'outfit_crew_jacket',
    gameplayEffect: null
  },

  // === trails (5) ===
  {
    id: 'cosmetic_trail_sawdust',
    name: 'Golden Sawdust Trail',
    category: 'trail',
    price: 30,
    description: 'Tiny fluttering cedar curls drifting playfully behind footsteps.',
    previewToken: 'trail_sawdust',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_trail_slurpee_fizz',
    name: 'Cherry-Blue Fizz Trail',
    category: 'trail',
    price: 65,
    description: 'Sparkling cherry and blue raspberry bubbles with every stride.',
    previewToken: 'trail_slurpee_fizz',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_trail_pixel_cubes',
    name: 'Midnight Pixel Spark',
    category: 'trail',
    price: 95,
    description: 'Crisp blue-and-cyan voxel squares fading softly behind you.',
    previewToken: 'trail_pixel_cubes',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_trail_confetti_crew',
    name: 'Crew Confetti Ribbon',
    category: 'trail',
    price: 150,
    description: 'Celebratory ribbons in Asher blue, Elliot red, Kim purple, and Kyle green.',
    previewToken: 'trail_confetti_crew',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_trail_daylight_rings',
    name: 'Amulet Daylight Glint',
    category: 'trail',
    price: 240,
    description: 'Rotating pale-blue geometric rings glowing as you stroll.',
    previewToken: 'trail_daylight_rings',
    gameplayEffect: null
  },

  // === emotes (4) ===
  {
    id: 'cosmetic_emote_head_tilt',
    name: 'Signature Head-Tilt Wave',
    category: 'emote',
    price: 20,
    description: 'Tilts the head neatly to -3.5 degrees with a giant friendly grin.',
    previewToken: 'emote_head_tilt',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_emote_siren_dance',
    name: 'Weeee-Oooo Siren Shuffle',
    category: 'emote',
    price: 50,
    description: 'Arms whirl like flashing fire-truck beacons in full celebration.',
    previewToken: 'emote_siren_dance',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_emote_robot_boogie',
    name: 'Caleb & Haley Robot Pop',
    category: 'emote',
    price: 85,
    description: 'Crisp boxy robot dance paying tribute to the A1 mini gift bust.',
    previewToken: 'emote_robot_boogie',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_emote_gavel_slam',
    name: 'Objection! Air Gavel',
    category: 'emote',
    price: 115,
    description: 'Dramatic courtroom point followed by an imaginary squeaky gavel tap.',
    previewToken: 'emote_gavel_slam',
    gameplayEffect: null
  },

  // === treehouse_led (5) ===
  {
    id: 'cosmetic_led_crew_rainbow',
    name: 'Thomas Crew Quad Glow',
    category: 'treehouse_led',
    price: 45,
    description: 'Cycles warm blue, red, purple, and green along the shed rafters.',
    previewToken: 'led_crew_rainbow',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_led_midnight_office',
    name: 'Midnight Pine Glow',
    category: 'treehouse_led',
    price: 60,
    description: 'Deep navy wall light paired with warm honey-pine accent bulbs.',
    previewToken: 'led_midnight_office',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_led_sunset_naples',
    name: 'Gulf Sunset Strip',
    category: 'treehouse_led',
    price: 95,
    description: 'Amber, peach, and soft violet wash modeled after Naples ocean skies.',
    previewToken: 'led_sunset_naples',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_led_arcade_neon',
    name: 'Retro CRT Cyan & Magenta',
    category: 'treehouse_led',
    price: 145,
    description: 'Bright arcade strip inspired by the secret raycaster cabinet.',
    previewToken: 'led_arcade_neon',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_led_aurora_falls',
    name: 'Fall Creek Aurora',
    category: 'treehouse_led',
    price: 220,
    description: 'Shimmering emerald and sky-teal ribbon drifting gently overhead.',
    previewToken: 'led_aurora_falls',
    gameplayEffect: null
  },

  // === treehouse_poster (4) ===
  {
    id: 'cosmetic_poster_evil_burger',
    name: 'Evil Hamburger Movie Poster',
    category: 'treehouse_poster',
    price: 40,
    description: 'Framed comic print: "The Evil Hamburger and the Super Power Juice!"',
    previewToken: 'poster_evil_burger',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_poster_burger_chart',
    name: 'BurgerPallooza Wall Chart',
    category: 'treehouse_poster',
    price: 70,
    description: 'Laminated 1-to-5 Awesome sauce scorecard reminding everyone to skip zucchini.',
    previewToken: 'poster_burger_chart',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_poster_travel_map',
    name: 'Flagstaff-to-Atlanta Map',
    category: 'treehouse_poster',
    price: 130,
    description: 'Illustrated pinboard connecting every family roadtrip from AZ to GA.',
    previewToken: 'poster_travel_map',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_poster_logic_saurus',
    name: 'Logic-Saurus Law Poster',
    category: 'treehouse_poster',
    price: 105,
    description: 'Formal courtroom portrait of a pinstripe T-Rex looking terribly serious.',
    previewToken: 'poster_logic_saurus',
    gameplayEffect: null
  },

  // === treehouse_decor (4) ===
  {
    id: 'cosmetic_decor_a1_trophy',
    name: 'A1 Mini Desk Trophy',
    category: 'treehouse_decor',
    price: 85,
    description: 'Tiny decorative display miniature honoring Elliot’s trusty printer.',
    previewToken: 'decor_a1_trophy',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_decor_neptune_lamp',
    name: 'Neptune Shelf Orb',
    category: 'treehouse_decor',
    price: 125,
    description: 'Soft royal-blue glowing globe patterned after the 4th grade stand.',
    previewToken: 'decor_neptune_lamp',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_decor_robot_plush',
    name: 'Mini Robot Shelf Figure',
    category: 'treehouse_decor',
    price: 60,
    description: 'Painted shelf companion echoing the Caleb & Haley robot head gift.',
    previewToken: 'decor_robot_plush',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_decor_gold_couch_throw',
    name: 'Legend Quilt Blanket',
    category: 'treehouse_decor',
    price: 280,
    description: 'Cozy stitched throw blanket draped across the Treehouse Couch.',
    previewToken: 'decor_gold_couch_throw',
    gameplayEffect: null
  },

  // === dog_gear (4) ===
  {
    id: 'cosmetic_dog_bandana_amber',
    name: 'Beignet Amber Bandana',
    category: 'dog_gear',
    price: 15,
    description: 'Golden plaid neckerchief that makes Beignet look extra innocent.',
    previewToken: 'dog_bandana_amber',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_dog_bowtie_crimson',
    name: 'Kylo & Finn Bowties',
    category: 'dog_gear',
    price: 35,
    description: 'Matching bright crimson bowties for the zooming duo.',
    previewToken: 'dog_bowtie_crimson',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_dog_cape_pups',
    name: 'Backyard Hero Capes',
    category: 'dog_gear',
    price: 75,
    description: 'Tiny fluttering satin capes strictly for park-run fashion.',
    previewToken: 'dog_cape_pups',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_dog_flower_collar',
    name: 'Daisy Trail Collars',
    category: 'dog_gear',
    price: 50,
    description: 'Springtime daisy collars styled after North Georgia wildflower meadows.',
    previewToken: 'dog_flower_collar',
    gameplayEffect: null
  },

  // === ui_theme (4) ===
  {
    id: 'cosmetic_theme_midnight_pine',
    name: 'Midnight Blue & Pine UI',
    category: 'ui_theme',
    price: 70,
    description: 'Classic Office wall navy framed by warm pine-desk trim.',
    previewToken: 'theme_midnight_pine',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_theme_slurpee_night',
    name: 'Slurpee Neon Night UI',
    category: 'ui_theme',
    price: 120,
    description: 'Deep slate panels highlighted by cherry pink and electric cyan.',
    previewToken: 'theme_slurpee_night',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_theme_fall_creek',
    name: 'Waterfall Moss UI',
    category: 'ui_theme',
    price: 140,
    description: 'Cool evergreen borders paired with misty sky-blue panel headers.',
    previewToken: 'theme_fall_creek',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_theme_gold_notebook',
    name: 'Treehouse Golden Frame',
    category: 'ui_theme',
    price: 400,
    description: 'Prestige brushed-amber panel trim reserved for true collectors.',
    previewToken: 'theme_gold_notebook',
    gameplayEffect: null
  },

  // === title_badge (4) ===
  {
    id: 'cosmetic_badge_awesome_sauce',
    name: 'Awesome Sauce Critic Tag',
    category: 'title_badge',
    price: 30,
    description: 'Cosmetic nameplate badge glowing gently beside your character name.',
    previewToken: 'badge_awesome_sauce',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_badge_troubleshooter',
    name: 'Tech Workshop Emblem',
    category: 'title_badge',
    price: 65,
    description: 'Crisp blue-and-white circular gear emblem displayed on your profile.',
    previewToken: 'badge_troubleshooter',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_badge_fossil_busted',
    name: 'Tiny Rebel Seal',
    category: 'title_badge',
    price: 100,
    description: 'Playful gavel-and-giggle badge celebrating Sibling Supreme Court flair.',
    previewToken: 'badge_fossil_busted',
    gameplayEffect: null
  },
  {
    id: 'cosmetic_badge_treehouse_legend',
    name: 'Treehouse Legend Crest',
    category: 'title_badge',
    price: 350,
    description: 'Ornate four-color timber emblem displaying your dedication.',
    previewToken: 'badge_treehouse_legend',
    gameplayEffect: null
  }
];

export const COSMETICS: readonly CosmeticItem[] = Object.freeze(
  COSMETIC_ITEMS.map((item) => Object.freeze(item))
);
