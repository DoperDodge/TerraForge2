// end-to-end smoke test: register -> char -> world -> ws join -> play actions
const base = 'http://localhost:3000';
const j = (r) => r.json();
const u = 'smoke' + Math.floor(Math.random() * 1e6);
let res = await fetch(base + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'secret123' }) }).then(j);
if (!res.token) throw new Error('register failed: ' + JSON.stringify(res));
const tok = res.token;
const H = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok };
const ch = await fetch(base + '/api/chars', { method: 'POST', headers: H, body: JSON.stringify({ name: 'Smokey', appearance: { hair: 2 } }) }).then(j);
if (!ch.character) throw new Error('char failed');
const w = await fetch(base + '/api/worlds', { method: 'POST', headers: H, body: JSON.stringify({ name: 'SmokeWorld', size: 'small', seed: '42' }) }).then(j);
if (!w.world) throw new Error('world failed: ' + JSON.stringify(w));
console.log('world:', w.world.id, 'code:', w.world.code);
const mod = JSON.parse(await (await fetch(base + '/client/example-mod.json')).text());
const mr = await fetch(base + '/api/mods', { method: 'POST', headers: H, body: JSON.stringify({ mod }) }).then(j);
console.log('mod saved:', mr.mod && mr.mod.hash);
const w2 = await fetch(base + '/api/worlds', { method: 'POST', headers: H, body: JSON.stringify({ name: 'ModWorld', size: 'small', seed: '7', mods: ['CrystalCaves'] }) }).then(j);
const wm = await fetch(base + `/api/worlds/${w2.world.id}/mods`, { headers: H }).then(j);
console.log('world mods:', wm.mods.map(m => m.name + ':' + m.hash).join(','));

const ws = new WebSocket(`ws://localhost:3000/ws?token=${tok}&world=${w.world.id}&char=${ch.character.id}`);
ws.binaryType = 'arraybuffer';
let gotJoin = false, gotBlob = false, gotSnap = false, gotTileEcho = false, joinData = null;
ws.onmessage = async ev => {
  if (typeof ev.data !== 'string') {
    const u8 = new Uint8Array(ev.data);
    if (u8[0] === 1) {
      const ds = new DecompressionStream('deflate-raw');
      const ab = await new Response(new Blob([u8.subarray(1)]).stream().pipeThrough(ds)).arrayBuffer();
      const n = joinData.w * joinData.h;
      gotBlob = ab.byteLength === 3 * n;
      console.log('blob bytes:', ab.byteLength, 'expected:', 3 * n, 'ok:', gotBlob);
      const sx = Math.floor(joinData.x), sy = Math.floor(joinData.y) + 3;
      ws.send(JSON.stringify({ t: 'state', x: joinData.x, y: joinData.y, vx: 0, vy: 0, dir: 1, anim: 0, hp: 100, maxHp: 100, defense: 0 }));
      ws.send(JSON.stringify({ t: 'tile', x: sx, y: sy, layer: 0, id: 0, pick: 35 }));
      ws.send(JSON.stringify({ t: 'chat', text: 'hello world' }));
    }
    return;
  }
  const m = JSON.parse(ev.data);
  if (m.t === 'join_ok') { gotJoin = true; joinData = m; console.log('join_ok: w=' + m.w + ' h=' + m.h + ' layers=' + JSON.stringify(m.layers)); }
  if (m.t === 'snap') gotSnap = true;
  if (m.t === 'tiles' && m.edits.some(e => e[3] === 0)) gotTileEcho = true;
};
await new Promise(r => setTimeout(r, 3500));
console.log('join:', gotJoin, 'blob:', gotBlob, 'snap:', gotSnap, 'tileEcho:', gotTileEcho);

const bad = new WebSocket(`ws://localhost:3000/ws?token=${tok}&world=${w2.world.id}&char=${ch.character.id}`);
let badJoin = false;
bad.onmessage = ev => { if (typeof ev.data === 'string' && JSON.parse(ev.data).t === 'join_ok') badJoin = true; };
await new Promise(r => setTimeout(r, 800));
console.log('mod-mismatch rejected:', !badJoin);

const hash = wm.mods[0].hash;
const good = new WebSocket(`ws://localhost:3000/ws?token=${tok}&world=${w2.world.id}&char=${ch.character.id}&mods=${hash}`);
let goodJoin = false;
good.onmessage = ev => { if (typeof ev.data === 'string' && JSON.parse(ev.data).t === 'join_ok') goodJoin = true; };
await new Promise(r => setTimeout(r, 1200));
console.log('modded world join with matching hash:', goodJoin);
if (!(gotJoin && gotBlob && gotSnap && gotTileEcho && !badJoin && goodJoin)) { console.log('SMOKE_FAIL'); process.exit(1); }
console.log('SMOKE_OK');
process.exit(0);
