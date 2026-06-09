/* TerraForge 2 — boot, input and the main loop */
(function () {
  window.TF = window.TF || {};
  const canvas = document.getElementById('game');
  const bgCanvas = document.getElementById('bg');
  const ctx = canvas.getContext('2d');
  const bgCtx = bgCanvas.getContext('2d');
  TF.canvas = canvas;
  TF.game = null;

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    bgCanvas.width = window.innerWidth;
    bgCanvas.height = window.innerHeight;
    ctx.imageSmoothingEnabled = false;
    bgCtx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------------ input
  window.addEventListener('keydown', ev => {
    TF.audio.init(); TF.audio.resume();
    const g = TF.game;
    if (!g) return;
    if (TF.ui.chatOpen) return;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    g.keys[k] = true;

    if (k === 'Enter') { TF.ui.toggleChat(true); ev.preventDefault(); return; }
    if (k === 'e') { g.fireHook(); return; }
    if (k === 'm') { g.showMap = !g.showMap; return; }
    if (k === 'i' || k === 'Tab') { TF.ui.toggleInventory(); ev.preventDefault(); return; }
    if (k === 'Escape') {
      if (TF.ui.invOpen) TF.ui.toggleInventory(false);
      else if (TF.ui.shopNpc) TF.ui.closeNpc();
      else if (g.showMap) g.showMap = false;
      else { g.paused = !g.paused; TF.ui.showPause(g.paused); }
      return;
    }
    if (k >= '0' && k <= '9') {
      TF.ui.hotbar = (parseInt(k, 10) + 9) % 10;
      TF.ui.refresh();
      g.mineTarget = null;
      return;
    }
    if (k === 'q') { // quick-drop held item
      const s = TF.ui.inv[TF.ui.hotbar];
      if (s) {
        g.dropItem(s.id, 1);
        s.n--; if (s.n <= 0) TF.ui.inv[TF.ui.hotbar] = null;
        TF.ui.refresh();
      }
      return;
    }
    if (k === 'h') { // quick-heal: drink first healing vial
      for (const id of ['lesser_healing_vial', 'healing_vial', 'greater_healing_vial']) {
        const def = (TF.itemsReg || TF_DEFS.ITEMS)[id];
        if (TF.ui.countItem(id) > 0 && !g.buffs.potion_sick) {
          g.hp = Math.min(g.maxHp, g.hp + def.heal);
          g.buffs.potion_sick = 30;
          TF.ui.consumeItem(id, 1);
          g.addText(g.x, g.y - 2, '+' + def.heal, '#5f5');
          TF.audio.sfx('drink');
          break;
        }
      }
      return;
    }
  });
  window.addEventListener('keyup', ev => {
    const g = TF.game;
    if (!g) return;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    g.keys[k] = false;
    if (k === ' ' || k === 'w' || k === 'ArrowUp') {
      // releasing jump releases a latched hook
      if (g.hook && g.hook.latched) g.hook = null;
    }
  });
  window.addEventListener('blur', () => { if (TF.game) TF.game.keys = {}; });

  canvas.addEventListener('mousemove', ev => {
    if (!TF.game) return;
    TF.game.mouse.x = ev.clientX;
    TF.game.mouse.y = ev.clientY;
    TF.game.mouseOverUI = false;
  });
  document.addEventListener('mousemove', ev => {
    if (!TF.game) return;
    TF.game.mouse.x = ev.clientX;
    TF.game.mouse.y = ev.clientY;
    TF.game.mouseOverUI = !!(ev.target.closest && (ev.target.closest('#inv-panel') || ev.target.closest('#npc-panel') || ev.target.closest('#pause-menu')));
  });
  canvas.addEventListener('mousedown', ev => {
    TF.audio.init(); TF.audio.resume();
    const g = TF.game;
    if (!g || TF.ui.chatOpen) return;
    if (ev.button === 0) {
      // drop cursor item into the world if holding one
      if (TF.ui.cursor) {
        const c = TF.ui.takeCursor();
        g.dropItem(c.id, c.n);
        return;
      }
      g.mouse.down = true;
    } else if (ev.button === 2) {
      g.mouse.rdown = true;
    }
    ev.preventDefault();
  });
  window.addEventListener('mouseup', ev => {
    const g = TF.game;
    if (!g) return;
    if (ev.button === 0) { g.mouse.down = false; g.mineTarget = null; }
  });
  canvas.addEventListener('wheel', ev => {
    const g = TF.game;
    if (!g) return;
    TF.ui.hotbar = (TF.ui.hotbar + (ev.deltaY > 0 ? 1 : 9)) % 10;
    TF.ui.refresh();
    g.mineTarget = null;
    ev.preventDefault();
  }, { passive: false });

  // ------------------------------------------------------------- game flow
  TF.startGame = function (join) {
    TF.menu.hideAll();
    const game = new TF.Game(join);
    TF.game = game;
    TF.ui.initGame(TF.char);
    game.statsDirty = true;
    // hp from character max
    game.hp = game.maxHp;
    bgCanvas.style.display = 'none';
    // wait for the world blob, then hide loading
    const waitReady = setInterval(() => {
      if (game.ready) {
        clearInterval(waitReady);
        document.getElementById('screen-loading').classList.add('hidden');
        TF.ui.addChat('Welcome to TerraForge 2! Press I for inventory, Enter to chat.', '#ffd24d');
        if (TF.worldCode) TF.ui.addChat('Invite code: ' + TF.worldCode, '#8af');
      } else {
        document.getElementById('screen-loading').classList.remove('hidden');
        document.getElementById('loadbar-fill').style.width = '80%';
      }
    }, 120);
  };

  TF.exitToMenu = function (reason) {
    if (TF.game) {
      TF.net.send({ t: 'save_char', data: TF.ui.charData() });
      // persist locally too so the character list shows fresh stats
      const ch = TF.char;
      if (ch) {
        ch.inventory = TF.ui.inv;
        ch.equipment = TF.ui.equip;
        ch.maxHp = TF.game.maxHp;
        ch.maxMana = TF.game.maxMana;
      }
    }
    setTimeout(() => {
      TF.net.disconnect();
      TF.game = null;
      TF.ui.teardown();
      TF.ui.showPause(false);
      bgCanvas.style.display = '';
      TF.menu.show('screen-main');
      if (reason) alert(reason);
    }, 120);
  };

  // -------------------------------------------------------------- main loop
  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;
  function loop(now) {
    requestAnimationFrame(loop);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;

    const g = TF.game;
    if (g) {
      acc += dt;
      while (acc >= STEP) {
        g.update(STEP); // multiplayer worlds never truly pause
        acc -= STEP;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      g.render(ctx, canvas.width, canvas.height);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // animated title background
      TF.menu.renderTitleBg(bgCtx, bgCanvas.width, bgCanvas.height, now / 1000);
    }
  }

  // -------------------------------------------------------------------- boot
  window.addEventListener('beforeunload', () => {
    if (TF.game) TF.net.send({ t: 'save_char', data: TF.ui.charData() });
  });

  TF.menu.loadSettings();
  TF.menu.tryAutoLogin();
  requestAnimationFrame(loop);
})();
