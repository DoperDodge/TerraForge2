/* TerraForge 2 — procedural pixel-art generation. Every sprite in the game
   is generated here at boot: tiles, items, the player, mobs and bosses. */
(function () {
  const D = window.TF_DEFS;
  window.TF = window.TF || {};
  const A = TF.assets = {};
  const cache = new Map();

  // ----------------------------------------------------------------- utils
  function cnv(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    return [c, g];
  }
  function srng(seed) {
    let a = 0;
    for (let i = 0; i < seed.length; i++) a = (a * 31 + seed.charCodeAt(i)) | 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.max(0, Math.min(255, Math.round(r * f)));
    g = Math.max(0, Math.min(255, Math.round(g * f)));
    b = Math.max(0, Math.min(255, Math.round(b * f)));
    return `rgb(${r},${g},${b})`;
  }
  A.shade = shade;
  // pixel-grid sprite: rows of chars, pal maps char -> color
  function grid(rows, pal) {
    const h = rows.length, w = Math.max(...rows.map(r => r.length));
    const [c, g] = cnv(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x];
      if (ch === '.' || ch === ' ') continue;
      g.fillStyle = pal[ch] || '#f0f';
      g.fillRect(x, y, 1, 1);
    }
    return c;
  }
  A.grid = grid;

  // -------------------------------------------------------------- palettes
  const PALS = A.PALS = {
    copper: '#c87533', iron: '#a8a8bc', silver: '#dfe7ef', gold: '#ffd24d',
    gloom: '#8a5cff', ember: '#ff6a33', star: '#6bf7ff', wood: '#9a6a3a',
    amethyst: '#b06aff', sapphire: '#4a8aff', ruby: '#ff4a6a', diamond: '#bff7ff',
    amber: '#ffb830', jungle: '#4ab830', bonePal: '#e8e0c8', gelGreen: '#58c848',
    gelBlue: '#4890e8',
  };
  function pal3(name) {
    const a = PALS[name] || '#888';
    return { a, b: shade(a, 0.55), c: shade(a, 1.45) };
  }

  // ------------------------------------------------------------- tile art
  const TILE_COLORS = {
    dirt: ['#8a5a2c', '#6a431f'], stone: ['#7a7a85', '#5a5a64'],
    grass: ['#8a5a2c', '#6a431f'], sand: ['#e8d080', '#c0a860'],
    sandstone: ['#cfa85e', '#a07c3e'], snow: ['#eef4ff', '#c8d4ea'],
    ice: ['#a8d8f8', '#78a8d8'], clay: ['#b06a50', '#8a4a38'],
    mud: ['#5a4430', '#42301f'], junglegrass: ['#5a4430', '#42301f'],
    gloomstone: ['#4a3a6a', '#322648'], gloomgrass: ['#8a5a2c', '#6a431f'],
    ash: ['#4a4248', '#332b31'], obsidian: ['#2a2438', '#19142a'],
    copper_ore: ['#7a7a85', '#c87533'], iron_ore: ['#7a7a85', '#c8c8da'],
    silver_ore: ['#7a7a85', '#eef2f8'], gold_ore: ['#7a7a85', '#ffd24d'],
    gloomite_ore: ['#4a3a6a', '#9a6cff'], ember_ore: ['#4a4248', '#ff6a33'],
    planks: ['#9a6a3a', '#7a5028'], stone_brick: ['#8a8a95', '#62626d'],
    gray_brick: ['#6a6a74', '#46464f'], glass: ['#b8d8e8', '#8fb8d0'],
    treetrunk: ['#7a5530', '#5a3c20'], leaves: ['#3f9b2f', '#2c7220'],
    cloud: ['#f4f8ff', '#cfdcf2'], hive_block: ['#cf9430', '#a06f20'],
    amber_block: ['#ffb830', '#cf8c1c'], gravel: ['#8f857a', '#6a6258'],
    web: ['#e8e8f4', '#c0c0d4'], bone_pile: ['#e8e0c8', '#b8b09a'],
    spikes: ['#9aa0ad', '#6a707d'], cactus: ['#3f9b3f', '#2c7230'],
  };

  A.tileTex = function (id) {
    const key = 'tile:' + id;
    if (cache.has(key)) return cache.get(key);
    const def = D.TILES[id] || (TF.modTileDefs && TF.modTileDefs[id]);
    const [c, g] = cnv(8, 8);
    if (!def) { cache.set(key, c); return c; }
    const k = def.key;
    const colors = TILE_COLORS[k] || (def.modColors ? def.modColors : ['#9a8aff', '#6a5acc']);
    const r = srng('t' + k);
    const base = colors[0], fleck = colors[1];

    const special = SPECIAL_TILES[k];
    if (special) { special(g, r); cache.set(key, c); return c; }

    // generic texture: base + speckle + edge shading
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      let col = base;
      const rr = r();
      if (rr < 0.18) col = fleck;
      else if (rr < 0.3) col = shade(base, 0.85);
      else if (rr > 0.92) col = shade(base, 1.18);
      g.fillStyle = col; g.fillRect(x, y, 1, 1);
    }
    if (k.endsWith('_ore')) { // bigger ore chunks
      for (let i = 0; i < 4; i++) {
        const x = 1 + (r() * 6 | 0), y = 1 + (r() * 6 | 0);
        g.fillStyle = fleck; g.fillRect(x, y, 2, 2);
        g.fillStyle = shade(fleck, 1.35); g.fillRect(x, y, 1, 1);
      }
    }
    if (k === 'grass' || k === 'junglegrass' || k === 'gloomgrass') {
      const gc = k === 'grass' ? '#4fb83a' : k === 'junglegrass' ? '#35d04f' : '#9a5cff';
      for (let x = 0; x < 8; x++) {
        g.fillStyle = gc; g.fillRect(x, 0, 1, 2);
        if (r() < 0.5) g.fillRect(x, 2, 1, 1);
        g.fillStyle = shade(gc, 1.3); g.fillRect(x, 0, 1, 1);
      }
    }
    if (k === 'stone_brick' || k === 'gray_brick' || k === 'planks') {
      g.fillStyle = shade(base, 0.6);
      if (k === 'planks') { g.fillRect(0, 3, 8, 1); g.fillRect(0, 7, 8, 1); }
      else { g.fillRect(0, 3, 8, 1); g.fillRect(0, 7, 8, 1); g.fillRect(3, 0, 1, 3); g.fillRect(6, 4, 1, 3); }
    }
    cache.set(key, c);
    return c;
  };

  const SPECIAL_TILES = {
    torch(g) {
      g.fillStyle = '#9a6a3a'; g.fillRect(3, 3, 2, 5);
      g.fillStyle = '#ffd24d'; g.fillRect(2, 1, 4, 3);
      g.fillStyle = '#ff8c33'; g.fillRect(3, 0, 2, 2);
      g.fillStyle = '#fff2b0'; g.fillRect(3, 2, 2, 1);
    },
    platform(g) {
      g.fillStyle = '#9a6a3a'; g.fillRect(0, 2, 8, 3);
      g.fillStyle = '#7a5028'; g.fillRect(0, 4, 8, 1);
      g.fillStyle = '#c89058'; g.fillRect(0, 2, 8, 1);
    },
    chest(g) {
      g.fillStyle = '#8a5c2c'; g.fillRect(0, 1, 8, 7);
      g.fillStyle = '#b8823c'; g.fillRect(1, 2, 6, 2);
      g.fillStyle = '#5a3a18'; g.fillRect(0, 4, 8, 1);
      g.fillStyle = '#ffd24d'; g.fillRect(3, 3, 2, 3);
    },
    workbench(g) {
      g.fillStyle = '#9a6a3a'; g.fillRect(0, 2, 8, 2);
      g.fillStyle = '#6a4a22'; g.fillRect(1, 4, 1, 4); g.fillRect(6, 4, 1, 4);
      g.fillStyle = '#c89058'; g.fillRect(0, 2, 8, 1);
    },
    furnace(g) {
      g.fillStyle = '#6a6a74'; g.fillRect(0, 0, 8, 8);
      g.fillStyle = '#46464f'; g.fillRect(0, 0, 8, 1); g.fillRect(0, 7, 8, 1);
      g.fillStyle = '#2a2024'; g.fillRect(2, 3, 4, 4);
      g.fillStyle = '#ff8c33'; g.fillRect(3, 4, 2, 3);
      g.fillStyle = '#ffd24d'; g.fillRect(3, 5, 1, 1);
    },
    anvil(g) {
      g.fillStyle = '#9aa0ad'; g.fillRect(1, 2, 6, 2);
      g.fillStyle = '#6a707d'; g.fillRect(3, 4, 2, 2); g.fillRect(2, 6, 4, 2);
      g.fillStyle = '#c8ced9'; g.fillRect(1, 2, 6, 1);
    },
    cauldron(g) {
      g.fillStyle = '#3a3a44'; g.fillRect(1, 3, 6, 4);
      g.fillStyle = '#23232b'; g.fillRect(0, 3, 1, 2); g.fillRect(7, 3, 1, 2);
      g.fillStyle = '#58c848'; g.fillRect(2, 2, 4, 2);
      g.fillStyle = '#8ce87c'; g.fillRect(3, 2, 1, 1);
    },
    gloom_altar(g) {
      g.fillStyle = '#4a3a6a'; g.fillRect(1, 4, 6, 4);
      g.fillStyle = '#322648'; g.fillRect(0, 7, 8, 1);
      g.fillStyle = '#9a6cff'; g.fillRect(3, 1, 2, 4);
      g.fillStyle = '#d0b0ff'; g.fillRect(3, 1, 1, 2);
    },
    door_closed(g) {
      g.fillStyle = '#8a5c2c'; g.fillRect(1, 0, 6, 8);
      g.fillStyle = '#6a4520'; g.fillRect(1, 0, 1, 8); g.fillRect(6, 0, 1, 8);
      g.fillStyle = '#ffd24d'; g.fillRect(5, 4, 1, 1);
    },
    door_open(g) {
      g.fillStyle = '#6a4520'; g.fillRect(0, 0, 2, 8);
      g.fillStyle = '#8a5c2c'; g.fillRect(0, 0, 1, 8);
    },
    bed(g) {
      g.fillStyle = '#9a6a3a'; g.fillRect(0, 5, 8, 2);
      g.fillStyle = '#c84848'; g.fillRect(0, 3, 8, 2);
      g.fillStyle = '#e8e8f0'; g.fillRect(5, 2, 3, 2);
      g.fillStyle = '#6a4a22'; g.fillRect(0, 7, 1, 1); g.fillRect(7, 7, 1, 1);
    },
    table(g) {
      g.fillStyle = '#9a6a3a'; g.fillRect(0, 2, 8, 2);
      g.fillStyle = '#6a4a22'; g.fillRect(1, 4, 1, 4); g.fillRect(6, 4, 1, 4);
    },
    chair(g) {
      g.fillStyle = '#9a6a3a'; g.fillRect(2, 0, 1, 8); g.fillRect(2, 4, 4, 1);
      g.fillStyle = '#6a4a22'; g.fillRect(5, 5, 1, 3); g.fillRect(2, 5, 1, 3);
    },
    pot(g) {
      g.fillStyle = '#b06a50'; g.fillRect(2, 2, 4, 5);
      g.fillStyle = '#8a4a38'; g.fillRect(1, 3, 1, 3); g.fillRect(6, 3, 1, 3); g.fillRect(2, 7, 4, 1);
      g.fillStyle = '#d89a78'; g.fillRect(3, 2, 1, 4);
      g.fillStyle = '#6a3428'; g.fillRect(2, 1, 4, 1);
    },
    vitality_geode(g) {
      g.fillStyle = '#7a7a85'; g.fillRect(1, 2, 6, 6);
      g.fillStyle = '#ff4a6a'; g.fillRect(2, 3, 4, 4);
      g.fillStyle = '#ff96aa'; g.fillRect(3, 4, 2, 2);
      g.fillStyle = '#fff'; g.fillRect(3, 4, 1, 1);
    },
    seedling(g) {
      g.fillStyle = '#4fb83a'; g.fillRect(3, 3, 2, 2); g.fillRect(2, 2, 1, 2); g.fillRect(5, 2, 1, 2);
      g.fillStyle = '#7a5530'; g.fillRect(3, 5, 2, 3);
    },
    sunpetal(g) {
      g.fillStyle = '#3f9b2f'; g.fillRect(3, 4, 1, 4);
      g.fillStyle = '#ffd24d'; g.fillRect(2, 1, 3, 3);
      g.fillStyle = '#ff8c33'; g.fillRect(3, 2, 1, 1);
    },
    moonbell(g) {
      g.fillStyle = '#3f9b2f'; g.fillRect(4, 4, 1, 4);
      g.fillStyle = '#9ab0ff'; g.fillRect(3, 1, 3, 3);
      g.fillStyle = '#e0e8ff'; g.fillRect(4, 2, 1, 1);
    },
    cavebloom(g) {
      g.fillStyle = '#3a5a4a'; g.fillRect(3, 5, 2, 3);
      g.fillStyle = '#5ce8c8'; g.fillRect(2, 2, 4, 3);
      g.fillStyle = '#c8fff2'; g.fillRect(3, 3, 2, 1);
    },
    mushroom(g) {
      g.fillStyle = '#e8e0c8'; g.fillRect(3, 4, 2, 4);
      g.fillStyle = '#c84848'; g.fillRect(1, 2, 6, 3);
      g.fillStyle = '#fff'; g.fillRect(2, 3, 1, 1); g.fillRect(5, 2, 1, 1);
    },
    web(g) {
      g.fillStyle = 'rgba(232,232,244,0.8)';
      g.fillRect(0, 0, 1, 1); g.fillRect(3, 0, 1, 1); g.fillRect(6, 0, 1, 1);
      g.fillRect(1, 2, 1, 1); g.fillRect(4, 2, 1, 1); g.fillRect(7, 2, 1, 1);
      g.fillRect(0, 4, 1, 1); g.fillRect(3, 4, 1, 1); g.fillRect(5, 5, 1, 1);
      g.fillRect(2, 6, 1, 1); g.fillRect(6, 7, 1, 1);
    },
    spikes(g) {
      g.fillStyle = '#9aa0ad';
      g.fillRect(1, 4, 2, 4); g.fillRect(5, 4, 2, 4);
      g.fillRect(1, 2, 1, 2); g.fillRect(6, 2, 1, 2);
      g.fillStyle = '#c8ced9'; g.fillRect(1, 0, 1, 2); g.fillRect(6, 0, 1, 2);
    },
    cactus(g) {
      g.fillStyle = '#3f9b3f'; g.fillRect(2, 0, 4, 8);
      g.fillStyle = '#2c7230'; g.fillRect(2, 0, 1, 8);
      g.fillStyle = '#7ad87a'; g.fillRect(5, 0, 1, 8);
      g.fillStyle = '#e8e8d0'; g.fillRect(1, 2, 1, 1); g.fillRect(6, 5, 1, 1);
    },
    leaves(g, r) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const rr = r();
        if (rr < 0.12) continue; // gaps
        g.fillStyle = rr < 0.4 ? '#2c7220' : rr < 0.85 ? '#3f9b2f' : '#5cc44a';
        g.fillRect(x, y, 1, 1);
      }
    },
    treetrunk(g, r) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        g.fillStyle = (x === 1 || x === 5) && r() < 0.7 ? '#5a3c20' : x === 7 || x === 0 ? '#4a3018' : '#7a5530';
        g.fillRect(x, y, 1, 1);
      }
    },
  };

  A.wallTex = function (id) {
    const key = 'wall:' + id;
    if (cache.has(key)) return cache.get(key);
    const def = D.WALLS[id];
    const [c, g] = cnv(8, 8);
    if (!def || !id) { cache.set(key, c); return c; }
    const map = {
      dirt_wall: '#4a3018', stone_wall: '#3c3c44', wood_wall: '#5a4022',
      stone_brick_wall: '#4a4a54', gray_brick_wall: '#35353d', glass_wall: '#3a4a58',
      gloom_wall: '#2a2040', mud_wall: '#352818', snow_wall: '#7a8aa8',
      sand_wall: '#8a7440', ash_wall: '#2a2428', hive_wall: '#6a4c18',
    };
    const base = map[def.key] || '#333';
    const r = srng('w' + def.key);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = r() < 0.15 ? shade(base, 0.8) : r() > 0.9 ? shade(base, 1.2) : base;
      g.fillRect(x, y, 1, 1);
    }
    if (def.key.includes('brick')) { g.fillStyle = shade(base, 0.7); g.fillRect(0, 3, 8, 1); g.fillRect(4, 0, 1, 3); g.fillRect(1, 4, 1, 4); }
    cache.set(key, c);
    return c;
  };

  // ------------------------------------------------------------ item shapes
  const SHAPES = {
    sword(g, p) {
      for (let i = 0; i < 8; i++) { g.fillStyle = p.a; g.fillRect(10 - i, 3 + i, 2, 1); }
      for (let i = 0; i < 8; i++) { g.fillStyle = p.c; g.fillRect(11 - i, 3 + i, 1, 1); }
      g.fillStyle = '#6a4a22'; g.fillRect(3, 11, 2, 2); g.fillRect(2, 13, 2, 2);
      g.fillStyle = '#9a6a3a'; g.fillRect(2, 10, 1, 2); g.fillRect(5, 13, 1, 2);
    },
    greatsword(g, p) {
      for (let i = 0; i < 10; i++) { g.fillStyle = p.a; g.fillRect(11 - i, 1 + i, 3, 1); }
      for (let i = 0; i < 10; i++) { g.fillStyle = p.c; g.fillRect(13 - i, 1 + i, 1, 1); }
      g.fillStyle = p.b; g.fillRect(2, 11, 4, 1); g.fillRect(4, 9, 1, 4);
      g.fillStyle = '#6a4a22'; g.fillRect(1, 13, 3, 2);
    },
    pickaxe(g, p) {
      g.fillStyle = p.a;
      g.fillRect(3, 2, 9, 2); g.fillRect(2, 3, 2, 3); g.fillRect(11, 3, 2, 3);
      g.fillStyle = p.c; g.fillRect(3, 2, 9, 1);
      g.fillStyle = '#9a6a3a'; for (let i = 0; i < 10; i++) g.fillRect(7, 4 + i, 2, 1);
    },
    axe(g, p) {
      g.fillStyle = p.a; g.fillRect(8, 1, 4, 5); g.fillRect(6, 2, 2, 3);
      g.fillStyle = p.c; g.fillRect(8, 1, 4, 1);
      g.fillStyle = p.b; g.fillRect(11, 5, 1, 1);
      g.fillStyle = '#9a6a3a'; for (let i = 0; i < 10; i++) g.fillRect(8 - Math.floor(i * 0.35), 4 + i, 2, 1);
    },
    hammer(g, p) {
      g.fillStyle = p.a; g.fillRect(6, 1, 6, 5);
      g.fillStyle = p.c; g.fillRect(6, 1, 6, 1);
      g.fillStyle = p.b; g.fillRect(6, 5, 6, 1);
      g.fillStyle = '#9a6a3a'; for (let i = 0; i < 9; i++) g.fillRect(8 - Math.floor(i * 0.3), 6 + i, 2, 1);
    },
    bow(g, p) {
      g.fillStyle = p.a;
      g.fillRect(9, 1, 2, 2); g.fillRect(11, 3, 2, 3); g.fillRect(12, 6, 1, 4);
      g.fillRect(11, 10, 2, 3); g.fillRect(9, 13, 2, 2);
      g.fillStyle = '#e8e8f0'; for (let i = 0; i < 12; i++) g.fillRect(8, 2 + i, 1, 1);
    },
    gun(g, p) {
      g.fillStyle = p.a; g.fillRect(2, 5, 11, 2);
      g.fillStyle = p.c; g.fillRect(2, 5, 11, 1);
      g.fillStyle = '#6a4a22'; g.fillRect(3, 7, 3, 2); g.fillRect(4, 9, 2, 3);
      g.fillStyle = p.b; g.fillRect(12, 4, 1, 1);
    },
    wand(g, p) {
      g.fillStyle = '#9a6a3a'; for (let i = 0; i < 10; i++) g.fillRect(3 + i, 12 - i, 2, 1);
      g.fillStyle = p.a; g.fillRect(11, 1, 3, 3);
      g.fillStyle = p.c; g.fillRect(12, 2, 1, 1);
    },
    staff(g, p) {
      g.fillStyle = '#7a5530'; for (let i = 0; i < 12; i++) g.fillRect(2 + i, 13 - i, 2, 1);
      g.fillStyle = p.a; g.fillRect(11, 0, 4, 4);
      g.fillStyle = p.c; g.fillRect(12, 1, 2, 2);
      g.fillStyle = p.b; g.fillRect(10, 3, 2, 2);
    },
    tome(g, p) {
      g.fillStyle = p.b; g.fillRect(3, 2, 10, 12);
      g.fillStyle = p.a; g.fillRect(4, 3, 8, 10);
      g.fillStyle = p.c; g.fillRect(6, 5, 4, 4);
      g.fillStyle = '#e8e8f0'; g.fillRect(3, 2, 1, 12);
    },
    charm(g, p) {
      g.fillStyle = '#9a8a5a'; g.fillRect(7, 1, 2, 1); g.fillRect(5, 2, 2, 1); g.fillRect(9, 2, 2, 1); g.fillRect(4, 3, 1, 2); g.fillRect(11, 3, 1, 2);
      g.fillStyle = p.a; g.fillRect(5, 6, 6, 6);
      g.fillStyle = p.c; g.fillRect(6, 7, 2, 2);
      g.fillStyle = p.b; g.fillRect(9, 10, 1, 1);
    },
    hook(g, p) {
      g.fillStyle = p.a; g.fillRect(6, 2, 6, 2); g.fillRect(5, 4, 2, 3); g.fillRect(11, 4, 2, 3);
      g.fillStyle = p.c; g.fillRect(6, 2, 6, 1);
      g.fillStyle = '#888'; g.fillRect(8, 7, 2, 2); g.fillRect(7, 10, 2, 2); g.fillRect(8, 13, 2, 2);
    },
    helmet(g, p) {
      g.fillStyle = p.a; g.fillRect(3, 4, 10, 6); g.fillRect(4, 2, 8, 2);
      g.fillStyle = p.c; g.fillRect(4, 2, 8, 1);
      g.fillStyle = p.b; g.fillRect(3, 10, 10, 2);
      g.fillStyle = '#1a1a2a'; g.fillRect(5, 7, 6, 2);
    },
    breastplate(g, p) {
      g.fillStyle = p.a; g.fillRect(4, 3, 8, 9);
      g.fillStyle = p.b; g.fillRect(2, 3, 2, 5); g.fillRect(12, 3, 2, 5); g.fillRect(4, 12, 8, 2);
      g.fillStyle = p.c; g.fillRect(4, 3, 8, 1); g.fillRect(7, 5, 2, 5);
    },
    greaves(g, p) {
      g.fillStyle = p.a; g.fillRect(4, 2, 8, 4);
      g.fillStyle = p.b; g.fillRect(4, 6, 3, 8); g.fillRect(9, 6, 3, 8);
      g.fillStyle = p.c; g.fillRect(4, 2, 8, 1);
    },
    boots(g, p) {
      g.fillStyle = p.a; g.fillRect(4, 3, 3, 8); g.fillRect(9, 3, 3, 8);
      g.fillStyle = p.b; g.fillRect(4, 11, 5, 2); g.fillRect(9, 11, 5, 2);
      g.fillStyle = p.c; g.fillRect(4, 3, 3, 1); g.fillRect(9, 3, 3, 1);
    },
    crest(g, p) {
      g.fillStyle = p.a; g.fillRect(4, 3, 8, 8);
      g.fillStyle = p.b; g.fillRect(5, 11, 6, 2); g.fillRect(7, 13, 2, 1);
      g.fillStyle = p.c; g.fillRect(6, 5, 4, 3);
    },
    lamp(g, p) {
      g.fillStyle = '#5a5a64'; g.fillRect(6, 1, 4, 2); g.fillRect(7, 12, 2, 2);
      g.fillStyle = p.a; g.fillRect(5, 3, 6, 9);
      g.fillStyle = '#fff2b0'; g.fillRect(6, 5, 4, 5);
      g.fillStyle = '#ffd24d'; g.fillRect(7, 6, 2, 3);
    },
    ring(g, p) {
      g.fillStyle = p.a;
      g.fillRect(5, 4, 6, 1); g.fillRect(5, 11, 6, 1); g.fillRect(4, 5, 1, 6); g.fillRect(11, 5, 1, 6);
      g.fillStyle = p.c; g.fillRect(6, 2, 4, 3);
    },
    eye(g, p) {
      g.fillStyle = '#e8e8f0'; g.fillRect(3, 5, 10, 6); g.fillRect(5, 4, 6, 8);
      g.fillStyle = p.a; g.fillRect(6, 6, 4, 4);
      g.fillStyle = '#1a1a2a'; g.fillRect(7, 7, 2, 2);
    },
    quill(g, p) {
      g.fillStyle = p.a; for (let i = 0; i < 9; i++) g.fillRect(3 + i, 11 - i, 3, 1);
      g.fillStyle = p.c; for (let i = 0; i < 9; i++) g.fillRect(4 + i, 11 - i, 1, 1);
      g.fillStyle = '#6a4a22'; g.fillRect(2, 12, 2, 2);
    },
    wings(g, p) {
      g.fillStyle = p.a;
      g.fillRect(1, 4, 5, 7); g.fillRect(10, 4, 5, 7); g.fillRect(2, 2, 4, 2); g.fillRect(10, 2, 4, 2);
      g.fillStyle = p.c; g.fillRect(2, 3, 3, 3); g.fillRect(11, 3, 3, 3);
      g.fillStyle = p.b; g.fillRect(1, 9, 4, 2); g.fillRect(11, 9, 4, 2);
      g.fillStyle = '#3a3a44'; g.fillRect(7, 4, 2, 6);
    },
    vial(g, p) {
      g.fillStyle = '#b8d8e8'; g.fillRect(6, 1, 4, 2); g.fillRect(5, 3, 6, 1);
      g.fillStyle = p.a; g.fillRect(5, 4, 6, 9);
      g.fillStyle = p.c; g.fillRect(6, 5, 1, 6);
      g.fillStyle = '#6a4a22'; g.fillRect(6, 0, 4, 1);
    },
    tonic(g, p) {
      g.fillStyle = '#b8d8e8'; g.fillRect(7, 1, 2, 3);
      g.fillStyle = p.a; g.fillRect(4, 5, 8, 8); g.fillRect(6, 4, 4, 1);
      g.fillStyle = p.c; g.fillRect(5, 6, 2, 4);
      g.fillStyle = '#6a4a22'; g.fillRect(7, 0, 2, 1);
    },
    meal(g, p) {
      g.fillStyle = '#e8e0c8'; g.fillRect(2, 9, 12, 3);
      g.fillStyle = '#b87533'; g.fillRect(4, 6, 8, 3);
      g.fillStyle = '#d89a58'; g.fillRect(4, 6, 8, 1);
      g.fillStyle = '#4ab830'; g.fillRect(5, 5, 2, 1); g.fillRect(9, 5, 2, 1);
    },
    geode(g, p) {
      g.fillStyle = p.b; g.fillRect(4, 3, 8, 10); g.fillRect(3, 5, 10, 6);
      g.fillStyle = p.a; g.fillRect(5, 5, 6, 6);
      g.fillStyle = p.c; g.fillRect(6, 6, 2, 2);
    },
    sigil(g, p) {
      g.fillStyle = p.b; g.fillRect(4, 2, 8, 12);
      g.fillStyle = p.a; g.fillRect(5, 3, 6, 10);
      g.fillStyle = p.c; g.fillRect(7, 5, 2, 2); g.fillRect(6, 8, 4, 1); g.fillRect(7, 9, 2, 2);
    },
    bar(g, p) {
      g.fillStyle = p.a; g.fillRect(3, 8, 10, 4);
      g.fillStyle = p.c; g.fillRect(4, 6, 10, 2); g.fillRect(3, 8, 10, 1);
      g.fillStyle = p.b; g.fillRect(3, 11, 10, 1);
    },
    gem(g, p) {
      g.fillStyle = p.a; g.fillRect(5, 4, 6, 6); g.fillRect(6, 10, 4, 2); g.fillRect(7, 12, 2, 1); g.fillRect(6, 3, 4, 1);
      g.fillStyle = p.c; g.fillRect(6, 5, 2, 3);
    },
    coin(g, p) {
      g.fillStyle = p.b; g.fillRect(4, 5, 8, 8);
      g.fillStyle = p.a; g.fillRect(4, 4, 8, 8);
      g.fillStyle = p.c; g.fillRect(6, 6, 3, 2);
    },
    arrow(g, p) {
      g.fillStyle = '#9a6a3a'; for (let i = 0; i < 8; i++) g.fillRect(4 + i, 11 - i, 1, 1);
      g.fillStyle = p.a; g.fillRect(11, 2, 3, 3); g.fillRect(12, 2, 2, 2);
      g.fillStyle = '#e8e8f0'; g.fillRect(3, 12, 2, 2); g.fillRect(2, 11, 2, 2);
    },
    ball(g, p) {
      g.fillStyle = p.a; g.fillRect(6, 6, 4, 4);
      g.fillStyle = p.c; g.fillRect(6, 6, 2, 2);
    },
    shuriken(g, p) {
      g.fillStyle = p.a;
      g.fillRect(7, 2, 2, 12); g.fillRect(2, 7, 12, 2);
      g.fillStyle = p.c; g.fillRect(7, 7, 2, 2);
    },
    keg(g, p) {
      g.fillStyle = '#6a4a22'; g.fillRect(4, 4, 8, 9);
      g.fillStyle = '#9a6a3a'; g.fillRect(5, 4, 6, 9);
      g.fillStyle = '#3a3a44'; g.fillRect(4, 6, 8, 1); g.fillRect(4, 10, 8, 1);
      g.fillStyle = '#e8e0c8'; g.fillRect(7, 2, 2, 2);
      g.fillStyle = '#ff8c33'; g.fillRect(7, 1, 2, 1);
    },
    bucket(g, p) {
      g.fillStyle = '#9aa0ad'; g.fillRect(4, 5, 8, 8); g.fillRect(3, 4, 1, 3); g.fillRect(12, 4, 1, 3);
      g.fillStyle = '#c8ced9'; g.fillRect(5, 5, 1, 7);
      g.fillStyle = p.a; g.fillRect(5, 6, 6, 2);
    },
  };

  A.itemIcon = function (key) {
    const ck = 'item:' + key;
    if (cache.has(ck)) return cache.get(ck);
    const reg = TF.itemsReg || D.ITEMS;
    const it = reg[key];
    const [c, g] = cnv(16, 16);
    if (!it) { g.fillStyle = '#f0f'; g.fillRect(4, 4, 8, 8); cache.set(ck, c); return c; }
    if (it.modSprite) {
      const s = grid(it.modSprite, it.modPalette || {});
      const sc = Math.min(16 / s.width, 16 / s.height);
      g.drawImage(s, (16 - s.width * sc) / 2, (16 - s.height * sc) / 2, s.width * sc, s.height * sc);
    } else if (it.art && SHAPES[it.art.shape]) {
      SHAPES[it.art.shape](g, pal3(it.art.pal));
    } else if (it.tile != null && D.TILES[it.tile]) {
      g.drawImage(A.tileTex(D.TILES[it.tile].id), 1, 1, 14, 14);
    } else if (it.modTileId != null) {
      g.drawImage(A.tileTex(it.modTileId), 1, 1, 14, 14);
    } else if (it.wall != null && D.WALLS[it.wall]) {
      g.drawImage(A.wallTex(D.WALLS[it.wall].id), 1, 1, 14, 14);
      g.strokeStyle = '#000'; g.strokeRect(1.5, 1.5, 13, 13);
    } else {
      // generic material blob
      const r = srng('i' + key);
      const hue = Math.floor(r() * 360);
      g.fillStyle = `hsl(${hue},50%,55%)`; g.fillRect(5, 5, 6, 6);
      g.fillStyle = `hsl(${hue},50%,75%)`; g.fillRect(5, 5, 3, 3);
    }
    cache.set(ck, c);
    return c;
  };

  // hand-drawn icons for specific materials
  const MAT_ICONS = {
    gel: ['......', '.bbbb.', 'baacab', 'baaaab', 'bbbbbb'],
    wood: ['..bbb.', '.baab.', 'baab..', 'aab...', 'ab....'],
    bone: ['cc..cc', '.caac.', '..aa..', '.caac.', 'cc..cc'],
    stinger: ['..a...', '..aa..', '..ba..', '..bb..', '...b..'],
    vine: ['.a....', '.aa...', '..aa..', '.aa...', 'aa....'],
    feather: ['....cc', '...cac', '..caa.', '.caa..', 'ca....', 'b.....'],
    web: ['c.c.c.', '.c.c..', 'c.c.c.', '.c.c..'],
    frost_core: ['..cc..', '.caac.', 'caaaac', '.caac.', '..cc..'],
    gazer_lens: ['.ccc..', 'caaac.', 'cabac.', 'caaac.', '.ccc..'],
    gloom_heart: ['.a.a..', 'aaaaa.', 'aaaaa.', '.aaa..', '..a...'],
    infernal_core: ['..aa..', '.acca.', 'acccca', '.acca.', '..aa..'],
    fallen_star: ['..a...', '.aaa..', 'aacaa.', '.aaa..', 'a...a.'],
    glass_bottle: ['.cc...', '.cc...', 'caac..', 'caac..', '.cc...'],
    sunpetal: ['.aa...', 'acca..', '.aa...', '.b....', '.b....'],
    moonbell: ['.cc...', 'caac..', '.cc...', '.b....', '.b....'],
    cavebloom: ['.cc...', 'caac..', 'caac..', '.b....', '.b....'],
    royal_gel_crown: ['a.a.a.', 'aaaaa.', 'aaaaa.'],
    acorn: ['.bb...', 'baab..', 'caac..', '.cc...'],
    amber_block: null, copper_ore: null,
  };
  const MAT_PALS = {
    gel: { a: '#58c848', b: '#3a9a30', c: '#a8f098' },
    wood: { a: '#9a6a3a', b: '#6a4a22', c: '#c89058' },
    bone: { a: '#e8e0c8', c: '#fff8e8' },
    stinger: { a: '#ffb830', b: '#7a4a10' },
    vine: { a: '#4ab830' },
    feather: { a: '#dfe7ef', c: '#fff', b: '#9aa6b2' },
    web: { c: '#e8e8f4' },
    frost_core: { a: '#a8d8f8', c: '#e8f8ff' },
    gazer_lens: { a: '#ff4a6a', b: '#8a1a2a', c: '#e8e8f0' },
    gloom_heart: { a: '#9a3a5a' },
    infernal_core: { a: '#ff6a33', c: '#ffd24d' },
    fallen_star: { a: '#ffe45e', c: '#fff' },
    glass_bottle: { a: '#b8d8e8', c: '#e8f4fa' },
    sunpetal: { a: '#ffd24d', b: '#3f9b2f', c: '#ff8c33' },
    moonbell: { a: '#9ab0ff', b: '#3f9b2f', c: '#dfe7ff' },
    cavebloom: { a: '#5ce8c8', b: '#3a5a4a', c: '#c8fff2' },
    royal_gel_crown: { a: '#ffd24d' },
    acorn: { a: '#9a6a3a', b: '#4ab830', c: '#6a4a22' },
  };
  for (const k of Object.keys(MAT_ICONS)) {
    if (!MAT_ICONS[k]) continue;
    const rows = MAT_ICONS[k], pals = MAT_PALS[k];
    cache.set('item:' + k, (() => {
      const s = grid(rows, pals);
      const [c, g] = cnv(16, 16);
      const sc = 2;
      g.drawImage(s, Math.floor((16 - s.width * sc) / 2), Math.floor((16 - s.height * sc) / 2), s.width * sc, s.height * sc);
      return c;
    })());
  }

  // ------------------------------------------------------------ the player
  A.SKINS = ['#f0c8a0', '#d8a878', '#a87850', '#7a5535'];
  A.HAIRC = ['#3a2a1a', '#7a5530', '#c8a050', '#c84818', '#202028', '#e8e0c8', '#b06aff', '#4a8aff'];
  A.CLOTHES = ['#3a6ab0', '#b03a3a', '#3ab06a', '#8a5cff', '#d8902a', '#508a9a', '#666677', '#2a2a35'];
  A.EYES = ['#3a5ac8', '#3a8a3a', '#7a5530', '#888899'];

  // hair styles: rows drawn over the head (head occupies x2..9, y0..7 in a 12x26 frame)
  const HAIR_STYLES = [
    ['..hhhhhh..', '.hhhhhhhh.', '.hh.......'],
    ['..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', '.hh....hh.'],
    ['..hhhhhh..', '.hhhhhhhh.', 'hhh.....h.', 'hh........', 'hh........'],
    ['..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', '.hhhhhhhh.', '.hh.hh.hh.'],
    ['..hhhhhh..', '.hhh..hhh.', '.h......h.'],
    ['.hhhhhhhh.', 'hhhhhhhhhh', 'hhh....hhh', 'hh......hh', 'hh......hh', '.h......h.'],
  ];

  // builds a 12x26 sprite set for a given appearance + armor
  A.playerSprite = function (ap, armor) {
    const key = 'pl:' + JSON.stringify([ap, armor]);
    if (cache.has(key)) return cache.get(key);
    ap = ap || {};
    const skin = A.SKINS[(ap.skin || 0) % A.SKINS.length];
    const hairC = A.HAIRC[(ap.hairColor || 0) % A.HAIRC.length];
    const shirt = armor && armor.body ? pal3(armor.body).a : A.CLOTHES[(ap.shirt || 0) % A.CLOTHES.length];
    const shirtD = shade(shirt, 0.65);
    const pants = armor && armor.legs ? pal3(armor.legs).b : shade(A.CLOTHES[(ap.pants || 1) % A.CLOTHES.length], 0.8);
    const eyes = A.EYES[(ap.eyes || 0) % A.EYES.length];
    const W = 12, H = 26;

    function frame(legPose, armSwing) {
      const [c, g] = cnv(W, H);
      // back arm
      g.fillStyle = shirtD;
      g.fillRect(2, 10, 2, 6);
      // legs
      g.fillStyle = pants;
      const L = legPose;
      if (L === 0) { g.fillRect(3, 18, 3, 7); g.fillRect(6, 18, 3, 7); }
      else if (L === 1) { g.fillRect(2, 18, 3, 7); g.fillRect(7, 18, 3, 6); }
      else if (L === 2) { g.fillRect(4, 18, 2, 7); g.fillRect(6, 18, 2, 7); }
      else if (L === 3) { g.fillRect(7, 18, 3, 7); g.fillRect(2, 18, 3, 6); }
      else if (L === 4) { g.fillRect(3, 18, 3, 6); g.fillRect(6, 19, 3, 6); } // jump
      // shoes
      g.fillStyle = '#4a3018';
      g.fillRect(2, 24, 4, 2); g.fillRect(6, 24, 4, 2);
      // torso
      g.fillStyle = shirt; g.fillRect(3, 9, 6, 9);
      g.fillStyle = shade(shirt, 1.25); g.fillRect(3, 9, 6, 1);
      // belt
      g.fillStyle = '#4a3018'; g.fillRect(3, 17, 6, 1);
      // head
      g.fillStyle = skin; g.fillRect(2, 1, 8, 8);
      g.fillStyle = shade(skin, 0.85); g.fillRect(2, 8, 8, 1);
      // eyes (drawn facing right)
      g.fillStyle = '#fff'; g.fillRect(6, 4, 2, 2);
      g.fillStyle = eyes; g.fillRect(7, 4, 1, 2);
      // hair or helmet
      if (armor && armor.head) {
        const p = pal3(armor.head);
        g.fillStyle = p.a; g.fillRect(2, 0, 8, 4); g.fillRect(1, 2, 1, 4); g.fillRect(10, 2, 1, 4);
        g.fillStyle = p.c; g.fillRect(2, 0, 8, 1);
      } else {
        const style = HAIR_STYLES[(ap.hair || 0) % HAIR_STYLES.length];
        g.fillStyle = hairC;
        for (let y = 0; y < style.length; y++) for (let x = 0; x < style[y].length; x++) {
          if (style[y][x] === 'h') g.fillRect(x + 1, y, 1, 1);
        }
      }
      // front arm (idle hangs down; when swinging, game draws the arm separately)
      if (!armSwing) {
        g.fillStyle = shirt; g.fillRect(7, 10, 3, 6);
        g.fillStyle = skin; g.fillRect(7, 15, 3, 2);
      }
      return c;
    }
    const sp = {
      idle: frame(0, false), jump: frame(4, false),
      walk: [frame(1, false), frame(2, false), frame(3, false), frame(2, false)],
      noArm: frame(0, true), noArmJump: frame(4, true),
      walkNoArm: [frame(1, true), frame(2, true), frame(3, true), frame(2, true)],
      armColor: shirt, skinColor: skin, w: W, h: H,
    };
    cache.set(key, sp);
    return sp;
  };

  // ------------------------------------------------------------------ mobs
  const MOB_ART = {};
  function M(key, rows, pal, opts) { MOB_ART[key] = { rows, pal, opts: opts || {} }; }

  const gel = (a, c, b) => ({ a, c, b: b || shade(a, 0.6), e: '#1a1a2a' });
  M('green_gloop', ['..aaaaaa..', '.aacaaaaa.', 'aacaaeaaea', 'aaaaaaaaaa', 'baaaaaaaab'], gel('#58c848', '#a8f098'));
  M('blue_gloop', ['..aaaaaa..', '.aacaaaaa.', 'aacaaeaaea', 'aaaaaaaaaa', 'baaaaaaaab'], gel('#4890e8', '#a0d0ff'));
  M('ice_gloop', ['..aaaaaa..', '.aacaaaaa.', 'aacaaeaaea', 'aaaaaaaaaa', 'baaaaaaaab'], gel('#a8d8f8', '#e8f8ff'));
  M('deep_gloop', ['..aaaaaa..', '.aacaaaaa.', 'aacaaeaaea', 'aaaaaaaaaa', 'baaaaaaaab'], gel('#9a6cff', '#d0b0ff'));
  M('husk', [
    '.aaaa.', '.aeae.', '.aaaa.', 'bcccb.', 'bcccbb', 'bcccb.', '.c.c..', '.b.b..', '.b.b..',
  ], { a: '#8aa86a', e: '#2a1a1a', b: '#5a4a3a', c: '#6a8a4a' }, { h: 2.8 });
  M('gazer', [
    '..cccc..', '.caaaac.', 'caaeeaac', 'caaeeaac', '.caaaac.', '..cccc..', '...bb...',
  ], { c: '#c8b8b0', a: '#e84848', e: '#1a1a2a', b: '#8a4a4a' });
  M('scavver', [
    '..aa....', '.aaaa.c.', 'aaaaaccc', '.aaaaac.', '..aa....', '..b.b...',
  ], { a: '#8a6a4a', c: '#5a4a3a', b: '#d8a030' });
  M('duneworm', [
    '..aaaa..', '.aaaaaa.', 'aaeaae.a', 'aaaaaaaa', '.baaaab.',
  ], { a: '#cfa85e', e: '#2a1a1a', b: '#8a6a3a' });
  M('frostbite_wolf', [
    '.cc.........', 'ccac......c.', 'caaaaaaaaac.', '.aeaaaaaaaa.', '.aaaaaaaaa..', '..bb...bb...',
  ], { c: '#e8f4ff', a: '#a8c0d8', e: '#48b0ff', b: '#6a8aa0' }, { w: 2.4, h: 1.6 });
  M('stinger_drone', [
    '.cc.cc..', 'aaaaaa..', 'aeaaaab.', 'aaaaaab.', '.aa.aa..',
  ], { a: '#ffb830', e: '#1a1a2a', c: '#e8e8f4', b: '#7a4a10' });
  M('snapvine', [
    '.aaaa...', 'aaeeaa..', 'aeaaea..', 'aaaaaa..', '.abba...', '..bb....', '..bb....',
  ], { a: '#4ab830', e: '#e8e8d0', b: '#2c7220' });
  M('mire_leech', [
    'aaaaaaa.', 'aeaaaaaa', 'aaaaaab.',
  ], { a: '#6a8a3a', e: '#1a1a2a', b: '#4a6a2a' });
  M('blightcrawler', [
    '.aaaaaaa.', 'aaeaaaaaa', 'aaaaaaaab', '.b.b.b.b.',
  ], { a: '#7a5cb8', e: '#d04aff', b: '#4a3a6a' });
  M('gloom_wisp', [
    '..aa..', '.acca.', 'aceeca', 'acccca', '.acca.', '..aa..',
  ], { a: '#6a4ab8', c: '#a88aff', e: '#fff' });
  M('cave_bat', [
    'a..aa..a', 'aaaaaaaa', '.aaeeaa.', '..aaaa..',
  ], { a: '#6a5a7a', e: '#e8b830' });
  M('skitterling', [
    '.a..a..a.', 'aaaaaaaa.', '.aeaaea..', 'a.a..a.a.',
  ], { a: '#8a7a5a', e: '#1a1a2a' });
  M('boneguard', [
    '.aaaa.', '.aeae.', '.aaaa.', '.abba.', 'aabbaa', '.abba.', '.a..a.', '.a..a.', '.b..b.',
  ], { a: '#e8e0c8', e: '#1a1a2a', b: '#b8b09a' }, { h: 2.8 });
  M('cinderling', [
    '..cc..', '.caac.', 'caeeac', 'caaaac', '.baab.', '.b..b.',
  ], { c: '#ffd24d', a: '#ff6a33', e: '#fff2b0', b: '#992200' });
  M('ashwing', [
    'a..aa..a', 'acacacca', '.aaeeaa.', '..aaaa..',
  ], { a: '#5a4248', c: '#ff6a33', e: '#ffd24d' });
  M('pyrefiend', [
    '.cc..cc.', '.acccca.', '.aeaaea.', '.aaaaaa.', 'baaaaaab', '.aa..aa.', '.b....b.',
  ], { c: '#ffd24d', a: '#c84818', e: '#fff2b0', b: '#6a1a08' }, { h: 2.6 });

  // ---- bosses
  M('king_gloop', [
    '....f.f.f....',
    '....fffff....',
    '..aaaaaaaaa..',
    '.aacaaaaaaaa.',
    'aacaaeeaee.aa',
    'aacaaaaaaaaaa',
    'aaaaaaaaaaaaa',
    'baaaaaaaaaaab',
    '.bbaaaaaaabb.',
  ], { a: '#48b838', c: '#a8f098', e: '#1a1a2a', b: '#2a7a20', f: '#ffd24d' });
  M('the_watcher', [
    '...cccccc...',
    '..caaaaaac..',
    '.caaaaaaaac.',
    'caaaeeeeaaac',
    'caaeeeeeeaac',
    'caaeeppeeaac',
    'caaeeppeeaac',
    'caaaeeeeaaac',
    '.caaaaaaaac.',
    '..caaaaaac..',
    '...cccccc...',
    '...b..b.....',
  ], { c: '#c8b8b0', a: '#e84848', e: '#7a1a2a', p: '#1a1a2a', b: '#8a4a4a' });
  M('maw_head', [
    '.bccb...',
    'bcaacb..',
    'caeeacbb',
    'caeeacbb',
    'bcaacb..',
    '.bccb...',
  ], { b: '#3a2a5a', c: '#7a5cb8', a: '#4a3a7a', e: '#d04aff' });
  M('maw_body', [
    '.bbb.', 'bcacb', 'bcacb', '.bbb.',
  ], { b: '#3a2a5a', c: '#7a5cb8', a: '#9a7cd8' });
  M('bonelord', [
    '..aaaaaa..',
    '.aaeaaeaa.',
    '.aaaaaaaa.',
    '..aabbaa..',
    '.abbbbbba.',
    'aabbccbbaa',
    'a.bbbbbb.a',
    'a.bbbbbb.a',
    '..b....b..',
    '..b....b..',
  ], { a: '#e8e0c8', e: '#48d048', b: '#b8b09a', c: '#ff4a6a' });
  M('hive_queen', [
    '..cc....cc..',
    '.caaaaaaaac.',
    'caaeaaaaeaac',
    'caaaaaaaaaac',
    '.cabababac..',
    '..ababab....',
    '...bbb......',
  ], { c: '#e8e8f4', a: '#ffb830', e: '#1a1a2a', b: '#7a4a10' });
  M('infernus', [
    '.f..ffff..f.',
    'ff.ffffff.ff',
    '.ffaaaaaaff.',
    '..aeeaaee...',
    '..aaaaaaaa..',
    '.faaccccaaf.',
    'ffaaccccaaff',
    'f.aaccccaa.f',
    '..aaaaaaaa..',
    '..aa....aa..',
    '.ff......ff.',
  ], { f: '#ff8c33', a: '#992200', e: '#ffe45e', c: '#ff6a33' });

  A.mobSprite = function (key) {
    const ck = 'mob:' + key;
    if (cache.has(ck)) return cache.get(ck);
    let art = MOB_ART[key];
    if (!art && TF.modMobArt && TF.modMobArt[key]) art = TF.modMobArt[key];
    let c;
    if (!art) { const [cc, g] = cnv(10, 10); g.fillStyle = '#f0f'; g.fillRect(2, 2, 6, 6); c = cc; }
    else c = grid(art.rows, art.pal);
    cache.set(ck, c);
    return c;
  };

  // ---- town NPC sprites (reuse the player generator with preset looks)
  const NPC_LOOKS = {
    sage: { skin: 0, hair: 5, hairColor: 5, shirt: 3, pants: 7, eyes: 0 },
    trader: { skin: 1, hair: 0, hairColor: 0, shirt: 4, pants: 6, eyes: 2 },
    medic: { skin: 0, hair: 3, hairColor: 2, shirt: 1, pants: 6, eyes: 1 },
    tinker: { skin: 2, hair: 2, hairColor: 4, shirt: 5, pants: 7, eyes: 3 },
  };
  A.npcSprite = function (key) { return A.playerSprite(NPC_LOOKS[key] || NPC_LOOKS.sage, null); };

  // ----------------------------------------------------------- projectiles
  const PROJ_ART = {
    arrow: { rows: ['bbcc', '..bb'], pal: { b: '#9a6a3a', c: '#c8ced9' } },
    flaming_arrow: { rows: ['bbcc', '..bb'], pal: { b: '#9a6a3a', c: '#ff8c33' }, glow: '#ff8c33' },
    starlight_arrow: { rows: ['bbcc', '..bb'], pal: { b: '#6bf7ff', c: '#fff' }, glow: '#6bf7ff' },
    bullet: { rows: ['cc'], pal: { c: '#ffd24d' } },
    ember_bullet: { rows: ['cc'], pal: { c: '#ff8c33' }, glow: '#ff6a33' },
    spark: { rows: ['.c.', 'cac', '.c.'], pal: { c: '#ffe45e', a: '#fff' }, glow: '#ffe45e' },
    amethyst_bolt: { rows: ['.c.', 'cac', '.c.'], pal: { c: '#b06aff', a: '#e0c8ff' }, glow: '#b06aff' },
    sapphire_bolt: { rows: ['.c.', 'cac', '.c.'], pal: { c: '#4a8aff', a: '#c8e0ff' }, glow: '#4a8aff' },
    ruby_bolt: { rows: ['.c.', 'cac', '.c.'], pal: { c: '#ff4a6a', a: '#ffc8d4' }, glow: '#ff4a6a' },
    shadow_orb: { rows: ['.cc.', 'caac', 'caac', '.cc.'], pal: { c: '#8a5cff', a: '#2a1a4a' }, glow: '#8a5cff' },
    fireball: { rows: ['.cc.', 'caac', 'caac', '.cc.'], pal: { c: '#ff8c33', a: '#ffe45e' }, glow: '#ff6a33' },
    star_rain: { rows: ['..c..', '.ccc.', 'ccacc', '.ccc.', '..c..'], pal: { c: '#6bf7ff', a: '#fff' }, glow: '#6bf7ff' },
    star_slash: { rows: ['c..c', '.cc.', '.cc.', 'c..c'], pal: { c: '#6bf7ff' }, glow: '#6bf7ff' },
    iron_star: { rows: ['.c.', 'ccc', '.c.'], pal: { c: '#a8a8bc' } },
    blast_keg: { rows: ['.bb.', 'baab', 'baab', '.bb.'], pal: { b: '#6a4a22', a: '#9a6a3a' } },
    gloom_bolt: { rows: ['.c.', 'cac', '.c.'], pal: { c: '#8a5cff', a: '#d0b0ff' }, glow: '#8a5cff' },
    bone_shard: { rows: ['cc', 'cc'], pal: { c: '#e8e0c8' } },
    stinger_shot: { rows: ['.c.', 'cac', '.b.'], pal: { c: '#ffb830', a: '#ffe45e', b: '#7a4a10' }, glow: '#ffb830' },
    fiend_flame: { rows: ['.cc.', 'caac', '.cc.'], pal: { c: '#ff6a33', a: '#ffe45e' }, glow: '#ff6a33' },
    hook: { rows: ['cc', 'cc'], pal: { c: '#a8a8bc' } },
    wisp_minion: { rows: ['.cc.', 'caac', 'caac', '.cc.'], pal: { c: '#4a8aff', a: '#c8e0ff' }, glow: '#4a8aff' },
    drone_minion: { rows: ['c.c.', 'aaa.', 'aab.', '.a..'], pal: { c: '#e8e8f4', a: '#ffb830', b: '#7a4a10' } },
  };
  A.projSprite = function (kind) {
    const ck = 'proj:' + kind;
    if (cache.has(ck)) return cache.get(ck);
    const art = PROJ_ART[kind] || PROJ_ART.spark;
    const c = grid(art.rows, art.pal);
    c._glow = art.glow || null;
    cache.set(ck, c);
    return c;
  };

  // ------------------------------------------------------------- mod hooks
  A.registerMod = function (mod) {
    const d = mod.data || mod;
    TF.modMobArt = TF.modMobArt || {};
    for (const ed of d.enemies || []) {
      if (ed.sprite) TF.modMobArt[mod.name + ':' + ed.key] = { rows: ed.sprite, pal: ed.palette || { a: '#9a8aff' } };
    }
  };

  // ----------------------------------------------------- background pieces
  A.cloudSprite = function (i) {
    const ck = 'cloud:' + i;
    if (cache.has(ck)) return cache.get(ck);
    const r = srng('cloud' + i);
    const w = 40 + (r() * 50 | 0), h = 12 + (r() * 8 | 0);
    const [c, g] = cnv(w, h);
    for (let n = 0; n < 14; n++) {
      const bx = r() * (w - 16), by = r() * (h - 8), bw = 10 + r() * 14, bh = 5 + r() * 5;
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillRect(bx | 0, by | 0, bw | 0, bh | 0);
    }
    g.fillStyle = 'rgba(220,230,250,0.9)';
    g.fillRect(0, h - 3, w, 3);
    cache.set(ck, c);
    return c;
  };

  A.clearPlayerCache = function () {
    for (const k of [...cache.keys()]) if (k.startsWith('pl:')) cache.delete(k);
  };
  A.clearCache = function () { cache.clear(); };
})();
