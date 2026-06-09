/* TerraForge 2 — persistence: accounts, sessions, characters, worlds, mods.
   Plain-file storage under DATA_DIR (mount a Railway volume there to keep
   accounts/worlds across deploys). */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const USERS_DIR = path.join(DATA_DIR, 'users');
const WORLDS_DIR = path.join(DATA_DIR, 'worlds');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

for (const d of [DATA_DIR, USERS_DIR, WORLDS_DIR]) fs.mkdirSync(d, { recursive: true });

// ------------------------------------------------------------------- utils
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJSON(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, file);
}
function id(n = 10) { return crypto.randomBytes(n).toString('hex'); }
function sanitizeName(name) {
  return String(name || '').trim().slice(0, 24).replace(/[^\w \-'.!]/g, '');
}
function userFile(username) { return path.join(USERS_DIR, username.toLowerCase() + '.json'); }

// ---------------------------------------------------------------- accounts
function validUsername(u) { return /^[a-zA-Z0-9_]{3,20}$/.test(u); }

function createUser(username, password) {
  if (!validUsername(username)) return { error: 'Username must be 3-20 letters, numbers or _' };
  if (typeof password !== 'string' || password.length < 6) return { error: 'Password must be at least 6 characters' };
  const file = userFile(username);
  if (fs.existsSync(file)) return { error: 'That username is taken' };
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  const user = {
    username, salt, hash, createdAt: Date.now(),
    characters: [], worlds: [], mods: [],
  };
  writeJSON(file, user);
  return { user };
}

function getUser(username) {
  if (!validUsername(username || '')) return null;
  return readJSON(userFile(username), null);
}

function saveUser(user) { writeJSON(userFile(user.username), user); }

function verifyUser(username, password) {
  const user = getUser(username);
  if (!user) return null;
  const hash = crypto.scryptSync(String(password), user.salt, 64);
  const stored = Buffer.from(user.hash, 'hex');
  if (hash.length !== stored.length || !crypto.timingSafeEqual(hash, stored)) return null;
  return user;
}

// ---------------------------------------------------------------- sessions
let sessions = readJSON(SESSIONS_FILE, {});
let sessionsDirty = false;
function createSession(username) {
  const token = id(24);
  sessions[token] = { username, at: Date.now() };
  sessionsDirty = true;
  return token;
}
function getSession(token) {
  const s = sessions[token];
  return s ? s.username : null;
}
function deleteSession(token) { delete sessions[token]; sessionsDirty = true; }
setInterval(() => { if (sessionsDirty) { writeJSON(SESSIONS_FILE, sessions); sessionsDirty = false; } }, 5000).unref();

// -------------------------------------------------------------- characters
function newCharacter(user, name, appearance) {
  name = sanitizeName(name);
  if (!name) return { error: 'Character needs a name' };
  if (user.characters.length >= 12) return { error: 'Character limit reached (12)' };
  const ch = {
    id: id(8), name,
    appearance: appearance || {},
    maxHp: 100, maxMana: 20,
    inventory: defaultInventory(),
    equipment: { head: null, body: null, legs: null, accessories: [null, null, null, null, null], hook: null },
    playTime: 0, createdAt: Date.now(),
  };
  user.characters.push(ch);
  saveUser(user);
  return { character: ch };
}
function defaultInventory() {
  const inv = new Array(50).fill(null);
  inv[0] = { id: 'copper_sword', n: 1 };
  inv[1] = { id: 'copper_pickaxe', n: 1 };
  inv[2] = { id: 'copper_axe', n: 1 };
  inv[3] = { id: 'torch', n: 10 };
  return inv;
}
function saveCharacter(user, charData) {
  const i = user.characters.findIndex(c => c.id === charData.id);
  if (i < 0) return false;
  // server-side caps so a hacked client can't persist absurd stats
  charData.maxHp = Math.min(400, Math.max(100, charData.maxHp | 0));
  charData.maxMana = Math.min(200, Math.max(20, charData.maxMana | 0));
  user.characters[i] = Object.assign(user.characters[i], {
    name: sanitizeName(charData.name) || user.characters[i].name,
    appearance: charData.appearance || user.characters[i].appearance,
    maxHp: charData.maxHp, maxMana: charData.maxMana,
    inventory: Array.isArray(charData.inventory) ? charData.inventory.slice(0, 60) : user.characters[i].inventory,
    equipment: charData.equipment || user.characters[i].equipment,
    playTime: charData.playTime || user.characters[i].playTime,
  });
  saveUser(user);
  return true;
}
function deleteCharacter(user, charId) {
  user.characters = user.characters.filter(c => c.id !== charId);
  saveUser(user);
}

// ------------------------------------------------------------------ worlds
const worldIndexFile = path.join(WORLDS_DIR, 'index.json');
let worldIndex = readJSON(worldIndexFile, {}); // id -> {id,name,owner,size,code,visibility,createdAt}
function saveWorldIndex() { writeJSON(worldIndexFile, worldIndex); }

function makeJoinCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = '';
    for (let i = 0; i < 6; i++) code += chars[crypto.randomInt(chars.length)];
  } while (Object.values(worldIndex).some(wm => wm.code === code));
  return code;
}

