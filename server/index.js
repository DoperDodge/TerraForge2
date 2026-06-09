/* TerraForge 2 — HTTP + WebSocket server (zero npm dependencies).
   Serves the client, the account/world/mod REST API and in-game websockets. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const store = require('./store.js');
const { WorldHub } = require('./game.js');
const { generateWorld } = require('./worldgen.js');
const DEFS = require('../shared/defs.js');

const PORT = process.env.PORT || 3000;
const CLIENT_DIR = path.join(__dirname, '..', 'client');
const SHARED_DIR = path.join(__dirname, '..', 'shared');
const hub = new WorldHub();

// ------------------------------------------------------------------ helpers
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
};
function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}
function authUser(req, url) {
  let token = url.searchParams.get('token');
  const h = req.headers.authorization;
  if (!token && h && h.startsWith('Bearer ')) token = h.slice(7);
  if (!token) return null;
  const username = store.getSession(token);
  if (!username) return null;
  const user = store.getUser(username);
  return user ? { user, token } : null;
}
function publicUser(user) {
  return {
    username: user.username,
    characters: user.characters,
    worlds: store.listUserWorlds(user),
    mods: user.mods.map(m => ({ name: m.name, version: m.version, hash: m.hash })),
  };
}

// simple per-IP login throttle
const loginAttempts = new Map();
function throttled(ip) {
  const now = Date.now();
  const a = loginAttempts.get(ip) || { n: 0, reset: now + 60000 };
  if (now > a.reset) { a.n = 0; a.reset = now + 60000; }
  a.n++;
  loginAttempts.set(ip, a);
  return a.n > 20;
}

// --------------------------------------------------------------------- API
async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const route = parts.slice(1);
  const ip = req.socket.remoteAddress || '?';
  try {
    // ---- auth
    if (req.method === 'POST' && route[0] === 'register') {
      if (throttled(ip)) return sendJSON(res, 429, { error: 'Too many attempts, slow down.' });
      const b = await readBody(req);
      const r = store.createUser(String(b.username || ''), String(b.password || ''));
      if (r.error) return sendJSON(res, 400, { error: r.error });
      const token = store.createSession(r.user.username);
      return sendJSON(res, 200, { token, me: publicUser(r.user) });
    }
    if (req.method === 'POST' && route[0] === 'login') {
      if (throttled(ip)) return sendJSON(res, 429, { error: 'Too many attempts, slow down.' });
      const b = await readBody(req);
      const user = store.verifyUser(String(b.username || ''), String(b.password || ''));
      if (!user) return sendJSON(res, 401, { error: 'Wrong username or password' });
      const token = store.createSession(user.username);
      return sendJSON(res, 200, { token, me: publicUser(user) });
    }

    const auth = authUser(req, url);
    if (!auth) return sendJSON(res, 401, { error: 'Not signed in' });
    const { user, token } = auth;

    if (req.method === 'POST' && route[0] === 'logout') {
      store.deleteSession(token);
      return sendJSON(res, 200, { ok: true });
    }
    if (req.method === 'GET' && route[0] === 'me') {
      return sendJSON(res, 200, { me: publicUser(user) });
    }

    // ---- characters
    if (route[0] === 'chars') {
      if (req.method === 'POST' && !route[1]) {
        const b = await readBody(req);
        const r = store.newCharacter(user, b.name, b.appearance);
        if (r.error) return sendJSON(res, 400, { error: r.error });
        return sendJSON(res, 200, { character: r.character });
      }
      if (req.method === 'PUT' && route[1]) {
        const b = await readBody(req);
        b.id = route[1];
        const ok = store.saveCharacter(user, b);
        return sendJSON(res, ok ? 200 : 404, ok ? { ok: true } : { error: 'No such character' });
      }
      if (req.method === 'DELETE' && route[1]) {
        store.deleteCharacter(user, route[1]);
        return sendJSON(res, 200, { ok: true });
      }
    }

    // ---- worlds
    if (route[0] === 'worlds') {
      if (req.method === 'POST' && !route[1]) {
        const b = await readBody(req);
        if (!DEFS.WORLD_SIZES[b.size]) b.size = 'medium';
        // attach full mod data from the user's library
        const mods = [];
        for (const name of Array.isArray(b.mods) ? b.mods.slice(0, 10) : []) {
          const m = user.mods.find(mm => mm.name === name);
          if (m) mods.push(m);
        }
        const r = store.createWorldRecord(user, {
          name: b.name, size: b.size, seed: String(b.seed || ''), visibility: b.visibility, mods,
        }, generateWorld);
        if (r.error) return sendJSON(res, 400, { error: r.error });
        return sendJSON(res, 200, { world: { id: r.meta.id, name: r.meta.name, size: r.meta.size, code: r.meta.code, visibility: r.meta.visibility } });
      }
      if (req.method === 'GET' && route[1] === 'public') {
        return sendJSON(res, 200, { worlds: store.listPublicWorlds() });
      }
      if (req.method === 'GET' && route[1] === 'resolve') {
        const wm = store.findWorldByCode(url.searchParams.get('code'));
        if (!wm) return sendJSON(res, 404, { error: 'No world with that code' });
        return sendJSON(res, 200, { world: wm });
      }
      if (req.method === 'GET' && route[2] === 'mods') {
        const data = store.loadWorldData(route[1]);
        if (!data) return sendJSON(res, 404, { error: 'No such world' });
        return sendJSON(res, 200, { mods: data.meta.mods || [] });
      }
      if (req.method === 'DELETE' && route[1]) {
        if (hub.live.has(route[1])) return sendJSON(res, 400, { error: 'World is currently running' });
        const ok = store.deleteWorld(user, route[1]);
        return sendJSON(res, ok ? 200 : 403, ok ? { ok: true } : { error: 'Not your world' });
      }
    }

    // ---- mods
    if (route[0] === 'mods') {
      if (req.method === 'POST' && !route[1]) {
        const b = await readBody(req);
        const r = store.saveMod(user, b.mod);
        if (r.error) return sendJSON(res, 400, { error: r.error });
        return sendJSON(res, 200, { mod: { name: r.mod.name, version: r.mod.version, hash: r.mod.hash } });
      }
      if (req.method === 'GET' && route[1]) {
        const m = user.mods.find(mm => mm.name === decodeURIComponent(route[1]));
        if (!m) return sendJSON(res, 404, { error: 'No such mod' });
        return sendJSON(res, 200, { mod: m });
      }
      if (req.method === 'DELETE' && route[1]) {
        store.deleteMod(user, decodeURIComponent(route[1]));
        return sendJSON(res, 200, { ok: true });
      }
    }

    return sendJSON(res, 404, { error: 'Unknown API route' });
  } catch (err) {
    return sendJSON(res, 400, { error: err.message || 'Bad request' });
  }
}

// ------------------------------------------------------------- static files
function serveStatic(req, res, url) {
  let p = url.pathname;
  if (p === '/' || p === '/index.html') p = '/client/index.html';
  let base, rel;
  if (p.startsWith('/client/')) { base = CLIENT_DIR; rel = p.slice(8); }
  else if (p.startsWith('/shared/')) { base = SHARED_DIR; rel = p.slice(8); }
  else { res.writeHead(404); return res.end('not found'); }
  const file = path.join(base, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

// --------------------------------------------------------------- websockets
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

class WSConn {
  constructor(socket) {
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.fragments = null;
    this.fragOp = 0;
    this.closed = false;
    this.onmessage = null;
    this.onclose = null;
    socket.on('data', d => this.feed(d));
    const bye = () => { if (!this.closed) { this.closed = true; if (this.onclose) this.onclose(); } };
    socket.on('close', bye);
    socket.on('error', bye);
    socket.on('end', bye);
  }
  feed(data) {
    this.buffer = Buffer.concat([this.buffer, data]);
    while (true) {
      const f = this.parseFrame();
      if (!f) break;
      this.handleFrame(f);
      if (this.closed) break;
    }
    if (this.buffer.length > 4 * 1024 * 1024) this.destroy(); // runaway buffer
  }
  parseFrame() {
    const buf = this.buffer;
    if (buf.length < 2) return null;
    const fin = (buf[0] & 0x80) !== 0;
    const op = buf[0] & 0x0f;
    const masked = (buf[1] & 0x80) !== 0;
    let len = buf[1] & 0x7f;
    let off = 2;
    if (len === 126) { if (buf.length < 4) return null; len = buf.readUInt16BE(2); off = 4; }
    else if (len === 127) {
      if (buf.length < 10) return null;
      const hi = buf.readUInt32BE(2), lo = buf.readUInt32BE(6);
      if (hi !== 0) { this.destroy(); return null; }
      len = lo; off = 10;
    }
    if (len > 2 * 1024 * 1024) { this.destroy(); return null; }
    let mask = null;
    if (masked) { if (buf.length < off + 4) return null; mask = buf.slice(off, off + 4); off += 4; }
    if (buf.length < off + len) return null;
    const payload = Buffer.from(buf.slice(off, off + len));
    if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
    this.buffer = buf.slice(off + len);
    return { fin, op, payload };
  }
  handleFrame(f) {
    switch (f.op) {
      case 0x0: // continuation
        if (!this.fragments) return this.destroy();
        this.fragments.push(f.payload);
        if (f.fin) {
          const full = Buffer.concat(this.fragments);
          const op = this.fragOp;
          this.fragments = null;
          this.emitMessage(op, full);
        }
        break;
      case 0x1: case 0x2:
        if (!f.fin) { this.fragments = [f.payload]; this.fragOp = f.op; }
        else this.emitMessage(f.op, f.payload);
        break;
      case 0x8: this.close(); break;
      case 0x9: this.sendFrame(0xA, f.payload); break;
      case 0xA: break; // pong
      default: this.destroy();
    }
  }
  emitMessage(op, payload) {
    if (!this.onmessage) return;
    try { this.onmessage(op === 0x1 ? payload.toString('utf8') : payload, op === 0x2); }
    catch (err) { console.error('ws handler error', err); }
  }
  sendFrame(op, payload) {
    if (this.closed || this.socket.destroyed) return;
    const len = payload.length;
    let head;
    if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
    else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[1] = 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(len, 6); }
    head[0] = 0x80 | op;
    try { this.socket.write(Buffer.concat([head, payload])); } catch { this.destroy(); }
  }
  send(data, opts) {
    const binary = opts && opts.binary;
    this.sendFrame(binary ? 0x2 : 0x1, Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8'));
  }
  close() {
    if (this.closed) return;
    this.sendFrame(0x8, Buffer.alloc(0));
    this.destroy();
  }
  destroy() {
    if (this.closed) return;
    this.closed = true;
    try { this.socket.destroy(); } catch { /* already gone */ }
    if (this.onclose) this.onclose();
  }
}

