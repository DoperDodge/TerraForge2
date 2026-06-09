/* TerraForge 2 — networking: REST API + in-game websocket */
(function () {
  window.TF = window.TF || {};
  const NET = TF.net = { ws: null, handlers: {}, connected: false };

  // ------------------------------------------------------------------ REST
  NET.token = localStorage.getItem('tf2_token') || null;
  NET.setToken = function (t) {
    NET.token = t;
    if (t) localStorage.setItem('tf2_token', t);
    else localStorage.removeItem('tf2_token');
  };

  NET.api = async function (path, method = 'GET', body) {
    const opts = { method, headers: {} };
    if (NET.token) opts.headers['Authorization'] = 'Bearer ' + NET.token;
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch('/api/' + path, opts);
    let data = {};
    try { data = await res.json(); } catch { /* empty body */ }
    if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
    return data;
  };

  // --------------------------------------------------------------- web socket
  NET.on = function (type, fn) { NET.handlers[type] = fn; };
  NET.send = function (obj) {
    if (NET.ws && NET.ws.readyState === 1) {
      try { NET.ws.send(JSON.stringify(obj)); } catch { /* dropped */ }
    }
  };

  async function inflate(buf) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }

  // Connect to a world. opts: { worldId, code, modHashes:[], charId }
  NET.connect = function (opts) {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        token: NET.token || '', world: opts.worldId, char: opts.charId,
        code: opts.code || '', mods: (opts.modHashes || []).join(','),
      });
      const ws = new WebSocket(`${proto}//${location.host}/ws?${params}`);
      ws.binaryType = 'arraybuffer';
      NET.ws = ws;
      let settled = false;
      ws.onopen = () => { NET.connected = true; };
      ws.onmessage = async ev => {
        if (typeof ev.data !== 'string') {
          // binary frame: [u8 type][payload]
          const u8 = new Uint8Array(ev.data);
          if (u8[0] === 1) {
            try {
              const raw = await inflate(u8.subarray(1));
              if (NET.handlers.world_blob) NET.handlers.world_blob(raw);
            } catch (err) {
              console.error('world decompress failed', err);
              if (!settled) { settled = true; reject(new Error('Could not load world data (browser too old?)')); }
            }
          }
          return;
        }
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'join_ok' && !settled) { settled = true; resolve(m); }
        const h = NET.handlers[m.t];
        if (h) {
          try { h(m); } catch (err) { console.error('handler error', m.t, err); }
        }
      };
      ws.onclose = () => {
        NET.connected = false;
        if (!settled) { settled = true; reject(new Error('Could not join world (check mods / join code)')); }
        if (NET.handlers._close) NET.handlers._close();
      };
      ws.onerror = () => { /* onclose follows */ };
      setTimeout(() => { if (!settled) { settled = true; try { ws.close(); } catch {} reject(new Error('Connection timed out')); } }, 20000);
    });
  };

  NET.disconnect = function () {
    if (NET.ws) { try { NET.ws.close(); } catch { /* already closed */ } }
    NET.ws = null;
    NET.connected = false;
    NET.handlers = {};
  };
})();
