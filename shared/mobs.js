/* TerraForge 2 — shared mob definitions (enemies, bosses, town NPCs)
   AI types: walker, hopper, flyer, bat, caster, crawler, anchored, wisp,
             burrower (worm segments), boss_* (custom state machines) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TF_MOBS = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  const ENEMIES = {};
  function E(key, name, p) {
    ENEMIES[key] = Object.assign({
      key, name, hp: 20, dmg: 10, defense: 0, kbResist: 0, speed: 3, jump: 12,
      w: 1.4, h: 1.2, ai: 'hopper', coins: 30, drops: [], boss: false,
      spawn: null, projectile: null, fireRate: 0, light: 0, immuneLava: false,
    }, p);
  }

  // spawn: { biomes:[...], layer:'surface'|'underground'|'cavern'|'underworld'|'sky',
  //          time:'day'|'night'|'any', weight }
  // biomes: forest desert snow jungle blight ocean (surface only matters)

  // ---- surface day
  E('green_gloop', 'Green Gloop', {
    hp: 16, dmg: 7, speed: 2.6, coins: 12, ai: 'hopper', w: 1.5, h: 1.1,
    drops: [{ item: 'gel', min: 1, max: 3, chance: 1 }],
    spawn: { biomes: ['forest', 'jungle'], layer: 'surface', time: 'day', weight: 10 },
  });
  E('blue_gloop', 'Blue Gloop', {
    hp: 28, dmg: 10, speed: 3, coins: 20, ai: 'hopper', w: 1.5, h: 1.1,
    drops: [{ item: 'gel', min: 1, max: 4, chance: 1 }],
    spawn: { biomes: ['forest', 'snow', 'desert'], layer: 'surface', time: 'any', weight: 6 },
  });
  E('scavver', 'Scavver', {
    hp: 22, dmg: 12, speed: 5, coins: 25, ai: 'flyer', w: 1.6, h: 1.4,
    drops: [{ item: 'feather', min: 1, max: 3, chance: 0.9 }],
    spawn: { biomes: ['desert', 'forest'], layer: 'surface', time: 'day', weight: 4 },
  });
  E('duneworm', 'Duneworm', {
    hp: 45, dmg: 16, speed: 4.5, coins: 45, ai: 'hopper', jump: 16, w: 1.8, h: 1.4, defense: 4,
    drops: [{ item: 'sandstone', min: 2, max: 5, chance: 0.6 }],
    spawn: { biomes: ['desert'], layer: 'surface', time: 'any', weight: 6 },
  });

  // ---- surface night
  E('husk', 'Husk', {
    hp: 42, dmg: 14, speed: 2.8, coins: 50, ai: 'walker', w: 1.4, h: 2.8, defense: 4,
    drops: [{ item: 'lesser_healing_vial', chance: 0.03 }, { item: 'iron_star', min: 3, max: 8, chance: 0.05 }],
    spawn: { biomes: ['forest', 'desert', 'snow', 'jungle'], layer: 'surface', time: 'night', weight: 10 },
  });
  E('gazer', 'Gazer', {
    hp: 38, dmg: 16, speed: 5.2, coins: 60, ai: 'flyer', w: 1.6, h: 1.6,
    drops: [{ item: 'gazer_lens', chance: 0.4 }],
    spawn: { biomes: ['forest', 'desert', 'snow', 'jungle'], layer: 'surface', time: 'night', weight: 8 },
  });

  // ---- snow
  E('ice_gloop', 'Ice Gloop', {
    hp: 30, dmg: 11, speed: 2.8, coins: 25, ai: 'hopper', w: 1.5, h: 1.1,
    drops: [{ item: 'gel', min: 1, max: 3, chance: 1 }],
    spawn: { biomes: ['snow'], layer: 'surface', time: 'any', weight: 8 },
  });
  E('frostbite_wolf', 'Frostbite Wolf', {
    hp: 55, dmg: 20, speed: 6, coins: 80, ai: 'walker', w: 2.4, h: 1.6, defense: 6,
    drops: [{ item: 'frost_core', chance: 0.25 }],
    spawn: { biomes: ['snow'], layer: 'surface', time: 'night', weight: 7 },
  });

  // ---- jungle
  E('stinger_drone', 'Stinger Drone', {
    hp: 34, dmg: 15, speed: 5.5, coins: 55, ai: 'flyer', w: 1.3, h: 1.3,
    drops: [{ item: 'stinger', min: 1, max: 2, chance: 0.9 }],
    spawn: { biomes: ['jungle'], layer: 'surface', time: 'any', weight: 8 },
  });
  E('snapvine', 'Snapvine', {
    hp: 60, dmg: 22, speed: 0, coins: 70, ai: 'anchored', w: 1.6, h: 1.6, range: 7,
    drops: [{ item: 'vine', min: 1, max: 3, chance: 1 }],
    spawn: { biomes: ['jungle'], layer: 'underground', time: 'any', weight: 8 },
  });
  E('mire_leech', 'Mire Leech', {
    hp: 40, dmg: 17, speed: 3.4, coins: 45, ai: 'crawler', w: 1.8, h: 0.9,
    drops: [{ item: 'vine', min: 1, max: 2, chance: 0.5 }, { item: 'mushroom', min: 1, max: 2, chance: 0.4 }],
    spawn: { biomes: ['jungle'], layer: 'surface', time: 'night', weight: 6 },
  });

  // ---- blight
  E('blightcrawler', 'Blightcrawler', {
    hp: 58, dmg: 21, speed: 4, coins: 90, ai: 'crawler', w: 2, h: 1, defense: 6,
    drops: [{ item: 'gloomite_ore', min: 1, max: 3, chance: 0.3 }],
    spawn: { biomes: ['blight'], layer: 'surface', time: 'any', weight: 9 },
  });
  E('gloom_wisp', 'Gloom Wisp', {
    hp: 44, dmg: 18, speed: 4.6, coins: 80, ai: 'wisp', w: 1.2, h: 1.2, light: 5,
    projectile: 'gloom_bolt', fireRate: 2.4,
    drops: [{ item: 'gloom_heart', chance: 0.15 }],
    spawn: { biomes: ['blight'], layer: 'any', time: 'any', weight: 7 },
  });

  // ---- underground / cavern
  E('cave_bat', 'Cave Bat', {
    hp: 24, dmg: 13, speed: 5.8, coins: 30, ai: 'bat', w: 1.1, h: 0.9,
    drops: [],
    spawn: { biomes: ['any'], layer: 'underground', time: 'any', weight: 9 },
  });
  E('skitterling', 'Skitterling', {
    hp: 30, dmg: 14, speed: 4.4, coins: 40, ai: 'crawler', w: 1.5, h: 0.9,
    drops: [{ item: 'web', min: 1, max: 3, chance: 0.7 }],
    spawn: { biomes: ['any'], layer: 'underground', time: 'any', weight: 7 },
  });
  E('boneguard', 'Boneguard', {
    hp: 70, dmg: 22, speed: 3, coins: 120, ai: 'walker', w: 1.4, h: 2.8, defense: 8,
    drops: [{ item: 'bone', min: 1, max: 3, chance: 0.9 }, { item: 'cursed_skull', chance: 0.02 }],
    spawn: { biomes: ['any'], layer: 'cavern', time: 'any', weight: 8 },
  });
  E('deep_gloop', 'Deep Gloop', {
    hp: 50, dmg: 18, speed: 3.2, coins: 60, ai: 'hopper', w: 1.5, h: 1.1, light: 3,
    drops: [{ item: 'gel', min: 2, max: 5, chance: 1 }, { item: 'torch', min: 1, max: 5, chance: 0.3 }],
    spawn: { biomes: ['any'], layer: 'cavern', time: 'any', weight: 7 },
  });

  // ---- underworld
  E('cinderling', 'Cinderling', {
    hp: 60, dmg: 26, speed: 4.2, coins: 150, ai: 'hopper', w: 1.3, h: 1.2, light: 6, immuneLava: true,
    drops: [{ item: 'ember_ore', min: 1, max: 2, chance: 0.2 }],
    spawn: { biomes: ['any'], layer: 'underworld', time: 'any', weight: 9 },
  });
  E('ashwing', 'Ashwing', {
    hp: 50, dmg: 24, speed: 6.2, coins: 140, ai: 'bat', w: 1.4, h: 1.1, light: 4, immuneLava: true,
    drops: [],
    spawn: { biomes: ['any'], layer: 'underworld', time: 'any', weight: 8 },
  });
  E('pyrefiend', 'Pyrefiend', {
    hp: 110, dmg: 30, speed: 4, coins: 300, ai: 'caster', w: 1.6, h: 2.6, defense: 10, light: 5, immuneLava: true,
    projectile: 'fiend_flame', fireRate: 2.0,
    drops: [{ item: 'ember_ore', min: 2, max: 4, chance: 0.4 }, { item: 'magma_band', chance: 0.03 }],
    spawn: { biomes: ['any'], layer: 'underworld', time: 'any', weight: 5 },
  });

  // ------------------------------------------------------------------ bosses
  const BOSSES = {};
  function B(key, name, p) {
    BOSSES[key] = Object.assign({
      key, name, boss: true, hp: 1000, dmg: 25, defense: 8, kbResist: 1,
      coins: 50000, drops: [], summon: null, music: 'boss', w: 4, h: 4, light: 6,
    }, p);
    ENEMIES[key] = BOSSES[key];
  }

  B('king_gloop', 'King Gloop', {
    hp: 1400, dmg: 22, defense: 6, w: 6, h: 4.4, ai: 'boss_king_gloop',
    summon: 'gel_sigil',
    drops: [
      { item: 'gloop_saber', chance: 0.5 }, { item: 'royal_gel_crown', chance: 1 },
      { item: 'gel', min: 30, max: 60, chance: 1 }, { item: 'gel_sigil', chance: 0.3 },
    ],
    intro: 'King Gloop has awoken!',
  });
  B('the_watcher', 'The Watcher', {
    hp: 2200, dmg: 26, defense: 8, w: 3.4, h: 3.4, ai: 'boss_watcher', nightOnly: true,
    summon: 'watchful_idol', projectile: 'gloom_bolt',
    drops: [
      { item: 'watchers_iris', chance: 0.4 }, { item: 'gloomite_ore', min: 25, max: 45, chance: 1 },
      { item: 'healing_vial', min: 3, max: 6, chance: 1 },
    ],
    intro: 'You feel an eye upon you...',
  });
  B('maw_of_the_deep', 'Maw of the Deep', {
    hp: 3000, dmg: 30, defense: 10, w: 2.2, h: 2.2, ai: 'boss_maw', segments: 14,
    summon: 'wriggling_bait', undergroundOnly: true,
    drops: [
      { item: 'serrated_mandible', chance: 0.5 }, { item: 'gloomite_ore', min: 30, max: 60, chance: 1 },
      { item: 'gloom_heart', min: 2, max: 4, chance: 1 },
    ],
    intro: 'The ground trembles violently...',
  });
  B('bonelord', 'Bonelord', {
    hp: 3800, dmg: 34, defense: 14, w: 3.2, h: 4.2, ai: 'boss_bonelord', nightOnly: true,
    summon: 'cursed_skull', projectile: 'bone_shard',
    drops: [
      { item: 'bone_greatsword', chance: 0.4 }, { item: 'flintlock', chance: 0.4 },
      { item: 'bone', min: 30, max: 50, chance: 1 }, { item: 'lead_ball', min: 60, max: 120, chance: 0.7 },
    ],
    intro: 'The Bonelord rises from the catacombs!',
  });
  B('hive_queen', 'Hive Queen', {
    hp: 4500, dmg: 36, defense: 12, w: 4.4, h: 3.8, ai: 'boss_hive_queen', projectile: 'stinger_shot',
    summon: 'amber_heart', jungleOnly: true,
    drops: [
      { item: 'stinger_barrage', chance: 0.5 }, { item: 'honed_stinger', chance: 0.5 },
      { item: 'drone_whistle', chance: 0.25 }, { item: 'amber_block', min: 10, max: 20, chance: 1 },
      { item: 'stinger', min: 10, max: 20, chance: 1 },
    ],
    intro: 'The hive hums with fury!',
  });
  B('infernus', 'Infernus, Tyrant of the Core', {
    hp: 9000, dmg: 44, defense: 18, w: 5, h: 6, ai: 'boss_infernus', projectile: 'fireball',
    summon: 'ember_effigy', underworldOnly: true, light: 10,
    drops: [
      { item: 'cinder_wings', chance: 0.35 }, { item: 'pyroclasm', chance: 0.35 },
      { item: 'infernal_core', min: 4, max: 7, chance: 1 }, { item: 'ember_bar', min: 10, max: 18, chance: 1 },
      { item: 'greater_healing_vial', min: 5, max: 8, chance: 1 },
    ],
    intro: 'INFERNUS, TYRANT OF THE CORE, HAS AWOKEN!',
  });

  // -------------------------------------------------------------- town NPCs
  // Prices are in copper coins (100 copper = 1 silver, 10000 = 1 gold).
  const NPCS = {
    sage: {
      key: 'sage', name: 'Sage', title: 'the Sage', arrival: 'always',
      dialog: [
        'Chop trees for wood, then craft a workbench to get started.',
        'Torches need gel — gloops are full of it.',
        'Mine deeper to find better ore. Watch your step.',
        'Vitality Geodes hide underground. They make you tougher.',
        'Gloom Altars in the blight can craft strange things.',
        'Beds set your spawn point. Sleep tight.',
      ],
      shop: [],
    },
    trader: {
      key: 'trader', name: 'Marlo', title: 'the Trader', arrival: 'coins',
      dialog: [
        'Finest goods this side of the blight!',
        'Coins, friend. Everything has a price.',
        'I once sold a bucket to a gloop. Long story.',
      ],
      shop: [
        ['torch', 50], ['wooden_arrow', 10], ['lesser_healing_vial', 800],
        ['mushroom', 80], ['acorn', 100], ['empty_bucket', 2000],
        ['blast_keg', 4000], ['platform', 20], ['glass_bottle', 60],
      ],
    },
    medic: {
      key: 'medic', name: 'Vera', title: 'the Medic', arrival: 'geode',
      dialog: [
        'Hold still, this won\'t hurt. Much.',
        'Stop standing on spikes. I mean it.',
        'An apple a day... we don\'t have apples. Take a vial.',
      ],
      shop: [['lesser_healing_vial', 600], ['healing_vial', 2500], ['mana_vial', 1500]],
      heals: true, healPrice: 1500,
    },
    tinker: {
      key: 'tinker', name: 'Brass', title: 'the Tinker', arrival: 'boss',
      dialog: [
        'Beat a boss, did you? Then you\'re ready for my stock.',
        'Everything can be improved. Even you.',
        'Wings? Pah. Get the Tyrant to give up his.',
      ],
      shop: [
        ['grapnel', 15000], ['swiftsoles', 30000], ['feather_crest', 12000],
        ['miners_lamp', 18000], ['iron_star', 30], ['lead_ball', 15],
      ],
    },
  };

  return { ENEMIES, BOSSES, NPCS };
});
