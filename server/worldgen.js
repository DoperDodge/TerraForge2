/* TerraForge 2 — seeded world generator */
'use strict';
const DEFS = require('../shared/defs.js');
const { TILES, WALLS, WORLD_SIZES } = DEFS;

const T = k => TILES[k].id;
const W = k => WALLS[k].id;

// ---------------------------------------------------------------- rng/noise
function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeNoise1D(rng, octaves, scale, amp) {
  const layers = [];
  for (let o = 0; o < octaves; o++) {
    const pts = [];
    for (let i = 0; i < 4096; i++) pts.push(rng() * 2 - 1);
    layers.push(pts);
  }
  return x => {
    let v = 0, s = scale, a = amp;
    for (let o = 0; o < octaves; o++) {
      const fx = x / s, i0 = Math.floor(fx), f = fx - i0;
      const sm = f * f * (3 - 2 * f);
      const p = layers[o];
      v += (p[i0 & 4095] * (1 - sm) + p[(i0 + 1) & 4095] * sm) * a;
      s /= 2.1; a /= 2;
    }
    return v;
  };
}
function makeNoise2D(rng) {
  const perm = [];
  for (let i = 0; i < 512; i++) perm.push(Math.floor(rng() * 256));
  const grad = (h, x, y) => ((h & 1) ? -x : x) + ((h & 2) ? -y : y);
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    const fx = x - Math.floor(x), fy = y - Math.floor(y);
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = perm[(perm[X] + Y) & 255], b = perm[(perm[(X + 1) & 255] + Y) & 255];
    const c = perm[(perm[X] + Y + 1) & 255], d = perm[(perm[(X + 1) & 255] + Y + 1) & 255];
    const n0 = grad(a, fx, fy), n1 = grad(b, fx - 1, fy);
    const n2 = grad(c, fx, fy - 1), n3 = grad(d, fx - 1, fy - 1);
    return (n0 + (n1 - n0) * u) + ((n2 + (n3 - n2) * u) - (n0 + (n1 - n0) * u)) * v;
  };
}

// ------------------------------------------------------------------- loot
function lootFor(zone, rng) {
  const pick = arr => arr[Math.floor(rng() * arr.length)];
  const items = [];
  const add = (k, n) => items.push({ id: k, n: n || 1 });
  if (zone === 'surface') {
    add(pick(['spark_wand', 'wood_bow', 'grapnel', 'warp_crystal', 'zephyr_charm']));
    add('torch', 5 + Math.floor(rng() * 8));
    add('lesser_healing_vial', 2 + Math.floor(rng() * 3));
    if (rng() < 0.5) add('wooden_arrow', 20 + Math.floor(rng() * 30));
    add('silver_coin', 3 + Math.floor(rng() * 20));
  } else if (zone === 'underground') {
    add(pick(['grapnel', 'feather_crest', 'bulwark_emblem', 'arcane_loop', 'warp_crystal']));
    add(pick(['amethyst', 'sapphire', 'ruby']), 1 + Math.floor(rng() * 2));
    add(pick(['iron_bar', 'silver_bar']), 3 + Math.floor(rng() * 5));
    add('lesser_healing_vial', 2 + Math.floor(rng() * 4));
    add('silver_coin', 10 + Math.floor(rng() * 40));
  } else if (zone === 'cavern') {
    add(pick(['lucky_quill', 'band_of_renewal', 'aqua_pearl', 'miners_lamp', 'iron_star']));
    add(pick(['gold_bar', 'silver_bar']), 3 + Math.floor(rng() * 6));
    add(pick(['ruby', 'diamond']), 1 + Math.floor(rng() * 2));
    add('healing_vial', 2 + Math.floor(rng() * 3));
    add('gold_coin', 1 + Math.floor(rng() * 2));
  } else if (zone === 'catacombs') {
    add(pick(['cursed_skull', 'bone_greatsword', 'aqua_pearl', 'lucky_quill', 'tome_of_shadows']));
    add('bone', 5 + Math.floor(rng() * 12));
    add('healing_vial', 2 + Math.floor(rng() * 3));
    add('gold_coin', 1 + Math.floor(rng() * 4));
  } else if (zone === 'sky') {
    add(pick(['zephyr_charm', 'feather_crest', 'swiftsoles', 'starlight_arrow']));
    add('fallen_star', 2 + Math.floor(rng() * 4));
    add('feather', 5 + Math.floor(rng() * 8));
    add('gold_coin', 1 + Math.floor(rng() * 2));
  } else if (zone === 'underworld') {
    add(pick(['magma_band', 'lava_bucket', 'ember_round', 'greater_healing_vial']));
    add('obsidian', 5 + Math.floor(rng() * 10));
    add('ember_ore', 3 + Math.floor(rng() * 6));
    add('gold_coin', 2 + Math.floor(rng() * 5));
  } else if (zone === 'jungle') {
    add(pick(['vineweave_hood', 'amber_heart', 'honed_stinger', 'aqua_pearl']));
    add('vine', 3 + Math.floor(rng() * 6));
    add('stinger', 3 + Math.floor(rng() * 6));
    add('silver_coin', 20 + Math.floor(rng() * 50));
  }
  return items;
}

