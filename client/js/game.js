/* TerraForge 2 — client game engine: physics, combat, rendering, lighting */
(function () {
  window.TF = window.TF || {};
  const D = window.TF_DEFS;
  const { TILES, WALLS, PHYS, PLAYER, CYCLE, DAY_LENGTH } = D;
  const T = k => TILES[k].id;

  const PROJ = {
    arrow:           { g: 18, speed: 32, life: 3 },
    flaming_arrow:   { g: 18, speed: 32, life: 3, burn: true, light: 0.5 },
    starlight_arrow: { g: 10, speed: 38, life: 3, light: 0.6 },
    bullet:          { g: 0, speed: 55, life: 1.5 },
    ember_bullet:    { g: 0, speed: 55, life: 1.5, burn: true, light: 0.5 },
    spark:           { g: 0, speed: 26, life: 1.2, light: 0.6 },
    amethyst_bolt:   { g: 0, speed: 28, life: 1.5, light: 0.6 },
    sapphire_bolt:   { g: 0, speed: 30, life: 1.5, light: 0.6 },
    ruby_bolt:       { g: 0, speed: 32, life: 1.5, light: 0.6 },
    shadow_orb:      { g: 0, speed: 14, life: 2.5, pierce: 3, light: 0.7 },
    fireball:        { g: 4, speed: 24, life: 2, explode: 2.5, burn: true, light: 0.8 },
    star_rain:       { g: 6, speed: 30, life: 2.5, pierce: 2, light: 0.8 },
    star_slash:      { g: 0, speed: 22, life: 0.8, pierce: 5, light: 0.7 },
    iron_star:       { g: 8, speed: 30, life: 2, pierce: 1 },
    blast_keg:       { g: 22, speed: 16, life: 1.6, fuse: true },
    gloom_bolt:      { g: 0, speed: 13, life: 4, hostile: true, light: 0.6 },
    bone_shard:      { g: 6, speed: 15, life: 4, hostile: true },
    stinger_shot:    { g: 2, speed: 14, life: 4, hostile: true, light: 0.4 },
    fiend_flame:     { g: 0, speed: 14, life: 3.5, hostile: true, burn: true, light: 0.6 },
  };

  const MAP_COLORS = {
    air: null, dirt: '#8a5a2c', stone: '#7a7a85', grass: '#4fb83a', treetrunk: '#7a5530',
    leaves: '#3f9b2f', sand: '#e8d080', sandstone: '#cfa85e', snow: '#eef4ff', ice: '#a8d8f8',
    clay: '#b06a50', mud: '#5a4430', junglegrass: '#35d04f', gloomstone: '#4a3a6a',
    gloomgrass: '#9a5cff', ash: '#4a4248', obsidian: '#2a2438', copper_ore: '#c87533',
    iron_ore: '#c8c8da', silver_ore: '#eef2f8', gold_ore: '#ffd24d', gloomite_ore: '#9a6cff',
    ember_ore: '#ff6a33', planks: '#9a6a3a', stone_brick: '#8a8a95', gray_brick: '#6a6a74',
    glass: '#b8d8e8', chest: '#ffd24d', cloud: '#f4f8ff', hive_block: '#cf9430',
    amber_block: '#ffb830', gravel: '#8f857a', cactus: '#3f9b3f', spikes: '#9aa0ad',
  };

  // ======================================================================
  class Game {
    constructor(join) {
      this.youId = join.youId;
      this.w = join.w; this.h = join.h;
      this.layers = join.layers;
      this.spawnX = join.x; this.spawnY = join.y;
      this.time = join.time; this.crimson = !!join.crimson;
      this.killedBosses = join.killedBosses || [];
      TF.worldCode = join.code;
      this.modTiles = join.modTiles || {};

      this.blocks = null; this.walls = null; this.liquid = null;
      this.ready = false;

      // player
      this.x = this.spawnX; this.y = this.spawnY;
      this.vx = 0; this.vy = 0; this.dir = 1;
      this.maxHp = TF.char.maxHp; this.hp = this.maxHp;
      this.maxMana = TF.char.maxMana; this.mana = this.maxMana;
      this.grounded = false; this.jumps = 0; this.jumpHeld = 0;
      this.wingFuel = 0; this.breath = 10; this.invuln = 0;
      this.dead = false; this.respawnT = 0; this.fallStart = null;
      this.useTimer = 0; this.swingT = 0; this.swingDur = 0; this.swingItem = null;
      this.hitEnemies = new Set();
      this.manaRegenDelay = 0;
      this.buffs = {}; this.statsDirty = true; this.stats = null;
      this.mySpawn = { x: this.spawnX, y: this.spawnY };
      this.paused = false;
      this.pendingSummon = null;

      this.hook = null;        // {x,y,vx,vy,latched}
      this.minion = null;
      this.mineTarget = null;  // {x,y,progress}

      // remote entities
      this.players = new Map();
      for (const p of join.players || []) this.players.set(p.id, Object.assign({ lx: p.x, ly: p.y }, p));
      this.enemies = new Map();
      this.drops = new Map();
      this.npcs = [];
      this.projectiles = [];
      this.particles = [];
      this.texts = [];
      this.bossActive = false;

      this.nearStations = new Set();
      this.stationT = 0;
      this.shake = 0;
      this.saveT = 0;
      this.mapDirty = [];
      this.skyCache = new Int32Array(0);

      this.camX = this.x; this.camY = this.y;
      this.keys = {};
      this.mouse = { x: 0, y: 0, down: false, rdown: false };

      this.netHandlers();
    }

    // ------------------------------------------------------------- helpers
    tileDef(id) { return TILES[id] || (TF.modTileDefs && TF.modTileDefs[id]) || TILES[0]; }
    idx(x, y) { return y * this.w + x; }
    inB(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
    block(x, y) { return this.inB(x, y) ? this.blocks[this.idx(x, y)] : T('stone'); }
    wall(x, y) { return this.inB(x, y) ? this.walls[this.idx(x, y)] : 0; }
    liq(x, y) { return this.inB(x, y) ? this.liquid[this.idx(x, y)] : 0; }
    solid(x, y) { return this.tileDef(this.block(x, y)).solid; }
    platform(x, y) { return this.tileDef(this.block(x, y)).platform; }

    applyWorldBlob(raw) {
      const n = this.w * this.h;
      this.blocks = raw.slice(0, n);
      this.walls = raw.slice(n, 2 * n);
      this.liquid = raw.slice(2 * n, 3 * n);
      this.buildMap();
      this.buildSkyCache();
      this.ready = true;
    }

    buildSkyCache() {
      this.skyCache = new Int32Array(this.w);
      for (let x = 0; x < this.w; x++) {
        let y = 0;
        while (y < this.h && !this.tileDef(this.blocks[this.idx(x, y)]).solid) y++;
        this.skyCache[x] = y;
      }
    }

    // ----------------------------------------------------------------- net
    netHandlers() {
      const N = TF.net;
      N.on('world_blob', raw => this.applyWorldBlob(raw));
      N.on('tiles', m => {
        for (const [x, y, layer, id] of m.edits) {
          if (!this.inB(x, y)) continue;
          const i = this.idx(x, y);
          if (layer === 0) {
            const old = this.blocks[i];
            this.blocks[i] = id;
            if (id === 0 && old !== 0) this.debris(x, y, old);
            // sky cache update
            if (this.skyCache.length) {
              if (!this.tileDef(id).solid && this.skyCache[x] === y) {
                let yy = y; while (yy < this.h && !this.tileDef(this.blocks[this.idx(x, yy)]).solid) yy++;
                this.skyCache[x] = yy;
              } else if (this.tileDef(id).solid && y < this.skyCache[x]) this.skyCache[x] = y;
            }
            if (this.mineTarget && this.mineTarget.x === x && this.mineTarget.y === y) this.mineTarget = null;
          } else if (layer === 1) this.walls[i] = id;
          else this.liquid[i] = id;
          this.mapDirty.push([x, y]);
        }
      });
      N.on('snap', m => {
        const seen = new Set();
        for (const e of m.ents) {
          seen.add(e.id);
          let loc = this.enemies.get(e.id);
          if (!loc) {
            loc = { id: e.id, k: e.k, def: this.mobDef(e.k), x: e.x, y: e.y, vx: 0, vy: 0, dir: 1, hp: e.hp, maxHp: e.mhp, t: Math.random() * 10, flash: 0 };
            this.enemies.set(e.id, loc);
          }
          loc.tx = e.x; loc.ty = e.y; loc.vx = e.vx; loc.vy = e.vy;
          loc.dir = e.dir; loc.hp = e.hp; loc.maxHp = e.mhp;
          if (e.segs) loc.segs = e.segs;
        }
        for (const id of [...this.enemies.keys()]) if (!seen.has(id)) this.enemies.delete(id);
        this.bossActive = [...this.enemies.values()].some(e => e.def && e.def.boss);

        const seenD = new Set();
        for (const d of m.drops) {
          seenD.add(d.id);
          let loc = this.drops.get(d.id);
          if (!loc) { loc = { id: d.id, item: d.item, n: d.n, x: d.x, y: d.y, t: Math.random() * 10 }; this.drops.set(d.id, loc); }
          loc.tx = d.x; loc.ty = d.y; loc.n = d.n;
        }
        for (const id of [...this.drops.keys()]) if (!seenD.has(id)) this.drops.delete(id);

        for (const p of m.players) {
          if (p.id === this.youId) continue;
          let loc = this.players.get(p.id);
          if (!loc) { loc = Object.assign({ lx: p.x, ly: p.y }, p); this.players.set(p.id, loc); }
          Object.assign(loc, p);
        }
      });
      N.on('player_join', m => { this.players.set(m.p.id, Object.assign({ lx: m.p.x, ly: m.p.y }, m.p)); });
      N.on('player_leave', m => this.players.delete(m.id));
      N.on('ent_hit', m => {
        const e = this.enemies.get(m.id);
        if (e) {
          e.hp = m.hp; e.flash = 0.15;
          if (m.from !== this.youId) this.addText(e.x, e.y - 1, String(m.dmg), m.crit ? '#ff8c33' : '#ffd0a0');
        }
      });
      N.on('ent_die', m => {
        const e = this.enemies.get(m.id);
        this.enemies.delete(m.id);
        if (e && !m.silent) {
          this.gore(e.x !== undefined ? e.x : m.x, e.y !== undefined ? e.y : m.y, e.def);
          TF.audio.sfx(e.def && e.def.boss ? 'boss_die' : 'hit');
        }
      });
      N.on('drop_gone', m => {
        const d = this.drops.get(m.id);
        this.drops.delete(m.id);
        if (d && !m.silent && m.by !== this.youId) { /* someone else got it */ }
      });
      N.on('give', m => {
        if (m.swapFrom) TF.ui.consumeItem(m.swapFrom, 1);
        const left = TF.ui.giveItem(m.item, m.n);
        if (left) TF.net.send({ t: 'drop', item: { id: m.item, n: left }, x: this.x, y: this.y, vx: 0, vy: -2 });
        TF.audio.sfx(m.item.includes('coin') ? 'coin' : 'pickup');
      });
      N.on('eproj', m => {
        this.projectiles.push({ kind: m.kind, x: m.x, y: m.y, vx: m.vx, vy: m.vy, dmg: m.dmg, hostile: true, life: (PROJ[m.kind] || {}).life || 3, pierce: 0 });
      });
      N.on('proj', m => {
        if (m.from === this.youId) return;
        this.projectiles.push({ kind: m.kind, x: m.x, y: m.y, vx: m.vx, vy: m.vy, dmg: 0, visual: true, life: (PROJ[m.kind] || {}).life || 2, pierce: 0 });
      });
      N.on('chest', m => {
        if (TF.ui.chest && TF.ui.chest.x === m.x && TF.ui.chest.y === m.y) TF.ui.updateChest(m.x, m.y, m.items);
        else TF.ui.openChest(m.x, m.y, m.items);
      });
      N.on('time', m => { this.time = m.time; this.crimson = m.crimson; });
      N.on('chat', m => TF.ui.addChat(`<${m.from}> ${m.text}`));
      N.on('msg', m => TF.ui.addChat(m.text, m.color));
      N.on('npcs', m => { this.npcs = m.list; });
      N.on('boss_start', m => {
        TF.audio.sfx('roar');
        if (this.pendingSummon) { TF.ui.consumeItem(this.pendingSummon, 1); this.pendingSummon = null; }
      });
      N.on('boss_end', () => { this.bossActive = false; });
      N.on('boom', m => {
        this.explodeFx(m.x, m.y, m.r);
        const d = Math.hypot(this.x - m.x, this.y - m.y);
        if (d < m.r + 2 && this.invuln <= 0 && !this.dead) this.hurt(50 * (1 - d / (m.r + 2)) + 10, 'enemy');
      });
      N.on('quake', m => { this.shake = Math.max(this.shake, 6); });
      N.on('roar', m => TF.audio.sfx('roar'));
      N.on('star', m => { this.addText(m.x, 10, '★', '#ffe45e'); TF.audio.sfx('star'); });
      N.on('err', m => TF.ui.addChat(m.msg, '#f88'));
      N.on('_close', () => { if (TF.game === this && TF.exitToMenu) TF.exitToMenu('Disconnected from world.'); });
    }

    mobDef(k) {
      const reg = TF.mobsReg || TF_MOBS.ENEMIES;
      return reg[k] || { name: k, w: 1.4, h: 1.4, dmg: 10, boss: false };
    }

    // ================================================================ update
    update(dt) {
      if (!this.ready) return;
      this.time = (this.time + dt) % CYCLE;
      if (this.statsDirty) { this.stats = TF.ui.computeStats(); this.statsDirty = false; }
      const st = this.stats;

      // buffs tick
      for (const k of Object.keys(this.buffs)) {
        this.buffs[k] -= dt;
        if (this.buffs[k] <= 0) delete this.buffs[k];
      }
      if (this.buffs.burning) this.dot(8 * dt);
      if (this.buffs.poisoned) this.dot(4 * dt);

      if (this.dead) {
        this.respawnT -= dt;
        TF.ui.showDeath(true, this.respawnT);
        if (this.respawnT <= 0) this.respawn();
        this.updateRemote(dt);
        this.updateParticles(dt);
        return;
      }

      this.updatePlayer(dt, st);
      this.updateHook(dt, st);
      this.updateMinion(dt);
      this.updateUse(dt, st);
      this.updateProjectiles(dt);
      this.updateRemote(dt);
      this.updateDropsMagnet(dt);
      this.updateHazards(dt, st);
      this.updateParticles(dt);

      // stations scan
      this.stationT -= dt;
      if (this.stationT <= 0) {
        this.stationT = 0.5;
        this.scanStations();
        if (TF.ui.invOpen) TF.ui.refresh();
      }

      // mana regen
      this.manaRegenDelay -= dt;
      if (this.manaRegenDelay <= 0 && this.mana < this.effMaxMana()) {
        this.mana = Math.min(this.effMaxMana(), this.mana + (6 + this.effMaxMana() * 0.06) * dt);
      }
      // health regen
      let regen = 0.3 + (st.regen ? 1.5 : 0) + (this.buffs.regeneration ? 2.5 : 0) + (this.buffs.well_fed ? 0.4 : 0);
      this.hp = Math.min(this.maxHp, this.hp + regen * dt);
      if (this.invuln > 0) this.invuln -= dt;

      // chest distance check
      if (TF.ui.chest && (Math.abs(TF.ui.chest.x + 0.5 - this.x) > 6 || Math.abs(TF.ui.chest.y + 0.5 - this.y) > 6)) {
        TF.ui.closeChest();
      }

      // state to server (10Hz)
      this.netT = (this.netT || 0) + dt;
      if (this.netT > 0.1) {
        this.netT = 0;
        TF.net.send({
          t: 'state', x: +this.x.toFixed(2), y: +this.y.toFixed(2), vx: +this.vx.toFixed(1), vy: +this.vy.toFixed(1),
          dir: this.dir, anim: Math.abs(this.vx) > 0.5 ? 1 : 0, hp: Math.round(this.hp), maxHp: this.maxHp,
          defense: this.effDefense(), dead: this.dead, battle: !!this.buffs.battle,
        });
      }
      // autosave character
      this.saveT += dt;
      if (this.saveT > 25) {
        this.saveT = 0;
        TF.char.playTime = (TF.char.playTime || 0) + 25;
        TF.net.send({ t: 'save_char', data: TF.ui.charData() });
      }
      // music
      this.updateMusic();
    }

    effDefense() {
      let d = this.stats ? this.stats.defense : 0;
      if (this.buffs.ironhide) d += 8;
      if (this.buffs.well_fed) d += 2;
      return d;
    }
    effMaxMana() { return Math.min(400, this.maxMana + (this.stats ? this.stats.manaMaxAdd : 0)); }
    dot(dmg) { this.hp -= dmg; if (this.hp <= 0 && !this.dead) this.die(this.buffs.burning ? 'fire' : 'enemy'); }

    inLiquid(lavaOnly) {
      const l = this.liq(Math.floor(this.x), Math.floor(this.y));
      const amt = l & 0x0f;
      if (!amt || amt < 3) return false;
      const lava = !!(l & 0x80);
      return lavaOnly ? lava : true;
    }
    headInLiquid() {
      const l = this.liq(Math.floor(this.x), Math.floor(this.y - 1));
      return (l & 0x0f) >= 5 && !(l & 0x80);
    }

    // ------------------------------------------------------------- player
    updatePlayer(dt, st) {
      const K = this.keys;
      const inWater = this.inLiquid(false);
      const inLava = this.inLiquid(true);
      const speedMul = (st.speedMul || 1) * (this.buffs.swiftness ? 1.25 : 1) * (this.buffs.well_fed ? 1.05 : 1) * (this.buffs.slowed ? 0.5 : 1);
      const runMax = PHYS.runMax * speedMul;

      let move = 0;
      if (K.a || K.ArrowLeft) move -= 1;
      if (K.d || K.ArrowRight) move += 1;
      if (move) {
        this.vx += move * PHYS.runAccel * dt;
        if (Math.abs(this.vx) > runMax) this.vx = Math.sign(this.vx) * runMax;
        if (!this.swingT) this.dir = move;
      } else {
        const f = PHYS.friction * dt * (this.grounded ? 1 : 0.25);
        if (Math.abs(this.vx) <= f) this.vx = 0;
        else this.vx -= Math.sign(this.vx) * f;
      }

      const jumpKey = K[' '] || K.w || K.ArrowUp;
      const liquidFactor = inLava ? PHYS.lavaFactor : inWater ? PHYS.swimFactor : 1;

      if (jumpKey && !this.jumpLock) {
        if (inWater || inLava) { this.vy = -7 * (inLava ? 0.5 : 1); }
        else if (this.grounded || this.coyote > 0) {
          this.vy = -PHYS.jumpV; this.grounded = false; this.coyote = 0; this.jumpLock = true; this.jumpHeld = 0.22;
          TF.audio.sfx('jump');
        } else if (st.doubleJump && this.jumps < 1) {
          this.vy = -PHYS.jumpV * 0.9; this.jumps++; this.jumpLock = true; this.jumpHeld = 0.2;
          this.puff(this.x, this.y + 1.3, '#cfe0ff', 6);
          TF.audio.sfx('jump');
        } else if (st.wings && this.wingFuel > 0) {
          this.vy = Math.max(this.vy - 80 * dt, -11);
          this.wingFuel -= dt;
          if (Math.random() < 0.4) this.puff(this.x, this.y + 1.2, '#ff8c33', 1);
        }
      }
      if (!jumpKey) this.jumpLock = false;
      if (jumpKey && this.jumpHeld > 0) { this.jumpHeld -= dt; this.vy -= PHYS.gravity * 0.55 * dt; }

      // gravity
      let grav = PHYS.gravity * liquidFactor;
      if (jumpKey && st.featherFall && this.vy > 0) grav *= 0.25;
      this.vy = Math.min(PHYS.maxFall * (inWater || inLava ? 0.3 : 1), this.vy + grav * dt);
      if (jumpKey && st.featherFall && this.vy > 4) this.vy = 4;

      this.coyote = (this.coyote || 0) - dt;
      const wasGrounded = this.grounded;
      this.moveAABB(dt);
      if (this.grounded) {
        this.jumps = 0;
        this.wingFuel = 1.4;
        this.coyote = 0.1;
        // fall damage
        if (!wasGrounded && this.fallStart !== null) {
          const fell = this.y - this.fallStart;
          if (fell > 13 && !st.featherFall && !st.wings && !inWater) {
            this.hurt((fell - 13) * 9, 'fall');
            this.shake = 4;
          }
          this.fallStart = null;
        }
      } else if (this.vy > 0 && this.fallStart === null) this.fallStart = this.y;
      else if (this.vy <= 0) this.fallStart = null;
      if (inWater || inLava) this.fallStart = null;

      // breath
      if (this.headInLiquid() && !st.waterBreath) {
        this.breath -= dt;
        if (this.breath <= 0) { this.breath = 0; this.dot(10 * dt); if (this.hp <= 0 && !this.dead) this.die('drown'); }
      } else this.breath = Math.min(10, this.breath + dt * 3);

      // lava burn
      if (inLava && this.invuln <= 0) {
        this.hurt(st.lavaResist ? 12 : 35, 'lava');
        if (!st.noBurn) this.buffs.burning = Math.max(this.buffs.burning || 0, 2);
      }

      // camera
      const targX = this.x, targY = this.y;
      this.camX += (targX - this.camX) * Math.min(1, dt * 10);
      this.camY += (targY - this.camY) * Math.min(1, dt * 10);
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 14);
    }

    moveAABB(dt) {
      const hw = PLAYER.w / 2, hh = PLAYER.h / 2;
      // X
      let nx = this.x + this.vx * dt;
      const dirX = Math.sign(nx - this.x);
      if (dirX) {
        const edge = nx + dirX * hw;
        const tx = Math.floor(edge);
        for (let ty = Math.floor(this.y - hh + 0.05); ty <= Math.floor(this.y + hh - 0.05); ty++) {
          if (this.solid(tx, ty)) { nx = dirX > 0 ? tx - hw - 0.001 : tx + 1 + hw + 0.001; this.vx = 0; break; }
        }
      }
      this.x = Math.max(hw + 1, Math.min(this.w - hw - 1, nx));
      // Y
      let ny = this.y + this.vy * dt;
      const dirY = Math.sign(ny - this.y);
      this.grounded = false;
      if (dirY) {
        const edge = ny + dirY * hh;
        const ty = Math.floor(edge);
        for (let tx = Math.floor(this.x - hw + 0.05); tx <= Math.floor(this.x + hw - 0.05); tx++) {
          const solidHit = this.solid(tx, ty);
          const platHit = dirY > 0 && this.platform(tx, ty) && (this.y + hh) <= ty + 0.3 && !this.keys.s;
          if (solidHit || platHit) {
            ny = dirY > 0 ? ty - hh - 0.001 : ty + 1 + hh + 0.001;
            if (dirY > 0) this.grounded = true;
            this.vy = 0;
            break;
          }
        }
      }
      this.y = Math.max(hh + 1, Math.min(this.h - hh - 1, ny));
    }

    // ------------------------------------------------------------ item use
    updateUse(dt, st) {
      if (this.useTimer > 0) this.useTimer -= dt;
      if (this.swingT > 0) {
        this.swingT -= dt;
        if (this.swingT < 0) this.swingT = 0;
        // melee hit detection during swing
        const def = this.swingItem;
        if (def && (def.type === 'melee' || def.type === 'pick' || def.type === 'axe' || def.type === 'hammer') && def.dmg) {
          const range = def.type === 'melee' ? 3.2 : 2.4;
          for (const e of this.enemies.values()) {
            if (this.hitEnemies.has(e.id)) continue;
            const hit = this.enemyHitCheck(e, range);
            if (hit) {
              this.hitEnemies.add(e.id);
              this.strikeEnemy(e, def, hit.x, hit.y);
            }
          }
        }
      }
      if (TF.ui.chatOpen || this.paused || TF.ui.invOpen && this.mouseOverUI) return;

      if (this.mouse.down && this.useTimer <= 0) this.useHeld(st);
      else if (!this.mouse.down) this.mineCool = 0;
      if (this.mouse.rdown) { this.interact(); this.mouse.rdown = false; }
    }

    enemyHitCheck(e, range) {
      const ed = e.def;
      const checkOne = (ex, ey, w, h) => {
        const dx = ex - this.x, dy = ey - this.y;
        if (Math.abs(dx) > range + w / 2 || Math.abs(dy) > range * 0.8 + h / 2) return null;
        if (dx * this.dir < -w / 2 - 0.5) return null; // must be in front-ish
        return { x: ex, y: ey };
      };
      if (e.segs) {
        let r = checkOne(e.x, e.y, ed.w, ed.h);
        if (r) return r;
        for (const s of e.segs) { r = checkOne(s[0], s[1], 1.8, 1.8); if (r) return r; }
        return null;
      }
      return checkOne(e.x, e.y, ed.w, ed.h);
    }

    strikeEnemy(e, def, hx, hy) {
      const st = this.stats;
      let dmg = def.dmg * (st.dmgMul || 1) * (this.buffs.well_fed ? 1.05 : 1);
      const crit = Math.random() * 100 < (def.crit || 4) + (st.critAdd || 0);
      if (crit) dmg *= 2;
      dmg = Math.round(dmg * (0.9 + Math.random() * 0.2));
      TF.net.send({ t: 'hit', id: e.id, dmg, kb: def.kb || 4, dir: Math.sign(e.x - this.x) || this.dir, crit });
      this.addText(hx, hy - 1, String(Math.max(1, Math.round(dmg - (e.def.defense || 0) / 2))), crit ? '#ff8c33' : '#ffd0a0');
      this.spark(hx, hy, crit ? '#ffd24d' : '#fff', 5);
      if (def.buff === 'poison_hit') { /* visual only client side */ }
      TF.audio.sfx(crit ? 'crit' : 'hit');
      e.flash = 0.15;
    }

    mouseWorld() {
      const z = TF.settings.zoom * 8;
      const cw = TF.canvas.width, chh = TF.canvas.height;
      return {
        x: this.camX + (this.mouse.x - cw / 2) / z,
        y: this.camY + (this.mouse.y - chh / 2) / z,
      };
    }

    useHeld(st) {
      const slot = TF.ui.heldItem();
      const def = TF.ui.heldDef();
      const mw = this.mouseWorld();
      if (!def) { this.punch(mw); return; }
      this.dir = mw.x >= this.x ? 1 : -1;
      const speed = (def.speed || 20) / 60;

      switch (def.type) {
        case 'pick': this.mine(mw, def, 'pick'); break;
        case 'axe': this.mine(mw, def, 'axe'); break;
        case 'hammer': this.mine(mw, def, 'hammer'); break;
        case 'block': this.placeBlock(mw, def, slot); break;
        case 'wall': this.placeWall(mw, def, slot); break;
        case 'melee': this.startSwing(def, speed); this.useTimer = speed; break;
        case 'ranged': this.shoot(def, mw, st); break;
        case 'magic': this.castMagic(def, mw, st); break;
        case 'summon': this.castSummon(def, st); break;
        case 'thrown': this.throwItem(def, mw); break;
        case 'potion': case 'food': this.drink(def); break;
        case 'consumable': this.useConsumable(def); break;
        case 'bucket': this.useBucket(def, mw); break;
        case 'tool': if (def.key === 'warp_crystal') this.warpHome(); this.useTimer = 0.5; break;
        default: this.useTimer = 0.3;
      }
    }

    punch(mw) { this.startSwing({ name: 'fists', dmg: 0, type: 'melee' }, 0.3); this.useTimer = 0.35; }

    startSwing(def, dur) {
      this.swingT = dur; this.swingDur = dur;
      this.swingItem = def;
      this.hitEnemies.clear();
      TF.audio.sfx('swing');
    }

    mine(mw, def, kind) {
      const tx = Math.floor(mw.x), ty = Math.floor(mw.y);
      this.startSwing(def, (def.speed || 20) / 60);
      this.useTimer = (def.speed || 20) / 60;
      if (Math.hypot(mw.x - this.x, mw.y - this.y) > PLAYER.reach) return;

      if (kind === 'hammer') {
        const wid = this.wall(tx, ty);
        if (wid && !this.solid(tx, ty)) {
          TF.net.send({ t: 'tile', x: tx, y: ty, layer: 1, id: 0 });
          TF.audio.sfx('dig');
        }
        return;
      }
      const bid = this.block(tx, ty);
      if (!bid) return;
      const tdef = this.tileDef(bid);
      const isTree = bid === T('treetrunk') || bid === T('leaves') || bid === T('cactus');
      if (kind === 'axe' && !isTree && !tdef.axe) return;
      if (kind === 'pick' && tdef.axe) return;
      if (kind === 'pick' && tdef.pick && def.pick < tdef.pick) {
        this.addText(tx + 0.5, ty, 'too hard!', '#f88');
        return;
      }
      const power = kind === 'axe' ? def.axe : def.pick;
      if (!this.mineTarget || this.mineTarget.x !== tx || this.mineTarget.y !== ty) {
        this.mineTarget = { x: tx, y: ty, progress: 0 };
      }
      this.mineTarget.progress += power;
      this.debris(tx, ty, bid, 2);
      TF.audio.sfx(tdef.axe ? 'chop' : 'dig');
      if (this.mineTarget.progress >= tdef.hardness) {
        TF.net.send({ t: 'tile', x: tx, y: ty, layer: 0, id: 0, pick: def.pick || 0 });
        this.mineTarget = null;
      }
    }

    canPlaceAt(tx, ty) {
      if (!this.inB(tx, ty) || this.block(tx, ty)) return false;
      if (Math.hypot(tx + 0.5 - this.x, ty + 0.5 - this.y) > PLAYER.reach) return false;
      // needs support: adjacent block or wall behind
      return this.block(tx - 1, ty) || this.block(tx + 1, ty) || this.block(tx, ty - 1) ||
             this.block(tx, ty + 1) || this.wall(tx, ty);
    }

    placeBlock(mw, def, slot) {
      const tx = Math.floor(mw.x), ty = Math.floor(mw.y);
      this.useTimer = 0.15;
      if (!this.canPlaceAt(tx, ty)) return;
      let tid = def.tile != null && TILES[def.tile] ? TILES[def.tile].id : def.modTileId;
      if (tid == null) return;
      const tdef = this.tileDef(tid);
      // don't bury yourself
      if (tdef.solid) {
        const hw = PLAYER.w / 2, hh = PLAYER.h / 2;
        if (tx + 1 > this.x - hw && tx < this.x + hw && ty + 1 > this.y - hh && ty < this.y + hh) return;
      }
      // seedlings need grass below
      if (tid === T('seedling')) {
        const below = this.block(tx, ty + 1);
        if (below !== T('grass') && below !== T('junglegrass')) return;
      }
      // non-solid deco needs floor
      if (!tdef.solid && !tdef.platform && tid !== T('torch') && tid !== T('door_closed') && !this.solid(tx, ty + 1)) return;
      TF.net.send({ t: 'tile', x: tx, y: ty, layer: 0, id: tid });
      TF.ui.consumeHeld();
      TF.audio.sfx('place');
      if (tid === T('bed')) {
        this.mySpawn = { x: tx + 0.5, y: ty - 1.5 };
        TF.net.send({ t: 'setspawn', x: this.mySpawn.x, y: this.mySpawn.y });
      }
    }

    placeWall(mw, def, slot) {
      const tx = Math.floor(mw.x), ty = Math.floor(mw.y);
      this.useTimer = 0.12;
      if (!this.inB(tx, ty) || this.wall(tx, ty) || this.solid(tx, ty)) return;
      if (Math.hypot(tx + 0.5 - this.x, ty + 0.5 - this.y) > PLAYER.reach) return;
      const wid = WALLS[def.wall] ? WALLS[def.wall].id : null;
      if (wid == null) return;
      TF.net.send({ t: 'tile', x: tx, y: ty, layer: 1, id: wid });
      TF.ui.consumeHeld();
      TF.audio.sfx('place');
    }

    findAmmo(type) {
      for (let i = 0; i < 50; i++) {
        const s = TF.ui.inv[i];
        if (!s) continue;
        const d = (TF.itemsReg || D.ITEMS)[s.id];
        if (d && d.ammo === type) return d;
      }
      return null;
    }

    shoot(def, mw, st) {
      const ammo = this.findAmmo(def.ammoType);
      if (!ammo) { this.addText(this.x, this.y - 2, 'no ammo!', '#f88'); this.useTimer = 0.3; return; }
      this.useTimer = (def.speed || 20) / 60;
      this.startSwing(def, 0.15);
      TF.ui.consumeItem(ammo.key, 1);
      const kind = ammo.projectile || 'arrow';
      const dmg = (def.dmg + ammo.dmg) * (st.dmgMul || 1);
      const shots = def.key === 'stinger_barrage' ? 3 : 1;
      for (let i = 0; i < shots; i++) {
        this.spawnProj(kind, mw, dmg, def, (shots > 1 ? (i - 1) * 0.12 : 0));
      }
      TF.audio.sfx(def.ammoType === 'bullet' ? 'gun' : 'shoot');
    }

    castMagic(def, mw, st) {
      const cost = Math.ceil(def.mana * (st.manaMul || 1));
      if (this.mana < cost) { this.addText(this.x, this.y - 2, 'no mana!', '#88f'); this.useTimer = 0.3; return; }
      this.mana -= cost;
      this.manaRegenDelay = 1.2;
      this.useTimer = (def.speed || 20) / 60;
      this.startSwing(def, 0.15);
      const dmg = def.dmg * (st.dmgMul || 1);
      if (def.projectile === 'star_rain') {
        for (let i = 0; i < 3; i++) {
          this.projectiles.push({
            kind: 'star_rain', x: mw.x - 4 + i * 4 + Math.random() * 2, y: Math.max(2, mw.y - 18),
            vx: (Math.random() - 0.5) * 3, vy: 26, dmg, friendly: true, life: 2.5, pierce: 2, crit: st.critAdd,
          });
          TF.net.send({ t: 'proj', kind: 'star_rain', x: mw.x - 4 + i * 4, y: Math.max(2, mw.y - 18), vx: 0, vy: 26 });
        }
      } else {
        this.spawnProj(def.projectile, mw, dmg, def, 0);
      }
      TF.audio.sfx('magic');
    }

    castSummon(def, st) {
      const cost = Math.ceil((def.mana || 10) * (st.manaMul || 1));
      if (this.mana < cost) { this.addText(this.x, this.y - 2, 'no mana!', '#88f'); this.useTimer = 0.4; return; }
      this.mana -= cost;
      this.useTimer = 0.6;
      this.minion = {
        kind: def.key === 'drone_whistle' ? 'drone_minion' : 'wisp_minion',
        dmg: def.dmg * (st.dmgMul || 1), x: this.x, y: this.y - 2, vx: 0, vy: 0, atkCd: 0,
      };
      TF.audio.sfx('summon');
      this.puff(this.x, this.y - 2, '#8ac8ff', 10);
    }

    throwItem(def, mw) {
      this.useTimer = (def.speed || 20) / 60;
      this.startSwing(def, 0.15);
      TF.ui.consumeHeld();
      this.spawnProj(def.projectile, mw, def.dmg, def, 0);
      TF.audio.sfx('swing');
    }

    spawnProj(kind, mw, dmg, srcDef, spreadAdd) {
      const pd = PROJ[kind] || { speed: 30, g: 0, life: 2 };
      const a = Math.atan2(mw.y - (this.y - 0.5), mw.x - this.x) + (spreadAdd || 0);
      const p = {
        kind, x: this.x + this.dir * 0.8, y: this.y - 0.5,
        vx: Math.cos(a) * pd.speed, vy: Math.sin(a) * pd.speed,
        dmg: Math.round(dmg), friendly: true, life: pd.life, pierce: pd.pierce || 0,
        crit: (srcDef.crit || 4) + (this.stats.critAdd || 0), burn: pd.burn,
      };
      this.projectiles.push(p);
      TF.net.send({ t: 'proj', kind, x: p.x, y: p.y, vx: p.vx, vy: p.vy });
    }

    drink(def) {
      if (def.heal && this.buffs.potion_sick) { this.addText(this.x, this.y - 2, 'potion cooldown!', '#f88'); this.useTimer = 0.3; return; }
      this.useTimer = 0.5;
      if (def.heal) { this.hp = Math.min(this.maxHp, this.hp + def.heal); this.buffs.potion_sick = 30; this.addText(this.x, this.y - 2, '+' + def.heal, '#5f5'); }
      if (def.healMana) { this.mana = Math.min(this.effMaxMana(), this.mana + def.healMana); }
      if (def.buff) this.buffs[def.buff] = def.buffTime || 120;
      TF.ui.consumeHeld();
      TF.audio.sfx(def.type === 'food' ? 'eat' : 'drink');
    }

    useConsumable(def) {
      this.useTimer = 0.5;
      if (def.key === 'vitality_geode') {
        if (this.maxHp >= 400) { this.addText(this.x, this.y - 2, 'max health!', '#f88'); return; }
        this.maxHp += 20; this.hp += 20;
        TF.ui.consumeHeld();
        TF.net.send({ t: 'flag', k: 'geode' });
        this.addText(this.x, this.y - 2, '+20 max HP', '#f55');
        TF.audio.sfx('heal');
      } else if (def.key === 'starbloom') {
        if (this.maxMana >= 200) { this.addText(this.x, this.y - 2, 'max mana!', '#88f'); return; }
        this.maxMana += 20;
        TF.ui.consumeHeld();
        this.addText(this.x, this.y - 2, '+20 max mana', '#6af');
        TF.audio.sfx('magic');
      } else if ((TF.mobsReg && Object.values(TF_MOBS.BOSSES).some(b => b.summon === def.key)) || Object.values(TF_MOBS.BOSSES).some(b => b.summon === def.key)) {
        const boss = Object.values(TF_MOBS.BOSSES).find(b => b.summon === def.key);
        this.pendingSummon = def.key;
        TF.net.send({ t: 'summon', boss: boss.key });
        setTimeout(() => { this.pendingSummon = null; }, 2500);
      }
    }

    useBucket(def, mw) {
      this.useTimer = 0.35;
      const tx = Math.floor(mw.x), ty = Math.floor(mw.y);
      if (Math.hypot(mw.x - this.x, mw.y - this.y) > PLAYER.reach) return;
      if (def.key === 'empty_bucket') TF.net.send({ t: 'liquid', x: tx, y: ty, kind: 'scoop' });
      else if (def.key === 'water_bucket') TF.net.send({ t: 'liquid', x: tx, y: ty, kind: 'pour_water' });
      else if (def.key === 'lava_bucket') TF.net.send({ t: 'liquid', x: tx, y: ty, kind: 'pour_lava' });
    }

    warpHome() {
      this.puff(this.x, this.y, '#b06aff', 14);
      this.x = this.mySpawn.x; this.y = this.mySpawn.y;
      this.vx = this.vy = 0;
      this.puff(this.x, this.y, '#b06aff', 14);
      TF.audio.sfx('teleport');
    }

    interact() {
      const mw = this.mouseWorld();
      const tx = Math.floor(mw.x), ty = Math.floor(mw.y);
      if (Math.hypot(mw.x - this.x, mw.y - this.y) > PLAYER.reach + 1) return;
      // NPC?
      for (const n of this.npcs) {
        if (Math.abs(n.x - mw.x) < 1.4 && Math.abs(n.y - mw.y) < 2) { TF.ui.openNpc(n.k); return; }
      }
      const bid = this.block(tx, ty);
      if (bid === T('chest')) { TF.net.send({ t: 'chest_open', x: tx, y: ty }); return; }
      if (bid === T('door_closed') || bid === T('door_open')) { TF.net.send({ t: 'door', x: tx, y: ty }); TF.audio.sfx('door'); return; }
      if (bid === T('bed')) {
        this.mySpawn = { x: tx + 0.5, y: ty - 1.5 };
        TF.net.send({ t: 'setspawn', x: this.mySpawn.x, y: this.mySpawn.y });
        return;
      }
    }

    fireHook() {
      const hk = TF.ui.equip.hook;
      if (!hk) return;
      const range = hk.id === 'gloom_grapnel' ? 28 : 18;
      const mw = this.mouseWorld();
      const a = Math.atan2(mw.y - this.y, mw.x - this.x);
      this.hook = { x: this.x, y: this.y, vx: Math.cos(a) * 38, vy: Math.sin(a) * 38, latched: false, range, sx: this.x, sy: this.y };
      TF.audio.sfx('grapple');
    }

    updateHook(dt, st) {
      const hk = this.hook;
      if (!hk) return;
      if (!hk.latched) {
        hk.x += hk.vx * dt; hk.y += hk.vy * dt;
        if (Math.hypot(hk.x - this.x, hk.y - this.y) > hk.range) { this.hook = null; return; }
        if (this.solid(Math.floor(hk.x), Math.floor(hk.y))) { hk.latched = true; TF.audio.sfx('place'); }
      } else {
        const dx = hk.x - this.x, dy = hk.y - this.y;
        const d = Math.hypot(dx, dy);
        if (d < 1.6) { this.vx *= 0.4; this.vy = 0; return; }
        this.vx = dx / d * 24;
        this.vy = dy / d * 24;
        this.fallStart = null;
      }
    }

    updateMinion(dt) {
      const m = this.minion;
      if (!m) return;
      m.atkCd -= dt;
      // pick target
      let target = null, bd = 24;
      for (const e of this.enemies.values()) {
        const d = Math.hypot(e.x - this.x, e.y - this.y);
        if (d < bd) { bd = d; target = e; }
      }
      const tx = target ? target.x : this.x - this.dir * 1.6;
      const ty = target ? target.y : this.y - 2.2;
      m.vx += (tx - m.x) * 6 * dt; m.vy += (ty - m.y) * 6 * dt;
      m.vx *= 0.93; m.vy *= 0.93;
      m.x += m.vx * dt; m.y += m.vy * dt;
      if (target && m.atkCd <= 0 && Math.abs(target.x - m.x) < target.def.w / 2 + 0.8 && Math.abs(target.y - m.y) < target.def.h / 2 + 0.8) {
        m.atkCd = 0.5;
        TF.net.send({ t: 'hit', id: target.id, dmg: Math.round(m.dmg), kb: 2, dir: Math.sign(target.x - m.x) || 1, crit: false });
        this.addText(target.x, target.y - 1, String(Math.round(m.dmg)), '#a0e0ff');
        this.spark(target.x, target.y, '#8ac8ff', 3);
      }
    }

    // ---------------------------------------------------------- projectiles
    updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        const pd = PROJ[p.kind] || {};
        p.life -= dt;
        p.vy += (pd.g || 0) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        let kill = p.life <= 0;
        // tile collision
        if (!kill && this.solid(Math.floor(p.x), Math.floor(p.y))) {
          kill = true;
          if (p.kind === 'blast_keg' && p.friendly) TF.net.send({ t: 'explode', x: Math.floor(p.x), y: Math.floor(p.y - 0.5), r: 4 });
          if (pd.explode && p.friendly) this.projExplode(p);
        }
        // hostile hits me
        if (!kill && p.hostile && !this.dead && this.invuln <= 0) {
          if (Math.abs(p.x - this.x) < PLAYER.w / 2 + 0.3 && Math.abs(p.y - this.y) < PLAYER.h / 2 + 0.3) {
            this.hurt(p.dmg, 'enemy');
            if (pd.burn && !this.stats.noBurn) this.buffs.burning = 3;
            kill = true;
          }
        }
        // friendly hits enemies
        if (!kill && p.friendly && p.dmg) {
          for (const e of this.enemies.values()) {
            let hit = Math.abs(p.x - e.x) < e.def.w / 2 + 0.4 && Math.abs(p.y - e.y) < e.def.h / 2 + 0.4;
            if (!hit && e.segs) {
              for (const s of e.segs) if (Math.abs(p.x - s[0]) < 1.2 && Math.abs(p.y - s[1]) < 1.2) { hit = true; break; }
            }
            if (hit && !(p.hitSet && p.hitSet.has(e.id))) {
              const crit = Math.random() * 100 < (p.crit || 4);
              const dmg = Math.round(p.dmg * (crit ? 2 : 1) * (0.9 + Math.random() * 0.2));
              TF.net.send({ t: 'hit', id: e.id, dmg, kb: 3, dir: Math.sign(p.vx) || 1, crit });
              this.addText(e.x, e.y - 1, String(Math.max(1, Math.round(dmg - (e.def.defense || 0) / 2))), crit ? '#ff8c33' : '#ffd0a0');
              this.spark(p.x, p.y, '#fff', 4);
              TF.audio.sfx(crit ? 'crit' : 'hit');
              e.flash = 0.15;
              if (pd.explode) { this.projExplode(p); kill = true; break; }
              p.hitSet = p.hitSet || new Set();
              p.hitSet.add(e.id);
              if (p.pierce > 0) p.pierce--;
              else { kill = true; break; }
            }
          }
        }
        if (pd.light && Math.random() < 0.5) this.spark(p.x, p.y, TF.assets.projSprite(p.kind)._glow || '#fff', 1, 0.2);
        if (kill) {
          if (p.kind === 'blast_keg' && p.friendly && p.life <= 0) TF.net.send({ t: 'explode', x: Math.floor(p.x), y: Math.floor(p.y), r: 4 });
          this.projectiles.splice(i, 1);
        }
      }
    }
    projExplode(p) {
      this.explodeFx(p.x, p.y, 2);
      for (const e of this.enemies.values()) {
        if (Math.hypot(e.x - p.x, e.y - p.y) < 3.5 && !(p.hitSet && p.hitSet.has(e.id))) {
          TF.net.send({ t: 'hit', id: e.id, dmg: Math.round(p.dmg * 0.7), kb: 4, dir: Math.sign(e.x - p.x) || 1, crit: false });
        }
      }
    }

    // ------------------------------------------------------------ remote
    updateRemote(dt) {
      // enemies: interpolate + local contact damage
      for (const e of this.enemies.values()) {
        e.t += dt;
        if (e.flash > 0) e.flash -= dt;
        if (e.tx !== undefined) {
          const k = Math.min(1, dt * 12);
          e.x += (e.tx + e.vx * 0.05 - e.x) * k;
          e.y += (e.ty + e.vy * 0.05 - e.y) * k;
        }
        if (!this.dead && this.invuln <= 0 && e.def.dmg) {
          let touching = Math.abs(e.x - this.x) < (e.def.w + PLAYER.w) / 2 && Math.abs(e.y - this.y) < (e.def.h + PLAYER.h) / 2;
          if (!touching && e.segs) {
            for (const s of e.segs) if (Math.abs(s[0] - this.x) < (1.8 + PLAYER.w) / 2 && Math.abs(s[1] - this.y) < (1.8 + PLAYER.h) / 2) { touching = true; break; }
          }
          if (touching) {
            this.hurt(e.def.dmg, 'enemy');
            const kb = this.stats.noKb ? 0 : 9;
            this.vx = Math.sign(this.x - e.x) * kb;
            this.vy = -kb * 0.6;
          }
        }
      }
      // other players interpolate
      for (const p of this.players.values()) {
        const k = Math.min(1, dt * 10);
        p.lx += (p.x - p.lx) * k;
        p.ly += (p.y - p.ly) * k;
      }
      // drops interpolate
      for (const d of this.drops.values()) {
        d.t += dt;
        const k = Math.min(1, dt * 10);
        if (d.tx !== undefined) { d.x += (d.tx - d.x) * k; d.y += (d.ty - d.y) * k; }
      }
    }

    updateDropsMagnet(dt) {
      if (this.dead) return;
      for (const d of this.drops.values()) {
        const dx = d.x - this.x, dy = d.y - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1.6) {
          if (!d.requested || d.requested < performance.now() - 1000) {
            d.requested = performance.now();
            TF.net.send({ t: 'pickup', id: d.id });
          }
        } else if (dist < 3.5) {
          d.x -= dx / dist * 8 * dt;
          d.y -= dy / dist * 8 * dt;
        }
      }
    }

    updateHazards(dt, st) {
      if (this.dead || this.invuln > 0) return;
      const hw = PLAYER.w / 2, hh = PLAYER.h / 2;
      for (let ty = Math.floor(this.y - hh); ty <= Math.floor(this.y + hh); ty++) {
        for (let tx = Math.floor(this.x - hw); tx <= Math.floor(this.x + hw + 0.2); tx++) {
          const def = this.tileDef(this.block(tx, ty));
          if (def.touchDamage) {
            this.hurt(def.touchDamage, 'spike');
            return;
          }
          if (this.block(tx, ty) === T('web')) this.buffs.slowed = 0.6;
        }
      }
      // also tiles below feet
      for (let tx = Math.floor(this.x - hw); tx <= Math.floor(this.x + hw + 0.2); tx++) {
        const def = this.tileDef(this.block(tx, Math.floor(this.y + hh + 0.1)));
        if (def.touchDamage && this.grounded) { this.hurt(def.touchDamage, 'spike'); return; }
      }
    }

    hurt(raw, cause) {
      if (this.invuln > 0 || this.dead) return;
      const dmg = Math.max(1, Math.round(raw - this.effDefense() / 2));
      this.hp -= dmg;
      this.invuln = PLAYER.invulnSec;
      this.addText(this.x, this.y - 2, String(dmg), '#ff5050');
      this.spark(this.x, this.y, '#c03030', 8);
      TF.audio.sfx('hurt');
      this.shake = Math.max(this.shake, 2);
      if (this.hp <= 0) this.die(cause);
    }

    die(cause) {
      this.dead = true;
      this.hp = 0;
      this.respawnT = PLAYER.respawnSec;
      TF.net.send({ t: 'died', cause });
      // drop half your coins
      const coins = TF.ui.coinTotal();
      const lose = Math.floor(coins / 2);
      if (lose > 0) {
        TF.ui.spendCoins(lose);
        let rest = lose;
        const denominations = [['gold_coin', 10000], ['silver_coin', 100], ['copper_coin', 1]];
        for (const [id, v] of denominations) {
          const n = Math.floor(rest / v); rest -= n * v;
          if (n) TF.net.send({ t: 'drop', item: { id, n }, x: this.x, y: this.y, vx: (Math.random() - 0.5) * 6, vy: -5 });
        }
        TF.ui.addChat('You dropped ' + TF.ui.fmtCoins(lose) + '!', '#fa6');
      }
      this.gore(this.x, this.y, { w: 1.4, h: 2.8 });
      TF.audio.sfx('death');
      TF.ui.showDeath(true, this.respawnT);
    }

    respawn() {
      this.dead = false;
      this.hp = this.maxHp;
      this.mana = this.effMaxMana();
      this.x = this.mySpawn.x; this.y = this.mySpawn.y;
      this.vx = this.vy = 0;
      this.invuln = 2;
      this.buffs = {};
      TF.ui.showDeath(false);
      TF.net.send({ t: 'respawn' });
    }

    healFull() { this.hp = this.maxHp; }

    dropItem(id, n) {
      TF.net.send({ t: 'drop', item: { id, n }, x: this.x, y: this.y - 0.5, vx: this.dir * 7, vy: -3 });
    }

    scanStations() {
      this.nearStations = new Set();
      const cx = Math.floor(this.x), cy = Math.floor(this.y);
      for (let y = cy - 5; y <= cy + 5; y++) for (let x = cx - 6; x <= cx + 6; x++) {
        const def = this.tileDef(this.block(x, y));
        if (def.station) this.nearStations.add(def.station);
      }
    }

    updateMusic() {
      let track;
      if (this.bossActive) track = 'boss';
      else if (this.y >= this.layers.hellY) track = 'underworld';
      else if (this.y > this.layers.dirtEnd) track = 'underground';
      else track = (this.time >= DAY_LENGTH) ? 'night' : 'day';
      TF.audio.setMusic(track);
    }

    // ============================================================ particles
    addText(x, y, str, color) {
      this.texts.push({ x, y, str, color, life: 1.1, vy: -3 });
      if (this.texts.length > 60) this.texts.shift();
    }
    spark(x, y, color, n, life) {
      if (!TF.settings.particles) return;
      for (let i = 0; i < n; i++) {
        this.particles.push({
          x, y, vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10 - 2,
          color, life: life || (0.3 + Math.random() * 0.3), size: 2, g: 16,
        });
      }
    }
    puff(x, y, color, n) {
      if (!TF.settings.particles) return;
      for (let i = 0; i < n; i++) {
        this.particles.push({
          x, y, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 4 - 1,
          color, life: 0.4 + Math.random() * 0.4, size: 3, g: -2,
        });
      }
    }
    debris(x, y, tileId, n) {
      if (!TF.settings.particles) return;
      const key = this.tileDef(tileId).key;
      const colors = { grass: '#4fb83a', junglegrass: '#35d04f' };
      const col = colors[key] || (TF.assets && MAP_COLORS[key]) || '#8a5a2c';
      for (let i = 0; i < (n || 6); i++) {
        this.particles.push({
          x: x + Math.random(), y: y + Math.random(),
          vx: (Math.random() - 0.5) * 8, vy: -Math.random() * 8,
          color: col, life: 0.4 + Math.random() * 0.4, size: 2, g: 30,
        });
      }
    }
    gore(x, y, def) {
      if (!TF.settings.particles) return;
      for (let i = 0; i < 14; i++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * (def.w || 1), y: y + (Math.random() - 0.5) * (def.h || 1),
          vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 12,
          color: Math.random() < 0.5 ? '#8a2020' : '#c03030', life: 0.6 + Math.random() * 0.5, size: 2.5, g: 30,
        });
      }
    }
    explodeFx(x, y, r) {
      this.shake = Math.max(this.shake, 7);
      TF.audio.sfx('explode');
      if (!TF.settings.particles) return;
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2, sp = Math.random() * r * 6;
        this.particles.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          color: ['#ff8c33', '#ffd24d', '#888', '#555'][Math.floor(Math.random() * 4)],
          life: 0.5 + Math.random() * 0.5, size: 3, g: 6,
        });
      }
    }
    updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        p.vy += (p.g || 0) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      for (let i = this.texts.length - 1; i >= 0; i--) {
        const t = this.texts[i];
        t.life -= dt; t.y += t.vy * dt;
        if (t.life <= 0) this.texts.splice(i, 1);
      }
    }

    // ============================================================== render
    skyLightLevel() {
      const t = this.time;
      const dusk = DAY_LENGTH, dawnEnd = 40, duskLen = 50;
      if (t < dawnEnd) return 0.25 + 0.75 * (t / dawnEnd);
      if (t < dusk - duskLen) return 1;
      if (t < dusk) return 1 - 0.85 * ((t - (dusk - duskLen)) / duskLen);
      const nt = t - dusk;
      const nightLen = CYCLE - dusk;
      if (nt > nightLen - 40) return 0.15 + 0.1 * ((nt - (nightLen - 40)) / 40);
      return 0.15;
    }

    render(ctx, W, H) {
      if (!this.ready) {
        ctx.fillStyle = '#0a0e1e'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#fff'; ctx.font = '20px monospace'; ctx.textAlign = 'center';
        ctx.fillText('Receiving world...', W / 2, H / 2);
        return;
      }
      const z = TF.settings.zoom * 8;
      const shx = this.shake ? (Math.random() - 0.5) * this.shake : 0;
      const shy = this.shake ? (Math.random() - 0.5) * this.shake : 0;
      const camX = this.camX + shx / z, camY = this.camY + shy / z;
      const x0 = Math.floor(camX - W / 2 / z) - 1, x1 = Math.ceil(camX + W / 2 / z) + 1;
      const y0 = Math.floor(camY - H / 2 / z) - 1, y1 = Math.ceil(camY + H / 2 / z) + 1;
      const px = (wx) => Math.round((wx - camX) * z + W / 2);
      const py = (wy) => Math.round((wy - camY) * z + H / 2);

      this.renderSky(ctx, W, H, camX, camY);

      // light map
      const light = this.computeLight(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      const lw = x1 - x0 + 1;

      // walls + blocks + liquid
      for (let ty = Math.max(0, y0); ty <= Math.min(this.h - 1, y1); ty++) {
        for (let tx = Math.max(0, x0); tx <= Math.min(this.w - 1, x1); tx++) {
          const i = this.idx(tx, ty);
          const li = light[(ty - y0) * lw + (tx - x0)];
          if (li <= 0.02) continue;
          const sx = px(tx), sy = py(ty);
          const wid = this.walls[i];
          const bid = this.blocks[i];
          if (wid && (!bid || !this.tileDef(bid).solid || this.tileDef(bid).transparent)) {
            ctx.drawImage(TF.assets.wallTex(wid), sx, sy, z, z);
          }
          if (bid) {
            const def = this.tileDef(bid);
            if (bid === T('chest') || def.station || bid === T('bed') || bid === T('table')) {
              // draw with slight overflow upward for furniture look
              ctx.drawImage(TF.assets.tileTex(bid), sx, sy, z, z);
            } else if (bid === T('door_closed') || bid === T('door_open')) {
              ctx.drawImage(TF.assets.tileTex(bid), sx, sy, z, z);
            } else {
              ctx.drawImage(TF.assets.tileTex(bid), sx, sy, z, z);
              // edge highlight / shade for solid blocks
              if (def.solid && !def.platform) {
                if (!this.solid(tx, ty - 1)) { ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(sx, sy, z, Math.max(1, z / 8)); }
                if (!this.solid(tx, ty + 1)) { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(sx, sy + z - Math.max(1, z / 8), z, Math.max(1, z / 8)); }
              }
            }
          }
          const lq = this.liquid[i];
          const amt = lq & 0x0f;
          if (amt) {
            const lava = lq & 0x80;
            const fill = amt / 8;
            const hpx = Math.max(2, Math.round(z * fill));
            ctx.fillStyle = lava ? 'rgba(255,90,30,0.85)' : 'rgba(40,90,200,0.62)';
            ctx.fillRect(sx, sy + z - hpx, z, hpx);
            if (lava) { ctx.fillStyle = 'rgba(255,220,80,0.5)'; ctx.fillRect(sx, sy + z - hpx, z, 2); }
            else { ctx.fillStyle = 'rgba(180,220,255,0.4)'; ctx.fillRect(sx, sy + z - hpx, z, 1); }
          }
        }
      }

      // mining cracks
      if (this.mineTarget) {
        const mt = this.mineTarget;
        const def = this.tileDef(this.block(mt.x, mt.y));
        const frac = Math.min(1, mt.progress / def.hardness);
        const sx = px(mt.x), sy = py(mt.y);
        ctx.strokeStyle = `rgba(0,0,0,${0.3 + frac * 0.5})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const r = srandCracks(mt.x * 7 + mt.y * 13);
        for (let c = 0; c < Math.ceil(frac * 5); c++) {
          ctx.moveTo(sx + r[c * 4] * z, sy + r[c * 4 + 1] * z);
          ctx.lineTo(sx + r[c * 4 + 2] * z, sy + r[c * 4 + 3] * z);
        }
        ctx.stroke();
      }

      // placement ghost
      const heldDef = TF.ui.heldDef();
      if (heldDef && (heldDef.type === 'block' || heldDef.type === 'wall') && !this.mouseOverUI) {
        const mw = this.mouseWorld();
        const tx = Math.floor(mw.x), ty = Math.floor(mw.y);
        if (Math.hypot(mw.x - this.x, mw.y - this.y) <= PLAYER.reach) {
          ctx.globalAlpha = 0.45;
          if (heldDef.type === 'block' && heldDef.tile && TILES[heldDef.tile]) ctx.drawImage(TF.assets.tileTex(TILES[heldDef.tile].id), px(tx), py(ty), z, z);
          else if (heldDef.wall && WALLS[heldDef.wall]) ctx.drawImage(TF.assets.wallTex(WALLS[heldDef.wall].id), px(tx), py(ty), z, z);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.strokeRect(px(tx) + 0.5, py(ty) + 0.5, z - 1, z - 1);
        }
      }

      // drops
      for (const d of this.drops.values()) {
        const icon = TF.assets.itemIcon(d.item);
        const bob = Math.sin(d.t * 3) * 0.1;
        const s = z * 0.8;
        ctx.drawImage(icon, px(d.x - 0.4), py(d.y - 0.4 + bob), s, s);
      }

      // hook chain
      if (this.hook) {
        ctx.strokeStyle = '#9aa0ad'; ctx.lineWidth = Math.max(1, z / 10);
        ctx.beginPath();
        ctx.moveTo(px(this.x), py(this.y));
        ctx.lineTo(px(this.hook.x), py(this.hook.y));
        ctx.stroke();
        ctx.drawImage(TF.assets.projSprite('hook'), px(this.hook.x) - z / 4, py(this.hook.y) - z / 4, z / 2, z / 2);
      }

      // npcs
      for (const n of this.npcs) this.drawHumanoid(ctx, TF.assets.npcSprite(n.k), n.x, n.y, n.dir, -1, z, px, py, false);
      // other players
      for (const p of this.players.values()) {
        if (p.dead) continue;
        const sp = TF.assets.playerSprite(p.appearance, null);
        this.drawHumanoid(ctx, sp, p.lx, p.ly, p.dir, p.anim ? performance.now() / 90 : -1, z, px, py, false);
        ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(z * 0.55)}px sans-serif`; ctx.textAlign = 'center';
        ctx.fillText(p.name, px(p.lx), py(p.ly - 2.1));
        const frac = Math.max(0, p.hp / p.maxHp);
        if (frac < 1) {
          ctx.fillStyle = '#400'; ctx.fillRect(px(p.lx - 0.8), py(p.ly - 1.9), z * 1.6, 3);
          ctx.fillStyle = '#e33'; ctx.fillRect(px(p.lx - 0.8), py(p.ly - 1.9), z * 1.6 * frac, 3);
        }
      }
      // enemies
      for (const e of this.enemies.values()) this.drawEnemy(ctx, e, z, px, py);
      // minion
      if (this.minion) {
        const m = this.minion;
        const sp = TF.assets.projSprite(m.kind);
        const s = z * 0.9;
        ctx.drawImage(sp, px(m.x) - s / 2, py(m.y) - s / 2 + Math.sin(performance.now() / 200) * 2, s, s);
      }
      // me
      if (!this.dead) {
        if (this.invuln > 0 && Math.floor(performance.now() / 80) % 2 === 0) ctx.globalAlpha = 0.4;
        const armor = {
          head: TF.ui.equip.head ? itemPal(TF.ui.equip.head.id) : null,
          body: TF.ui.equip.body ? itemPal(TF.ui.equip.body.id) : null,
          legs: TF.ui.equip.legs ? itemPal(TF.ui.equip.legs.id) : null,
        };
        const sp = TF.assets.playerSprite(TF.char.appearance, (armor.head || armor.body || armor.legs) ? armor : null);
        const walking = Math.abs(this.vx) > 0.5 && this.grounded;
        this.drawHumanoid(ctx, sp, this.x, this.y, this.dir, walking ? performance.now() / 90 : (this.grounded ? -1 : -2), z, px, py, true);
        ctx.globalAlpha = 1;
      }
      // projectiles
      for (const p of this.projectiles) {
        const sp = TF.assets.projSprite(p.kind);
        const s = z / 8;
        ctx.save();
        ctx.translate(px(p.x), py(p.y));
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.drawImage(sp, -sp.width * s / 2, -sp.height * s / 2, sp.width * s, sp.height * s);
        ctx.restore();
      }
      // particles
      for (const p of this.particles) {
        ctx.globalAlpha = Math.min(1, p.life * 2.5);
        ctx.fillStyle = p.color;
        const s = p.size * z / 16;
        ctx.fillRect(px(p.x) - s / 2, py(p.y) - s / 2, s, s);
      }
      ctx.globalAlpha = 1;

      // lighting overlay
      for (let ty = Math.max(0, y0); ty <= Math.min(this.h - 1, y1); ty++) {
        for (let tx = Math.max(0, x0); tx <= Math.min(this.w - 1, x1); tx++) {
          const li = light[(ty - y0) * lw + (tx - x0)];
          if (li >= 0.99) continue;
          ctx.fillStyle = `rgba(2,2,8,${(1 - li).toFixed(2)})`;
          ctx.fillRect(px(tx), py(ty), z, z);
        }
      }

      // damage texts
      ctx.textAlign = 'center';
      for (const t of this.texts) {
        ctx.globalAlpha = Math.min(1, t.life * 2);
        ctx.font = `bold ${Math.round(z * 0.6)}px sans-serif`;
        ctx.fillStyle = '#000';
        ctx.fillText(t.str, px(t.x) + 1, py(t.y) + 1);
        ctx.fillStyle = t.color;
        ctx.fillText(t.str, px(t.x), py(t.y));
      }
      ctx.globalAlpha = 1;

      this.renderHUD(ctx, W, H);
    }

    drawHumanoid(ctx, sp, x, y, dir, animT, z, px, py, isMe) {
      const s = z / 8; // 1 art px
      const w = sp.w * s, h = sp.h * s;
      const sx = px(x) - w / 2, sy = py(y) - h / 2;
      ctx.save();
      if (dir < 0) { ctx.translate(px(x), 0); ctx.scale(-1, 1); ctx.translate(-px(x), 0); }
      let frame;
      const swinging = isMe && this.swingT > 0;
      if (animT === -2) frame = swinging ? sp.noArmJump : sp.jump;
      else if (animT === -1) frame = swinging ? sp.noArm : sp.idle;
      else {
        const fi = Math.floor(animT) % 4;
        frame = (swinging ? sp.walkNoArm : sp.walk)[fi];
      }
      ctx.drawImage(frame, sx, sy, w, h);
      // swing arm + item
      if (swinging && this.swingItem) {
        const prog = 1 - this.swingT / this.swingDur;
        const ang = -2.2 + prog * 3.4; // radians relative to down
        const shoulderX = px(x) + 1 * s, shoulderY = sy + 11 * s;
        ctx.save();
        ctx.translate(shoulderX, shoulderY);
        ctx.rotate(ang);
        // arm
        ctx.fillStyle = sp.armColor;
        ctx.fillRect(-1.5 * s, 0, 3 * s, 6 * s);
        ctx.fillStyle = sp.skinColor;
        ctx.fillRect(-1.5 * s, 5 * s, 3 * s, 2 * s);
        // item
        if (this.swingItem.key) {
          const icon = TF.assets.itemIcon(this.swingItem.key);
          ctx.rotate(0.7);
          ctx.drawImage(icon, -2 * s, -16 * s + 4 * s, 16 * s, 16 * s);
        }
        ctx.restore();
      }
      ctx.restore();
    }

    drawEnemy(ctx, e, z, px, py) {
      const def = e.def;
      const s = z / 8;
      if (e.segs) { // worm: tail first
        const body = TF.assets.mobSprite('maw_body');
        for (let i = e.segs.length - 1; i >= 0; i--) {
          const seg = e.segs[i];
          ctx.drawImage(body, px(seg[0]) - body.width * s / 2, py(seg[1]) - body.height * s / 2, body.width * s, body.height * s);
        }
        const head = TF.assets.mobSprite('maw_head');
        ctx.save();
        ctx.translate(px(e.x), py(e.y));
        ctx.rotate(Math.atan2(e.vy, e.vx));
        ctx.drawImage(head, -head.width * s / 2, -head.height * s / 2, head.width * s, head.height * s);
        ctx.restore();
      } else {
        const sp = TF.assets.mobSprite(e.k);
        let w = sp.width * s, h = sp.height * s;
        // hop squash
        const ai = def.ai || '';
        if (ai === 'hopper' || e.k === 'king_gloop') {
          const sq = 1 + Math.max(-0.25, Math.min(0.25, -e.vy * 0.02));
          h *= sq; w *= (2 - sq);
        }
        const bob = (ai === 'flyer' || ai === 'bat' || ai === 'wisp' || def.boss) ? Math.sin(e.t * 4) * z * 0.08 : 0;
        ctx.save();
        if (e.dir < 0) { ctx.translate(px(e.x), 0); ctx.scale(-1, 1); ctx.translate(-px(e.x), 0); }
        ctx.drawImage(sp, px(e.x) - w / 2, py(e.y) - h / 2 + bob, w, h);
        ctx.restore();
        if (e.flash > 0) {
          ctx.globalAlpha = e.flash * 4;
          ctx.fillStyle = '#fff';
          ctx.fillRect(px(e.x) - w / 2, py(e.y) - h / 2, w, h);
          ctx.globalAlpha = 1;
        }
        // small hp bar
        if (e.hp < e.maxHp && !def.boss) {
          const frac = Math.max(0, e.hp / e.maxHp);
          ctx.fillStyle = '#300'; ctx.fillRect(px(e.x) - z * 0.7, py(e.y) - h / 2 - 6, z * 1.4, 3);
          ctx.fillStyle = '#3d3'; ctx.fillRect(px(e.x) - z * 0.7, py(e.y) - h / 2 - 6, z * 1.4 * frac, 3);
        }
      }
    }

    // ----------------------------------------------------------- lighting
    computeLight(x0, y0, lw, lh) {
      const MAXL = 18;
      const arr = new Float32Array(lw * lh);
      const sky = this.skyLightLevel();
      const owl = this.buffs.owl_eye ? 0.25 : 0;
      const queue = [];
      const set = (lx, ly, v) => {
        const i = ly * lw + lx;
        if (arr[i] < v) { arr[i] = v; queue.push(lx, ly, v); }
      };
      for (let ly = 0; ly < lh; ly++) {
        const wy = y0 + ly;
        for (let lx = 0; lx < lw; lx++) {
          const wx = x0 + lx;
          if (wx < 0 || wy < 0 || wx >= this.w || wy >= this.h) { set(lx, ly, sky * MAXL); continue; }
          // sky light
          if (this.skyCache[wx] > wy) set(lx, ly, sky * MAXL);
          const bid = this.blocks[this.idx(wx, wy)];
          const def = this.tileDef(bid);
          if (def.light) set(lx, ly, Math.min(MAXL, def.light + 6));
          const lq = this.liquid[this.idx(wx, wy)];
          if ((lq & 0x80) && (lq & 0x0f)) set(lx, ly, 14);
        }
      }
      // dynamic lights
      const addPoint = (wx, wy, v) => {
        const lx = Math.round(wx - x0), ly = Math.round(wy - y0);
        if (lx >= 0 && ly >= 0 && lx < lw && ly < lh) set(lx, ly, v);
      };
      if (this.stats && this.stats.lamp) addPoint(this.x, this.y, 15);
      else addPoint(this.x, this.y, 7);
      for (const p of this.projectiles) {
        const pd = PROJ[p.kind];
        if (pd && pd.light) addPoint(p.x, p.y, 12);
      }
      for (const e of this.enemies.values()) if (e.def.light) addPoint(e.x, e.y, e.def.light + 6);
      // BFS
      for (let qi = 0; qi < queue.length; qi += 3) {
        const lx = queue[qi], ly = queue[qi + 1], v = queue[qi + 2];
        const i = ly * lw + lx;
        if (arr[i] > v) continue;
        const wx = x0 + lx, wy = y0 + ly;
        const bid = (wx >= 0 && wy >= 0 && wx < this.w && wy < this.h) ? this.blocks[this.idx(wx, wy)] : 0;
        const def = this.tileDef(bid);
        const cost = def.solid && !def.transparent ? 2.4 : 1;
        const nv = v - cost;
        if (nv <= 0) continue;
        if (lx > 0) set(lx - 1, ly, nv);
        if (lx < lw - 1) set(lx + 1, ly, nv);
        if (ly > 0) set(lx, ly - 1, nv);
        if (ly < lh - 1) set(lx, ly + 1, nv);
      }
      // normalize with owl-eye floor
      const out = arr;
      for (let i = 0; i < out.length; i++) out[i] = Math.max(owl, Math.min(1, out[i] / MAXL));
      return out;
    }

    // ----------------------------------------------------------------- sky
    renderSky(ctx, W, H, camX, camY) {
      const sky = this.skyLightLevel();
      const depth = camY / this.h;
      const hellish = camY >= this.layers.hellY - 10;
      const underground = camY > this.layers.dirtEnd;
      let top, bottom;
      if (hellish) { top = '#1a0505'; bottom = '#3a1208'; }
      else if (underground) { top = '#0a0a12'; bottom = '#15151f'; }
      else {
        const dayTop = [98, 150, 232], dayBot = [170, 212, 248];
        const nightTop = [8, 10, 28], nightBot = [22, 28, 56];
        let t = sky;
        if (this.crimson && sky < 0.5) { nightTop[0] = 50; nightBot[0] = 80; }
        const mix = (a, b) => Math.round(b[0] + (a[0] - b[0]) * t) + ',' + Math.round(b[1] + (a[1] - b[1]) * t) + ',' + Math.round(b[2] + (a[2] - b[2]) * t);
        top = `rgb(${mix(dayTop, nightTop)})`;
        bottom = `rgb(${mix(dayBot, nightBot)})`;
      }
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, top); grad.addColorStop(1, bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      if (!underground && !hellish) {
        // sun / moon
        const t = this.time;
        const dayFrac = t < DAY_LENGTH ? t / DAY_LENGTH : (t - DAY_LENGTH) / (CYCLE - DAY_LENGTH);
        const isDay = t < DAY_LENGTH;
        const a = Math.PI * (1 - dayFrac);
        const cx = W / 2 + Math.cos(a) * W * 0.42;
        const cy = H * 0.75 - Math.sin(a) * H * 0.55;
        if (isDay) {
          ctx.fillStyle = '#fff3b0';
          ctx.beginPath(); ctx.arc(cx, cy, 26, 0, 7); ctx.fill();
          ctx.fillStyle = '#ffe45e';
          ctx.beginPath(); ctx.arc(cx, cy, 20, 0, 7); ctx.fill();
        } else {
          ctx.fillStyle = this.crimson ? '#ffb0a0' : '#e8ecff';
          ctx.beginPath(); ctx.arc(cx, cy, 18, 0, 7); ctx.fill();
          ctx.fillStyle = top;
          ctx.beginPath(); ctx.arc(cx + 7, cy - 4, 15, 0, 7); ctx.fill();
        }
        // stars
        if (sky < 0.5) {
          ctx.fillStyle = `rgba(255,255,255,${(0.5 - sky) * 1.6})`;
          for (let i = 0; i < 90; i++) {
            const sx = (i * 137.5 + 40) % W;
            const sy = (i * 89.3 + ((i % 7) * 31)) % (H * 0.7);
            const tw = Math.sin(performance.now() / 700 + i) > 0.4 ? 2 : 1;
            ctx.fillRect(sx, sy, tw, tw);
          }
        }
        // clouds
        for (let i = 0; i < 7; i++) {
          const c = TF.assets.cloudSprite(i);
          const speed = 4 + (i % 3) * 2;
          const cx2 = ((i * 530 + performance.now() / 1000 * speed - camX * 2) % (W + 300)) - 150;
          const cy2 = 40 + (i * 67) % (H * 0.3) - camY * 0.5 + this.layers.surfBase * 0.5;
          ctx.globalAlpha = 0.6 * Math.max(0.25, sky);
          ctx.drawImage(c, cx2, cy2, c.width * 2, c.height * 2);
          ctx.globalAlpha = 1;
        }
        // distant hills (parallax)
        ctx.fillStyle = hellish ? '#2a0a06' : `rgba(30,55,40,${0.35 + sky * 0.3})`;
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (let sx = 0; sx <= W; sx += 16) {
          const wx = camX * 0.3 + sx * 0.08;
          const hy = H * 0.55 + Math.sin(wx * 0.25) * 40 + Math.sin(wx * 0.11 + 5) * 60 - camY * 1.2 + this.layers.surfBase * 1.2;
          ctx.lineTo(sx, hy);
        }
        ctx.lineTo(W, H);
        ctx.fill();
      }
    }

    // ----------------------------------------------------------------- HUD
    renderHUD(ctx, W, H) {
      ctx.textAlign = 'left';
      // hearts
      const hearts = Math.ceil(this.maxHp / 20);
      for (let i = 0; i < hearts; i++) {
        const filled = this.hp >= (i + 1) * 20 ? 1 : Math.max(0, (this.hp - i * 20) / 20);
        const hx = W - 28 - (Math.min(hearts, 10) - 1 - (i % 10)) * 24 - 240 + 240, hy = 10 + Math.floor(i / 10) * 22;
        const x = W - 20 - ((Math.min(hearts, 10)) - (i % 10)) * 24, y = 10 + Math.floor(i / 10) * 22;
        ctx.fillStyle = '#3a0a0a';
        heartPath(ctx, x, y, 18);
        ctx.fill();
        if (filled > 0) {
          ctx.fillStyle = filled === 1 ? '#e83040' : '#a02030';
          heartPath(ctx, x + 2, y + 2, 14);
          ctx.fill();
        }
      }
      // mana stars
      const stars = Math.ceil(this.effMaxMana() / 20);
      for (let i = 0; i < stars; i++) {
        const filled = this.mana >= (i + 1) * 20;
        const x = W - 16, y = 60 + i * 20;
        ctx.fillStyle = filled ? '#4a90ff' : '#1a2a50';
        starPath(ctx, x - 8, y, 8);
        ctx.fill();
      }
      // breath
      if (this.breath < 10) {
        const bubbles = Math.ceil(this.breath);
        for (let i = 0; i < bubbles; i++) {
          ctx.fillStyle = 'rgba(150,210,255,0.85)';
          ctx.beginPath();
          ctx.arc(W / 2 - bubbles * 10 + i * 20, H / 2 - 70, 6, 0, 7);
          ctx.fill();
        }
      }
      // hotbar
      const hs = 46;
      for (let i = 0; i < 10; i++) {
        const x = 10 + i * (hs + 4), y = 8;
        ctx.fillStyle = i === TF.ui.hotbar ? 'rgba(255,210,77,0.35)' : 'rgba(20,28,55,0.75)';
        ctx.fillRect(x, y, hs, hs);
        ctx.strokeStyle = i === TF.ui.hotbar ? '#ffd24d' : '#5a6a9a';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, hs - 2, hs - 2);
        const s = TF.ui.inv[i];
        if (s) {
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(TF.assets.itemIcon(s.id), x + 7, y + 7, 32, 32);
          if (s.n > 1) {
            ctx.font = 'bold 11px sans-serif';
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'right';
            ctx.fillText(s.n, x + hs - 4, y + hs - 4);
            ctx.textAlign = 'left';
          }
        }
        ctx.font = '10px sans-serif';
        ctx.fillStyle = '#9aa6c8';
        ctx.fillText(String((i + 1) % 10), x + 3, y + 12);
      }
      // held item name
      const held = TF.ui.heldDef();
      if (held) {
        ctx.font = 'bold 13px sans-serif';
        ctx.fillStyle = D.RARITY_COLORS[held.rarity || 0];
        ctx.fillText(held.name, 12, 72);
      }
      // coins
      ctx.font = 'bold 13px sans-serif';
      ctx.fillStyle = '#ffd24d';
      ctx.fillText(TF.ui.fmtCoins(TF.ui.coinTotal()), 12, 90);
      // buffs
      let bi = 0;
      ctx.font = '11px sans-serif';
      for (const k of Object.keys(this.buffs)) {
        if (k === 'potion_sick') continue;
        const b = D.BUFFS[k];
        if (!b) continue;
        const x = 12 + bi * 70, y = 100;
        ctx.fillStyle = b.good ? 'rgba(60,120,60,0.7)' : 'rgba(140,40,40,0.7)';
        ctx.fillRect(x, y, 64, 16);
        ctx.fillStyle = '#fff';
        ctx.fillText(`${b.name} ${Math.ceil(this.buffs[k])}`, x + 3, y + 12);
        bi++;
      }
      // boss bar
      const boss = [...this.enemies.values()].find(e => e.def.boss);
      if (boss) {
        const bw = Math.min(520, W * 0.5);
        const x = W / 2 - bw / 2, y = H - 64;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(x - 4, y - 22, bw + 8, 44);
        ctx.font = 'bold 14px sans-serif';
        ctx.fillStyle = '#ffb0ff';
        ctx.textAlign = 'center';
        ctx.fillText(boss.def.name, W / 2, y - 6);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#401020';
        ctx.fillRect(x, y, bw, 14);
        ctx.fillStyle = '#d040a0';
        ctx.fillRect(x, y, bw * Math.max(0, boss.hp / boss.maxHp), 14);
      }
      // minimap
      this.renderMinimap(ctx, W, H);
      // time clock
      const t = this.time;
      const isDay = t < DAY_LENGTH;
      ctx.font = '12px sans-serif';
      ctx.fillStyle = '#cfd6ee';
      ctx.textAlign = 'right';
      const frac = isDay ? t / DAY_LENGTH : (t - DAY_LENGTH) / (CYCLE - DAY_LENGTH);
      ctx.fillText((isDay ? '☀ ' : '☾ ') + (this.crimson && !isDay ? 'Crimson Night' : isDay ? 'Day' : 'Night') + ' ' + Math.round(frac * 100) + '%', W - 14, H - 12);
      ctx.textAlign = 'left';
      // fullscreen map
      if (this.showMap) this.renderFullMap(ctx, W, H);
    }

    buildMap() {
      this.mapCanvas = document.createElement('canvas');
      this.mapCanvas.width = this.w; this.mapCanvas.height = this.h;
      const g = this.mapCanvas.getContext('2d');
      const img = g.createImageData(this.w, this.h);
      const data = img.data;
      for (let i = 0; i < this.blocks.length; i++) {
        const bid = this.blocks[i];
        let col = null;
        if (bid) {
          const key = this.tileDef(bid).key;
          col = MAP_COLORS[key] || '#888';
        } else {
          const lq = this.liquid[i];
          if (lq & 0x0f) col = (lq & 0x80) ? '#ff5a1e' : '#2858c8';
          else if (this.walls[i]) col = '#28202a';
        }
        if (col) {
          const n = parseInt(col.slice(1), 16);
          data[i * 4] = (n >> 16) & 255; data[i * 4 + 1] = (n >> 8) & 255; data[i * 4 + 2] = n & 255; data[i * 4 + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      this.mapG = g;
    }
    flushMapDirty() {
      if (!this.mapDirty.length || !this.mapG) return;
      for (const [x, y] of this.mapDirty.splice(0)) {
        const bid = this.blocks[this.idx(x, y)];
        let col = null;
        if (bid) col = MAP_COLORS[this.tileDef(bid).key] || '#888';
        else {
          const lq = this.liquid[this.idx(x, y)];
          if (lq & 0x0f) col = (lq & 0x80) ? '#ff5a1e' : '#2858c8';
          else if (this.walls[this.idx(x, y)]) col = '#28202a';
        }
        this.mapG.clearRect(x, y, 1, 1);
        if (col) { this.mapG.fillStyle = col; this.mapG.fillRect(x, y, 1, 1); }
      }
    }
    renderMinimap(ctx, W, H) {
      if (!this.mapCanvas) return;
      this.flushMapDirty();
      const mw = 190, mh = 110;
      const x = W - mw - 12, y = 120;
      const scale = 2; // world tiles per minimap px? draw region mw/2 x mh/2 tiles, scaled 2x
      const rw = mw / 2, rh = mh / 2;
      ctx.fillStyle = 'rgba(8,10,24,0.8)';
      ctx.fillRect(x - 3, y - 3, mw + 6, mh + 6);
      ctx.strokeStyle = '#4a5a8a';
      ctx.strokeRect(x - 3.5, y - 3.5, mw + 7, mh + 7);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.mapCanvas, Math.max(0, this.x - rw / 2), Math.max(0, this.y - rh / 2), rw, rh, x, y, mw, mh);
      // dots
      ctx.fillStyle = '#fff';
      ctx.fillRect(x + mw / 2 - 2, y + mh / 2 - 2, 4, 4);
      for (const p of this.players.values()) {
        const dx = (p.lx - this.x) * scale + mw / 2, dy = (p.ly - this.y) * scale + mh / 2;
        if (dx > 0 && dy > 0 && dx < mw && dy < mh) { ctx.fillStyle = '#6be7ff'; ctx.fillRect(x + dx - 2, y + dy - 2, 4, 4); }
      }
      if (this.stats && this.stats.mapEnemies) {
        for (const e of this.enemies.values()) {
          const dx = (e.x - this.x) * scale + mw / 2, dy = (e.y - this.y) * scale + mh / 2;
          if (dx > 0 && dy > 0 && dx < mw && dy < mh) { ctx.fillStyle = '#ff5050'; ctx.fillRect(x + dx - 1, y + dy - 1, 3, 3); }
        }
      }
    }
    renderFullMap(ctx, W, H) {
      this.flushMapDirty();
      ctx.fillStyle = 'rgba(4,6,16,0.92)';
      ctx.fillRect(0, 0, W, H);
      const scale = Math.min((W - 80) / this.w, (H - 80) / this.h);
      const x = (W - this.w * scale) / 2, y = (H - this.h * scale) / 2;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.mapCanvas, x, y, this.w * scale, this.h * scale);
      ctx.strokeStyle = '#4a5a8a';
      ctx.strokeRect(x, y, this.w * scale, this.h * scale);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x + this.x * scale - 3, y + this.y * scale - 3, 6, 6);
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Press M to close', W / 2, y - 10 < 14 ? 16 : y - 10);
      ctx.textAlign = 'left';
    }
  }

  function heartPath(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x + s / 2, y + s);
    ctx.bezierCurveTo(x - s * 0.4, y + s * 0.4, x + s * 0.1, y - s * 0.35, x + s / 2, y + s * 0.25);
    ctx.bezierCurveTo(x + s * 0.9, y - s * 0.35, x + s * 1.4, y + s * 0.4, x + s / 2, y + s);
  }
  function starPath(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 === 0 ? r : r * 0.45;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  const crackCache = {};
  function srandCracks(seed) {
    if (crackCache[seed]) return crackCache[seed];
    const out = [];
    let a = seed;
    for (let i = 0; i < 20; i++) {
      a = (a * 9301 + 49297) % 233280;
      out.push((a / 233280));
    }
    return (crackCache[seed] = out);
  }
  function itemPal(id) {
    const def = (TF.itemsReg || D.ITEMS)[id];
    return def && def.art ? def.art.pal : 'iron';
  }

  TF.Game = Game;
})();