// -------------------------------------------------------------------- server
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.writeHead(200); return res.end('ok'); }
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
  if (req.method === 'GET') return serveStatic(req, res, url);
  res.writeHead(405); res.end();
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws' || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n'); return socket.destroy();
  }
  const fail = msg => {
    socket.write('HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\n\r\n' + msg);
    socket.destroy();
  };
  // auth
  const token = url.searchParams.get('token');
  const username = token && store.getSession(token);
  const user = username && store.getUser(username);
  if (!user) return fail('bad token');
  const char = user.characters.find(c => c.id === url.searchParams.get('char'));
  if (!char) return fail('bad character');
  const wid = url.searchParams.get('world');
  const data = store.loadWorldData(wid || '');
  if (!data) return fail('no such world');
  const meta = data.meta;
  const isOwner = meta.owner === user.username;
  const codeOk = (url.searchParams.get('code') || '').toUpperCase() === meta.code;
  if (!isOwner && meta.visibility === 'private') return fail('world is private');
  if (!isOwner && meta.visibility === 'code' && !codeOk) return fail('wrong join code');
  // mod match: client reports the mod hashes it has loaded
  const clientHashes = (url.searchParams.get('mods') || '').split(',').filter(Boolean).sort().join(',');
  const worldHashes = (meta.mods || []).map(m => m.hash).sort().join(',');
  if (clientHashes !== worldHashes) return fail('mod mismatch');

  // handshake
  const key = req.headers['sec-websocket-key'];
  if (!key) return fail('bad handshake');
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);

  const ws = new WSConn(socket);
  const lw = hub.getLive(wid);
  if (!lw) return ws.close();
  lw.addPlayer(ws, user, char);
  ws.onmessage = (msg, binary) => {
    if (binary) return;
    let m;
    try { m = JSON.parse(msg); } catch { return; }
    if (m && typeof m.t === 'string') lw.handle(ws, m);
  };
  ws.onclose = () => lw.removePlayer(ws);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`TerraForge 2 server listening on :${PORT}`);
  console.log(`data dir: ${store.DATA_DIR}`);
});

process.on('SIGTERM', () => {
  console.log('shutting down, saving worlds...');
  hub.shutdown();
  process.exit(0);
});
process.on('SIGINT', () => {
  hub.shutdown();
  process.exit(0);
});
