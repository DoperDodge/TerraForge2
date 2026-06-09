/* TerraForge 2 — live world simulation (server authoritative) */
'use strict';
const zlib = require('zlib');
const DEFS = require('../shared/defs.js');
const MOBS = require('../shared/mobs.js');
const store = require('./store.js');
const { generateWorld, mulberry32, hashSeed } = require('./worldgen.js');

const { TILES, WALLS, ITEMS, CYCLE, DAY_LENGTH } = DEFS;
const T = k => TILES[k].id;

const TICK = 1 / 20;
const SNAP_EVERY = 2;        // snapshots every 2 ticks (10 Hz)
const MOD_TILE_BASE = 200;

let nextEntId = 1;

class LiveWorld {
  constructor(data) {
    this.meta = data.meta;
    this.blocks = data.blocks;
    this.walls = data.walls;
    this.liquid = data.liquid;
    this.w = this.meta.w; this.h = this.meta.h;
    this.players = new Map();      // ws -> player
    this.enemies = new Map();      // id -> enemy
    this.drops = new Map();        // id -> item drop
    this.npcs = new Map();         // key -> npc
    this.time = this.meta.time || 100;
    this.crimson = false;
    this.tickN = 0;
    this.liquidActive = new Set();
    this.sandActive = new Set();
    this.dirtyTiles = [];
    this.saveTimer = 0;
    this.openChests = new Map();   // "x,y" -> Set(ws)
    this.rng = mulberry32(hashSeed(this.meta.seed + ':live') ^ Date.now());

    this.buildModRegistries();
    this.seedLiquidActive();
    for (const key of this.meta.npcsUnlocked || ['sage']) this.spawnNpc(key);
  }

  // ---- mods: per-world enemy/tile registries
  buildModRegistries() {
    this.E = Object.assign({}, MOBS.ENEMIES);
    this.modTiles = this.meta.modTiles || {};
    let nextId = MOD_TILE_BASE;
    for (const v of Object.values(this.modTiles)) nextId = Math.max(nextId, v + 1);
    this.tileDefs = {}; // id -> def (mods only; built-ins via TILES)
    for (const mod of this.meta.mods || []) {
      const d = mod.data || {};
      for (const td of d.tiles || []) {
        const key = mod.name + ':' + td.key;
        if (!(key in this.modTiles)) { this.modTiles[key] = nextId++; }
        const tid = this.modTiles[key];
        this.tileDefs[tid] = {
          id: tid, key, name: td.name || td.key, solid: td.solid !== false,
          hardness: Math.max(2, td.hardness | 0 || 30), pick: td.pick | 0,
          light: td.light | 0, drops: key, transparent: !!td.transparent,
          platform: false, axe: false, station: null, breaksByLiquid: false, touchDamage: 0,
        };
      }
      for (const ed of d.enemies || []) {
        const key = mod.name + ':' + ed.key;
        this.E[key] = Object.assign({
          key, name: ed.name || ed.key, hp: 20, dmg: 8, defense: 0, speed: 3,
          jump: 12, w: 1.4, h: 1.4, ai: 'hopper', coins: 20, drops: [], boss: false,
          spawn: null, projectile: null, fireRate: 0, kbResist: 0, light: 0,
        }, ed, { key, boss: false, ai: ['walker', 'hopper', 'flyer', 'bat', 'crawler', 'caster', 'wisp'].includes(ed.ai) ? ed.ai : 'hopper' });
      }
    }
    this.meta.modTiles = this.modTiles;
  }
  tileDef(id) { return TILES[id] || this.tileDefs[id] || TILES[0]; }

