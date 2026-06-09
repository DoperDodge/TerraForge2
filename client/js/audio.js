/* TerraForge 2 — WebAudio chiptune music + synthesized SFX (all original) */
(function () {
  window.TF = window.TF || {};
  const AU = TF.audio = { musicVol: 0.6, sfxVol: 0.8, currentTrack: null };
  let ctx = null, masterGain, musicGain, sfxGain;
  let seqTimer = null, seqStep = 0, seqTrack = null, nextNoteTime = 0;

  AU.init = function () {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return; }
    masterGain = ctx.createGain(); masterGain.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.connect(masterGain);
    sfxGain = ctx.createGain(); sfxGain.connect(masterGain);
    AU.applyVolumes();
    if (AU.currentTrack) AU.setMusic(AU.currentTrack, true);
  };
  AU.applyVolumes = function () {
    if (!ctx) return;
    musicGain.gain.value = AU.musicVol * 0.35;
    sfxGain.gain.value = AU.sfxVol * 0.5;
  };
  AU.resume = function () { if (ctx && ctx.state === 'suspended') ctx.resume(); };

  // ------------------------------------------------------------------- SFX
  function osc(type, freq, t0, dur, vol, slide) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(sfxGain);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(t0, dur, vol, low) {
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ctx.createBufferSource(); s.buffer = buf;
    const g = ctx.createGain(); g.gain.value = vol;
    if (low) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low;
      s.connect(f); f.connect(g);
    } else s.connect(g);
    g.connect(sfxGain);
    s.start(t0);
  }

  const SFX = {
    dig: t => { noise(t, 0.08, 0.5, 900); osc('triangle', 220, t, 0.06, 0.25, 140); },
    chop: t => { noise(t, 0.1, 0.55, 1400); osc('square', 180, t, 0.07, 0.18, 90); },
    place: t => { osc('triangle', 320, t, 0.07, 0.35, 240); noise(t, 0.04, 0.25, 2000); },
    swing: t => { noise(t, 0.12, 0.22, 3000); osc('sine', 500, t, 0.1, 0.12, 200); },
    hit: t => { noise(t, 0.07, 0.5, 1800); osc('square', 160, t, 0.08, 0.3, 60); },
    crit: t => { noise(t, 0.09, 0.5, 2400); osc('square', 240, t, 0.12, 0.35, 60); },
    hurt: t => { osc('sawtooth', 240, t, 0.18, 0.4, 90); },
    death: t => { osc('sawtooth', 300, t, 0.6, 0.45, 40); noise(t, 0.4, 0.3, 600); },
    pickup: t => { osc('square', 660, t, 0.05, 0.2); osc('square', 880, t + 0.05, 0.08, 0.2); },
    coin: t => { osc('square', 1100, t, 0.05, 0.18); osc('square', 1500, t + 0.04, 0.1, 0.18); },
    click: t => { osc('square', 800, t, 0.03, 0.15, 500); },
    open: t => { osc('triangle', 300, t, 0.1, 0.25, 420); },
    explode: t => { noise(t, 0.5, 0.8, 400); osc('sine', 90, t, 0.4, 0.6, 30); },
    drink: t => { osc('sine', 400, t, 0.08, 0.25, 600); osc('sine', 500, t + 0.1, 0.08, 0.25, 700); },
    eat: t => { noise(t, 0.08, 0.4, 800); noise(t + 0.12, 0.08, 0.35, 700); },
    craft: t => { osc('square', 520, t, 0.06, 0.2); osc('square', 660, t + 0.07, 0.06, 0.2); osc('square', 780, t + 0.14, 0.1, 0.2); },
    shoot: t => { noise(t, 0.06, 0.3, 4000); osc('square', 700, t, 0.07, 0.18, 200); },
    gun: t => { noise(t, 0.1, 0.6, 2500); osc('square', 200, t, 0.05, 0.3, 80); },
    magic: t => { osc('sine', 700, t, 0.16, 0.25, 1400); osc('sine', 1050, t + 0.02, 0.14, 0.18, 1800); },
    jump: t => { osc('square', 280, t, 0.09, 0.12, 480); },
    splash: t => { noise(t, 0.25, 0.4, 900); },
    grapple: t => { noise(t, 0.05, 0.3, 3000); osc('square', 900, t, 0.1, 0.15, 300); },
    door: t => { osc('square', 140, t, 0.09, 0.25, 110); noise(t, 0.05, 0.2, 700); },
    roar: t => { osc('sawtooth', 110, t, 0.7, 0.5, 55); noise(t, 0.5, 0.35, 350); },
    boss_die: t => { osc('sawtooth', 220, t, 1.0, 0.5, 30); noise(t, 0.8, 0.5, 500); },
    star: t => { osc('sine', 1600, t, 0.5, 0.2, 300); },
    heal: t => { osc('sine', 520, t, 0.12, 0.22, 780); osc('sine', 780, t + 0.1, 0.16, 0.22, 1040); },
    summon: t => { osc('sine', 200, t, 0.4, 0.3, 800); osc('triangle', 300, t + 0.1, 0.4, 0.25, 1200); },
    teleport: t => { osc('sine', 1200, t, 0.3, 0.3, 200); },
    bounce: t => { osc('sine', 250, t, 0.08, 0.2, 350); },
  };
  AU.sfx = function (name) {
    if (!ctx || ctx.state !== 'running' || !SFX[name]) return;
    try { SFX[name](ctx.currentTime); } catch { /* audio glitch, ignore */ }
  };

  // ----------------------------------------------------------------- music
  // Original mini-compositions. Notes are semitone offsets from a root; null = rest.
  const N = (st, root) => root * Math.pow(2, st / 12);
  const TRACKS = {
    title: {
      bpm: 92, root: 220,
      bass: [0, null, -5, null, -7, null, -5, null, 0, null, -5, null, -3, null, -7, null],
      lead: [12, 14, 16, 19, 16, 14, 12, null, 7, 9, 12, 14, 12, 9, 7, null,
             12, 14, 16, 21, 19, 16, 14, null, 16, 14, 12, 9, 7, null, null, null],
      pad: [[0, 4, 7], [-5, -1, 2], [-7, -3, 0], [-5, -1, 2]],
    },
    day: {
      bpm: 112, root: 262,
      bass: [0, 0, 7, 0, -3, -3, 4, -3, -5, -5, 2, -5, -7, -7, 0, 4],
      lead: [12, null, 11, 12, 14, null, 12, null, 9, null, 7, 9, 11, null, 9, null,
             12, 14, 16, null, 14, 12, 11, null, 12, null, 9, null, 7, null, null, null],
      pad: [[0, 4, 7], [-3, 0, 4], [-5, -1, 2], [-7, -3, 0]],
    },
    night: {
      bpm: 80, root: 196,
      bass: [0, null, null, null, -4, null, null, null, -7, null, null, null, -5, null, null, null],
      lead: [12, null, 10, null, 8, null, 7, null, 5, null, 7, null, 8, null, null, null,
             12, null, 13, null, 12, null, 10, null, 8, null, null, null, null, null, null, null],
      pad: [[0, 3, 7], [-4, 0, 3], [-7, -4, 0], [-5, -2, 2]],
    },
    underground: {
      bpm: 96, root: 175,
      bass: [0, null, 0, null, -2, null, -2, null, -4, null, -4, null, -5, null, -2, null],
      lead: [null, 12, null, 10, null, 12, null, 15, null, 12, null, 10, null, 8, null, null,
             null, 12, null, 13, null, 12, null, 10, null, 8, null, 7, null, null, null, null],
      pad: [[0, 3, 7], [-2, 1, 5], [-4, 0, 3], [-5, -2, 2]],
    },
    underworld: {
      bpm: 100, root: 147,
      bass: [0, 0, null, 0, 1, null, 0, null, -2, -2, null, -2, 1, null, -2, null],
      lead: [12, null, 13, null, 12, null, 8, null, 6, null, 8, null, 5, null, null, null,
             12, null, 13, null, 15, null, 13, null, 12, null, null, null, null, null, null, null],
      pad: [[0, 4, 6], [-2, 1, 4], [0, 3, 6], [-2, 1, 4]],
    },
    boss: {
      bpm: 140, root: 220,
      bass: [0, 0, -2, 0, -3, 0, -2, 0, 0, 0, -2, 0, -5, -5, -3, -3],
      lead: [12, null, 12, 14, 15, null, 14, 12, 10, null, 10, 12, 14, null, 12, 10,
             12, null, 12, 14, 15, null, 17, 15, 14, 12, 10, 12, 14, null, null, null],
      pad: [[0, 3, 7], [-3, 0, 3], [-5, -2, 2], [-3, 0, 3]],
    },
  };

  function scheduleNote(type, freq, t, dur, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(musicGain);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function seqTick() {
    if (!ctx || !seqTrack) return;
    const tr = TRACKS[seqTrack];
    const stepDur = 60 / tr.bpm / 2; // 8th notes
    while (nextNoteTime < ctx.currentTime + 0.25) {
      const i = seqStep;
      const bass = tr.bass[i % tr.bass.length];
      if (bass !== null) scheduleNote('triangle', N(bass, tr.root) / 2, nextNoteTime, stepDur * 0.95, 0.5);
      const lead = tr.lead[i % tr.lead.length];
      if (lead !== null) scheduleNote('square', N(lead, tr.root), nextNoteTime, stepDur * 0.9, 0.22);
      if (i % 8 === 0) {
        const chord = tr.pad[(i / 8 | 0) % tr.pad.length];
        for (const st of chord) scheduleNote('sine', N(st, tr.root), nextNoteTime, stepDur * 8, 0.10);
      }
      nextNoteTime += stepDur;
      seqStep++;
    }
  }

  AU.setMusic = function (track, force) {
    if (AU.currentTrack === track && !force) return;
    AU.currentTrack = track;
    if (!ctx) return;
    if (seqTimer) { clearInterval(seqTimer); seqTimer = null; }
    seqTrack = track && TRACKS[track] ? track : null;
    if (seqTrack) {
      seqStep = 0;
      nextNoteTime = ctx.currentTime + 0.1;
      seqTimer = setInterval(seqTick, 80);
    }
  };
  AU.stopMusic = function () { AU.setMusic(null); };
})();
