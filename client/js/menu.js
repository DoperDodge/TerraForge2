/* TerraForge 2 — menus: auth, characters, worlds, mods, settings */
(function () {
  window.TF = window.TF || {};
  const D = window.TF_DEFS;
  const M = TF.menu = {};
  const $ = id => document.getElementById(id);
  const NET = TF.net;

  TF.session = { me: null };
  TF.char = null;

  // ------------------------------------------------------------ navigation
  const SCREENS = ['screen-auth', 'screen-main', 'screen-chars', 'screen-charnew',
    'screen-worlds', 'screen-worldnew', 'screen-join', 'screen-mods',
    'screen-settings', 'screen-credits', 'screen-loading'];
  M.show = function (id) {
    for (const s of SCREENS) $(s).classList.toggle('hidden', s !== id);
    M.current = id;
    if (id !== null) TF.audio.setMusic('title');
  };
  M.hideAll = function () { for (const s of SCREENS) $(s).classList.add('hidden'); M.current = null; };
  document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => M.show(b.dataset.back)));

  function err(id, msg) { $(id).textContent = msg || ''; }

  // ------------------------------------------------------------------ auth
  let authMode = 'login';
  document.querySelectorAll('#screen-auth .tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('#screen-auth .tab').forEach(x => x.classList.toggle('active', x === t));
    authMode = t.dataset.tab;
    $('auth-go').textContent = authMode === 'login' ? 'Sign In' : 'Create Account';
  }));
  $('auth-go').addEventListener('click', doAuth);
  $('auth-pass').addEventListener('keydown', ev => { if (ev.key === 'Enter') doAuth(); });
  async function doAuth() {
    err('auth-error');
    const username = $('auth-user').value.trim();
    const password = $('auth-pass').value;
    if (!username || !password) return err('auth-error', 'Enter a username and password');
    try {
      const r = await NET.api(authMode, 'POST', { username, password });
      NET.setToken(r.token);
      TF.session.me = r.me;
      $('main-footer').textContent = 'Signed in as ' + r.me.username;
      M.show('screen-main');
    } catch (e) { err('auth-error', e.message); }
  }
  M.tryAutoLogin = async function () {
    if (!NET.token) { M.show('screen-auth'); return; }
    try {
      const r = await NET.api('me');
      TF.session.me = r.me;
      $('main-footer').textContent = 'Signed in as ' + r.me.username;
      M.show('screen-main');
    } catch { NET.setToken(null); M.show('screen-auth'); }
  };
  $('btn-logout').addEventListener('click', async () => {
    try { await NET.api('logout', 'POST', {}); } catch { /* fine */ }
    NET.setToken(null);
    TF.session.me = null;
    M.show('screen-auth');
  });

  // ------------------------------------------------------------ main menu
  $('btn-play').addEventListener('click', () => { renderCharList(); M.show('screen-chars'); });
  $('btn-join').addEventListener('click', async () => {
    M.show('screen-join');
    err('join-error');
    renderPublicList();
  });
  $('btn-mods').addEventListener('click', () => { renderModList(); M.show('screen-mods'); });
  $('btn-settings').addEventListener('click', () => M.show('screen-settings'));
  $('btn-credits').addEventListener('click', () => M.show('screen-credits'));

  // ------------------------------------------------------------ characters
  function charPreviewCanvas(ap, size) {
    const c = document.createElement('canvas');
    c.width = size || 36; c.height = size || 36;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const sp = TF.assets.playerSprite(ap, null);
    const s = (size || 36) / 30;
    g.drawImage(sp.idle, ((size || 36) - sp.w * s) / 2, 2, sp.w * s, sp.h * s);
    return c;
  }
  function renderCharList() {
    const list = $('char-list');
    list.innerHTML = '';
    const chars = TF.session.me.characters || [];
    if (!chars.length) {
      list.innerHTML = '<div class="empty">No characters yet — create one!</div>';
    }
    for (const ch of chars) {
      const el = document.createElement('div');
      el.className = 'list-item';
      el.appendChild(charPreviewCanvas(ch.appearance, 40));
      const main = document.createElement('div');
      main.className = 'li-main';
      main.innerHTML = `<div class="li-title"></div><div class="li-sub">${ch.maxHp} HP · ${ch.maxMana} mana · ${Math.round((ch.playTime || 0) / 60)} min played</div>`;
      main.querySelector('.li-title').textContent = ch.name;
      el.appendChild(main);
      const del = document.createElement('button');
      del.textContent = 'Delete';
      del.addEventListener('click', async ev => {
        ev.stopPropagation();
        if (!confirm('Delete ' + ch.name + ' forever?')) return;
        await NET.api('chars/' + ch.id, 'DELETE');
        TF.session.me.characters = TF.session.me.characters.filter(c => c.id !== ch.id);
        renderCharList();
      });
      el.appendChild(del);
      el.addEventListener('click', () => {
        TF.char = ch;
        renderWorldList();
        M.show('screen-worlds');
      });
      list.appendChild(el);
    }
  }
  $('btn-char-new').addEventListener('click', () => {
    M.charAp = { hair: 0, hairColor: 0, skin: 0, shirt: 0, pants: 1, eyes: 0 };
    $('char-name').value = '';
    err('charnew-error');
    updateCharPreview();
    M.show('screen-charnew');
  });
  const AP_LIMITS = { hair: 6, hairColor: 8, skin: 4, shirt: 8, pants: 8, eyes: 4 };
  document.querySelectorAll('#screen-charnew [data-opt]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.opt, d = +b.dataset.d;
    M.charAp[k] = ((M.charAp[k] || 0) + d + AP_LIMITS[k]) % AP_LIMITS[k];
    updateCharPreview();
  }));
  $('btn-char-random').addEventListener('click', () => {
    for (const k of Object.keys(AP_LIMITS)) M.charAp[k] = Math.floor(Math.random() * AP_LIMITS[k]);
    updateCharPreview();
  });
  function updateCharPreview() {
    const ap = M.charAp;
    $('v-hair').textContent = ap.hair + 1;
    $('v-hairColor').style.background = TF.assets.HAIRC[ap.hairColor];
    $('v-skin').style.background = TF.assets.SKINS[ap.skin];
    $('v-shirt').style.background = TF.assets.CLOTHES[ap.shirt];
    $('v-pants').style.background = TF.assets.CLOTHES[ap.pants];
    $('v-eyes').style.background = TF.assets.EYES[ap.eyes];
    const cv = $('char-preview');
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, cv.width, cv.height);
    const sp = TF.assets.playerSprite(ap, null);
    const walking = Math.floor(performance.now() / 150) % 4;
    g.drawImage(sp.walk[walking], 48, 20, sp.w * 8, sp.h * 8);
  }
  setInterval(() => { if (M.current === 'screen-charnew') updateCharPreview(); }, 150);
  $('btn-char-create').addEventListener('click', async () => {
    err('charnew-error');
    const name = $('char-name').value.trim();
    if (!name) return err('charnew-error', 'Give your character a name');
    try {
      const r = await NET.api('chars', 'POST', { name, appearance: M.charAp });
      TF.session.me.characters.push(r.character);
      renderCharList();
      M.show('screen-chars');
    } catch (e) { err('charnew-error', e.message); }
  });

  // ---------------------------------------------------------------- worlds
  function renderWorldList() {
    const list = $('world-list');
    list.innerHTML = '';
    const worlds = TF.session.me.worlds || [];
    if (!worlds.length) list.innerHTML = '<div class="empty">No worlds yet — create one!</div>';
    for (const wm of worlds) {
      const el = document.createElement('div');
      el.className = 'list-item';
      const main = document.createElement('div');
      main.className = 'li-main';
      const modTxt = (wm.mods && wm.mods.length) ? ` · ${wm.mods.length} mod(s)` : '';
      main.innerHTML = `<div class="li-title"></div><div class="li-sub">${D.WORLD_SIZES[wm.size].label} · ${wm.visibility} · code ${wm.code}${modTxt}</div>`;
      main.querySelector('.li-title').textContent = wm.name;
      el.appendChild(main);
      const del = document.createElement('button');
      del.textContent = 'Delete';
      del.addEventListener('click', async ev => {
        ev.stopPropagation();
        if (!confirm('Delete world "' + wm.name + '" forever?')) return;
        try {
          await NET.api('worlds/' + wm.id, 'DELETE');
          TF.session.me.worlds = TF.session.me.worlds.filter(w => w.id !== wm.id);
          renderWorldList();
        } catch (e) { alert(e.message); }
      });
      el.appendChild(del);
      el.addEventListener('click', () => M.joinWorld(wm.id, wm.code));
      list.appendChild(el);
    }
  }
  let newWorldSize = 'small', newWorldVis = 'code';
  document.querySelectorAll('#world-size button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#world-size button').forEach(x => x.classList.toggle('active', x === b));
    newWorldSize = b.dataset.v;
  }));
  document.querySelectorAll('#world-vis button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#world-vis button').forEach(x => x.classList.toggle('active', x === b));
    newWorldVis = b.dataset.v;
  }));
  $('btn-world-new').addEventListener('click', () => {
    $('world-name').value = '';
    $('world-seed').value = '';
    err('worldnew-error');
    // mod picker
    const mp = $('world-mods');
    mp.innerHTML = '';
    const mods = TF.session.me.mods || [];
    if (mods.length) {
      const head = document.createElement('div');
      head.className = 'hint';
      head.style.textAlign = 'left';
      head.textContent = 'Enable mods for this world:';
      mp.appendChild(head);
      for (const mod of mods) {
        const lab = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = mod.name;
        lab.appendChild(cb);
        lab.appendChild(document.createTextNode(` ${mod.name} v${mod.version}`));
        mp.appendChild(lab);
      }
    }
    M.show('screen-worldnew');
  });
  $('btn-world-create').addEventListener('click', async () => {
    err('worldnew-error');
    const name = $('world-name').value.trim() || 'New World';
    const mods = [...document.querySelectorAll('#world-mods input:checked')].map(c => c.value);
    try {
      $('btn-world-create').disabled = true;
      const r = await NET.api('worlds', 'POST', {
        name, size: newWorldSize, seed: $('world-seed').value.trim(),
        visibility: newWorldVis, mods,
      });
      const me = await NET.api('me');
      TF.session.me = me.me;
      renderWorldList();
      M.show('screen-worlds');
    } catch (e) { err('worldnew-error', e.message); }
    finally { $('btn-world-create').disabled = false; }
  });

  // ------------------------------------------------------------------ join
  $('btn-join-code').addEventListener('click', async () => {
    err('join-error');
    const code = $('join-code').value.trim().toUpperCase();
    if (code.length !== 6) return err('join-error', 'Codes are 6 characters');
    try {
      const r = await NET.api('worlds/resolve?code=' + encodeURIComponent(code));
      if (!TF.char) { await pickCharThen(() => M.joinWorld(r.world.id, code)); return; }
      M.joinWorld(r.world.id, code);
    } catch (e) { err('join-error', e.message); }
  });
  async function renderPublicList() {
    const list = $('public-list');
    list.innerHTML = '<div class="empty">Loading...</div>';
    try {
      const r = await NET.api('worlds/public');
      list.innerHTML = '';
      if (!r.worlds.length) list.innerHTML = '<div class="empty">No public worlds right now</div>';
      for (const wm of r.worlds) {
        const el = document.createElement('div');
        el.className = 'list-item';
        const main = document.createElement('div');
        main.className = 'li-main';
        const modTxt = (wm.mods && wm.mods.length) ? ` · ${wm.mods.length} mod(s)` : '';
        main.innerHTML = `<div class="li-title"></div><div class="li-sub">by ${wm.owner} · ${D.WORLD_SIZES[wm.size].label}${modTxt}</div>`;
        main.querySelector('.li-title').textContent = wm.name;
        el.appendChild(main);
        el.addEventListener('click', async () => {
          if (!TF.char) { await pickCharThen(() => M.joinWorld(wm.id, wm.code)); return; }
          M.joinWorld(wm.id, wm.code);
        });
        list.appendChild(el);
      }
    } catch (e) { list.innerHTML = '<div class="empty">' + e.message + '</div>'; }
  }
  function pickCharThen(fn) {
    const chars = TF.session.me.characters || [];
    if (!chars.length) { alert('Create a character first (Play → New Character)'); return Promise.resolve(); }
    TF.char = chars[0];
    M.afterCharPick = null;
    return Promise.resolve().then(fn);
  }

  // ---------------------------------------------------------------- mods UI
  function renderModList() {
    const list = $('mod-list');
    list.innerHTML = '';
    const mods = TF.session.me.mods || [];
    if (!mods.length) list.innerHTML = '<div class="empty">No mods in your library yet</div>';
    for (const mod of mods) {
      const el = document.createElement('div');
      el.className = 'list-item';
      const main = document.createElement('div');
      main.className = 'li-main';
      main.innerHTML = `<div class="li-title"></div><div class="li-sub">v${mod.version} · hash ${mod.hash}</div>`;
      main.querySelector('.li-title').textContent = mod.name;
      el.appendChild(main);
      const del = document.createElement('button');
      del.textContent = 'Remove';
      del.addEventListener('click', async () => {
        await NET.api('mods/' + encodeURIComponent(mod.name), 'DELETE');
        TF.session.me.mods = TF.session.me.mods.filter(m => m.name !== mod.name);
        renderModList();
      });
      el.appendChild(del);
      list.appendChild(el);
    }
  }
  $('btn-mod-add').addEventListener('click', async () => {
    err('mod-error');
    let json;
    try { json = JSON.parse($('mod-json').value); }
    catch { return err('mod-error', 'That is not valid JSON'); }
    try {
      const r = await NET.api('mods', 'POST', { mod: json });
      const me = await NET.api('me');
      TF.session.me = me.me;
      renderModList();
      $('mod-json').value = '';
      err('mod-error', '');
    } catch (e) { err('mod-error', e.message); }
  });
  $('btn-mod-example').addEventListener('click', async () => {
    try {
      const res = await fetch('/client/example-mod.json');
      $('mod-json').value = await res.text();
    } catch { err('mod-error', 'Could not load example'); }
  });

  // ------------------------------------------------------------- settings
  TF.settings = { zoom: 3, particles: 1 };
  TF.saveSettings = function () {
    localStorage.setItem('tf2_settings', JSON.stringify({
      zoom: TF.settings.zoom, particles: TF.settings.particles,
      musicVol: TF.audio.musicVol, sfxVol: TF.audio.sfxVol,
    }));
  };
  M.loadSettings = function () {
    try {
      const s = JSON.parse(localStorage.getItem('tf2_settings') || '{}');
      if (s.zoom) TF.settings.zoom = s.zoom;
      if (s.particles !== undefined) TF.settings.particles = s.particles;
      if (s.musicVol !== undefined) TF.audio.musicVol = s.musicVol;
      if (s.sfxVol !== undefined) TF.audio.sfxVol = s.sfxVol;
      $('set-music').value = TF.audio.musicVol * 100;
      $('set-sfx').value = TF.audio.sfxVol * 100;
      document.querySelectorAll('#set-zoom button').forEach(b => b.classList.toggle('active', +b.dataset.v === TF.settings.zoom));
      document.querySelectorAll('#set-particles button').forEach(b => b.classList.toggle('active', +b.dataset.v === TF.settings.particles));
    } catch { /* defaults */ }
  };
  $('set-music').addEventListener('input', ev => { TF.audio.musicVol = ev.target.value / 100; TF.audio.applyVolumes(); TF.saveSettings(); });
  $('set-sfx').addEventListener('input', ev => { TF.audio.sfxVol = ev.target.value / 100; TF.audio.applyVolumes(); TF.saveSettings(); });
  document.querySelectorAll('#set-zoom button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#set-zoom button').forEach(x => x.classList.toggle('active', x === b));
    TF.settings.zoom = +b.dataset.v;
    TF.saveSettings();
  }));
  document.querySelectorAll('#set-particles button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#set-particles button').forEach(x => x.classList.toggle('active', x === b));
    TF.settings.particles = +b.dataset.v;
    TF.saveSettings();
  }));

  // ------------------------------------------------- mod registry building
  function buildRegistries(worldMods) {
    // fresh copies of the base registries
    const items = {};
    for (const [k, v] of Object.entries(D.ITEMS)) items[k] = v;
    const recipes = D.RECIPES.slice();
    const mobs = {};
    for (const [k, v] of Object.entries(TF_MOBS.ENEMIES)) mobs[k] = v;
    const modTileDefs = {};

    for (const mod of worldMods) {
      const d = mod.data;
      TF.assets.registerMod(mod);
      for (const td of d.tiles || []) {
        const key = mod.name + ':' + td.key;
        // tile ids come from server meta (join_ok.modTiles)
        modTileDefs['pending:' + key] = td; // resolved after join below
      }
      for (const it of d.items || []) {
        const key = mod.name + ':' + it.key;
        items[key] = Object.assign({
          key, name: it.name || it.key, type: it.type || 'material', maxStack: it.maxStack || 999,
          rarity: Math.min(6, it.rarity | 0), desc: it.desc || ('From ' + mod.name),
          dmg: it.dmg | 0, kb: it.kb || 4, crit: it.crit || 4, speed: it.speed || 20,
          mana: it.mana | 0, pick: it.pick | 0, axe: it.axe | 0, hammer: 0,
          tile: null, wall: null, defense: it.defense | 0,
          slot: ['head', 'body', 'legs'].includes(it.slot) ? it.slot : (it.type === 'accessory' ? 'accessory' : null),
          heal: it.heal | 0, healMana: it.healMana | 0, buff: null, buffTime: 0,
          projectile: it.projectile && ['spark', 'fireball', 'arrow', 'shadow_orb', 'star_rain'].includes(it.projectile) ? it.projectile : (it.type === 'magic' ? 'spark' : null),
          ammo: null, ammoType: it.ammoType === 'arrow' || it.ammoType === 'bullet' ? it.ammoType : null,
          art: null, modSprite: it.sprite || null, modPalette: it.palette || null,
          price: 0, consumable: ['potion', 'food', 'thrown', 'consumable'].includes(it.type),
          modTileKey: it.tile ? (mod.name + ':' + it.tile) : null,
        });
        if (items[key].modTileKey) items[key].type = 'block';
      }
      for (const r of d.recipes || []) {
        if (!r.out || !Array.isArray(r.in)) continue;
        const qual = k => (items[k] || D.ITEMS[k]) ? k : (items[mod.name + ':' + k] ? mod.name + ':' + k : k);
        recipes.push({
          out: qual(r.out), n: Math.max(1, r.n | 0),
          station: ['hand', 'bench', 'furnace', 'anvil', 'cauldron', 'altar'].includes(r.station) ? r.station : 'hand',
          in: r.in.map(([k, n]) => [qual(k), Math.max(1, n | 0)]),
        });
      }
      for (const ed of d.enemies || []) {
        const key = mod.name + ':' + ed.key;
        mobs[key] = Object.assign({
          key, name: ed.name || ed.key, hp: 20, dmg: 8, defense: 0, speed: 3,
          w: Math.min(4, ed.w || 1.4), h: Math.min(4, ed.h || 1.4), ai: ed.ai || 'hopper',
          boss: false, drops: [], light: ed.light | 0,
        }, { hp: ed.hp | 0 || 20, dmg: ed.dmg | 0 || 8, defense: ed.defense | 0 });
      }
    }
    TF.itemsReg = items;
    TF.recipesReg = recipes;
    TF.mobsReg = mobs;
    TF._pendingModTiles = modTileDefs;
    TF.assets.clearCache();
  }

  // resolve modded tile ids once the server tells us the id mapping
  M.resolveModTiles = function (modTiles, worldMods) {
    TF.modTileDefs = {};
    for (const mod of worldMods) {
      for (const td of (mod.data.tiles || [])) {
        const key = mod.name + ':' + td.key;
        const tid = modTiles[key];
        if (tid === undefined) continue;
        TF.modTileDefs[tid] = {
          id: tid, key, name: td.name || td.key, solid: td.solid !== false,
          hardness: Math.max(2, td.hardness | 0 || 30), pick: td.pick | 0,
          light: td.light | 0, drops: key, transparent: !!td.transparent,
          platform: false, axe: false, station: null, breaksByLiquid: false,
          touchDamage: 0, modColors: [td.color || '#9a8aff', TF.assets.shade(td.color || '#9a8aff', 0.6)],
        };
        // wire the placeable item to this tile id
        for (const it of Object.values(TF.itemsReg)) {
          if (it.modTileKey === key) it.modTileId = tid;
        }
      }
    }
  };

  // ----------------------------------------------------------- world join
  M.joinWorld = async function (worldId, code) {
    if (!TF.char) {
      const chars = TF.session.me.characters || [];
      if (!chars.length) return alert('Create a character first!');
      TF.char = chars[0];
    }
    M.show('screen-loading');
    $('loading-text').textContent = 'Checking mods...';
    $('loadbar-fill').style.width = '10%';
    try {
      // 1) get the world's mods; sync them into our library automatically
      const r = await NET.api(`worlds/${worldId}/mods`);
      const worldMods = r.mods || [];
      if (worldMods.length) {
        const myHashes = new Set((TF.session.me.mods || []).map(m => m.hash));
        const missing = worldMods.filter(m => !myHashes.has(m.hash));
        if (missing.length) {
          const names = missing.map(m => `${m.name} v${m.version}`).join(', ');
          if (!confirm(`This world uses mods you don't have yet:\n${names}\n\nAdd them to your library and play?`)) {
            M.show('screen-main');
            return;
          }
          for (const m of missing) await NET.api('mods', 'POST', { mod: m.data });
          const me = await NET.api('me');
          TF.session.me = me.me;
        }
      }
      $('loading-text').textContent = 'Loading mods...';
      $('loadbar-fill').style.width = '25%';
      buildRegistries(worldMods);

      $('loading-text').textContent = 'Joining world...';
      $('loadbar-fill').style.width = '40%';
      const join = await NET.connect({
        worldId, code, charId: TF.char.id,
        modHashes: worldMods.map(m => m.hash),
      });
      M.resolveModTiles(join.modTiles || {}, worldMods);

      $('loading-text').textContent = 'Receiving world...';
      $('loadbar-fill').style.width = '60%';
      TF.startGame(join);
    } catch (e) {
      NET.disconnect();
      M.show('screen-main');
      alert('Could not join: ' + e.message);
    }
  };

  // ---------------------------------------------------- title background
  M.renderTitleBg = function (ctx, W, H, t) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#3a6ac8'); grad.addColorStop(0.6, '#9ac8ee'); grad.addColorStop(1, '#cfe8f8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // sun
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(W * 0.8, H * 0.2, 36, 0, 7); ctx.fill();
    // clouds
    for (let i = 0; i < 8; i++) {
      const c = TF.assets.cloudSprite(i + 10);
      const x = ((i * 419 + t * (6 + i % 3 * 3)) % (W + 400)) - 200;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(c, x, 40 + (i * 73) % (H * 0.35), c.width * 2.5, c.height * 2.5);
      ctx.globalAlpha = 1;
    }
    // rolling hills
    const hills = [['#3a8a4a', 0.62, 0.13, 28], ['#2f7a3f', 0.72, 0.19, 40], ['#246a34', 0.85, 0.23, 60]];
    for (const [col, base, freq, amp] of hills) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 12) {
        ctx.lineTo(x, H * base + Math.sin((x + t * 12) * freq * 0.02) * amp + Math.sin(x * 0.005 + 2) * amp * 1.4);
      }
      ctx.lineTo(W, H);
      ctx.fill();
    }
    // foreground dirt strip
    ctx.fillStyle = '#6a431f';
    ctx.fillRect(0, H - 36, W, 36);
    ctx.fillStyle = '#4fb83a';
    ctx.fillRect(0, H - 42, W, 8);
  };
})();