  // ------------------------------------------------------------- tile utils
  idx(x, y) { return y * this.w + x; }
  inB(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  block(x, y) { return this.inB(x, y) ? this.blocks[this.idx(x, y)] : T('stone'); }
  solidAt(x, y) { return this.tileDef(this.block(x, y)).solid; }

  setTile(x, y, id, layer = 0) {
    if (!this.inB(x, y)) return;
    const i = this.idx(x, y);
    if (layer === 0) this.blocks[i] = id;
    else if (layer === 1) this.walls[i] = id;
    else this.liquid[i] = id;
    this.dirtyTiles.push([x, y, layer, id]);
    if (layer !== 1) this.wakeArea(x, y);
  }
  wakeArea(x, y) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const tx = x + dx, ty = y + dy;
      if (!this.inB(tx, ty)) continue;
      const i = this.idx(tx, ty);
      if (this.liquid[i]) this.liquidActive.add(i);
      const b = this.blocks[i];
      if (b === T('sand') || b === T('gravel')) this.sandActive.add(i);
    }
  }
  seedLiquidActive() {
    for (let i = 0; i < this.liquid.length; i++) if (this.liquid[i] & 0x0f) this.liquidActive.add(i);
  }

  // ---------------------------------------------------------------- players
  addPlayer(ws, user, char) {
    const sp = (this.meta.playerSpawns || {})[char.id];
    const p = {
      ws, user, id: 'P' + (nextEntId++), name: char.name, charId: char.id,
      x: sp ? sp.x : this.meta.spawnX, y: sp ? sp.y : this.meta.spawnY,
      vx: 0, vy: 0, dir: 1, anim: 0, hp: char.maxHp, maxHp: char.maxHp,
      defense: 0, dead: false, battle: false, appearance: char.appearance,
      lastSeen: Date.now(),
    };
    this.players.set(ws, p);
    this.send(ws, {
      t: 'join_ok', youId: p.id, x: p.x, y: p.y, time: this.time, crimson: this.crimson,
      w: this.w, h: this.h, layers: this.meta.layers,
      killedBosses: this.meta.killedBosses, code: this.meta.code,
      players: [...this.players.values()].filter(o => o !== p).map(o => this.pubPlayer(o)),
      modTiles: this.modTiles,
    });
    this.sendWorldBlob(ws);
    this.broadcast({ t: 'player_join', p: this.pubPlayer(p) }, ws);
    this.broadcast({ t: 'msg', text: `${p.name} has joined.`, color: '#8af' });
    this.sendNpcs(ws);
    return p;
  }
  pubPlayer(p) { return { id: p.id, name: p.name, x: p.x, y: p.y, vx: p.vx, vy: p.vy, dir: p.dir, anim: p.anim, hp: p.hp, maxHp: p.maxHp, appearance: p.appearance, dead: p.dead }; }

  removePlayer(ws) {
    const p = this.players.get(ws);
    if (!p) return;
    this.players.delete(ws);
    for (const [key, set] of this.openChests) { set.delete(ws); if (!set.size) this.openChests.delete(key); }
    this.broadcast({ t: 'player_leave', id: p.id });
    this.broadcast({ t: 'msg', text: `${p.name} has left.`, color: '#8af' });
  }

  sendWorldBlob(ws) {
    const n = this.w * this.h;
    const buf = Buffer.concat([
      Buffer.from(this.blocks.buffer, this.blocks.byteOffset, n),
      Buffer.from(this.walls.buffer, this.walls.byteOffset, n),
      Buffer.from(this.liquid.buffer, this.liquid.byteOffset, n),
    ]);
    const z = zlib.deflateRawSync(buf);
    const head = Buffer.from([1]);
    try { ws.send(Buffer.concat([head, z]), { binary: true }); } catch { /* gone */ }
  }

  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch { /* gone */ } }
  broadcast(obj, exceptWs) {
    const s = JSON.stringify(obj);
    for (const ws of this.players.keys()) {
      if (ws === exceptWs) continue;
      try { ws.send(s); } catch { /* gone */ }
    }
  }

  // ---------------------------------------------------------------- messages
  handle(ws, m) {
    const p = this.players.get(ws);
    if (!p) return;
    switch (m.t) {
      case 'state': {
        p.x = +m.x || p.x; p.y = +m.y || p.y; p.vx = +m.vx || 0; p.vy = +m.vy || 0;
        p.dir = m.dir === -1 ? -1 : 1; p.anim = m.anim | 0;
        p.hp = Math.max(0, Math.min(p.maxHp, m.hp | 0));
        p.maxHp = Math.max(100, Math.min(400, m.maxHp | 0 || p.maxHp));
        p.defense = Math.max(0, Math.min(80, m.defense | 0));
        p.dead = !!m.dead; p.battle = !!m.battle;
        break;
      }
      case 'tile': this.tileEdit(p, m); break;
      case 'door': this.toggleDoor(m.x | 0, m.y | 0); break;
      case 'liquid': this.bucketAction(p, m); break;
      case 'explode': this.explode(m.x | 0, m.y | 0, Math.min(6, m.r | 0 || 4)); break;
      case 'hit': this.hitEnemy(p, m); break;
      case 'proj': this.broadcast({ t: 'proj', from: p.id, kind: String(m.kind || ''), x: +m.x, y: +m.y, vx: +m.vx, vy: +m.vy }, ws); break;
      case 'summon': this.trySummon(p, String(m.boss || '')); break;
      case 'chat': this.chat(p, String(m.text || '').slice(0, 200)); break;
      case 'died': this.playerDied(p, String(m.cause || '')); break;
      case 'respawn': p.dead = false; break;
      case 'setspawn': {
        this.meta.playerSpawns[p.charId] = { x: +m.x, y: +m.y };
        this.send(ws, { t: 'msg', text: 'Spawn point set!', color: '#8f8' });
        break;
      }
      case 'pickup': this.tryPickup(p, String(m.id)); break;
      case 'drop': {
        const itemId = String(m.item && m.item.id || '');
        const n = Math.max(1, Math.min(999, m.item && m.item.n | 0));
        if (!itemId) break;
        this.spawnDrop(itemId, n, +m.x || p.x, +m.y || p.y, +m.vx || 0, +m.vy || -4, 1.5);
        break;
      }
      case 'chest_open': this.chestOpen(ws, p, m.x | 0, m.y | 0); break;
      case 'chest_set': this.chestSet(ws, p, m); break;
      case 'chest_close': {
        const key = `${m.x | 0},${m.y | 0}`;
        const set = this.openChests.get(key);
        if (set) { set.delete(ws); if (!set.size) this.openChests.delete(key); }
        break;
      }
      case 'flag': {
        if (m.k === 'geode') this.meta.flagGeode = true;
        break;
      }
      case 'save_char': {
        if (m.data && m.data.id === p.charId) store.saveCharacter(p.user, m.data);
        break;
      }
    }
  }

  chat(p, text) {
    if (!text.trim()) return;
    this.broadcast({ t: 'chat', from: p.name, text });
  }

  playerDied(p, cause) {
    p.dead = true;
    const causes = {
      enemy: `${p.name} was slain...`, fall: `${p.name} fell to their death.`,
      lava: `${p.name} tried to swim in lava.`, drown: `${p.name} forgot to breathe.`,
      spike: `${p.name} was impaled.`, fire: `${p.name} burned to death.`,
    };
    this.broadcast({ t: 'msg', text: causes[cause] || `${p.name} was slain...`, color: '#f66' });
  }

  // ------------------------------------------------------------- tile edits
  tileEdit(p, m) {
    const x = m.x | 0, y = m.y | 0, layer = m.layer === 1 ? 1 : 0, id = m.id | 0;
    if (!this.inB(x, y)) return;
    if (Math.abs(p.x - x) > 12 || Math.abs(p.y - y) > 12) return;
    const i = this.idx(x, y);
    if (layer === 1) { // walls
      if (id === 0) {
        const cur = this.walls[i];
        if (!cur) return;
        const def = WALLS[cur];
        this.setTile(x, y, 0, 1);
        if (def && def.drops) this.spawnDrop(def.drops, 1, x + 0.5, y + 0.5);
      } else if (this.walls[i] === 0 && WALLS[id]) {
        this.setTile(x, y, id, 1);
      }
      return;
    }
    const cur = this.blocks[i];
    if (id === 0) { // break
      if (cur === 0) return;
      const def = this.tileDef(cur);
      const pickPower = Math.max(0, m.pick | 0);
      if (def.pick && pickPower < def.pick) return;
      if (cur === T('chest')) {
        const items = (this.meta.chests[`${x},${y}`] || []).filter(Boolean);
        if (items.length) return; // can't break a full chest
        delete this.meta.chests[`${x},${y}`];
      }
      if (cur === T('treetrunk')) return this.fellTree(x, y);
      if (cur === T('door_closed') || cur === T('door_open')) return this.removeDoor(x, y);
      this.setTile(x, y, 0);
      this.dropForTile(cur, x, y);
      // pop attached deco above (torches, plants...)
      const above = this.block(x, y - 1);
      const adef = this.tileDef(above);
      if (above && !adef.solid && !adef.platform && above !== T('treetrunk') && above !== T('leaves') && this.tileDef(above).breaksByLiquid !== undefined && (adef.breaksByLiquid || above === T('pot') || above === T('torch'))) {
        this.setTile(x, y - 1, 0);
        this.dropForTile(above, x, y - 1);
      }
    } else { // place
      if (cur !== 0) return;
      if (!(TILES[id] || this.tileDefs[id])) return;
      if (id === T('door_closed')) return this.placeDoor(x, y);
      // can't place a solid block inside a player
      const def = this.tileDef(id);
      if (def.solid) {
        for (const o of this.players.values()) {
          if (!o.dead && Math.abs(o.x - (x + 0.5)) < 0.7 + 0.7 && o.y - 1.4 < y + 1 && o.y + 1.4 > y) return this.send(p.ws, { t: 'tiles', edits: [[x, y, 0, 0]] });
        }
      }
      this.setTile(x, y, id);
      if (id === T('chest') && !this.meta.chests[`${x},${y}`]) this.meta.chests[`${x},${y}`] = [];
      if (this.liquid[i]) { const def2 = this.tileDef(id); if (def2.solid) { this.liquid[i] = 0; this.dirtyTiles.push([x, y, 2, 0]); } }
    }
  }

  dropForTile(tileId, x, y) {
    const def = this.tileDef(tileId);
    if (tileId === T('pot')) return this.potLoot(x, y);
    if (tileId === T('leaves')) { if (this.rng() < 0.06) this.spawnDrop('acorn', 1, x + 0.5, y + 0.5); return; }
    if (tileId === T('bone_pile')) return this.spawnDrop('bone', 1 + (this.rng() * 3 | 0), x + 0.5, y + 0.5);
    if (tileId === T('grass') || tileId === T('gloomgrass')) return this.spawnDrop('dirt', 1, x + 0.5, y + 0.5);
    if (tileId === T('junglegrass')) return this.spawnDrop('mud', 1, x + 0.5, y + 0.5);
    if (tileId === T('sunpetal')) return this.spawnDrop('sunpetal', 1, x + 0.5, y + 0.5);
    if (tileId === T('moonbell')) return this.spawnDrop('moonbell', 1, x + 0.5, y + 0.5);
    if (tileId === T('cavebloom')) return this.spawnDrop('cavebloom', 1, x + 0.5, y + 0.5);
    if (tileId === T('mushroom')) return this.spawnDrop('mushroom', 1, x + 0.5, y + 0.5);
    if (tileId === T('stone') && this.rng() < 0.04) {
      const gems = ['amethyst', 'amethyst', 'sapphire', 'sapphire', 'ruby', 'diamond'];
      this.spawnDrop(gems[this.rng() * gems.length | 0], 1, x + 0.5, y + 0.5);
    }
    if (def.drops) this.spawnDrop(def.drops, 1, x + 0.5, y + 0.5);
  }

  potLoot(x, y) {
    const r = this.rng();
    if (r < 0.45) this.spawnDrop('copper_coin', 20 + (this.rng() * 120 | 0), x + 0.5, y + 0.5);
    else if (r < 0.6) this.spawnDrop('torch', 2 + (this.rng() * 5 | 0), x + 0.5, y + 0.5);
    else if (r < 0.72) this.spawnDrop('lesser_healing_vial', 1, x + 0.5, y + 0.5);
    else if (r < 0.84) this.spawnDrop('wooden_arrow', 8 + (this.rng() * 12 | 0), x + 0.5, y + 0.5);
    else if (r < 0.92) this.spawnDrop('iron_star', 3 + (this.rng() * 6 | 0), x + 0.5, y + 0.5);
    else this.spawnDrop('blast_keg', 1, x + 0.5, y + 0.5);
  }

  fellTree(x, y) {
    // chop everything in the trunk above + attached leaves
    const stack = [[x, y]]; const seen = new Set(); let wood = 0;
    while (stack.length && seen.size < 400) {
      const [cx, cy] = stack.pop();
      const key = cx + ',' + cy;
      if (seen.has(key) || !this.inB(cx, cy)) continue;
      const t = this.block(cx, cy);
      if (t !== T('treetrunk') && t !== T('leaves')) continue;
      seen.add(key);
      if (t === T('treetrunk')) wood += 1 + (this.rng() * 2 | 0);
      else if (this.rng() < 0.05) this.spawnDrop('acorn', 1, cx + 0.5, cy + 0.5);
      this.setTile(cx, cy, 0);
      stack.push([cx, cy - 1], [cx - 1, cy], [cx + 1, cy], [cx, cy + 1]);
    }
    if (wood) this.spawnDrop('wood', wood, x + 0.5, y - 1);
  }

  placeDoor(x, y) {
    if (this.block(x, y) || this.block(x, y - 1) || this.block(x, y - 2)) return;
    if (!this.solidAt(x, y + 1)) return;
    for (let i = 0; i < 3; i++) this.setTile(x, y - i, T('door_closed'));
  }
  doorSpan(x, y) {
    let top = y; while (top > 0 && (this.block(x, top - 1) === T('door_closed') || this.block(x, top - 1) === T('door_open'))) top--;
    let bot = y; while (bot < this.h - 1 && (this.block(x, bot + 1) === T('door_closed') || this.block(x, bot + 1) === T('door_open'))) bot++;
    return [top, bot];
  }
  toggleDoor(x, y) {
    const t = this.block(x, y);
    if (t !== T('door_closed') && t !== T('door_open')) return;
    const to = t === T('door_closed') ? T('door_open') : T('door_closed');
    const [top, bot] = this.doorSpan(x, y);
    for (let yy = top; yy <= bot; yy++) this.setTile(x, yy, to);
  }
  removeDoor(x, y) {
    const [top, bot] = this.doorSpan(x, y);
    for (let yy = top; yy <= bot; yy++) this.setTile(x, yy, 0);
    this.spawnDrop('door', 1, x + 0.5, y + 0.5);
  }

  bucketAction(p, m) {
    const x = m.x | 0, y = m.y | 0;
    if (!this.inB(x, y) || Math.abs(p.x - x) > 10 || Math.abs(p.y - y) > 10) return;
    const i = this.idx(x, y);
    if (m.kind === 'scoop') {
      const l = this.liquid[i];
      if (!(l & 0x0f)) return;
      const lava = !!(l & 0x80);
      this.setTile(x, y, 0, 2);
      this.send(p.ws, { t: 'give', item: lava ? 'lava_bucket' : 'water_bucket', n: 1, swapFrom: 'empty_bucket' });
    } else if (m.kind === 'pour_water' || m.kind === 'pour_lava') {
      if (this.solidAt(x, y)) return;
      this.setTile(x, y, (m.kind === 'pour_lava' ? 0x80 : 0) | 8, 2);
      this.send(p.ws, { t: 'give', item: 'empty_bucket', n: 1, swapFrom: m.kind === 'pour_lava' ? 'lava_bucket' : 'water_bucket' });
    }
  }

  explode(x, y, r) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const tx = x + dx, ty = y + dy;
      if (!this.inB(tx, ty)) continue;
      const t = this.block(tx, ty);
      if (!t) continue;
      const def = this.tileDef(t);
      if (def.pick > 65 || t === T('chest') || def.station) continue;
      this.setTile(tx, ty, 0);
      if (this.rng() < 0.3) this.dropForTile(t, tx, ty);
    }
    this.broadcast({ t: 'boom', x, y, r });
    // hurt nearby enemies
    for (const e of this.enemies.values()) {
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < r + 2) this.damageEnemy(e, 60, null, 0, 0);
    }
  }

  // ------------------------------------------------------------------ chests
  chestOpen(ws, p, x, y) {
    const key = `${x},${y}`;
    if (this.block(x, y) !== T('chest')) return;
    if (!this.meta.chests[key]) this.meta.chests[key] = [];
    if (!this.openChests.has(key)) this.openChests.set(key, new Set());
    this.openChests.get(key).add(ws);
    this.send(ws, { t: 'chest', x, y, items: this.meta.chests[key] });
  }
  chestSet(ws, p, m) {
    const key = `${m.x | 0},${m.y | 0}`;
    const items = this.meta.chests[key];
    if (!items) return;
    const slot = Math.max(0, Math.min(23, m.slot | 0));
    while (items.length <= slot) items.push(null);
    items[slot] = (m.item && typeof m.item.id === 'string') ? { id: m.item.id.slice(0, 64), n: Math.max(1, Math.min(999, m.item.n | 0)) } : null;
    const watchers = this.openChests.get(key);
    if (watchers) for (const w of watchers) if (w !== ws) this.send(w, { t: 'chest', x: m.x | 0, y: m.y | 0, items });
  }

  // ------------------------------------------------------------------- drops
  spawnDrop(item, n, x, y, vx, vy, delay) {
    if (!n || n <= 0) return;
    const d = {
      id: 'D' + (nextEntId++), item, n, x, y,
      vx: vx !== undefined ? vx : (this.rng() - 0.5) * 3,
      vy: vy !== undefined ? vy : -4 - this.rng() * 2,
      age: 0, noPickup: delay || 0,
    };
    this.drops.set(d.id, d);
  }
  spawnCoins(total, x, y) {
    let rest = total;
    const gold = Math.floor(rest / 10000); rest -= gold * 10000;
    const silver = Math.floor(rest / 100); rest -= silver * 100;
    if (gold) this.spawnDrop('gold_coin', gold, x, y);
    if (silver) this.spawnDrop('silver_coin', silver, x, y);
    if (rest) this.spawnDrop('copper_coin', rest, x, y);
  }
  tryPickup(p, id) {
    const d = this.drops.get(id);
    if (!d || d.noPickup > 0) return;
    if (Math.abs(d.x - p.x) > 4 || Math.abs(d.y - p.y) > 4) return;
    this.drops.delete(id);
    this.send(p.ws, { t: 'give', item: d.item, n: d.n });
    this.broadcast({ t: 'drop_gone', id, x: d.x, y: d.y }, null);
  }

  // ----------------------------------------------------------------- combat
  hitEnemy(p, m) {
    const e = this.enemies.get(String(m.id));
    if (!e) return;
    if (Math.abs(e.x - p.x) > 70 || Math.abs(e.y - p.y) > 50) return;
    const dmg = Math.max(1, Math.min(500, m.dmg | 0));
    this.damageEnemy(e, dmg, p, m.kb || 0, m.dir || 0, !!m.crit);
  }
  damageEnemy(e, rawDmg, p, kb, dir, crit) {
    const dmg = Math.max(1, Math.round(rawDmg - e.def.defense / 2));
    e.hp -= dmg;
    e.aggro = true;
    if (kb && !e.def.kbResist) { e.vx += dir * kb * 0.8; e.vy -= kb * 0.45; }
    this.broadcast({ t: 'ent_hit', id: e.id, dmg, crit: !!crit, hp: e.hp, from: p ? p.id : null });
    if (e.hp <= 0) this.killEnemy(e, p);
  }
  killEnemy(e, p) {
    this.enemies.delete(e.id);
    if (e.segIds) for (const sid of e.segIds) this.enemies.delete(sid);
    this.broadcast({ t: 'ent_die', id: e.id, k: e.k, x: e.x, y: e.y });
    for (const dr of e.def.drops || []) {
      if (this.rng() <= (dr.chance === undefined ? 1 : dr.chance)) {
        const n = dr.min ? dr.min + Math.floor(this.rng() * (dr.max - dr.min + 1)) : (dr.n || 1);
        this.spawnDrop(dr.item, n, e.x, e.y);
      }
    }
    if (e.def.coins) this.spawnCoins(Math.round(e.def.coins * (0.8 + this.rng() * 0.4)), e.x, e.y);
    if (e.def.boss) {
      if (!this.meta.killedBosses.includes(e.k)) this.meta.killedBosses.push(e.k);
      this.broadcast({ t: 'msg', text: `${e.def.name} has been defeated!`, color: '#af6bff' });
      this.broadcast({ t: 'boss_end' });
    }
  }

  // ----------------------------------------------------------------- spawns
  spawnEnemy(key, x, y, opts) {
    const def = this.E[key];
    if (!def) return null;
    const e = Object.assign({
      id: 'E' + (nextEntId++), k: key, def, x, y, vx: 0, vy: 0, dir: 1,
      hp: def.hp, maxHp: def.hp, ai: def.ai, t: 0, phase: 0, aggro: false,
      shootCd: 2, jumpCd: 0, dashCd: 3, spawnCd: 4, grounded: false,
    }, opts || {});
    this.enemies.set(e.id, e);
    if (def.segments) { // worm
      e.segs = [];
      e.segIds = [];
      for (let i = 0; i < def.segments; i++) {
        e.segs.push({ x: x, y: y + i * 1.8 });
      }
    }
    return e;
  }

  trySummon(p, bossKey) {
    const def = MOBS.BOSSES[bossKey];
    if (!def) return;
    for (const e of this.enemies.values()) if (e.def.boss) return this.send(p.ws, { t: 'msg', text: 'A boss is already here!', color: '#f88' });
    const isNight = (this.time % CYCLE) >= DAY_LENGTH;
    if (def.nightOnly && !isNight) return this.send(p.ws, { t: 'msg', text: 'They only answer at night...', color: '#f88' });
    const L = this.meta.layers;
    if (def.undergroundOnly && p.y < L.dirtEnd) return this.send(p.ws, { t: 'msg', text: 'The bait must be used deep underground.', color: '#f88' });
    if (def.underworldOnly && p.y < L.hellY) return this.send(p.ws, { t: 'msg', text: 'The effigy must burn in the underworld.', color: '#f88' });
    if (def.jungleOnly && this.meta.biome[Math.max(0, Math.min(this.w - 1, p.x | 0))] !== 'jungle') return this.send(p.ws, { t: 'msg', text: 'The heart only beats in the jungle.', color: '#f88' });
    const side = this.rng() < 0.5 ? -1 : 1;
    const e = this.spawnEnemy(bossKey, p.x + side * 30, Math.max(6, p.y - 14));
    if (!e) return;
    e.target = p;
    this.broadcast({ t: 'msg', text: def.intro, color: '#c44aff' });
    this.broadcast({ t: 'boss_start', k: bossKey });
  }

  naturalSpawns() {
    const isNight = (this.time % CYCLE) >= DAY_LENGTH;
    const L = this.meta.layers;
    for (const p of this.players.values()) {
      if (p.dead) continue;
      let near = 0;
      for (const e of this.enemies.values()) if (!e.def.boss && Math.abs(e.x - p.x) < 60 && Math.abs(e.y - p.y) < 40) near++;
      let cap = isNight ? 6 : 4;
      if (this.crimson) cap += 4;
      if (p.battle) cap += 4;
      if (near >= cap) continue;
      // pick a spot off-screen
      const ang = this.rng() * Math.PI * 2;
      const dist = 28 + this.rng() * 18;
      let sx = Math.floor(p.x + Math.cos(ang) * dist);
      let sy = Math.floor(p.y + Math.sin(ang) * dist * 0.6);
      if (!this.inB(sx, sy)) continue;
      const layer = sy < L.surfBase * 0.6 ? 'sky' : sy <= (this.meta.surface[sx] + 10) ? 'surface' : sy < L.dirtEnd ? 'underground' : sy < L.hellY ? 'cavern' : 'underworld';
      const biome = this.meta.biome[sx];
      const candidates = [];
      for (const def of Object.values(this.E)) {
        if (!def.spawn || def.boss) continue;
        const s = def.spawn;
        if (s.layer !== 'any' && s.layer !== layer && !(s.layer === 'underground' && layer === 'cavern')) continue;
        if (s.time === 'day' && isNight) continue;
        if (s.time === 'night' && !isNight && layer === 'surface') continue;
        if (layer === 'surface' && !(s.biomes.includes('any') || s.biomes.includes(biome))) continue;
        candidates.push(def);
      }
      if (!candidates.length) continue;
      let tot = 0;
      for (const c of candidates) tot += c.spawn.weight || 1;
      let r = this.rng() * tot, def = candidates[0];
      for (const c of candidates) { r -= c.spawn.weight || 1; if (r <= 0) { def = c; break; } }
      // find clear spot
      const flying = ['flyer', 'bat', 'wisp'].includes(def.ai);
      let ok = false;
      for (let tries = 0; tries < 8 && !ok; tries++) {
        if (!this.solidAt(sx, sy) && !this.solidAt(sx, sy - 1)) {
          if (flying) ok = true;
          else { // need ground below within 6
            for (let d = 1; d < 8; d++) if (this.solidAt(sx, sy + d)) { sy = sy + d - 1; ok = true; break; }
          }
        }
        if (!ok) { sy -= 2; if (sy < 4) break; }
      }
      if (ok) this.spawnEnemy(def.key, sx + 0.5, sy + 0.5);
    }
    // cull far enemies
    for (const e of this.enemies.values()) {
      let nearAny = false;
      for (const p of this.players.values()) if (Math.abs(e.x - p.x) < 90 && Math.abs(e.y - p.y) < 60) { nearAny = true; break; }
      if (!nearAny) {
        e.farTime = (e.farTime || 0) + 1;
        if (e.farTime > (e.def.boss ? 12 : 4)) { this.enemies.delete(e.id); this.broadcast({ t: 'ent_die', id: e.id, silent: true }); }
      } else e.farTime = 0;
    }
  }

  // -------------------------------------------------------------------- NPCs
  spawnNpc(key) {
    const def = MOBS.NPCS[key];
    if (!def || this.npcs.has(key)) return;
    this.npcs.set(key, { k: key, x: this.meta.spawnX + (this.rng() * 10 - 5), y: this.meta.spawnY, vx: 0, vy: 0, dir: 1, wanderT: 0 });
  }
  checkNpcArrivals() {
    const un = this.meta.npcsUnlocked;
    const unlock = key => {
      if (un.includes(key)) return;
      un.push(key); this.spawnNpc(key);
      const def = MOBS.NPCS[key];
      this.broadcast({ t: 'msg', text: `${def.name} ${def.title} has arrived!`, color: '#6be7ff' });
    };
    if ((this.meta.playTimeSec || 0) > 240) unlock('trader');
    if (this.meta.flagGeode) unlock('medic');
    if (this.meta.killedBosses.length > 0) unlock('tinker');
  }
  sendNpcs(ws) {
    const list = [...this.npcs.values()].map(n => ({ k: n.k, x: n.x, y: n.y, dir: n.dir }));
    if (ws) this.send(ws, { t: 'npcs', list });
    else this.broadcast({ t: 'npcs', list });
  }

  // ------------------------------------------------------------------- tick
  tick() {
    this.tickN++;
    const dt = TICK;
    this.time = (this.time + dt) % CYCLE;
    this.meta.time = this.time;
    this.meta.playTimeSec = (this.meta.playTimeSec || 0) + dt;

    // night events
    const isNight = this.time >= DAY_LENGTH;
    if (isNight && !this.wasNight) {
      this.crimson = this.rng() < 0.15 && this.meta.killedBosses.length > 0;
      if (this.crimson) this.broadcast({ t: 'msg', text: 'A Crimson Night falls... beware.', color: '#ff4444' });
      this.broadcast({ t: 'time', time: this.time, crimson: this.crimson });
    }
    if (!isNight && this.wasNight) {
      this.crimson = false;
      this.broadcast({ t: 'time', time: this.time, crimson: false });
    }
    this.wasNight = isNight;

    // fallen stars
    if (isNight && this.tickN % 600 === 0 && this.rng() < 0.6) {
      const ps = [...this.players.values()];
      if (ps.length) {
        const p = ps[this.rng() * ps.length | 0];
        const sx = Math.max(4, Math.min(this.w - 4, p.x + (this.rng() - 0.5) * 80)) | 0;
        this.spawnDrop('fallen_star', 1, sx, 4, 0, 6);
        this.broadcast({ t: 'star', x: sx });
      }
    }

    this.updateEnemies(dt);
    this.updateNpcs(dt);
    this.updateDrops(dt);
    if (this.tickN % 2 === 0) this.simLiquids();
    this.simSand();
    if (this.tickN % 100 === 0) this.growthTick();
    if (this.tickN % 40 === 0) this.naturalSpawns();
    if (this.tickN % 600 === 0) this.checkNpcArrivals();
    if (this.tickN % 100 === 0) this.broadcast({ t: 'time', time: this.time, crimson: this.crimson });

    // flush tile edits
    if (this.dirtyTiles.length) {
      this.broadcast({ t: 'tiles', edits: this.dirtyTiles.splice(0, this.dirtyTiles.length) });
    }
    // snapshots
    if (this.tickN % SNAP_EVERY === 0) this.sendSnapshot();
    if (this.tickN % 60 === 0) this.sendNpcs();

    // autosave
    this.saveTimer += dt;
    if (this.saveTimer > 60) { this.saveTimer = 0; this.save(); }
  }

  sendSnapshot() {
    const ents = [];
    for (const e of this.enemies.values()) {
      const o = { id: e.id, k: e.k, x: +e.x.toFixed(2), y: +e.y.toFixed(2), vx: +e.vx.toFixed(2), vy: +e.vy.toFixed(2), dir: e.dir, hp: e.hp, mhp: e.maxHp };
      if (e.segs) o.segs = e.segs.map(s => [+s.x.toFixed(1), +s.y.toFixed(1)]);
      ents.push(o);
    }
    const drops = [];
    for (const d of this.drops.values()) drops.push({ id: d.id, item: d.item, n: d.n, x: +d.x.toFixed(2), y: +d.y.toFixed(2) });
    const players = [...this.players.values()].map(p => this.pubPlayer(p));
    this.broadcast({ t: 'snap', ents, drops, players });
  }

  // ------------------------------------------------------------ entity phys
  moveEntity(e, dt, opts = {}) {
    const def = e.def || { w: 1, h: 1 };
    if (!opts.noGravity) e.vy = Math.min(38, e.vy + 42 * dt);
    const hw = def.w / 2, hh = def.h / 2;
    // X axis
    let nx = e.x + e.vx * dt;
    if (!opts.ghost) {
      const dirX = Math.sign(nx - e.x);
      if (dirX !== 0) {
        const edge = nx + dirX * hw;
        const tx = Math.floor(edge);
        let hit = false;
        for (let ty = Math.floor(e.y - hh + 0.1); ty <= Math.floor(e.y + hh - 0.1); ty++) {
          if (this.solidAt(tx, ty)) { hit = true; break; }
        }
        if (hit) { nx = dirX > 0 ? tx - hw - 0.001 : tx + 1 + hw + 0.001; e.vx = 0; e.blockedX = true; }
        else e.blockedX = false;
      }
    }
    e.x = Math.max(hw + 1, Math.min(this.w - hw - 1, nx));
    // Y axis
    let ny = e.y + e.vy * dt;
    e.grounded = false;
    if (!opts.ghost) {
      const dirY = Math.sign(ny - e.y);
      if (dirY !== 0) {
        const edge = ny + dirY * hh;
        const ty = Math.floor(edge);
        let hit = false;
        for (let tx = Math.floor(e.x - hw + 0.1); tx <= Math.floor(e.x + hw - 0.1); tx++) {
          if (this.solidAt(tx, ty)) { hit = true; break; }
        }
        if (hit) {
          ny = dirY > 0 ? ty - hh - 0.001 : ty + 1 + hh + 0.001;
          if (dirY > 0) e.grounded = true;
          e.vy = 0;
        }
      }
    }
    e.y = Math.max(hh + 1, Math.min(this.h - hh - 1, ny));
  }

  nearestPlayer(e) {
    let best = null, bd = 1e9;
    for (const p of this.players.values()) {
      if (p.dead) continue;
      const d = Math.hypot(p.x - e.x, p.y - e.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  shootAt(e, target, kind, speed, spread) {
    const dx = target.x - e.x, dy = target.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const a = Math.atan2(dy, dx) + (this.rng() - 0.5) * (spread || 0);
    this.broadcast({ t: 'eproj', kind, x: e.x, y: e.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, dmg: e.def.dmg });
  }

  updateEnemies(dt) {
    for (const e of this.enemies.values()) {
      e.t += dt;
      const ai = e.ai;
      const p = e.target && this.players.get(e.target.ws) ? e.target : this.nearestPlayer(e);
      if (ai.startsWith('boss_')) { this.bossAI(e, p, dt); continue; }
      if (!p) continue;
      const dx = p.x - e.x, dy = p.y - e.y;
      const dist = Math.hypot(dx, dy);
      const sp = e.def.speed;
      switch (ai) {
        case 'walker': case 'crawler': {
          const want = Math.sign(dx) * sp;
          e.vx += (want - e.vx) * 0.1;
          e.dir = dx >= 0 ? 1 : -1;
          if (e.grounded && (e.blockedX || (Math.abs(dx) > 1 && this.solidAt(Math.floor(e.x + e.dir), Math.floor(e.y))))) e.vy = -e.def.jump;
          this.moveEntity(e, dt);
          break;
        }
        case 'hopper': {
          e.jumpCd -= dt;
          if (e.grounded) {
            e.vx *= 0.8;
            if (e.jumpCd <= 0) {
              e.jumpCd = 1 + this.rng() * 1.5;
              e.vx = Math.sign(dx) * sp * (1.2 + this.rng() * 0.8);
              e.vy = -(8 + this.rng() * 6);
              e.dir = dx >= 0 ? 1 : -1;
            }
          }
          this.moveEntity(e, dt);
          break;
        }
        case 'flyer': {
          const a = Math.atan2(dy - 2 * Math.sin(e.t * 2), dx);
          e.vx += Math.cos(a) * sp * dt * 2.2;
          e.vy += Math.sin(a) * sp * dt * 2.2;
          const v = Math.hypot(e.vx, e.vy);
          if (v > sp) { e.vx *= sp / v; e.vy *= sp / v; }
          e.dir = e.vx >= 0 ? 1 : -1;
          this.moveEntity(e, dt, { noGravity: true, ghost: dist > 24 });
          break;
        }
        case 'bat': {
          if (e.t > (e.nextTurn || 0)) { e.nextTurn = e.t + 0.4 + this.rng() * 0.5; e.wx = (this.rng() - 0.5) * 8; e.wy = (this.rng() - 0.5) * 6; }
          e.vx += ((Math.sign(dx) * sp * 0.7 + e.wx) - e.vx) * 0.08;
          e.vy += ((Math.sign(dy) * sp * 0.4 + e.wy) - e.vy) * 0.08;
          e.dir = e.vx >= 0 ? 1 : -1;
          this.moveEntity(e, dt, { noGravity: true, ghost: true });
          break;
        }
        case 'wisp': {
          e.vx += (Math.sign(dx) * sp * 0.8 - e.vx) * 0.04;
          e.vy += ((Math.sign(dy) * sp * 0.6 + Math.sin(e.t * 3) * 2) - e.vy) * 0.04;
          e.dir = dx >= 0 ? 1 : -1;
          this.moveEntity(e, dt, { noGravity: true, ghost: true });
          e.shootCd -= dt;
          if (e.shootCd <= 0 && dist < 24 && e.def.projectile) { e.shootCd = e.def.fireRate; this.shootAt(e, p, e.def.projectile, 12, 0.2); }
          break;
        }
        case 'caster': {
          e.shootCd -= dt;
          if (dist > 14) { e.vx += (Math.sign(dx) * sp - e.vx) * 0.06; }
          else e.vx *= 0.9;
          e.dir = dx >= 0 ? 1 : -1;
          if (e.grounded && e.blockedX) e.vy = -e.def.jump;
          this.moveEntity(e, dt);
          if (e.shootCd <= 0 && dist < 30 && e.def.projectile) { e.shootCd = e.def.fireRate; this.shootAt(e, p, e.def.projectile, 14, 0.12); }
          break;
        }
        case 'anchored': {
          // lunges on a tether around its root
          if (!e.rootX) { e.rootX = e.x; e.rootY = e.y; }
          if (dist < (e.def.range || 7)) {
            e.vx += (dx / dist) * 14 * dt; e.vy += (dy / dist) * 14 * dt;
          }
          e.vx *= 0.97; e.vy *= 0.97;
          const rx = e.x - e.rootX, ry = e.y - e.rootY, rd = Math.hypot(rx, ry);
          const maxR = (e.def.range || 7) * 0.7;
          if (rd > maxR) { e.x = e.rootX + rx / rd * maxR; e.y = e.rootY + ry / rd * maxR; }
          e.x += e.vx * dt; e.y += e.vy * dt;
          e.dir = dx >= 0 ? 1 : -1;
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- boss AI
  bossAI(e, p, dt) {
    if (!p) { e.despawnT = (e.despawnT || 0) + dt; if (e.despawnT > 6) { this.enemies.delete(e.id); this.broadcast({ t: 'ent_die', id: e.id, silent: true }); this.broadcast({ t: 'boss_end' }); } return; }
    e.despawnT = 0;
    const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy);
    const frac = e.hp / e.maxHp;
    switch (e.ai) {
      case 'boss_king_gloop': {
        e.jumpCd -= dt;
        if (e.grounded) {
          e.vx *= 0.85;
          if (e.jumpCd <= 0) {
            const big = this.rng() < 0.3;
            e.jumpCd = (frac < 0.3 ? 0.8 : 1.4) + this.rng();
            e.vx = Math.sign(dx) * (big ? 14 : 8);
            e.vy = big ? -22 : -13;
            e.dir = dx >= 0 ? 1 : -1;
            if (!e.landed) e.landed = true;
          }
        }
        const wasAir = !e.grounded;
        this.moveEntity(e, dt);
        if (wasAir && e.grounded) { // landing: spawn gloops
          e.spawnCd -= 1;
          let minions = 0;
          for (const o of this.enemies.values()) if (o.k === 'green_gloop') minions++;
          if (minions < 4 && this.rng() < 0.5) this.spawnEnemy('green_gloop', e.x + (this.rng() - 0.5) * 6, e.y - 1);
          this.broadcast({ t: 'quake', x: e.x, y: e.y, mag: 1 });
        }
        break;
      }
      case 'boss_watcher': {
        e.dashCd -= dt; e.shootCd -= dt;
        if (e.dashing > 0) {
          e.dashing -= dt;
          this.moveEntity(e, dt, { noGravity: true, ghost: true });
        } else {
          // hover above player
          const hx = p.x + Math.sin(e.t) * 10, hy = p.y - 9;
          e.vx += ((hx - e.x) * 1.2 - e.vx) * 0.05;
          e.vy += ((hy - e.y) * 1.2 - e.vy) * 0.05;
          this.moveEntity(e, dt, { noGravity: true, ghost: true });
          if (e.dashCd <= 0) {
            e.chain = frac < 0.5 ? 3 : 1;
            e.dashCd = frac < 0.5 ? 2.2 : 3.2;
            e.dashing = 0.7;
            const a = Math.atan2(dy, dx);
            const v = frac < 0.5 ? 26 : 20;
            e.vx = Math.cos(a) * v; e.vy = Math.sin(a) * v;
            this.broadcast({ t: 'roar', x: e.x, y: e.y });
          }
          if (frac < 0.5 && e.shootCd <= 0) { e.shootCd = 1.4; this.shootAt(e, p, 'gloom_bolt', 13, 0.15); }
        }
        e.dir = dx >= 0 ? 1 : -1;
        break;
      }
      case 'boss_maw': {
        // worm: ghost movement steering toward player, segments follow
        const sp = frac < 0.4 ? 17 : 13;
        const a = Math.atan2(dy, dx);
        let cur = Math.atan2(e.vy, e.vx);
        let diff = a - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        cur += Math.max(-2.2 * dt, Math.min(2.2 * dt, diff));
        const inGround = this.solidAt(Math.floor(e.x), Math.floor(e.y));
        const v = inGround ? sp : sp * 0.75;
        e.vx = Math.cos(cur) * v; e.vy = Math.sin(cur) * v + (inGround ? 0 : 6 * dt);
        e.x += e.vx * dt; e.y += e.vy * dt;
        e.y = Math.max(4, Math.min(this.h - 3, e.y));
        e.dir = e.vx >= 0 ? 1 : -1;
        // segments follow
        let px = e.x, py = e.y;
        for (const s of e.segs) {
          const sdx = px - s.x, sdy = py - s.y, sd = Math.hypot(sdx, sdy) || 1;
          const gap = 1.7;
          if (sd > gap) { s.x += sdx / sd * (sd - gap); s.y += sdy / sd * (sd - gap); }
          px = s.x; py = s.y;
        }
        break;
      }
      case 'boss_bonelord': {
        e.shootCd -= dt; e.dashCd -= dt;
        const hx = p.x + (e.side || 1) * 10, hy = p.y - 6;
        e.vx += ((hx - e.x) * 0.9 - e.vx) * 0.04;
        e.vy += ((hy - e.y) * 0.9 - e.vy) * 0.04;
        this.moveEntity(e, dt, { noGravity: true, ghost: true });
        if (e.shootCd <= 0) {
          e.burst = (e.burst || 0) + 1;
          e.shootCd = e.burst % 3 === 0 ? (frac < 0.5 ? 1.4 : 2.2) : 0.25;
          this.shootAt(e, p, 'bone_shard', 15, 0.18);
        }
        if (e.dashCd <= 0) { e.dashCd = 6; e.side = -(e.side || 1); e.x = p.x + (this.rng() < 0.5 ? -14 : 14); e.y = p.y - 8; this.broadcast({ t: 'roar', x: e.x, y: e.y }); }
        e.dir = dx >= 0 ? 1 : -1;
        break;
      }
      case 'boss_hive_queen': {
        e.shootCd -= dt; e.spawnCd -= dt;
        const hx = p.x + Math.sin(e.t * 1.3) * 14, hy = p.y - 7 + Math.cos(e.t * 0.9) * 3;
        e.vx += ((hx - e.x) * 1.1 - e.vx) * 0.05;
        e.vy += ((hy - e.y) * 1.1 - e.vy) * 0.05;
        this.moveEntity(e, dt, { noGravity: true, ghost: true });
        if (e.shootCd <= 0) {
          e.shootCd = frac < 0.5 ? 0.9 : 1.5;
          for (let i = 0; i < 3; i++) this.shootAt(e, p, 'stinger_shot', 14, 0.35);
        }
        if (e.spawnCd <= 0) {
          e.spawnCd = 7;
          let drones = 0;
          for (const o of this.enemies.values()) if (o.k === 'stinger_drone') drones++;
          if (drones < 4) { this.spawnEnemy('stinger_drone', e.x, e.y); this.spawnEnemy('stinger_drone', e.x, e.y - 1); }
        }
        e.dir = dx >= 0 ? 1 : -1;
        break;
      }
      case 'boss_infernus': {
        e.shootCd -= dt; e.dashCd -= dt; e.spawnCd -= dt;
        if (e.dashing > 0) { e.dashing -= dt; this.moveEntity(e, dt, { noGravity: true, ghost: true }); }
        else {
          const hx = p.x + (dx > 0 ? -12 : 12), hy = p.y - 5;
          e.vx += ((hx - e.x) * 0.8 - e.vx) * 0.035;
          e.vy += ((hy - e.y) * 0.8 - e.vy) * 0.035;
          this.moveEntity(e, dt, { noGravity: true, ghost: true });
          if (e.shootCd <= 0) {
            if (frac < 0.25) { // ring burst
              e.shootCd = 1.8;
              for (let i = 0; i < 10; i++) {
                const a = (i / 10) * Math.PI * 2 + e.t;
                this.broadcast({ t: 'eproj', kind: 'fireball', x: e.x, y: e.y, vx: Math.cos(a) * 11, vy: Math.sin(a) * 11, dmg: e.def.dmg });
              }
            } else {
              e.shootCd = 1.1;
              for (let i = 0; i < 3; i++) this.shootAt(e, p, 'fireball', 13, 0.3);
            }
          }
          if (e.dashCd <= 0) {
            e.dashCd = 5; e.dashing = 0.8;
            const a = Math.atan2(dy, dx);
            e.vx = Math.cos(a) * 24; e.vy = Math.sin(a) * 24;
            this.broadcast({ t: 'roar', x: e.x, y: e.y });
          }
          if (e.spawnCd <= 0) {
            e.spawnCd = 9;
            let minions = 0;
            for (const o of this.enemies.values()) if (o.k === 'cinderling') minions++;
            if (minions < 3) this.spawnEnemy('cinderling', e.x + (this.rng() - 0.5) * 8, e.y);
          }
        }
        e.dir = dx >= 0 ? 1 : -1;
        break;
      }
    }
  }

  updateNpcs(dt) {
    for (const n of this.npcs.values()) {
      n.wanderT -= dt;
      if (n.wanderT <= 0) {
        n.wanderT = 2 + this.rng() * 4;
        n.wantVx = this.rng() < 0.4 ? 0 : (this.rng() < 0.5 ? -1.6 : 1.6);
        // stay near spawn
        if (Math.abs(n.x - this.meta.spawnX) > 30) n.wantVx = Math.sign(this.meta.spawnX - n.x) * 1.6;
      }
      n.vx += ((n.wantVx || 0) - n.vx) * 0.1;
      if (n.wantVx) n.dir = n.wantVx > 0 ? 1 : -1;
      const fake = { def: { w: 1.4, h: 2.8 }, x: n.x, y: n.y, vx: n.vx, vy: n.vy, grounded: false, blockedX: false };
      this.moveEntity(fake, dt);
      if (fake.blockedX && fake.grounded) fake.vy = -12;
      n.x = fake.x; n.y = fake.y; n.vx = fake.vx; n.vy = fake.vy;
    }
  }

  updateDrops(dt) {
    for (const d of this.drops.values()) {
      d.age += dt;
      if (d.noPickup > 0) d.noPickup -= dt;
      if (d.age > 300) { this.drops.delete(d.id); this.broadcast({ t: 'drop_gone', id: d.id, silent: true }); continue; }
      if (d.item === 'fallen_star' && this.time < DAY_LENGTH && d.age > 5) { this.drops.delete(d.id); this.broadcast({ t: 'drop_gone', id: d.id, silent: true }); continue; }
      d.vy = Math.min(30, d.vy + 36 * dt);
      let nx = d.x + d.vx * dt, ny = d.y + d.vy * dt;
      if (this.solidAt(Math.floor(nx), Math.floor(d.y))) { d.vx = 0; nx = d.x; }
      if (this.solidAt(Math.floor(nx), Math.floor(ny + 0.3))) { d.vy = 0; d.vx *= 0.8; ny = Math.floor(ny + 0.3) - 0.31; }
      d.x = nx; d.y = ny;
    }
  }

  // ----------------------------------------------------------------- fluids
  simLiquids() {
    const budget = 700;
    let ops = 0;
    const active = [...this.liquidActive];
    this.liquidActive.clear();
    for (const i of active) {
      if (ops++ > budget) { this.liquidActive.add(i); continue; }
      let l = this.liquid[i];
      const amt = l & 0x0f;
      if (!amt) continue;
      const lava = !!(l & 0x80);
      if (lava && (this.tickN % 6 !== 0)) { this.liquidActive.add(i); continue; }
      const x = i % this.w, y = (i / this.w) | 0;
      if (y >= this.h - 1) continue;
      const below = i + this.w;
      const move = (from, to, n) => {
        const fAmt = this.liquid[from] & 0x0f, fLava = this.liquid[from] & 0x80;
        const tAmt = this.liquid[to] & 0x0f, tLava = this.liquid[to] & 0x80;
        if (tAmt && (!!tLava !== !!fLava)) { // water + lava -> obsidian
          this.liquid[from] = 0; this.liquid[to] = 0;
          const tx = to % this.w, ty = (to / this.w) | 0;
          this.blocks[to] = T('obsidian');
          this.dirtyTiles.push([x, y, 2, 0], [tx, ty, 2, 0], [tx, ty, 0, T('obsidian')]);
          this.wakeArea(tx, ty);
          return true;
        }
        const realN = Math.min(n, fAmt, 8 - tAmt);
        if (realN <= 0) return false;
        this.liquid[from] = (fAmt - realN) ? (fLava | (fAmt - realN)) : 0;
        this.liquid[to] = (fLava | (tAmt + realN));
        const fx = from % this.w, fy = (from / this.w) | 0;
        const tx = to % this.w, ty = (to / this.w) | 0;
        this.dirtyTiles.push([fx, fy, 2, this.liquid[from]], [tx, ty, 2, this.liquid[to]]);
        this.liquidActive.add(from); this.liquidActive.add(to);
        this.wakeArea(tx, ty);
        return true;
      };
      const canFlow = j => { const b = this.blocks[j]; return !this.tileDef(b).solid; };
      // try down
      if (canFlow(below) && (this.liquid[below] & 0x0f) < 8) { move(i, below, 8); continue; }
      // sideways
      if (amt > 1) {
        const order = this.rng() < 0.5 ? [i - 1, i + 1] : [i + 1, i - 1];
        let moved = false;
        for (const j of order) {
          if (j < 0 || j >= this.liquid.length) continue;
          if (canFlow(j) && (this.liquid[j] & 0x0f) < amt - 1) { moved = move(i, j, Math.ceil((amt - (this.liquid[j] & 0x0f)) / 2)); if (moved) break; }
        }
        if (moved) continue;
      }
      // destroy fragile tiles under liquid
      const bdef = this.tileDef(this.blocks[i]);
      if (bdef.breaksByLiquid) { this.setTile(x, y, 0); }
    }
  }

  simSand() {
    if (!this.sandActive.size) return;
    const active = [...this.sandActive];
    this.sandActive.clear();
    for (const i of active) {
      const b = this.blocks[i];
      if (b !== T('sand') && b !== T('gravel')) continue;
      const below = i + this.w;
      if (below >= this.blocks.length) continue;
      const bb = this.blocks[below];
      if (!this.tileDef(bb).solid && bb !== T('sand') && bb !== T('gravel')) {
        const x = i % this.w, y = (i / this.w) | 0;
        this.setTile(x, y, 0);
        this.setTile(x, y + 1, b);
        this.sandActive.add(below);
      }
    }
  }

  growthTick() {
    // grass spread / seedling growth / herb spawns
    for (let n = 0; n < 30; n++) {
      const x = 5 + (this.rng() * (this.w - 10)) | 0;
      const y = Math.max(2, Math.min(this.h - 2, (this.meta.surface[x] || 50) + ((this.rng() * 8) | 0) - 4));
      const i = this.idx(x, y);
      const b = this.blocks[i];
      if (b === T('dirt')) {
        // spread grass from neighbors
        const nbs = [i - 1, i + 1, i - this.w, i + this.w];
        const above = this.blocks[i - this.w];
        if (!this.tileDef(above).solid) {
          for (const j of nbs) {
            const t = this.blocks[j];
            if (t === T('grass') || t === T('gloomgrass')) { this.setTile(x, y, t); break; }
          }
        }
      } else if (b === T('seedling')) {
        if (this.rng() < 0.3) this.growTree(x, y);
      } else if ((b === T('grass')) && this.rng() < 0.05) {
        if (!this.tileDef(this.blocks[i - this.w]).solid && this.blocks[i - this.w] === 0) {
          this.setTile(x, y - 1, this.rng() < 0.5 ? T('sunpetal') : T('moonbell'));
        }
      }
    }
  }
  growTree(x, y) {
    const th = 6 + (this.rng() * 5 | 0);
    for (let i = 0; i <= th + 2; i++) if (this.block(x, y - i) !== T('air') && i > 0) return;
    this.setTile(x, y, T('treetrunk'));
    for (let i = 1; i <= th; i++) this.setTile(x, y - i, T('treetrunk'));
    for (let dy = -2; dy <= 1; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dy) < 4 && this.block(x + dx, y - th + dy) === T('air')) this.setTile(x + dx, y - th + dy, T('leaves'));
    }
  }

  // ------------------------------------------------------------------- save
  save() {
    try {
      store.writeWorldData(this.meta.id, this.meta, this.blocks, this.walls, this.liquid);
      store.updateWorldIndex(this.meta);
    } catch (err) {
      console.error('world save failed', this.meta.id, err);
    }
  }
}

// ----------------------------------------------------------------- the hub
class WorldHub {
  constructor() {
    this.live = new Map(); // wid -> LiveWorld
    setInterval(() => this.tickAll(), TICK * 1000);
  }
  getLive(wid) {
    if (this.live.has(wid)) return this.live.get(wid);
    const data = store.loadWorldData(wid);
    if (!data) return null;
    const lw = new LiveWorld(data);
    this.live.set(wid, lw);
    console.log('world up:', data.meta.name, `(${wid})`);
    return lw;
  }
  tickAll() {
    for (const [wid, lw] of this.live) {
      try { lw.tick(); } catch (err) { console.error('tick error', wid, err); }
      if (lw.players.size === 0) {
        lw.idleTime = (lw.idleTime || 0) + TICK;
        if (lw.idleTime > 30) {
          lw.save();
          this.live.delete(wid);
          console.log('world down:', wid);
        }
      } else lw.idleTime = 0;
    }
  }
  shutdown() {
    for (const lw of this.live.values()) lw.save();
  }
}

module.exports = { WorldHub, LiveWorld, generateWorld };
