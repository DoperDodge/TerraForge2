/* TerraForge 2 — shared definitions (tiles, walls, items, recipes, buffs)
   Loaded by the Node server via require() and by the browser as a global. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TF_DEFS = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  // ------------------------------------------------------------------ consts
  const PROTOCOL_VERSION = 2;

  const WORLD_SIZES = {
    small:  { w: 1200, h: 400,  label: 'Small'  },
    medium: { w: 2200, h: 650,  label: 'Medium' },
    large:  { w: 3500, h: 1000, label: 'Large'  },
  };

  const DAY_LENGTH = 540;    // seconds of daylight
  const NIGHT_LENGTH = 330;  // seconds of night
  const CYCLE = DAY_LENGTH + NIGHT_LENGTH;

  const PHYS = {
    gravity: 42, jumpV: 18.5, runMax: 9.5, runAccel: 46, friction: 36,
    maxFall: 40, swimFactor: 0.42, lavaFactor: 0.3,
  };

  const PLAYER = {
    w: 1.4, h: 2.8, baseHp: 100, maxHp: 400, baseMana: 20, maxMana: 200,
    reach: 6.5, respawnSec: 8, invulnSec: 0.8,
  };

  const RARITY_COLORS = ['#bfbfbf', '#5e9cff', '#5eff8a', '#ffb84d', '#ff5e5e', '#d05eff', '#ffe45e'];

  // ------------------------------------------------------------------ tiles
  // hardness: base mining ticks (at 50 pick power). pick: minimum pickaxe power.
  // axe: chopped with axes (trees). solid:false => background deco / walkthrough.
  const TILES = {};
  const TILE_LIST = [];
  function T(id, key, name, p) {
    const t = Object.assign({
      id, key, name, solid: true, hardness: 30, pick: 0, axe: false,
      drops: key, light: 0, transparent: false, platform: false,
      station: null, breaksByLiquid: false, touchDamage: 0,
    }, p || {});
    TILES[id] = t; TILES[key] = t; TILE_LIST.push(t);
    return t;
  }
  T(0,  'air', 'Air', { solid: false, transparent: true, drops: null, hardness: 0 });
  T(1,  'dirt', 'Dirt', { hardness: 18 });
  T(2,  'stone', 'Stone', { hardness: 40, pick: 1 });
  T(3,  'grass', 'Grass', { hardness: 18, drops: 'dirt' });
  T(4,  'treetrunk', 'Tree Trunk', { axe: true, solid: false, transparent: true, drops: 'wood', hardness: 50 });
  T(5,  'leaves', 'Leaves', { axe: true, solid: false, transparent: true, drops: null, hardness: 6 });
  T(6,  'sand', 'Sand', { hardness: 16 });
  T(7,  'sandstone', 'Sandstone', { hardness: 45, pick: 1 });
  T(8,  'snow', 'Snow Block', { hardness: 14 });
  T(9,  'ice', 'Ice', { hardness: 30, pick: 1, transparent: true });
  T(10, 'clay', 'Clay', { hardness: 22 });
  T(11, 'mud', 'Mud', { hardness: 20 });
  T(12, 'junglegrass', 'Jungle Grass', { hardness: 20, drops: 'mud' });
  T(13, 'gloomstone', 'Gloomstone', { hardness: 70, pick: 45 });
  T(14, 'gloomgrass', 'Blighted Grass', { hardness: 20, drops: 'dirt' });
  T(15, 'ash', 'Ash Block', { hardness: 24 });
  T(16, 'obsidian', 'Obsidian', { hardness: 110, pick: 65 });
  T(17, 'copper_ore', 'Copper Ore', { hardness: 50, pick: 1 });
  T(18, 'iron_ore', 'Iron Ore', { hardness: 60, pick: 30 });
  T(19, 'silver_ore', 'Silver Ore', { hardness: 70, pick: 40 });
  T(20, 'gold_ore', 'Gold Ore', { hardness: 80, pick: 50 });
  T(21, 'gloomite_ore', 'Gloomite Ore', { hardness: 100, pick: 60, light: 2 });
  T(22, 'ember_ore', 'Ember Ore', { hardness: 120, pick: 80, light: 5, touchDamage: 8 });
  T(23, 'planks', 'Planks', { hardness: 22 });
  T(24, 'stone_brick', 'Stone Brick', { hardness: 45, pick: 1 });
  T(25, 'gray_brick', 'Ancient Brick', { hardness: 140, pick: 60 });
  T(26, 'glass', 'Glass', { hardness: 12, transparent: true, drops: null });
  T(27, 'torch', 'Torch', { solid: false, transparent: true, light: 11, hardness: 2, breaksByLiquid: true });
  T(28, 'workbench', 'Workbench', { solid: false, transparent: true, hardness: 16, station: 'bench' });
  T(29, 'door_closed', 'Door', { transparent: true, hardness: 20, drops: 'door' });
  T(30, 'door_open', 'Door (open)', { solid: false, transparent: true, hardness: 20, drops: 'door' });
  T(31, 'chest', 'Chest', { solid: false, transparent: true, hardness: 24 });
  T(32, 'furnace', 'Furnace', { solid: false, transparent: true, hardness: 24, station: 'furnace', light: 7 });
  T(33, 'anvil', 'Anvil', { solid: false, transparent: true, hardness: 24, station: 'anvil' });
  T(34, 'platform', 'Wood Platform', { solid: false, platform: true, transparent: true, hardness: 8 });
  T(35, 'table', 'Table', { solid: false, transparent: true, hardness: 16 });
  T(36, 'chair', 'Chair', { solid: false, transparent: true, hardness: 12 });
  T(37, 'bed', 'Bed', { solid: false, transparent: true, hardness: 20 });
  T(38, 'cauldron', 'Cauldron', { solid: false, transparent: true, hardness: 24, station: 'cauldron' });
  T(39, 'gloom_altar', 'Gloom Altar', { solid: false, transparent: true, hardness: 200, pick: 60, station: 'altar', light: 4, drops: null });
  T(40, 'pot', 'Pot', { solid: false, transparent: true, hardness: 4, drops: null });
  T(41, 'vitality_geode', 'Vitality Geode', { solid: false, transparent: true, hardness: 30, pick: 1, light: 6, drops: 'vitality_geode' });
  T(42, 'seedling', 'Seedling', { solid: false, transparent: true, hardness: 2, drops: 'acorn', breaksByLiquid: true });
  T(43, 'cactus', 'Cactus', { solid: false, transparent: true, axe: true, hardness: 20, drops: 'cactus', touchDamage: 4 });
  T(44, 'sunpetal', 'Sunpetal', { solid: false, transparent: true, hardness: 2, breaksByLiquid: true });
  T(45, 'moonbell', 'Moonbell', { solid: false, transparent: true, hardness: 2, light: 3, breaksByLiquid: true });
  T(46, 'cavebloom', 'Cavebloom', { solid: false, transparent: true, hardness: 2, light: 4, breaksByLiquid: true });
  T(47, 'mushroom', 'Mushroom', { solid: false, transparent: true, hardness: 2, breaksByLiquid: true });
  T(48, 'web', 'Cobweb', { solid: false, transparent: true, hardness: 4, drops: 'web' });
  T(49, 'bone_pile', 'Bone Pile', { solid: false, transparent: true, hardness: 10, drops: 'bone' });
  T(50, 'spikes', 'Spikes', { hardness: 90, pick: 50, touchDamage: 25, transparent: true });
  T(51, 'cloud', 'Cloud Block', { hardness: 10 });
  T(52, 'hive_block', 'Hive Block', { hardness: 50, pick: 30 });
  T(53, 'amber_block', 'Amber Block', { hardness: 70, pick: 40, light: 3 });
  T(54, 'gravel', 'Gravel', { hardness: 20 });

  // ------------------------------------------------------------------ walls
  const WALLS = {};
  const WALL_LIST = [];
  function W(id, key, name, p) {
    const w = Object.assign({ id, key, name, drops: null, natural: false }, p || {});
    WALLS[id] = w; WALLS[key] = w; WALL_LIST.push(w);
    return w;
  }
  W(0, 'none', 'None');
  W(1, 'dirt_wall', 'Dirt Wall', { natural: true });
  W(2, 'stone_wall', 'Stone Wall', { natural: true });
  W(3, 'wood_wall', 'Wood Wall', { drops: 'wood_wall' });
  W(4, 'stone_brick_wall', 'Stone Brick Wall', { drops: 'stone_brick_wall' });
  W(5, 'gray_brick_wall', 'Ancient Brick Wall', { natural: true });
  W(6, 'glass_wall', 'Glass Wall', { drops: 'glass_wall' });
  W(7, 'gloom_wall', 'Gloom Wall', { natural: true });
  W(8, 'mud_wall', 'Mud Wall', { natural: true });
  W(9, 'snow_wall', 'Snow Wall', { natural: true });
  W(10, 'sand_wall', 'Sand Wall', { natural: true });
  W(11, 'ash_wall', 'Ash Wall', { natural: true });
  W(12, 'hive_wall', 'Hive Wall', { natural: true });

  // ------------------------------------------------------------------ items
  // type: block|wall|pick|axe|hammer|melee|ranged|magic|summon|ammo|thrown|
  //       potion|food|accessory|armor|material|consumable|hook|bucket|coin|tool
  const ITEMS = {};
  function I(key, name, p) {
    const it = Object.assign({
      key, name, type: 'material', maxStack: 999, rarity: 0, desc: '',
      dmg: 0, kb: 4, crit: 4, speed: 20, mana: 0, pick: 0, axe: 0, hammer: 0,
      tile: null, wall: null, defense: 0, slot: null, heal: 0, healMana: 0,
      buff: null, buffTime: 0, projectile: null, ammo: null, ammoType: null,
      art: null, price: 0, consumable: false,
    }, p || {});
    ITEMS[key] = it;
    return it;
  }

  // --- coins
  I('copper_coin', 'Copper Coin', { type: 'coin', art: { shape: 'coin', pal: 'copper' }, price: 1 });
  I('silver_coin', 'Silver Coin', { type: 'coin', art: { shape: 'coin', pal: 'silver' }, price: 100 });
  I('gold_coin', 'Gold Coin', { type: 'coin', rarity: 2, art: { shape: 'coin', pal: 'gold' }, price: 10000 });

  // --- block items (placeable). art derives from the tile texture.
  const BLOCK_ITEMS = [
    ['dirt', 'Dirt Block'], ['stone', 'Stone Block'], ['sand', 'Sand Block'],
    ['sandstone', 'Sandstone'], ['snow', 'Snow Block'], ['ice', 'Ice Block'],
    ['clay', 'Clay Block'], ['mud', 'Mud Block'], ['ash', 'Ash Block'],
    ['obsidian', 'Obsidian'], ['planks', 'Planks'], ['stone_brick', 'Stone Brick'],
    ['gray_brick', 'Ancient Brick'], ['glass', 'Glass'], ['gloomstone', 'Gloomstone'],
    ['cloud', 'Cloud Block'], ['hive_block', 'Hive Block'], ['amber_block', 'Amber Block'],
    ['gravel', 'Gravel'], ['cactus', 'Cactus'], ['spikes', 'Spikes'],
  ];
  for (const [k, n] of BLOCK_ITEMS) I(k, n, { type: 'block', tile: k });
  I('wood', 'Wood', { type: 'block', tile: 'planks', desc: 'Placed as planks.' });

  // --- wall items
  I('wood_wall', 'Wood Wall', { type: 'wall', wall: 'wood_wall' });
  I('stone_brick_wall', 'Stone Brick Wall', { type: 'wall', wall: 'stone_brick_wall' });
  I('glass_wall', 'Glass Wall', { type: 'wall', wall: 'glass_wall' });

  // --- furniture / placeables
  I('torch', 'Torch', { type: 'block', tile: 'torch', desc: 'Lights the dark.' });
  I('workbench', 'Workbench', { type: 'block', tile: 'workbench', maxStack: 99, desc: 'Basic crafting station.' });
  I('furnace', 'Furnace', { type: 'block', tile: 'furnace', maxStack: 99, desc: 'Smelt ores into bars.' });
  I('anvil', 'Anvil', { type: 'block', tile: 'anvil', maxStack: 99, desc: 'Forge weapons and armor.' });
  I('cauldron', 'Cauldron', { type: 'block', tile: 'cauldron', maxStack: 99, desc: 'Brew tonics and vials.' });
  I('chest', 'Chest', { type: 'block', tile: 'chest', maxStack: 99, desc: 'Stores 24 items.' });
  I('door', 'Door', { type: 'block', tile: 'door_closed', maxStack: 99 });
  I('platform', 'Wood Platform', { type: 'block', tile: 'platform' });
  I('table', 'Table', { type: 'block', tile: 'table', maxStack: 99 });
  I('chair', 'Chair', { type: 'block', tile: 'chair', maxStack: 99 });
  I('bed', 'Bed', { type: 'block', tile: 'bed', maxStack: 99, desc: 'Sets your spawn point.' });
  I('acorn', 'Acorn', { type: 'block', tile: 'seedling', desc: 'Plant on grass to grow a tree.' });

  // --- raw materials
  I('gel', 'Gel', { desc: 'Squishy. Burns well.' });
  I('copper_ore', 'Copper Ore', { type: 'block', tile: 'copper_ore' });
  I('iron_ore', 'Iron Ore', { type: 'block', tile: 'iron_ore' });
  I('silver_ore', 'Silver Ore', { type: 'block', tile: 'silver_ore' });
  I('gold_ore', 'Gold Ore', { type: 'block', tile: 'gold_ore' });
  I('gloomite_ore', 'Gloomite Ore', { type: 'block', tile: 'gloomite_ore', rarity: 3 });
  I('ember_ore', 'Ember Ore', { type: 'block', tile: 'ember_ore', rarity: 4 });
  I('copper_bar', 'Copper Bar', { art: { shape: 'bar', pal: 'copper' } });
  I('iron_bar', 'Iron Bar', { art: { shape: 'bar', pal: 'iron' } });
  I('silver_bar', 'Silver Bar', { art: { shape: 'bar', pal: 'silver' }, rarity: 1 });
  I('gold_bar', 'Gold Bar', { art: { shape: 'bar', pal: 'gold' }, rarity: 1 });
  I('gloomite_bar', 'Gloomite Bar', { art: { shape: 'bar', pal: 'gloom' }, rarity: 3 });
  I('ember_bar', 'Ember Bar', { art: { shape: 'bar', pal: 'ember' }, rarity: 4 });
  I('starforged_bar', 'Starforged Bar', { art: { shape: 'bar', pal: 'star' }, rarity: 6 });
  I('amethyst', 'Amethyst', { art: { shape: 'gem', pal: 'amethyst' }, rarity: 1 });
  I('sapphire', 'Sapphire', { art: { shape: 'gem', pal: 'sapphire' }, rarity: 1 });
  I('ruby', 'Ruby', { art: { shape: 'gem', pal: 'ruby' }, rarity: 2 });
  I('diamond', 'Diamond', { art: { shape: 'gem', pal: 'diamond' }, rarity: 2 });
  I('bone', 'Bone', { desc: 'Rattles softly.' });
  I('stinger', 'Stinger', { desc: 'Venomous jungle barb.' });
  I('vine', 'Vine', {});
  I('feather', 'Feather', {});
  I('web', 'Cobweb', {});
  I('frost_core', 'Frost Core', { rarity: 2, desc: 'Cold that never melts.' });
  I('gazer_lens', 'Gazer Lens', { desc: 'It still blinks sometimes.' });
  I('gloom_heart', 'Gloom Heart', { rarity: 3, desc: 'It beats against your pack.' });
  I('infernal_core', 'Infernal Core', { rarity: 5, desc: 'The heart of the underworld.' });
  I('royal_gel_crown', 'Cracked Crown', { rarity: 2, desc: 'Trophy of King Gloop.' });
  I('fallen_star', 'Fallen Star', { rarity: 1, maxStack: 99, desc: 'Falls from the night sky.' });
  I('glass_bottle', 'Glass Bottle', {});
  I('sunpetal', 'Sunpetal', { desc: 'Brewing herb. Grows in sunlight.' });
  I('moonbell', 'Moonbell', { desc: 'Brewing herb. Blooms at night.' });
  I('cavebloom', 'Cavebloom', { desc: 'Brewing herb. Glows in caves.' });
  I('mushroom', 'Mushroom', { heal: 15, type: 'food', consumable: true, desc: 'Restores 15 HP.' });

  // --- tools (per material tier)
  const TIERS = [
    ['copper',     'Copper',     { pick: 35,  axe: 35,  swordDmg: 8,  toolSpd: 24 }],
    ['iron',       'Iron',       { pick: 45,  axe: 50,  swordDmg: 11, toolSpd: 22 }],
    ['silver',     'Silver',     { pick: 55,  axe: 55,  swordDmg: 14, toolSpd: 21 }],
    ['gold',       'Gold',       { pick: 65,  axe: 60,  swordDmg: 17, toolSpd: 19 }],
    ['gloom',      'Gloomite',   { pick: 80,  axe: 70,  swordDmg: 23, toolSpd: 18 }],
    ['ember',      'Ember',      { pick: 100, axe: 80,  swordDmg: 31, toolSpd: 16 }],
    ['star',       'Starforged', { pick: 150, axe: 100, swordDmg: 44, toolSpd: 14 }],
  ];
  const TIER_RARITY = { copper: 0, iron: 0, silver: 1, gold: 1, gloom: 3, ember: 4, star: 6 };
  for (const [pal, label, s] of TIERS) {
    const r = TIER_RARITY[pal];
    I(pal + '_pickaxe', label + ' Pickaxe', { type: 'pick', pick: s.pick, dmg: Math.round(s.swordDmg * 0.6), speed: s.toolSpd, maxStack: 1, rarity: r, art: { shape: 'pickaxe', pal }, desc: s.pick + '% pickaxe power' });
    I(pal + '_axe', label + ' Axe', { type: 'axe', axe: s.axe, dmg: Math.round(s.swordDmg * 0.8), speed: s.toolSpd + 4, maxStack: 1, rarity: r, art: { shape: 'axe', pal }, desc: s.axe + '% axe power' });
    I(pal + '_sword', label + ' Sword', { type: 'melee', dmg: s.swordDmg, speed: Math.max(12, s.toolSpd - 6), kb: 5, maxStack: 1, rarity: r, art: { shape: 'sword', pal } });
  }
  I('wood_sword', 'Wooden Sword', { type: 'melee', dmg: 6, speed: 19, maxStack: 1, art: { shape: 'sword', pal: 'wood' } });
  I('copper_hammer', 'Copper Hammer', { type: 'hammer', hammer: 40, dmg: 5, speed: 26, maxStack: 1, art: { shape: 'hammer', pal: 'copper' }, desc: 'Removes background walls' });
  I('gold_hammer', 'Gold Hammer', { type: 'hammer', hammer: 70, dmg: 9, speed: 22, maxStack: 1, rarity: 1, art: { shape: 'hammer', pal: 'gold' }, desc: 'Removes background walls' });
  I('ember_hammer', 'Ember Hammer', { type: 'hammer', hammer: 100, dmg: 18, speed: 18, maxStack: 1, rarity: 4, art: { shape: 'hammer', pal: 'ember' }, desc: 'Removes background walls' });

  // --- unique melee
  I('gloop_saber', 'Gloop Saber', { type: 'melee', dmg: 13, speed: 14, kb: 6, maxStack: 1, rarity: 2, art: { shape: 'sword', pal: 'gelGreen' }, desc: 'Drips with royal gel.' });
  I('serrated_mandible', 'Serrated Mandible', { type: 'melee', dmg: 24, speed: 11, kb: 4, crit: 10, maxStack: 1, rarity: 3, art: { shape: 'sword', pal: 'bonePal' }, desc: 'Torn from the Maw.' });
  I('bone_greatsword', 'Bone Greatsword', { type: 'melee', dmg: 30, speed: 24, kb: 9, maxStack: 1, rarity: 3, art: { shape: 'greatsword', pal: 'bonePal' } });
  I('honed_stinger', 'Honed Stinger', { type: 'melee', dmg: 26, speed: 12, kb: 3, maxStack: 1, rarity: 3, art: { shape: 'sword', pal: 'amber' }, desc: 'Inflicts poison.', buff: 'poison_hit' });
  I('starfall_blade', 'Starfall Blade', { type: 'melee', dmg: 52, speed: 13, kb: 7, crit: 12, maxStack: 1, rarity: 6, art: { shape: 'greatsword', pal: 'star' }, projectile: 'star_slash', desc: 'Fires a wave of starlight.' });

  // --- ranged
  I('wood_bow', 'Wooden Bow', { type: 'ranged', dmg: 7, speed: 22, ammoType: 'arrow', maxStack: 1, art: { shape: 'bow', pal: 'wood' } });
  I('recurve_bow', 'Recurve Bow', { type: 'ranged', dmg: 12, speed: 20, ammoType: 'arrow', maxStack: 1, art: { shape: 'bow', pal: 'iron' } });
  I('gold_bow', 'Gilded Bow', { type: 'ranged', dmg: 16, speed: 18, ammoType: 'arrow', maxStack: 1, rarity: 1, art: { shape: 'bow', pal: 'gold' } });
  I('gloom_bow', 'Gloom Bow', { type: 'ranged', dmg: 21, speed: 17, ammoType: 'arrow', maxStack: 1, rarity: 3, art: { shape: 'bow', pal: 'gloom' } });
  I('stinger_barrage', 'Stinger Barrage', { type: 'ranged', dmg: 17, speed: 14, ammoType: 'arrow', maxStack: 1, rarity: 3, art: { shape: 'bow', pal: 'amber' }, desc: 'Fires 3 arrows in a spread.' });
  I('pyre_bow', 'Pyre Bow', { type: 'ranged', dmg: 33, speed: 16, ammoType: 'arrow', maxStack: 1, rarity: 4, art: { shape: 'bow', pal: 'ember' }, desc: 'Arrows ignite.' });
  I('flintlock', 'Flintlock', { type: 'ranged', dmg: 19, speed: 15, ammoType: 'bullet', maxStack: 1, rarity: 3, art: { shape: 'gun', pal: 'iron' } });
  I('ember_repeater', 'Ember Repeater', { type: 'ranged', dmg: 26, speed: 9, ammoType: 'bullet', maxStack: 1, rarity: 4, art: { shape: 'gun', pal: 'ember' } });
  I('iron_star', 'Iron Star', { type: 'thrown', dmg: 9, speed: 14, maxStack: 250, consumable: true, projectile: 'iron_star', art: { shape: 'shuriken', pal: 'iron' } });
  I('blast_keg', 'Blast Keg', { type: 'thrown', dmg: 60, speed: 30, maxStack: 50, consumable: true, projectile: 'blast_keg', rarity: 2, art: { shape: 'keg', pal: 'wood' }, desc: 'Destroys terrain. Stand back!' });
  I('wooden_arrow', 'Wooden Arrow', { type: 'ammo', ammo: 'arrow', dmg: 4, projectile: 'arrow', maxStack: 999, art: { shape: 'arrow', pal: 'wood' } });
  I('flaming_arrow', 'Flaming Arrow', { type: 'ammo', ammo: 'arrow', dmg: 7, projectile: 'flaming_arrow', maxStack: 999, art: { shape: 'arrow', pal: 'ember' } });
  I('starlight_arrow', 'Starlight Arrow', { type: 'ammo', ammo: 'arrow', dmg: 13, projectile: 'starlight_arrow', maxStack: 999, rarity: 2, art: { shape: 'arrow', pal: 'star' } });
  I('lead_ball', 'Lead Ball', { type: 'ammo', ammo: 'bullet', dmg: 6, projectile: 'bullet', maxStack: 999, art: { shape: 'ball', pal: 'iron' } });
  I('ember_round', 'Ember Round', { type: 'ammo', ammo: 'bullet', dmg: 11, projectile: 'ember_bullet', maxStack: 999, rarity: 3, art: { shape: 'ball', pal: 'ember' } });

  // --- magic
  I('spark_wand', 'Spark Wand', { type: 'magic', dmg: 9, mana: 5, speed: 18, projectile: 'spark', maxStack: 1, art: { shape: 'wand', pal: 'copper' } });
  I('amethyst_staff', 'Amethyst Staff', { type: 'magic', dmg: 11, mana: 6, speed: 17, projectile: 'amethyst_bolt', maxStack: 1, rarity: 1, art: { shape: 'staff', pal: 'amethyst' } });
  I('sapphire_staff', 'Sapphire Staff', { type: 'magic', dmg: 15, mana: 7, speed: 16, projectile: 'sapphire_bolt', maxStack: 1, rarity: 1, art: { shape: 'staff', pal: 'sapphire' } });
  I('ruby_staff', 'Ruby Staff', { type: 'magic', dmg: 19, mana: 8, speed: 15, projectile: 'ruby_bolt', maxStack: 1, rarity: 2, art: { shape: 'staff', pal: 'ruby' } });
  I('tome_of_shadows', 'Tome of Shadows', { type: 'magic', dmg: 24, mana: 11, speed: 17, projectile: 'shadow_orb', maxStack: 1, rarity: 3, art: { shape: 'tome', pal: 'gloom' }, desc: 'Slow orbs that pierce.' });
  I('pyroclasm', 'Pyroclasm', { type: 'magic', dmg: 38, mana: 14, speed: 19, projectile: 'fireball', maxStack: 1, rarity: 4, art: { shape: 'tome', pal: 'ember' }, desc: 'Explodes on impact.' });
  I('starcaller', 'Starcaller', { type: 'magic', dmg: 46, mana: 16, speed: 18, projectile: 'star_rain', maxStack: 1, rarity: 6, art: { shape: 'staff', pal: 'star' }, desc: 'Calls stars down from the sky.' });

  // --- summon
  I('wisp_charm', 'Wisp Charm', { type: 'summon', dmg: 10, mana: 10, speed: 25, maxStack: 1, rarity: 2, art: { shape: 'charm', pal: 'sapphire' }, desc: 'Summons a wisp to fight for you.' });
  I('drone_whistle', 'Drone Whistle', { type: 'summon', dmg: 18, mana: 10, speed: 25, maxStack: 1, rarity: 3, art: { shape: 'charm', pal: 'amber' }, desc: 'Summons a stinger drone.' });

  // --- hooks
  I('grapnel', 'Grapnel', { type: 'hook', maxStack: 1, rarity: 1, art: { shape: 'hook', pal: 'iron' }, desc: 'Reach: 18 tiles.' });
  I('gloom_grapnel', 'Gloom Grapnel', { type: 'hook', maxStack: 1, rarity: 3, art: { shape: 'hook', pal: 'gloom' }, desc: 'Reach: 28 tiles. Fast.' });

  // --- armor (per tier) head/body/legs
  const ARMOR = [
    ['copper', 'Copper', 1, 2, 1, null],
    ['iron', 'Iron', 2, 3, 2, null],
    ['silver', 'Silver', 3, 4, 3, null],
    ['gold', 'Gold', 4, 5, 4, null],
    ['gloom', 'Gloomite', 5, 7, 5, 'set_gloom'],
    ['ember', 'Ember', 7, 9, 7, 'set_ember'],
    ['star', 'Starforged', 10, 12, 10, 'set_star'],
  ];
  for (const [pal, label, h, b, l, setBonus] of ARMOR) {
    const r = TIER_RARITY[pal];
    I(pal + '_helmet', label + ' Helmet', { type: 'armor', slot: 'head', defense: h, maxStack: 1, rarity: r, art: { shape: 'helmet', pal }, setBonus });
    I(pal + '_breastplate', label + ' Breastplate', { type: 'armor', slot: 'body', defense: b, maxStack: 1, rarity: r, art: { shape: 'breastplate', pal }, setBonus });
    I(pal + '_greaves', label + ' Greaves', { type: 'armor', slot: 'legs', defense: l, maxStack: 1, rarity: r, art: { shape: 'greaves', pal }, setBonus });
  }
  I('vineweave_hood', 'Vineweave Hood', { type: 'armor', slot: 'head', defense: 3, maxStack: 1, rarity: 2, art: { shape: 'helmet', pal: 'jungle' }, setBonus: 'set_vine', desc: '+40 max mana' });
  I('vineweave_tunic', 'Vineweave Tunic', { type: 'armor', slot: 'body', defense: 4, maxStack: 1, rarity: 2, art: { shape: 'breastplate', pal: 'jungle' }, setBonus: 'set_vine' });
  I('vineweave_leggings', 'Vineweave Leggings', { type: 'armor', slot: 'legs', defense: 3, maxStack: 1, rarity: 2, art: { shape: 'greaves', pal: 'jungle' }, setBonus: 'set_vine' });

  // --- accessories
  const ACC = (k, n, r, pal, shape, desc) => I(k, n, { type: 'accessory', slot: 'accessory', maxStack: 1, rarity: r, art: { shape, pal }, desc });
  ACC('swiftsoles', 'Swiftsoles', 1, 'gold', 'boots', '+30% run speed');
  ACC('zephyr_charm', 'Zephyr Charm', 2, 'sapphire', 'charm', 'Grants a double jump');
  ACC('feather_crest', 'Feather Crest', 1, 'silver', 'crest', 'Hold JUMP to fall slowly');
  ACC('bulwark_emblem', 'Bulwark Emblem', 2, 'iron', 'crest', 'Immunity to knockback, +2 defense');
  ACC('miners_lamp', "Miner's Lamp", 1, 'gold', 'lamp', 'Emits light around you');
  ACC('aqua_pearl', 'Aqua Pearl', 2, 'sapphire', 'gem', 'Breathe underwater');
  ACC('magma_band', 'Magma Band', 3, 'ember', 'ring', 'Halves fire and lava damage');
  ACC('band_of_renewal', 'Band of Renewal', 2, 'ruby', 'ring', 'Slowly regenerate health');
  ACC('arcane_loop', 'Arcane Loop', 2, 'amethyst', 'ring', '+20 max mana, -10% mana cost');
  ACC('lucky_quill', 'Lucky Quill', 2, 'gold', 'quill', '+8% critical strike chance');
  ACC('watchers_iris', "Watcher's Iris", 3, 'ruby', 'eye', '+12% damage, see enemies on the map');
  ACC('cinder_wings', 'Cinder Wings', 5, 'ember', 'wings', 'Hold JUMP to fly');

  // --- potions & consumables
  I('lesser_healing_vial', 'Lesser Healing Vial', { type: 'potion', heal: 50, maxStack: 30, consumable: true, art: { shape: 'vial', pal: 'ruby' }, desc: 'Restores 50 HP.' });
  I('healing_vial', 'Healing Vial', { type: 'potion', heal: 100, maxStack: 30, rarity: 1, consumable: true, art: { shape: 'vial', pal: 'ruby' }, desc: 'Restores 100 HP.' });
  I('greater_healing_vial', 'Greater Healing Vial', { type: 'potion', heal: 150, maxStack: 30, rarity: 3, consumable: true, art: { shape: 'vial', pal: 'ruby' }, desc: 'Restores 150 HP.' });
  I('mana_vial', 'Mana Vial', { type: 'potion', healMana: 100, maxStack: 50, consumable: true, art: { shape: 'vial', pal: 'sapphire' }, desc: 'Restores 100 mana.' });
  I('swiftness_tonic', 'Swiftness Tonic', { type: 'potion', buff: 'swiftness', buffTime: 180, maxStack: 30, consumable: true, art: { shape: 'tonic', pal: 'amber' }, desc: '+25% movement speed (3 min)' });
  I('ironhide_tonic', 'Ironhide Tonic', { type: 'potion', buff: 'ironhide', buffTime: 180, maxStack: 30, consumable: true, art: { shape: 'tonic', pal: 'iron' }, desc: '+8 defense (3 min)' });
  I('regeneration_tonic', 'Regeneration Tonic', { type: 'potion', buff: 'regeneration', buffTime: 180, maxStack: 30, consumable: true, art: { shape: 'tonic', pal: 'ruby' }, desc: 'Regenerate health (3 min)' });
  I('owl_eye_tonic', 'Owl Eye Tonic', { type: 'potion', buff: 'owl_eye', buffTime: 240, maxStack: 30, consumable: true, art: { shape: 'tonic', pal: 'gold' }, desc: 'Night vision (4 min)' });
  I('battle_tonic', 'Battle Tonic', { type: 'potion', buff: 'battle', buffTime: 300, maxStack: 30, consumable: true, art: { shape: 'tonic', pal: 'gloom' }, desc: 'Increases enemy spawns (5 min)' });
  I('cooked_meal', 'Cooked Meal', { type: 'food', buff: 'well_fed', buffTime: 480, heal: 30, maxStack: 30, consumable: true, art: { shape: 'meal', pal: 'copper' }, desc: 'Well Fed: minor boost to all stats' });
  I('vitality_geode', 'Vitality Geode', { type: 'consumable', maxStack: 99, rarity: 2, consumable: true, art: { shape: 'geode', pal: 'ruby' }, desc: 'Permanently +20 max HP (up to 400).' });
  I('starbloom', 'Starbloom', { type: 'consumable', maxStack: 99, rarity: 2, consumable: true, art: { shape: 'geode', pal: 'sapphire' }, desc: 'Permanently +20 max mana (up to 200).' });
  I('warp_crystal', 'Warp Crystal', { type: 'tool', maxStack: 1, rarity: 2, speed: 30, art: { shape: 'geode', pal: 'amethyst' }, desc: 'Teleport to your spawn point.' });

  // --- buckets
  I('empty_bucket', 'Bucket', { type: 'bucket', maxStack: 1, art: { shape: 'bucket', pal: 'iron' } });
  I('water_bucket', 'Water Bucket', { type: 'bucket', maxStack: 1, art: { shape: 'bucket', pal: 'sapphire' } });
  I('lava_bucket', 'Lava Bucket', { type: 'bucket', maxStack: 1, rarity: 2, art: { shape: 'bucket', pal: 'ember' } });

  // --- boss summons
  I('gel_sigil', 'Gel Sigil', { type: 'consumable', maxStack: 20, rarity: 2, consumable: true, art: { shape: 'sigil', pal: 'gelBlue' }, desc: 'Summons King Gloop.' });
  I('watchful_idol', 'Watchful Idol', { type: 'consumable', maxStack: 20, rarity: 2, consumable: true, art: { shape: 'sigil', pal: 'ruby' }, desc: 'Summons The Watcher. (Night only)' });
  I('wriggling_bait', 'Wriggling Bait', { type: 'consumable', maxStack: 20, rarity: 3, consumable: true, art: { shape: 'sigil', pal: 'gloom' }, desc: 'Summons the Maw of the Deep. (Underground)' });
  I('cursed_skull', 'Cursed Skull', { type: 'consumable', maxStack: 20, rarity: 3, consumable: true, art: { shape: 'sigil', pal: 'bonePal' }, desc: 'Summons the Bonelord. (Night only)' });
  I('amber_heart', 'Amber Heart', { type: 'consumable', maxStack: 20, rarity: 3, consumable: true, art: { shape: 'sigil', pal: 'amber' }, desc: 'Summons the Hive Queen. (Jungle)' });
  I('ember_effigy', 'Ember Effigy', { type: 'consumable', maxStack: 20, rarity: 5, consumable: true, art: { shape: 'sigil', pal: 'ember' }, desc: 'Summons Infernus. (Underworld)' });

  // ------------------------------------------------------------------ buffs
  const BUFFS = {
    swiftness:    { name: 'Swiftness', good: true, icon: 'tonic:amber' },
    ironhide:     { name: 'Ironhide', good: true, icon: 'tonic:iron' },
    regeneration: { name: 'Regeneration', good: true, icon: 'tonic:ruby' },
    owl_eye:      { name: 'Owl Eye', good: true, icon: 'tonic:gold' },
    battle:       { name: 'Battle', good: true, icon: 'tonic:gloom' },
    well_fed:     { name: 'Well Fed', good: true, icon: 'meal:copper' },
    burning:      { name: 'Burning', good: false, icon: 'tonic:ember' },
    poisoned:     { name: 'Poisoned', good: false, icon: 'tonic:jungle' },
    slowed:       { name: 'Webbed', good: false, icon: 'tonic:silver' },
  };

  // ---------------------------------------------------------------- recipes
  // station: hand | bench | furnace | anvil | cauldron | altar
  const RECIPES = [];
  function R(out, n, station, ins) { RECIPES.push({ out, n, station, in: ins }); }

  R('planks', 1, 'hand', [['wood', 1]]);
  R('torch', 3, 'hand', [['wood', 1], ['gel', 1]]);
  R('workbench', 1, 'hand', [['wood', 10]]);
  R('platform', 2, 'hand', [['wood', 1]]);
  R('wood_wall', 4, 'bench', [['wood', 1]]);
  R('wood_sword', 1, 'bench', [['wood', 7]]);
  R('wood_bow', 1, 'bench', [['wood', 10]]);
  R('wooden_arrow', 25, 'bench', [['wood', 1], ['stone', 1]]);
  R('chest', 1, 'bench', [['wood', 8], ['iron_bar', 2]]);
  R('door', 1, 'bench', [['wood', 6]]);
  R('table', 1, 'bench', [['wood', 8]]);
  R('chair', 1, 'bench', [['wood', 4]]);
  R('bed', 1, 'bench', [['wood', 15], ['feather', 5]]);
  R('furnace', 1, 'bench', [['stone', 20], ['wood', 4], ['torch', 3]]);
  R('iron_star', 30, 'bench', [['iron_bar', 1]]);
  R('cauldron', 1, 'bench', [['iron_bar', 8], ['torch', 2]]);

  R('stone_brick', 2, 'furnace', [['stone', 2]]);
  R('glass', 1, 'furnace', [['sand', 2]]);
  R('glass_bottle', 4, 'furnace', [['glass', 1]]);
  R('glass_wall', 4, 'furnace', [['glass', 1]]);
  R('stone_brick_wall', 4, 'furnace', [['stone_brick', 1]]);
  R('copper_bar', 1, 'furnace', [['copper_ore', 3]]);
  R('iron_bar', 1, 'furnace', [['iron_ore', 3]]);
  R('silver_bar', 1, 'furnace', [['silver_ore', 4]]);
  R('gold_bar', 1, 'furnace', [['gold_ore', 4]]);
  R('gloomite_bar', 1, 'furnace', [['gloomite_ore', 4]]);
  R('ember_bar', 1, 'furnace', [['ember_ore', 4], ['obsidian', 1]]);
  R('starforged_bar', 1, 'furnace', [['infernal_core', 1], ['fallen_star', 3], ['ember_bar', 2]]);

  R('anvil', 1, 'bench', [['iron_bar', 5]]);
  for (const [pal] of TIERS) {
    if (pal === 'star') continue;
    const bar = pal + '_bar';
    R(pal + '_pickaxe', 1, 'anvil', [[bar, 10], ['wood', 3]]);
    R(pal + '_axe', 1, 'anvil', [[bar, 8], ['wood', 3]]);
    R(pal + '_sword', 1, 'anvil', [[bar, 7]]);
    R(pal + '_helmet', 1, 'anvil', [[bar, 12]]);
    R(pal + '_breastplate', 1, 'anvil', [[bar, 18]]);
    R(pal + '_greaves', 1, 'anvil', [[bar, 14]]);
  }
  R('star_pickaxe', 1, 'altar', [['starforged_bar', 12], ['infernal_core', 1]]);
  R('star_axe', 1, 'altar', [['starforged_bar', 10]]);
  R('star_sword', 1, 'altar', [['starforged_bar', 8]]);
  R('star_helmet', 1, 'altar', [['starforged_bar', 14]]);
  R('star_breastplate', 1, 'altar', [['starforged_bar', 20]]);
  R('star_greaves', 1, 'altar', [['starforged_bar', 16]]);
  R('starfall_blade', 1, 'altar', [['starforged_bar', 10], ['fallen_star', 10]]);
  R('starcaller', 1, 'altar', [['starforged_bar', 8], ['fallen_star', 15]]);

  R('copper_hammer', 1, 'anvil', [['copper_bar', 8], ['wood', 3]]);
  R('gold_hammer', 1, 'anvil', [['gold_bar', 8], ['wood', 3]]);
  R('ember_hammer', 1, 'anvil', [['ember_bar', 8], ['obsidian', 4]]);
  R('recurve_bow', 1, 'anvil', [['iron_bar', 8], ['wood', 5]]);
  R('gold_bow', 1, 'anvil', [['gold_bar', 8], ['wood', 5]]);
  R('gloom_bow', 1, 'anvil', [['gloomite_bar', 9], ['wood', 5]]);
  R('pyre_bow', 1, 'anvil', [['ember_bar', 10], ['wood', 5]]);
  R('ember_repeater', 1, 'anvil', [['ember_bar', 12], ['flintlock', 1]]);
  R('lead_ball', 40, 'anvil', [['iron_bar', 1]]);
  R('ember_round', 40, 'anvil', [['ember_bar', 1]]);
  R('flaming_arrow', 10, 'bench', [['wooden_arrow', 10], ['torch', 1]]);
  R('starlight_arrow', 15, 'anvil', [['wooden_arrow', 15], ['fallen_star', 1]]);
  R('spark_wand', 1, 'bench', [['wood', 8], ['copper_bar', 4], ['amethyst', 1]]);
  R('amethyst_staff', 1, 'anvil', [['silver_bar', 6], ['amethyst', 4]]);
  R('sapphire_staff', 1, 'anvil', [['silver_bar', 6], ['sapphire', 4]]);
  R('ruby_staff', 1, 'anvil', [['gold_bar', 6], ['ruby', 4]]);
  R('tome_of_shadows', 1, 'altar', [['gloomite_bar', 8], ['gloom_heart', 1]]);
  R('wisp_charm', 1, 'altar', [['gloomite_bar', 10], ['gel', 20]]);
  R('grapnel', 1, 'anvil', [['iron_bar', 12], ['gel', 5]]);
  R('gloom_grapnel', 1, 'anvil', [['gloomite_bar', 10], ['grapnel', 1]]);
  R('empty_bucket', 1, 'anvil', [['iron_bar', 3]]);

  R('vineweave_hood', 1, 'bench', [['vine', 6], ['stinger', 4]]);
  R('vineweave_tunic', 1, 'bench', [['vine', 10], ['stinger', 6]]);
  R('vineweave_leggings', 1, 'bench', [['vine', 8], ['stinger', 4]]);

  R('swiftsoles', 1, 'anvil', [['gold_bar', 6], ['feather', 8]]);
  R('zephyr_charm', 1, 'anvil', [['sapphire', 3], ['feather', 10], ['fallen_star', 3]]);
  R('feather_crest', 1, 'bench', [['feather', 12], ['silver_bar', 3]]);
  R('bulwark_emblem', 1, 'anvil', [['iron_bar', 10], ['stone', 30]]);
  R('miners_lamp', 1, 'anvil', [['gold_bar', 5], ['torch', 10], ['glass', 5]]);
  R('band_of_renewal', 1, 'anvil', [['gold_bar', 5], ['ruby', 2], ['sunpetal', 3]]);
  R('arcane_loop', 1, 'anvil', [['silver_bar', 5], ['amethyst', 3], ['fallen_star', 2]]);
  R('lucky_quill', 1, 'bench', [['feather', 15], ['gold_bar', 3]]);
  R('magma_band', 1, 'altar', [['ember_bar', 6], ['obsidian', 10], ['ruby', 2]]);

  R('lesser_healing_vial', 2, 'cauldron', [['glass_bottle', 2], ['gel', 4], ['mushroom', 1]]);
  R('healing_vial', 2, 'cauldron', [['glass_bottle', 2], ['sunpetal', 2], ['gel', 6]]);
  R('greater_healing_vial', 2, 'cauldron', [['glass_bottle', 2], ['sunpetal', 3], ['gloom_heart', 1]]);
  R('mana_vial', 2, 'cauldron', [['glass_bottle', 2], ['moonbell', 2], ['fallen_star', 1]]);
  R('swiftness_tonic', 1, 'cauldron', [['glass_bottle', 1], ['sunpetal', 1], ['feather', 1]]);
  R('ironhide_tonic', 1, 'cauldron', [['glass_bottle', 1], ['cavebloom', 1], ['iron_ore', 1]]);
  R('regeneration_tonic', 1, 'cauldron', [['glass_bottle', 1], ['moonbell', 1], ['mushroom', 1]]);
  R('owl_eye_tonic', 1, 'cauldron', [['glass_bottle', 1], ['moonbell', 1], ['cavebloom', 1]]);
  R('battle_tonic', 1, 'cauldron', [['glass_bottle', 1], ['gloom_heart', 1], ['vine', 1]]);
  R('cooked_meal', 1, 'furnace', [['mushroom', 2], ['gel', 1]]);

  R('gel_sigil', 1, 'anvil', [['gel', 30], ['gold_bar', 4]]);
  R('watchful_idol', 1, 'altar', [['gazer_lens', 6]]);
  R('wriggling_bait', 1, 'altar', [['gloomite_ore', 10], ['vine', 5], ['gel', 10]]);
  R('cursed_skull', 1, 'altar', [['bone', 20], ['gold_bar', 5]]);
  R('amber_heart', 1, 'altar', [['amber_block', 5], ['stinger', 10]]);
  R('ember_effigy', 1, 'altar', [['ember_bar', 12], ['ash', 20], ['bone', 10]]);
  R('drone_whistle', 1, 'altar', [['amber_block', 8], ['stinger', 15], ['gold_bar', 5]]);

  // ------------------------------------------------------------------ misc
  const STATIONS = { hand: 'By Hand', bench: 'Workbench', furnace: 'Furnace', anvil: 'Anvil', cauldron: 'Cauldron', altar: 'Gloom Altar' };

  const SET_BONUSES = {
    set_gloom: { name: 'Gloomite set: +10% damage', dmgMul: 1.10 },
    set_ember: { name: 'Ember set: +10% crit, immune to burning', crit: 10, noBurn: true },
    set_star:  { name: 'Starforged set: +18% damage, +20 defense aura', dmgMul: 1.18, defense: 4 },
    set_vine:  { name: 'Vineweave set: +40 max mana, -15% mana cost', manaMax: 40, manaMul: 0.85 },
  };

  return {
    PROTOCOL_VERSION, WORLD_SIZES, DAY_LENGTH, NIGHT_LENGTH, CYCLE,
    PHYS, PLAYER, RARITY_COLORS,
    TILES, TILE_LIST, WALLS, WALL_LIST, ITEMS, RECIPES, BUFFS, STATIONS, SET_BONUSES,
  };
});
