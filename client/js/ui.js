/* TerraForge 2 — in-game UI: inventory, crafting, chests, shops, chat */
(function () {
  window.TF = window.TF || {};
  const D = window.TF_DEFS;
  const UI = TF.ui = {};
  const $ = id => document.getElementById(id);

  function items() { return TF.itemsReg || D.ITEMS; }
  function recipes() { return TF.recipesReg || D.RECIPES; }
  function itemDef(id) { return items()[id] || null; }

  // ----------------------------------------------------------------- state
  UI.inv = new Array(50).fill(null);
  UI.equip = { head: null, body: null, legs: null, accessories: [null, null, null, null, null], hook: null };
  UI.cursor = null;          // item held on mouse
  UI.hotbar = 0;             // selected hotbar slot
  UI.invOpen = false;
  UI.chest = null;           // {x,y,items}
  UI.shopNpc = null;
  UI.dirty = true;           // rebuild DOM flag

  UI.initGame = function (char) {
    UI.inv = new Array(50).fill(null);
    (char.inventory || []).forEach((it, i) => { if (i < 50 && it && it.id) UI.inv[i] = { id: it.id, n: it.n || 1 }; });
    const eq = char.equipment || {};
    UI.equip = {
      head: eq.head || null, body: eq.body || null, legs: eq.legs || null,
      accessories: (eq.accessories || []).concat([null, null, null, null, null]).slice(0, 5),
      hook: eq.hook || null,
    };
    UI.cursor = null; UI.hotbar = 0; UI.invOpen = false; UI.chest = null; UI.shopNpc = null;
    buildGrids();
    UI.refresh();
    $('game-ui').classList.remove('hidden');
    $('inv-panel').classList.add('hidden');
    $('npc-panel').classList.add('hidden');
    $('death-screen').classList.add('hidden');
    $('pause-menu').classList.add('hidden');
    $('chat-log').innerHTML = '';
  };
  UI.teardown = function () {
    $('game-ui').classList.add('hidden');
    hideTooltip();
  };

  UI.charData = function () {
    const ch = TF.char;
    return {
      id: ch.id, name: ch.name, appearance: ch.appearance,
      maxHp: TF.game ? TF.game.maxHp : ch.maxHp,
      maxMana: TF.game ? TF.game.maxMana : ch.maxMana,
      inventory: UI.inv, equipment: UI.equip, playTime: ch.playTime || 0,
    };
  };

  // ------------------------------------------------------------- inventory
  UI.giveItem = function (id, n) {
    const def = itemDef(id);
    if (!def) return n;
    let left = n;
    const max = def.maxStack || 999;
    for (let i = 0; i < 50 && left > 0; i++) {
      const s = UI.inv[i];
      if (s && s.id === id && s.n < max) {
        const add = Math.min(max - s.n, left);
        s.n += add; left -= add;
      }
    }
    for (let i = 0; i < 50 && left > 0; i++) {
      if (!UI.inv[i]) {
        const add = Math.min(max, left);
        UI.inv[i] = { id, n: add }; left -= add;
      }
    }
    UI.refresh();
    return left;
  };
  UI.countItem = function (id) {
    let n = 0;
    for (const s of UI.inv) if (s && s.id === id) n += s.n;
    return n;
  };
  UI.consumeItem = function (id, n) {
    if (UI.countItem(id) < n) return false;
    let left = n;
    for (let i = 49; i >= 0 && left > 0; i--) {
      const s = UI.inv[i];
      if (s && s.id === id) {
        const take = Math.min(s.n, left);
        s.n -= take; left -= take;
        if (s.n <= 0) UI.inv[i] = null;
      }
    }
    UI.refresh();
    return true;
  };
  UI.heldItem = function () { return UI.inv[UI.hotbar]; };
  UI.heldDef = function () { const s = UI.heldItem(); return s ? itemDef(s.id) : null; };
  UI.consumeHeld = function () {
    const s = UI.inv[UI.hotbar];
    if (!s) return;
    s.n--;
    if (s.n <= 0) UI.inv[UI.hotbar] = null;
    UI.refresh();
  };

  // coins
  const COIN_VAL = { copper_coin: 1, silver_coin: 100, gold_coin: 10000 };
  UI.coinTotal = function () {
    let t = 0;
    for (const s of UI.inv) if (s && COIN_VAL[s.id]) t += COIN_VAL[s.id] * s.n;
    return t;
  };
  UI.spendCoins = function (amount) {
    if (UI.coinTotal() < amount) return false;
    let total = UI.coinTotal();
    for (let i = 0; i < 50; i++) if (UI.inv[i] && COIN_VAL[UI.inv[i].id]) UI.inv[i] = null;
    total -= amount;
    const gold = Math.floor(total / 10000); total -= gold * 10000;
    const silver = Math.floor(total / 100); total -= silver * 100;
    if (gold) UI.giveItem('gold_coin', gold);
    if (silver) UI.giveItem('silver_coin', silver);
    if (total) UI.giveItem('copper_coin', total);
    UI.refresh();
    return true;
  };
  UI.fmtCoins = function (c) {
    const g = Math.floor(c / 10000), s = Math.floor((c % 10000) / 100), cp = c % 100;
    const parts = [];
    if (g) parts.push(g + 'g');
    if (s) parts.push(s + 's');
    if (cp || !parts.length) parts.push(cp + 'c');
    return parts.join(' ');
  };

  // ---------------------------------------------------------- equipment math
  UI.computeStats = function () {
    const st = {
      defense: 0, dmgMul: 1, critAdd: 0, manaMaxAdd: 0, manaMul: 1, speedMul: 1,
      doubleJump: false, featherFall: false, noKb: false, lamp: false,
      waterBreath: false, lavaResist: false, regen: 0, wings: false, mapEnemies: false,
      setBonus: null, noBurn: false,
    };
    const pieces = [UI.equip.head, UI.equip.body, UI.equip.legs];
    const setIds = [];
    for (const p of pieces) {
      if (!p) continue;
      const def = itemDef(p.id);
      if (def) { st.defense += def.defense || 0; setIds.push(def.setBonus || null); }
    }
    if (setIds.length === 3 && setIds[0] && setIds.every(s => s === setIds[0])) {
      const sb = D.SET_BONUSES[setIds[0]];
      if (sb) {
        st.setBonus = sb.name;
        if (sb.dmgMul) st.dmgMul *= sb.dmgMul;
        if (sb.crit) st.critAdd += sb.crit;
        if (sb.defense) st.defense += sb.defense;
        if (sb.manaMax) st.manaMaxAdd += sb.manaMax;
        if (sb.manaMul) st.manaMul *= sb.manaMul;
        if (sb.noBurn) st.noBurn = true;
      }
    }
    for (const a of UI.equip.accessories) {
      if (!a) continue;
      switch (a.id) {
        case 'swiftsoles': st.speedMul *= 1.3; break;
        case 'zephyr_charm': st.doubleJump = true; break;
        case 'feather_crest': st.featherFall = true; break;
        case 'bulwark_emblem': st.noKb = true; st.defense += 2; break;
        case 'miners_lamp': st.lamp = true; break;
        case 'aqua_pearl': st.waterBreath = true; break;
        case 'magma_band': st.lavaResist = true; break;
        case 'band_of_renewal': st.regen += 1; break;
        case 'arcane_loop': st.manaMaxAdd += 20; st.manaMul *= 0.9; break;
        case 'lucky_quill': st.critAdd += 8; break;
        case 'watchers_iris': st.dmgMul *= 1.12; st.mapEnemies = true; break;
        case 'cinder_wings': st.wings = true; st.featherFall = true; break;
        default: {
          const def = itemDef(a.id);
          if (def) st.defense += def.defense || 0;
        }
      }
    }
    return st;
  };

  // ------------------------------------------------------------- DOM grids
  let invSlots = [], equipSlots = [], chestSlots = [];
  const EQUIP_KEYS = ['head', 'body', 'legs', 'acc0', 'acc1', 'acc2', 'acc3', 'acc4', 'hook'];
  const EQUIP_LABELS = { head: 'Head', body: 'Body', legs: 'Legs', acc0: 'Acc', acc1: 'Acc', acc2: 'Acc', acc3: 'Acc', acc4: 'Acc', hook: 'Hook' };

  function getEquip(key) {
    if (key.startsWith('acc')) return UI.equip.accessories[+key[3]];
    return UI.equip[key];
  }
  function setEquip(key, v) {
    if (key.startsWith('acc')) UI.equip.accessories[+key[3]] = v;
    else UI.equip[key] = v;
  }
  function equipFits(key, def) {
    if (!def) return false;
    if (key === 'head' || key === 'body' || key === 'legs') return def.slot === key;
    if (key.startsWith('acc')) return def.type === 'accessory';
    if (key === 'hook') return def.type === 'hook';
    return false;
  }

  function makeSlot(cls) {
    const el = document.createElement('div');
    el.className = 'slot ' + (cls || '');
    const cv = document.createElement('canvas');
    cv.width = 32; cv.height = 32;
    cv.style.width = '32px'; cv.style.height = '32px';
    el.appendChild(cv);
    const cnt = document.createElement('span');
    cnt.className = 'cnt';
    el.appendChild(cnt);
    return el;
  }
  function paintSlot(el, item, label) {
    const cv = el.querySelector('canvas');
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, 32, 32);
    const cnt = el.querySelector('.cnt');
    let lab = el.querySelector('.slotlabel');
    if (item && item.id && itemDef(item.id)) {
      g.drawImage(TF.assets.itemIcon(item.id), 0, 0, 32, 32);
      cnt.textContent = item.n > 1 ? item.n : '';
      if (lab) lab.remove();
      const def = itemDef(item.id);
      el.style.borderColor = def.rarity ? D.RARITY_COLORS[def.rarity] : '';
    } else {
      cnt.textContent = '';
      el.style.borderColor = '';
      if (label) {
        if (!lab) { lab = document.createElement('span'); lab.className = 'slotlabel'; el.appendChild(lab); }
        lab.textContent = label;
      } else if (lab) lab.remove();
    }
  }

  function buildGrids() {
    const invGrid = $('inv-grid');
    invGrid.innerHTML = '';
    invSlots = [];
    for (let i = 0; i < 50; i++) {
      const el = makeSlot(i < 10 ? 'hotbar-slot' : '');
      el.addEventListener('mousedown', ev => { ev.preventDefault(); slotClick('inv', i, ev); });
      el.addEventListener('mouseenter', () => showItemTooltip(UI.inv[i], el));
      el.addEventListener('mouseleave', hideTooltip);
      invGrid.appendChild(el);
      invSlots.push(el);
    }
    const eqGrid = $('equip-grid');
    eqGrid.innerHTML = '';
    equipSlots = [];
    for (const key of EQUIP_KEYS) {
      const el = makeSlot('');
      el.addEventListener('mousedown', ev => { ev.preventDefault(); slotClick('equip', key, ev); });
      el.addEventListener('mouseenter', () => showItemTooltip(getEquip(key), el));
      el.addEventListener('mouseleave', hideTooltip);
      eqGrid.appendChild(el);
      equipSlots.push(el);
    }
    const chGrid = $('chest-grid');
    chGrid.innerHTML = '';
    chestSlots = [];
    for (let i = 0; i < 24; i++) {
      const el = makeSlot('');
      el.addEventListener('mousedown', ev => { ev.preventDefault(); slotClick('chest', i, ev); });
      el.addEventListener('mouseenter', () => showItemTooltip(UI.chest && UI.chest.items[i], el));
      el.addEventListener('mouseleave', hideTooltip);
      chGrid.appendChild(el);
      chestSlots.push(el);
    }
  }

  UI.refresh = function () {
    if (!invSlots.length) return;
    for (let i = 0; i < 50; i++) paintSlot(invSlots[i], UI.inv[i], i < 10 ? String((i + 1) % 10) : '');
    EQUIP_KEYS.forEach((key, i) => paintSlot(equipSlots[i], getEquip(key), EQUIP_LABELS[key]));
    if (UI.chest) for (let i = 0; i < 24; i++) paintSlot(chestSlots[i], UI.chest.items[i]);
    refreshCraftList();
    if (TF.game) TF.game.statsDirty = true;
  };

  // ------------------------------------------------------------ slot clicks
  function slotClick(zone, idx, ev) {
    TF.audio.sfx('click');
    const right = ev.button === 2;
    const shift = ev.shiftKey;
    const get = () => zone === 'inv' ? UI.inv[idx] : zone === 'equip' ? getEquip(idx) : UI.chest.items[idx];
    const set = v => {
      if (zone === 'inv') UI.inv[idx] = v;
      else if (zone === 'equip') setEquip(idx, v);
      else { UI.chest.items[idx] = v; TF.net.send({ t: 'chest_set', x: UI.chest.x, y: UI.chest.y, slot: idx, item: v }); }
    };
    const cur = get();

    if (shift && !UI.cursor && cur) {
      // quick-move between chest and inventory
      if (zone === 'chest') { const left = UI.giveItem(cur.id, cur.n); set(left ? { id: cur.id, n: left } : null); }
      else if (zone === 'inv' && UI.chest) {
        for (let i = 0; i < 24 && cur.n > 0; i++) {
          const c = UI.chest.items[i];
          const def = itemDef(cur.id);
          if (!c) { UI.chest.items[i] = { id: cur.id, n: cur.n }; TF.net.send({ t: 'chest_set', x: UI.chest.x, y: UI.chest.y, slot: i, item: UI.chest.items[i] }); UI.inv[idx] = null; break; }
          if (c.id === cur.id && c.n < (def.maxStack || 999)) {
            const add = Math.min((def.maxStack || 999) - c.n, cur.n);
            c.n += add; cur.n -= add;
            TF.net.send({ t: 'chest_set', x: UI.chest.x, y: UI.chest.y, slot: i, item: c });
            if (cur.n <= 0) UI.inv[idx] = null;
          }
        }
      }
      UI.refresh();
      return;
    }

    if (right && !UI.cursor) {
      if (zone === 'inv' && cur) {
        const def = itemDef(cur.id);
        // equip on right click
        for (const key of EQUIP_KEYS) {
          if (equipFits(key, def) && (!key.startsWith('acc') || !getEquip(key))) {
            const old = getEquip(key);
            setEquip(key, { id: cur.id, n: 1 });
            cur.n--;
            if (cur.n <= 0) UI.inv[idx] = old;
            else if (old) UI.giveItem(old.id, old.n);
            TF.audio.sfx('place');
            UI.refresh();
            return;
          }
        }
      } else if (zone === 'equip' && cur) {
        setEquip(idx, null);
        UI.giveItem(cur.id, cur.n);
        UI.refresh();
        return;
      }
      return;
    }

    // left click: pick up / place / swap / merge
    if (!UI.cursor && cur) { set(null); UI.cursor = cur; }
    else if (UI.cursor && !cur) {
      if (zone === 'equip' && !equipFits(idx, itemDef(UI.cursor.id))) return;
      set(UI.cursor); UI.cursor = null;
    } else if (UI.cursor && cur) {
      const def = itemDef(cur.id);
      if (cur.id === UI.cursor.id && cur.n < (def.maxStack || 999)) {
        const add = Math.min((def.maxStack || 999) - cur.n, UI.cursor.n);
        cur.n += add; UI.cursor.n -= add;
        if (UI.cursor.n <= 0) UI.cursor = null;
        set(cur);
      } else {
        if (zone === 'equip' && !equipFits(idx, itemDef(UI.cursor.id))) return;
        set(UI.cursor); UI.cursor = cur;
      }
    }
    UI.refresh();
    updateCursorEl();
  }

  // cursor item element
  let cursorEl = null;
  function updateCursorEl() {
    if (UI.cursor && !cursorEl) {
      cursorEl = document.createElement('canvas');
      cursorEl.width = 32; cursorEl.height = 32;
      cursorEl.style.cssText = 'position:fixed;pointer-events:none;z-index:50;image-rendering:pixelated;width:32px;height:32px';
      document.body.appendChild(cursorEl);
    }
    if (cursorEl) {
      if (!UI.cursor) { cursorEl.remove(); cursorEl = null; return; }
      const g = cursorEl.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, 32, 32);
      g.drawImage(TF.assets.itemIcon(UI.cursor.id), 0, 0, 32, 32);
    }
  }
  document.addEventListener('mousemove', ev => {
    if (cursorEl) { cursorEl.style.left = (ev.clientX + 8) + 'px'; cursorEl.style.top = (ev.clientY + 8) + 'px'; }
  });
  // dropping the cursor item into the world is handled by game.js (click on canvas)
  UI.takeCursor = function () { const c = UI.cursor; UI.cursor = null; updateCursorEl(); UI.refresh(); return c; };

  // --------------------------------------------------------------- crafting
  let craftShowAll = false;
  function canCraft(r) {
    for (const [id, n] of r.in) if (UI.countItem(id) < n) return false;
    return true;
  }
  function stationOk(r) {
    if (r.station === 'hand') return true;
    return TF.game && TF.game.nearStations.has(r.station);
  }
  function refreshCraftList() {
    const list = $('craft-list');
    if (!UI.invOpen) return;
    list.innerHTML = '';
    let shown = 0;
    for (const r of recipes()) {
      if (!stationOk(r)) continue;
      const ok = canCraft(r);
      if (!ok && !craftShowAll) continue;
      if (shown++ > 80) break;
      const def = itemDef(r.out);
      if (!def) continue;
      const el = document.createElement('div');
      el.className = 'craft-item' + (ok ? '' : ' cant');
      const cv = document.createElement('canvas');
      cv.width = 24; cv.height = 24;
      cv.getContext('2d').drawImage(TF.assets.itemIcon(r.out), 0, 0, 24, 24);
      el.appendChild(cv);
      const nm = document.createElement('span');
      nm.className = 'ci-name';
      nm.textContent = def.name + (r.n > 1 ? ' x' + r.n : '');
      el.appendChild(nm);
      const stn = document.createElement('span');
      stn.className = 'ci-station';
      stn.textContent = D.STATIONS[r.station] || r.station;
      el.appendChild(stn);
      el.addEventListener('mouseenter', () => showRecipeTooltip(r, el));
      el.addEventListener('mouseleave', hideTooltip);
      el.addEventListener('mousedown', ev => {
        ev.preventDefault();
        if (!canCraft(r) || !stationOk(r)) return;
        for (const [id, n] of r.in) UI.consumeItem(id, n);
        const left = UI.giveItem(r.out, r.n);
        if (left && TF.game) TF.game.dropItem(r.out, left);
        TF.audio.sfx('craft');
      });
      list.appendChild(el);
    }
    if (!shown) {
      const e = document.createElement('div');
      e.className = 'empty';
      e.textContent = craftShowAll ? 'No stations nearby' : 'Nothing craftable here';
      list.appendChild(e);
    }
  }
  $('craft-all').addEventListener('change', ev => { craftShowAll = ev.target.checked; refreshCraftList(); });

  // ---------------------------------------------------------------- panels
  UI.toggleInventory = function (open) {
    UI.invOpen = open === undefined ? !UI.invOpen : open;
    $('inv-panel').classList.toggle('hidden', !UI.invOpen);
    if (!UI.invOpen) {
      UI.closeChest();
      if (UI.cursor) { if (TF.game) TF.game.dropItem(UI.cursor.id, UI.cursor.n); UI.cursor = null; updateCursorEl(); }
      hideTooltip();
    } else UI.refresh();
    TF.audio.sfx('open');
  };

  UI.openChest = function (x, y, itemsArr) {
    UI.chest = { x, y, items: itemsArr.concat(new Array(24).fill(null)).slice(0, 24) };
    $('chest-panel').classList.remove('hidden');
    UI.toggleInventory(true);
    UI.refresh();
  };
  UI.updateChest = function (x, y, itemsArr) {
    if (UI.chest && UI.chest.x === x && UI.chest.y === y) {
      UI.chest.items = itemsArr.concat(new Array(24).fill(null)).slice(0, 24);
      UI.refresh();
    }
  };
  UI.closeChest = function () {
    if (!UI.chest) return;
    TF.net.send({ t: 'chest_close', x: UI.chest.x, y: UI.chest.y });
    UI.chest = null;
    $('chest-panel').classList.add('hidden');
  };

  // ------------------------------------------------------------------ shops
  UI.openNpc = function (key) {
    const def = TF_MOBS.NPCS[key];
    if (!def) return;
    UI.shopNpc = key;
    $('npc-panel').classList.remove('hidden');
    $('npc-name').textContent = def.name + ' ' + def.title;
    $('npc-text').textContent = def.dialog[Math.floor(Math.random() * def.dialog.length)];
    const shop = $('npc-shop');
    shop.innerHTML = '';
    for (const [id, price] of def.shop) {
      const el = makeSlot('');
      paintSlot(el, { id, n: 1 });
      el.addEventListener('mouseenter', () => showItemTooltip({ id, n: 1 }, el, price));
      el.addEventListener('mouseleave', hideTooltip);
      el.addEventListener('mousedown', ev => {
        ev.preventDefault();
        if (UI.spendCoins(price)) {
          const left = UI.giveItem(id, 1);
          if (left && TF.game) TF.game.dropItem(id, left);
          TF.audio.sfx('coin');
        } else $('npc-text').textContent = "You can't afford that.";
      });
      shop.appendChild(el);
    }
    $('npc-heal').style.display = def.heals ? '' : 'none';
    TF.audio.sfx('open');
  };
  UI.closeNpc = function () { UI.shopNpc = null; $('npc-panel').classList.add('hidden'); };
  $('npc-bye').addEventListener('click', UI.closeNpc);
  $('npc-heal').addEventListener('click', () => {
    const def = TF_MOBS.NPCS[UI.shopNpc];
    if (!def || !def.heals || !TF.game) return;
    if (TF.game.hp >= TF.game.maxHp) { $('npc-text').textContent = 'You look fine to me.'; return; }
    if (UI.spendCoins(def.healPrice)) {
      TF.game.hp = TF.game.maxHp;
      TF.audio.sfx('heal');
      $('npc-text').textContent = 'Good as new!';
    } else $('npc-text').textContent = "You can't afford that.";
  });

  // ---------------------------------------------------------------- tooltips
  const tooltip = $('tooltip');
  function showTooltipHtml(html, el) {
    tooltip.innerHTML = html;
    tooltip.classList.remove('hidden');
    const r = el.getBoundingClientRect();
    tooltip.style.left = Math.min(window.innerWidth - 270, r.right + 6) + 'px';
    tooltip.style.top = Math.max(4, r.top) + 'px';
  }
  function hideTooltip() { tooltip.classList.add('hidden'); }
  UI.hideTooltip = hideTooltip;
  function esc(s) { return String(s).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])); }

  function itemTooltipHtml(def, price) {
    const col = D.RARITY_COLORS[def.rarity || 0];
    let h = `<div class="tt-name" style="color:${col}">${esc(def.name)}</div>`;
    const cls = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic', summon: 'Summon', thrown: 'Thrown' }[def.type];
    if (def.dmg && cls) h += `<div class="tt-line">${def.dmg} ${cls.toLowerCase()} damage</div>`;
    else if (def.dmg && (def.type === 'pick' || def.type === 'axe' || def.type === 'hammer')) h += `<div class="tt-line">${def.dmg} damage</div>`;
    if (def.pick) h += `<div class="tt-line">${def.pick}% pickaxe power</div>`;
    if (def.axe) h += `<div class="tt-line">${def.axe}% axe power</div>`;
    if (def.hammer) h += `<div class="tt-line">${def.hammer}% hammer power</div>`;
    if (def.defense) h += `<div class="tt-line">${def.defense} defense</div>`;
    if (def.mana) h += `<div class="tt-line">Uses ${def.mana} mana</div>`;
    if (def.heal) h += `<div class="tt-line">Restores ${def.heal} HP</div>`;
    if (def.healMana) h += `<div class="tt-line">Restores ${def.healMana} mana</div>`;
    if (def.ammo) h += `<div class="tt-line">Ammo</div>`;
    if (def.type === 'block' || def.type === 'wall') h += `<div class="tt-line">Placeable</div>`;
    if (def.type === 'material') h += `<div class="tt-line">Material</div>`;
    if (def.desc) h += `<div class="tt-line">${esc(def.desc)}</div>`;
    if (def.setBonus && D.SET_BONUSES[def.setBonus]) h += `<div class="tt-line" style="color:#8f8">${esc(D.SET_BONUSES[def.setBonus].name)}</div>`;
    if (price !== undefined) h += `<div class="tt-line" style="color:#ffd24d">Buy: ${UI.fmtCoins(price)}</div>`;
    return h;
  }
  function showItemTooltip(item, el, price) {
    if (!item || !itemDef(item.id)) return hideTooltip();
    showTooltipHtml(itemTooltipHtml(itemDef(item.id), price), el);
  }
  function showRecipeTooltip(r, el) {
    const def = itemDef(r.out);
    let h = itemTooltipHtml(def);
    h += `<div class="tt-line" style="margin-top:4px;color:#9adcff">Requires:</div>`;
    for (const [id, n] of r.in) {
      const have = UI.countItem(id);
      const idef = itemDef(id);
      h += `<div class="tt-line" style="color:${have >= n ? '#8f8' : '#f88'}">${esc(idef ? idef.name : id)} ${have}/${n}</div>`;
    }
    showTooltipHtml(h, el);
  }
  UI.showItemTooltipAt = function (id, x, y) {
    const def = itemDef(id);
    if (!def) return hideTooltip();
    tooltip.innerHTML = itemTooltipHtml(def);
    tooltip.classList.remove('hidden');
    tooltip.style.left = Math.min(window.innerWidth - 270, x + 14) + 'px';
    tooltip.style.top = (y + 14) + 'px';
  };

  // ------------------------------------------------------------------- chat
  UI.addChat = function (text, color) {
    const log = $('chat-log');
    const el = document.createElement('div');
    el.textContent = text;
    el.style.color = color || '#fff';
    log.appendChild(el);
    while (log.children.length > 12) log.removeChild(log.firstChild);
    el.style.opacity = '1';
    setTimeout(() => { el.style.transition = 'opacity 1.5s'; el.style.opacity = '0.15'; }, 9000);
  };
  UI.chatOpen = false;
  UI.toggleChat = function (open) {
    UI.chatOpen = open;
    const input = $('chat-input');
    input.classList.toggle('hidden', !open);
    if (open) input.focus();
    else input.blur();
  };
  $('chat-input').addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      const v = ev.target.value.trim();
      if (v) TF.net.send({ t: 'chat', text: v });
      ev.target.value = '';
      UI.toggleChat(false);
    } else if (ev.key === 'Escape') UI.toggleChat(false);
  });

  // ------------------------------------------------------------ death/pause
  UI.showDeath = function (show, secs) {
    $('death-screen').classList.toggle('hidden', !show);
    if (show) $('death-timer').textContent = 'Respawning in ' + Math.ceil(secs) + '...';
  };
  UI.showPause = function (show) {
    $('pause-menu').classList.toggle('hidden', !show);
    if (show) {
      $('pause-music').value = TF.audio.musicVol * 100;
      $('pause-sfx').value = TF.audio.sfxVol * 100;
      $('pause-code').textContent = TF.worldCode ? 'Invite code: ' + TF.worldCode : '';
    }
  };
  $('btn-resume').addEventListener('click', () => { if (TF.game) TF.game.paused = false; UI.showPause(false); });
  $('btn-quit').addEventListener('click', () => { if (TF.exitToMenu) TF.exitToMenu(); });
  $('pause-music').addEventListener('input', ev => { TF.audio.musicVol = ev.target.value / 100; TF.audio.applyVolumes(); TF.saveSettings && TF.saveSettings(); });
  $('pause-sfx').addEventListener('input', ev => { TF.audio.sfxVol = ev.target.value / 100; TF.audio.applyVolumes(); TF.saveSettings && TF.saveSettings(); });

  document.addEventListener('contextmenu', ev => {
    if (ev.target.closest('#inv-panel') || ev.target.closest('#npc-panel') || ev.target.id === 'game') ev.preventDefault();
  });
})();