function createWorldRecord(user, { name, size, seed, visibility, mods }, genFn) {
  if (user.worlds.length >= 8) return { error: 'World limit reached (8)' };
  name = sanitizeName(name) || 'New World';
  const gen = genFn({ size, seed });
  const wid = id(8);
  const meta = {
    id: wid, name, owner: user.username, size: gen.size, seed: gen.seed,
    w: gen.w, h: gen.h,
    code: makeJoinCode(),
    visibility: ['private', 'code', 'public'].includes(visibility) ? visibility : 'code',
    mods: Array.isArray(mods) ? mods : [],
    createdAt: Date.now(),
    spawnX: gen.spawnX, spawnY: gen.spawnY,
    surface: gen.surface, biome: gen.biome, layers: gen.layers,
    chests: gen.chests,
    killedBosses: [], npcsUnlocked: ['sage'],
    time: 0.3 * 870, // mid-morning
    playerSpawns: {},
  };
  writeWorldData(wid, meta, gen.blocks, gen.walls, gen.liquid);
  worldIndex[wid] = pickIndexMeta(meta);
  saveWorldIndex();
  user.worlds.push(wid);
  saveUser(user);
  return { meta };
}

function pickIndexMeta(meta) {
  return {
    id: meta.id, name: meta.name, owner: meta.owner, size: meta.size,
    code: meta.code, visibility: meta.visibility, createdAt: meta.createdAt,
    mods: (meta.mods || []).map(m => ({ name: m.name, version: m.version, hash: m.hash })),
  };
}

function writeWorldData(wid, meta, blocks, walls, liquid) {
  writeJSON(path.join(WORLDS_DIR, wid + '.meta.json'), meta);
  const buf = Buffer.concat([Buffer.from(blocks.buffer, blocks.byteOffset, blocks.length),
    Buffer.from(walls.buffer, walls.byteOffset, walls.length),
    Buffer.from(liquid.buffer, liquid.byteOffset, liquid.length)]);
  fs.writeFileSync(path.join(WORLDS_DIR, wid + '.tiles.bin'), zlib.deflateRawSync(buf));
}

function loadWorldData(wid) {
  const meta = readJSON(path.join(WORLDS_DIR, wid + '.meta.json'), null);
  if (!meta) return null;
  const raw = zlib.inflateRawSync(fs.readFileSync(path.join(WORLDS_DIR, wid + '.tiles.bin')));
  const n = meta.w * meta.h;
  return {
    meta,
    blocks: new Uint8Array(raw.buffer, raw.byteOffset, n).slice(),
    walls: new Uint8Array(raw.buffer, raw.byteOffset + n, n).slice(),
    liquid: new Uint8Array(raw.buffer, raw.byteOffset + 2 * n, n).slice(),
  };
}

function deleteWorld(user, wid) {
  if (!worldIndex[wid] || worldIndex[wid].owner !== user.username) return false;
  delete worldIndex[wid];
  saveWorldIndex();
  user.worlds = user.worlds.filter(w => w !== wid);
  saveUser(user);
  for (const suf of ['.meta.json', '.tiles.bin']) {
    try { fs.unlinkSync(path.join(WORLDS_DIR, wid + suf)); } catch { /* gone already */ }
  }
  return true;
}

function listUserWorlds(user) {
  return user.worlds.map(wid => worldIndex[wid]).filter(Boolean);
}
function listPublicWorlds() {
  return Object.values(worldIndex).filter(wm => wm.visibility === 'public');
}
function findWorldByCode(code) {
  code = String(code || '').toUpperCase().trim();
  return Object.values(worldIndex).find(wm => wm.code === code) || null;
}
function updateWorldIndex(meta) {
  worldIndex[meta.id] = pickIndexMeta(meta);
  saveWorldIndex();
}

// -------------------------------------------------------------------- mods
function modHash(data) {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
}
function saveMod(user, modJson) {
  if (!modJson || typeof modJson !== 'object') return { error: 'Invalid mod file' };
  const name = sanitizeName(modJson.name);
  if (!name) return { error: 'Mod needs a "name" field' };
  const version = String(modJson.version || '1.0');
  const data = {
    name, version,
    items: Array.isArray(modJson.items) ? modJson.items.slice(0, 200) : [],
    tiles: Array.isArray(modJson.tiles) ? modJson.tiles.slice(0, 40) : [],
    recipes: Array.isArray(modJson.recipes) ? modJson.recipes.slice(0, 300) : [],
    enemies: Array.isArray(modJson.enemies) ? modJson.enemies.slice(0, 40) : [],
  };
  if (JSON.stringify(data).length > 400000) return { error: 'Mod too large (400KB max)' };
  const hash = modHash(data);
  user.mods = user.mods.filter(m => m.name !== name);
  if (user.mods.length >= 20) return { error: 'Mod limit reached (20)' };
  const mod = { name, version, hash, data };
  user.mods.push(mod);
  saveUser(user);
  return { mod };
}
function deleteMod(user, name) {
  user.mods = user.mods.filter(m => m.name !== name);
  saveUser(user);
}

module.exports = {
  DATA_DIR,
  createUser, getUser, saveUser, verifyUser,
  createSession, getSession, deleteSession,
  newCharacter, saveCharacter, deleteCharacter,
  createWorldRecord, loadWorldData, writeWorldData, deleteWorld,
  listUserWorlds, listPublicWorlds, findWorldByCode, updateWorldIndex,
  saveMod, deleteMod, modHash, sanitizeName,
};
