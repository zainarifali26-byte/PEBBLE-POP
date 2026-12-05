// All sound is synthesised with the Web Audio API: bright gem sounds plus a gentle generative music loop.
// Nothing is downloaded, so the game sounds the same offline. (Engine shared with Pebble Run.)

const CHORDS = [
  [261.63, 329.63, 392], // C
  [196, 246.94, 293.66], // G
  [220, 261.63, 329.63], // A minor
  [174.61, 220, 261.63], // F
];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2];
const MELODY = [
  [783.99, 0, 659.25, 0, 783.99, 0, 1046.5, 0],
  [987.77, 0, 783.99, 0, 587.33, 0, 0, 0],
  [880, 0, 1046.5, 0, 880, 0, 659.25, 0],
  [698.46, 0, 880, 0, 783.99, 0, 0, 0],
];
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1567.98, 1760, 2093];

export class Sound {
  constructor(settings) {
    this.sfxOn = settings.sound;
    this.musicOn = settings.music;
    this.ctx = null;
    this.timer = null;
    this.bpm = 92;
    this.night = 0;
  }

  // Must run inside a user gesture (browsers block audio until then).
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.hush ? 0 : 0.9;
    this.master.connect(comp);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxOn ? 0.55 : 0;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = 0;
    this.music.connect(this.master);
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setSfx(on) {
    this.sfxOn = on;
    if (this.sfx) this.sfx.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02);
  }

  setMusic(on) {
    this.musicOn = on;
    if (on) this.startMusic();
    else this.stopMusic();
  }

  /** Silences everything (during an ad, or when the platform mutes the game) without changing
   * the player's own sound and music settings. */
  setHush(on) {
    this.hush = on;
    if (this.master) this.master.gain.value = on ? 0 : 0.9;
  }
  suspend() {
    if (this.ctx && this.ctx.state === "running") this.ctx.suspend();
  }

  resume() {
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  }

  tone(freq, dur, o = {}) {
    if (!this.ctx || (!this.sfxOn && !o.dest)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + (o.when || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    const vol = o.vol ?? 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(o.lp, t);
      if (o.lpEnd) f.frequency.exponentialRampToValueAtTime(o.lpEnd, t + dur);
      osc.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(o.dest || this.sfx);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noise(dur, o = {}) {
    if (!this.ctx || (!this.sfxOn && !o.dest)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + (o.when || 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.hp ? "highpass" : "lowpass";
    f.frequency.value = o.hp || o.lp || 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.vol ?? 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(o.dest || this.sfx);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  swap() {
    this.tone(520, 0.08, { type: "triangle", slide: 760, vol: 0.12 });
  }
  deny() {
    this.tone(300, 0.1, { type: "triangle", slide: 210, vol: 0.12 });
    this.tone(260, 0.12, { type: "triangle", slide: 180, vol: 0.1, when: 0.09 });
  }
  // A match: the pitch climbs with every cascade.
  pop(combo, size = 3) {
    const f = SCALE[Math.min(SCALE.length - 1, combo + (size > 3 ? 1 : 0))];
    this.tone(f, 0.12, { type: "triangle", vol: 0.16 });
    this.tone(f * 1.5, 0.18, { type: "sine", vol: 0.08, when: 0.04 });
    this.noise(0.05, { hp: 5000, vol: 0.05 });
  }
  make() {
    [659.25, 987.77, 1318.5, 1975.5].forEach((f, i) => this.tone(f, 0.18, { type: "triangle", vol: 0.11, when: i * 0.045 }));
  }
  streak() {
    this.noise(0.35, { hp: 1500, vol: 0.2 });
    this.tone(1400, 0.32, { type: "sawtooth", slide: 300, vol: 0.06, lp: 3000 });
  }
  blaze() {
    this.noise(0.6, { lp: 700, vol: 0.38 });
    this.tone(130, 0.5, { type: "sine", slide: 45, vol: 0.32 });
  }
  prism() {
    for (let k = 0; k < 8; k++) this.tone(SCALE[k + 2], 0.22, { type: "sine", vol: 0.07, when: k * 0.035 });
    this.noise(0.5, { hp: 4000, vol: 0.08 });
  }
  ice() {
    this.noise(0.12, { hp: 4500, vol: 0.14 });
    this.tone(2400, 0.08, { type: "sine", slide: 1800, vol: 0.05 });
  }
  rock() {
    this.noise(0.2, { lp: 600, vol: 0.28 });
    this.tone(180, 0.18, { type: "triangle", slide: 90, vol: 0.12 });
  }
  vine() {
    this.noise(0.15, { lp: 2200, vol: 0.14 });
  }
  hatch() {
    this.noise(0.1, { hp: 2500, vol: 0.12 });
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.2, { type: "triangle", vol: 0.12, when: 0.08 + i * 0.07 }));
  }
  goal() {
    this.tone(1568, 0.12, { type: "sine", vol: 0.06 });
  }
  star(i) {
    [1046.5, 1318.5, 1567.98].forEach((f, k) => this.tone(f * (1 + i * 0.12), 0.3, { type: "triangle", vol: 0.12, when: k * 0.05 }));
  }
  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => this.tone(f, 0.4, { type: "triangle", vol: 0.13, when: i * 0.09 }));
  }
  lose() {
    [392, 349.23, 311.13, 261.63].forEach((f, i) => this.tone(f, 0.4, { type: "triangle", vol: 0.11, when: i * 0.16 }));
  }
  click() {
    this.tone(760, 0.05, { vol: 0.07 });
  }
  coin() {
    this.tone(1318.5, 0.07, { type: "square", vol: 0.04 });
    this.tone(1975.5, 0.18, { type: "square", vol: 0.04, when: 0.06 });
  }
  // Pebble's roar when it breathes fire.
  roar() {
    this.noise(0.9, { lp: 900, vol: 0.32 });
    this.noise(0.6, { hp: 1800, vol: 0.1, when: 0.05 });
    this.tone(150, 0.7, { type: "sawtooth", slide: 70, vol: 0.16, lp: 700, attack: 0.04 });
  }
  whoosh() {
    this.noise(0.45, { hp: 900, vol: 0.12 });
    this.tone(300, 0.4, { type: "sine", slide: 900, vol: 0.05 });
  }

  // Generative music: chords + arpeggio + soft beat, scheduled slightly ahead of time.
  startMusic() {
    if (!this.ctx || !this.musicOn || this.timer) return;
    this.step = 0;
    this.next = this.ctx.currentTime + 0.1;
    this.music.gain.cancelScheduledValues(this.ctx.currentTime);
    this.music.gain.setTargetAtTime(0.2, this.ctx.currentTime, 0.4);
    this.timer = setInterval(() => this.schedule(), 30);
  }

  stopMusic() {
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    clearInterval(this.timer);
    this.timer = null;
  }

  schedule() {
    const spb = 60 / this.bpm / 2;
    while (this.next < this.ctx.currentTime + 0.15) {
      this.playStep(this.step, this.next - this.ctx.currentTime);
      this.next += spb;
      this.step++;
    }
  }

  playStep(i, when) {
    const s = i % 8;
    const bar = (i >> 3) % 4;
    const chord = CHORDS[bar];
    const dest = this.music;
    const cut = 2400;
    if (s === 0 || s === 3 || s === 4) this.tone(chord[0] / 2, 0.32, { type: "sine", vol: 0.32, when, dest });
    if (s === 0 || s === 4) this.tone(110, 0.16, { type: "sine", slide: 40, vol: 0.42, when, dest });
    if (s % 2 === 1) this.noise(0.04, { hp: 7000, vol: 0.05, when, dest });
    this.tone(chord[ARP[s]] * 2, 0.28, { type: "triangle", vol: 0.075, when, dest, lp: cut, lpEnd: 500 });
    const melodyBar = (i >> 3) % 8;
    if (melodyBar >= 4) {
      const n = MELODY[bar][s];
      if (n) this.tone(n, 0.4, { type: "sine", vol: 0.06, when, dest, attack: 0.02 });
    }
  }
}