// ---------------------------------------------------------------- generate
function generateWorld({ size = 'medium', seed = '' } = {}) {
  const dims = WORLD_SIZES[size] || WORLD_SIZES.medium;
  const w = dims.w, h = dims.h;
  if (!seed) seed = String(Math.floor(Math.random() * 1e9));
  const rng = mulberry32(hashSeed(seed));
  const n2 = makeNoise2D(rng);

  const blocks = new Uint8Array(w * h);
  const walls = new Uint8Array(w * h);
  const liquid = new Uint8Array(w * h); // low 4 bits amount(0-8), 0x80 lava
  const idx = (x, y) => y * w + x;
  const inB = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const set = (x, y, t) => { if (inB(x, y)) blocks[idx(x, y)] = t; };
  const get = (x, y) => inB(x, y) ? blocks[idx(x, y)] : T('stone');
  const setW = (x, y, ww) => { if (inB(x, y)) walls[idx(x, y)] = ww; };

  // ---- layer boundaries
  const surfBase = Math.floor(h * 0.28);
  const dirtEnd = Math.floor(h * 0.40);   // underground begins
  const cavernEnd = Math.floor(h * 0.82); // underworld begins
  const hellY = cavernEnd;

  // ---- heightmap
  const hNoise = makeNoise1D(rng, 4, 110, h * 0.05);
  const surface = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let s = surfBase + hNoise(x);
    // oceans at both edges
    const edge = Math.min(x, w - 1 - x);
    if (edge < 90) s += (90 - edge) * 0.35;
    surface[x] = Math.max(20, Math.floor(s));
  }

  // ---- biome bands (per column)
  // layout: ocean | [snow] ... forest ... blight ... jungle ... [desert] | ocean
  const biome = new Array(w).fill('forest');
  const flip = rng() < 0.5;
  const bandW = Math.floor(w * 0.13);
  const snowStart = Math.floor(w * 0.06), desertStart = Math.floor(w * 0.70);
  const jungleStart = Math.floor(w * 0.74) + Math.floor(rng() * w * 0.05);
  const blightStart = Math.floor(w * 0.18) + Math.floor(rng() * w * 0.08);
  for (let x = 0; x < w; x++) {
    const ex = flip ? (w - 1 - x) : x;
    const edge = Math.min(x, w - 1 - x);
    if (edge < 70) { biome[x] = 'ocean'; continue; }
    if (ex >= snowStart && ex < snowStart + bandW) biome[x] = 'snow';
    else if (ex >= blightStart && ex < blightStart + Math.floor(bandW * 0.8)) biome[x] = 'blight';
    else if (ex >= jungleStart && ex < jungleStart + bandW) biome[x] = 'jungle';
    else if (ex >= desertStart && ex < desertStart + Math.floor(bandW * 0.7) && biome[x] === 'forest' && ex < jungleStart) biome[x] = 'desert';
  }
  // keep spawn area clean forest
  for (let x = Math.floor(w / 2) - 60; x < Math.floor(w / 2) + 60; x++) if (biome[x] !== 'ocean') biome[x] = 'forest';

  // ---- base terrain fill
  for (let x = 0; x < w; x++) {
    const s = surface[x];
    const dirtDepth = 12 + Math.floor(rng() * 8);
    for (let y = s; y < h; y++) {
      let t;
      if (y >= hellY) t = T('ash');
      else if (y > s + dirtDepth || y > dirtEnd) t = T('stone');
      else t = T('dirt');
      const b = biome[x];
      if (y < s + dirtDepth + 6 && y < dirtEnd) {
        if (b === 'desert' || b === 'ocean') t = (y < s + 6) ? T('sand') : T('sandstone');
        if (b === 'snow') t = (y < s + 8) ? T('snow') : T('ice');
        if (b === 'jungle') t = T('mud');
        if (b === 'blight' && y > s + 2) t = T('gloomstone');
      }
      blocks[idx(x, y)] = t;
      if (y > s + 3) {
        let wl = (y > s + dirtDepth) ? W('stone_wall') : W('dirt_wall');
        if (y >= hellY) wl = W('ash_wall');
        else if (b === 'jungle' && y < dirtEnd) wl = W('mud_wall');
        else if (b === 'snow' && y < s + dirtDepth + 6) wl = W('snow_wall');
        else if (b === 'desert' && y < s + dirtDepth + 6) wl = W('sand_wall');
        else if (b === 'blight' && y < dirtEnd) wl = W('gloom_wall');
        walls[idx(x, y)] = wl;
      }
    }
  }

  // ---- grass on surface
  for (let x = 0; x < w; x++) {
    const s = surface[x], b = biome[x];
    const top = blocks[idx(x, s)];
    if (top === T('dirt')) blocks[idx(x, s)] = b === 'blight' ? T('gloomgrass') : T('grass');
    if (top === T('mud')) blocks[idx(x, s)] = T('junglegrass');
  }

  // ---- caves: noise carving + worm tunnels
  for (let y = surfBase; y < h - 8; y++) {
    for (let x = 8; x < w - 8; x++) {
      const v = n2(x / 14, y / 11) + 0.55 * n2(x / 41 + 99, y / 29);
      const depth = (y - surfBase) / (h - surfBase);
      const thr = 0.62 - depth * 0.18;
      if (v > thr && y > surface[x] + 5) {
        blocks[idx(x, y)] = T('air');
      }
    }
  }
  const wormCount = Math.floor(w * h / 22000);
  for (let i = 0; i < wormCount; i++) {
    let x = 20 + rng() * (w - 40);
    let y = dirtEnd + rng() * (cavernEnd - dirtEnd);
    let ang = rng() * Math.PI * 2;
    const len = 60 + rng() * 180;
    for (let s = 0; s < len; s++) {
      const r = 1.6 + rng() * 1.8;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) {
          const tx = Math.floor(x + dx), ty = Math.floor(y + dy);
          if (inB(tx, ty) && ty > surface[tx] + 4 && ty < h - 6) blocks[idx(tx, ty)] = T('air');
        }
      }
      ang += (rng() - 0.5) * 0.9;
      x += Math.cos(ang) * 2; y += Math.sin(ang) * 1.4;
      if (x < 12 || x > w - 12) break;
    }
  }

  // ---- ores (blobs by depth)
  function oreBlob(tile, x, y, size) {
    let placed = 0;
    let cx = x, cy = y;
    while (placed < size) {
      const tx = Math.floor(cx), ty = Math.floor(cy);
      if (inB(tx, ty)) {
        const cur = blocks[idx(tx, ty)];
        if (cur === T('stone') || cur === T('dirt') || cur === T('ash') || cur === T('sandstone') || cur === T('ice') || cur === T('mud') || cur === T('gloomstone')) {
          blocks[idx(tx, ty)] = tile; placed++;
        } else placed++; // avoid infinite loops in caves
      } else break;
      cx += rng() * 2 - 1; cy += rng() * 2 - 1;
    }
  }
  const area = w * h;
  const ores = [
    [T('copper_ore'), surfBase, dirtEnd + 40, area / 900, 8],
    [T('iron_ore'), surfBase + 15, cavernEnd, area / 1100, 7],
    [T('silver_ore'), dirtEnd, cavernEnd, area / 1600, 6],
    [T('gold_ore'), dirtEnd + 30, cavernEnd, area / 2100, 6],
    [T('gloomite_ore'), Math.floor(cavernEnd * 0.75), cavernEnd, area / 4200, 5],
    [T('ember_ore'), hellY, h - 10, area / 2600, 6],
    [T('clay'), surfBase, dirtEnd, area / 1400, 9],
    [T('gravel'), dirtEnd, cavernEnd, area / 1800, 9],
  ];
  for (const [tile, y0, y1, count, sz] of ores) {
    for (let i = 0; i < count; i++) {
      oreBlob(tile, 10 + rng() * (w - 20), y0 + rng() * (y1 - y0), 3 + rng() * sz);
    }
  }

  // ---- underworld: carve big caverns + lava
  for (let y = hellY + 6; y < h - 4; y++) {
    for (let x = 6; x < w - 6; x++) {
      const v = n2(x / 23, y / 13) + 0.4 * n2(x / 60 + 7, y / 33);
      if (v > 0.18) {
        blocks[idx(x, y)] = T('air');
        if (y > h - 30 && v > 0.3) liquid[idx(x, y)] = 0x80 | 8; // lava pools
      }
    }
  }
  // obsidian where lava borders carved stone
  for (let y = hellY; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    if ((liquid[idx(x, y)] & 0x80) && blocks[idx(x, y + 1)] === T('ash') && rng() < 0.12) blocks[idx(x, y + 1)] = T('obsidian');
  }

  // ---- water pools on surface dips & ocean
  for (let x = 1; x < w - 1; x++) {
    if (biome[x] === 'ocean') {
      const sLevel = surfBase + 8;
      for (let y = sLevel; y < surface[x]; y++) {
        if (blocks[idx(x, y)] === T('air')) liquid[idx(x, y)] = 8;
      }
    }
  }
  // small lakes: fill concave surface pockets
  for (let i = 0; i < w / 90; i++) {
    const x = Math.floor(60 + rng() * (w - 120));
    if (biome[x] === 'snow' || biome[x] === 'ocean') continue;
    const s = surface[x];
    if (surface[x - 4] < s - 1 && surface[x + 4] < s - 1) {
      for (let dx = -6; dx <= 6; dx++) for (let y = s - 2; y < s + 2; y++) {
        if (inB(x + dx, y) && blocks[idx(x + dx, y)] === T('air') && y >= surface[x + dx]) liquid[idx(x + dx, y)] = 8;
      }
    }
  }

  // ---- blight chasms
  {
    let bx = -1;
    for (let x = 0; x < w; x++) if (biome[x] === 'blight') { bx = x; break; }
    if (bx > 0) {
      for (let c = 0; c < 3; c++) {
        const cx0 = bx + 14 + c * Math.floor(bandW * 0.22);
        let x = cx0, y = surface[cx0];
        for (let d = 0; d < dirtEnd - surface[cx0] + 60; d++) {
          for (let dx = -2; dx <= 2; dx++) set(Math.floor(x) + dx, y + d, T('air'));
          x += Math.sin(d / 9) * 1.1;
        }
        // gloom altar chamber at the bottom
        const by = surface[cx0] + (dirtEnd - surface[cx0]) + 56;
        for (let dy = -4; dy <= 2; dy++) for (let dx = -7; dx <= 7; dx++) set(Math.floor(x) + dx, by + dy, dy >= 1 ? T('gloomstone') : T('air'));
        set(Math.floor(x), by, T('gloom_altar'));
      }
    }
  }

  // ---- sky islands
  const islands = size === 'small' ? 2 : size === 'medium' ? 3 : 5;
  const chests = {}; // "x,y" -> {zone}
  for (let i = 0; i < islands; i++) {
    const cx = Math.floor(w * (0.15 + 0.7 * rng()));
    const cy = Math.floor(h * 0.07 + rng() * h * 0.06);
    const rw = 11 + Math.floor(rng() * 8);
    for (let dx = -rw; dx <= rw; dx++) {
      const depth = Math.floor((1 - Math.abs(dx) / rw) * 5) + 1;
      for (let dy = 0; dy < depth; dy++) set(cx + dx, cy + dy, T('cloud'));
    }
    set(cx, cy - 1, T('chest'));
    chests[`${cx},${cy - 1}`] = { zone: 'sky' };
  }

  // ---- catacombs (ancient brick labyrinth near one ocean)
  {
    const side = rng() < 0.5 ? 1 : -1;
    const cx = side > 0 ? Math.floor(w * 0.88) : Math.floor(w * 0.12);
    const top = surface[cx] - 4, bottom = Math.floor(cavernEnd * 0.85);
    const half = 30;
    for (let y = top; y < bottom; y++) for (let x = cx - half; x <= cx + half; x++) {
      if (!inB(x, y)) continue;
      blocks[idx(x, y)] = T('gray_brick');
      walls[idx(x, y)] = W('gray_brick_wall');
    }
    // rooms + corridors
    let ry = top + 6;
    while (ry < bottom - 8) {
      const rh = 5 + Math.floor(rng() * 3);
      const margin = 3 + Math.floor(rng() * 5);
      for (let y = ry; y < ry + rh; y++) for (let x = cx - half + margin; x <= cx + half - margin; x++) blocks[idx(x, y)] = T('air');
      // vertical shaft to next room
      const sx = cx - half + margin + 2 + Math.floor(rng() * (2 * (half - margin) - 4));
      for (let y = ry + rh; y < ry + rh + 5; y++) { set(sx, y, T('air')); set(sx + 1, y, T('air')); }
      // decor + loot
      const fy = ry + rh - 1;
      if (rng() < 0.8) { const lx = cx - half + margin + 1 + Math.floor(rng() * 8); set(lx, fy, T('chest')); chests[`${lx},${fy}`] = { zone: 'catacombs' }; }
      for (let i = 0; i < 4; i++) { const lx = cx - half + margin + Math.floor(rng() * (2 * (half - margin) - 2)); if (get(lx, fy) === T('air')) set(lx, fy, rng() < 0.5 ? T('bone_pile') : T('pot')); }
      if (rng() < 0.5) for (let i = 0; i < 3; i++) set(cx - half + margin + Math.floor(rng() * (2 * (half - margin))), ry, T('web'));
      if (rng() < 0.4) { const lx = cx - half + margin + Math.floor(rng() * (2 * (half - margin) - 4)); for (let i = 0; i < 3; i++) if (get(lx + i, fy) === T('air')) set(lx + i, fy + 1, T('spikes')); }
      ry += rh + 5;
    }
    // surface entrance
    for (let y = top - 6; y < top + 8; y++) { set(cx, y, T('air')); set(cx + 1, y, T('air')); set(cx - 1, y, T('air')); }
  }

  // ---- jungle hive
  {
    let jx = -1;
    for (let x = 0; x < w; x++) if (biome[x] === 'jungle') { jx = x; break; }
    if (jx > 0) {
      const cx = jx + Math.floor(bandW / 2), cy = Math.floor((dirtEnd + cavernEnd) / 2);
      const r = 16;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy * 1.4);
        if (d < r) {
          const x = cx + dx, y = cy + dy;
          if (!inB(x, y)) continue;
          if (d > r - 3) blocks[idx(x, y)] = T('hive_block');
          else { blocks[idx(x, y)] = T('air'); walls[idx(x, y)] = W('hive_wall'); }
        }
      }
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, T('amber_block'));
      set(cx, cy - 3, T('chest'));
      chests[`${cx},${cy - 3}`] = { zone: 'jungle' };
    }
  }

  // ---- trees, cactus, plants, surface decor
  for (let x = 12; x < w - 12; x++) {
    const s = surface[x], b = biome[x], top = blocks[idx(x, s)];
    const above = blocks[idx(x, s - 1)];
    if (above !== T('air')) continue;
    if ((top === T('grass') || top === T('junglegrass') || top === T('snow')) && rng() < 0.13) {
      // tree
      const th = 6 + Math.floor(rng() * (b === 'jungle' ? 9 : 6));
      let ok = true;
      for (let i = 1; i <= th + 2; i++) if (get(x, s - i) !== T('air')) { ok = false; break; }
      if (ok && get(x - 1, s - 1) === T('air') && get(x + 1, s - 1) === T('air')) {
        for (let i = 1; i <= th; i++) set(x, s - i, T('treetrunk'));
        for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) {
          if (Math.abs(dx) + Math.abs(dy) < 4 && get(x + dx, s - th + dy) === T('air')) set(x + dx, s - th + dy, T('leaves'));
        }
        x += 2;
        continue;
      }
    }
    if (top === T('sand') && b === 'desert' && rng() < 0.04) {
      const ch = 2 + Math.floor(rng() * 3);
      for (let i = 1; i <= ch; i++) if (get(x, s - i) === T('air')) set(x, s - i, T('cactus'));
      continue;
    }
    if ((top === T('grass')) && rng() < 0.08) set(x, s - 1, rng() < 0.6 ? T('sunpetal') : T('moonbell'));
    else if (top === T('junglegrass') && rng() < 0.1) set(x, s - 1, rng() < 0.5 ? T('mushroom') : T('moonbell'));
    else if ((top === T('grass') || top === T('junglegrass')) && rng() < 0.05) set(x, s - 1, T('mushroom'));
  }

  // ---- underground decor: pots, geodes, caveblooms, webs, chests
  function floorSpot(x0, y0, y1) {
    const x = Math.floor(x0);
    for (let y = Math.floor(y0); y < y1 - 1; y++) {
      if (blocks[idx(x, y)] === T('air') && TILES[blocks[idx(x, y + 1)]].solid) return y;
    }
    return -1;
  }
  const potCount = Math.floor(area / 4500);
  for (let i = 0; i < potCount; i++) {
    const x = 10 + rng() * (w - 20);
    const y = floorSpot(x, surfBase + rng() * (h - surfBase - 20), h - 6);
    if (y > 0 && blocks[idx(Math.floor(x), y)] === T('air')) set(Math.floor(x), y, T('pot'));
  }
  const geodeCount = Math.floor(area / 16000);
  for (let i = 0; i < geodeCount; i++) {
    const x = 10 + rng() * (w - 20);
    const y = floorSpot(x, dirtEnd + rng() * (cavernEnd - dirtEnd), cavernEnd + 40);
    if (y > 0) set(Math.floor(x), y, T('vitality_geode'));
  }
  const chestCount = Math.floor(area / 11000);
  for (let i = 0; i < chestCount; i++) {
    const x = Math.floor(14 + rng() * (w - 28));
    const yTop = surfBase + rng() * (h * 0.78 - surfBase);
    const y = floorSpot(x, yTop, h - 8);
    if (y > 0 && blocks[idx(x, y)] === T('air')) {
      set(x, y, T('chest'));
      const zone = y < dirtEnd ? (y <= surface[x] + 8 ? 'surface' : 'underground') : (y < cavernEnd ? 'cavern' : 'underworld');
      chests[`${x},${y}`] = { zone };
    }
  }
  for (let i = 0; i < area / 6000; i++) {
    const x = Math.floor(10 + rng() * (w - 20));
    const y = floorSpot(x, dirtEnd + rng() * (cavernEnd - dirtEnd), cavernEnd);
    if (y > 0) set(x, y, rng() < 0.5 ? T('cavebloom') : T('mushroom'));
  }
  for (let i = 0; i < area / 9000; i++) {
    const x = Math.floor(10 + rng() * (w - 20));
    const y = floorSpot(x, dirtEnd + rng() * (cavernEnd - dirtEnd), cavernEnd);
    if (y > 1 && rng() < 0.7) set(x, y - 1, T('web'));
  }

  // ---- spawn point: flat-ish center
  const spawnX = Math.floor(w / 2);
  const spawnY = surface[spawnX] - 3;
  // clear a safe pocket
  for (let dy = -4; dy <= -1; dy++) for (let dx = -3; dx <= 3; dx++) {
    const t = get(spawnX + dx, surface[spawnX] + dy);
    if (t !== T('treetrunk') && t !== T('leaves')) set(spawnX + dx, surface[spawnX] + dy, T('air'));
  }

  // ---- fill chest contents
  const chestData = {};
  for (const key of Object.keys(chests)) chestData[key] = lootFor(chests[key].zone, rng);

  return {
    w, h, seed, size,
    blocks, walls, liquid,
    spawnX, spawnY,
    surface: Array.from(surface),
    biome,
    layers: { surfBase, dirtEnd, cavernEnd, hellY },
    chests: chestData,
  };
}

module.exports = { generateWorld, hashSeed, mulberry32 };
