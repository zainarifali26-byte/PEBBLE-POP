// The level screen: draws the land, the board, every gem and effect, runs the board's phases one by
// one as animations, and turns touch, mouse and keyboard input into moves. Pebble sits on the board
// and reacts to what you do.
import { Board, N, H, V, BOMB, ORB, EGG } from "./board.js";
import { gemSprite, eggSprite, iceSprite, rockSprite, vineSprite, GEMS, clearSpriteCache } from "./gems.js";
import { FX } from "./fx.js";
import { paintScene, cloudSprite } from "./scene.js";
import { drawPebble, MOUTH } from "./pebble-draw.js";
import { TAU, clamp, lerp, rand } from "./util.js";

const WORDS = ["", "", "Sizzling!", "Blazing!", "Scorching!", "Inferno!", "Dragonfire!"];
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOutBack = (k) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);

export class Play {
  /**
   * hooks: { sound, skin(), reduced(), freeRect(), hud(state), goalTarget(type, color), end(result),
   *          boosterUsed(kind), say(text) }
   */
  constructor(canvas, hooks) {
    this.cv = canvas;
    this.x = canvas.getContext("2d");
    this.hk = hooks;
    this.fx = new FX();
    this.vis = new Map();
    this.dying = [];
    this.t = 0;
    this.board = null;
    this.state = "off";
    this.clouds = [];
    this.banner = null;
    this.pending = new Map();
    this.rockHit = new Map();
    this.mode = null;
    this.sel = -1;
    this.cursor = 0;
    this.kbd = false;
    this.hover = -1;
    this.bindInput();
  }

  // ---------- setup
  start(level, seed) {
    this.level = level;
    this.board = new Board(level, seed);
    this.vis.clear();
    this.dying = [];
    this.fx.clear();
    this.pending.clear();
    this.rockHit.clear();
    this.queue = null;
    this.wait = 0;
    this.needSettle = false;
    this.state = "play";
    this.mode = null;
    this.sel = -1;
    this.idle = 0;
    this.hint = null;
    this.banner = null;
    this.breath = null;
    this.mood = { name: "idle", until: 0 };
    this.scene = null;
    this.resize();
    const b = this.board;
    this.cursor = b.idx(b.W >> 1, b.H >> 1);
    // gems drop in from above, column by column
    for (let i = 0; i < b.gem.length; i++) {
      const g = b.gem[i];
      if (!g) continue;
      const c = i % b.W, r = (i / b.W) | 0;
      this.vis.set(g.id, this.makeVis(g, c, r - b.H - 1 - c * 0.35 - rand(0, 0.3), c, r));
    }
    this.needSettle = true;
    this.pushHud();
  }
  makeVis(gem, x, y, tx, ty) {
    return { gem, x, y, tx, ty, vy: 0, sq: 0, sqv: 0, pop: 1, tw: null, born: this.t };
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = innerWidth, h = innerHeight;
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    if (!this.board) return;
    const b = this.board;
    const fr = this.hk.freeRect();
    // keep about one cell of room above the board for Pebble, who sits on its top edge
    const cell = Math.floor(Math.min(fr.width / b.W, (fr.bottom - fr.top) / (b.H + 1.05), 78));
    this.cell = Math.max(24, cell);
    const top = fr.top + this.cell * 1.05;
    this.ox = Math.round(fr.left + (fr.width - b.W * this.cell) / 2);
    this.oy = Math.round(top + (fr.bottom - top - b.H * this.cell) / 2);
    this.sp = Math.round(this.cell * dpr);
    clearSpriteCache();
    const sd = Math.min(dpr, 1.5);
    this.scene = paintScene(this.level.chapter, Math.round(w * sd), Math.round(h * sd));
    this.backdrop = this.paintBackdrop();
    const night = this.level.chapter === 4;
    const nc = night ? 0 : w < 600 ? 3 : 5;
    const cs = Math.min(1, 0.45 + w / 1400);
    this.clouds = Array.from({ length: nc }, (_, k) => ({ x: ((k + rand(0, 0.6)) / nc) * (w + 200) - 200, y: rand(0.03, 0.26) * h, s: rand(0.6, 1.1) * cs, v: rand(4, 10), img: cloudSprite(Math.round(220 * sd), "rgba(255,255,255,0.92)"), k }));
    // Pebble's drawing reaches 56 units behind and 72 up (plus a 14px cheer hop): keep all of it on screen
    const ps = Math.max(0.3, Math.min((this.cell * 1.25) / 50, (this.oy - 18) / 74));
    this.pebbleAt = { x: Math.max(this.ox + this.cell * 0.95, 56 * ps + 6), y: this.oy + 2, s: ps };
  }
  // The board panel: one rounded glassy shape behind all playable cells, with a soft checker.
  paintBackdrop() {
    const b = this.board, s = this.cell, dpr = this.dpr, pad = s * 0.35;
    const c = document.createElement("canvas");
    c.width = Math.ceil((b.W * s + pad * 2) * dpr);
    c.height = Math.ceil((b.H * s + pad * 2) * dpr);
    const x = c.getContext("2d");
    x.scale(dpr, dpr);
    x.translate(pad, pad);
    const blob = new Path2D();
    const g = s * 0.12;
    for (let i = 0; i < b.play.length; i++) if (b.play[i]) blob.roundRect((i % b.W) * s - g, ((i / b.W) | 0) * s - g, s + g * 2, s + g * 2, s * 0.28);
    x.save();
    x.shadowColor = "rgba(12,8,36,0.5)";
    x.shadowBlur = s * 0.5;
    x.shadowOffsetY = s * 0.12;
    x.fillStyle = "rgba(255,248,236,0.9)";
    x.fill(blob);
    x.restore();
    const inner = new Path2D();
    const m = s * 0.04;
    for (let i = 0; i < b.play.length; i++) if (b.play[i]) inner.roundRect((i % b.W) * s - m, ((i / b.W) | 0) * s - m, s + m * 2, s + m * 2, s * 0.2);
    x.fillStyle = "#2a2350";
    x.fill(inner);
    for (let i = 0; i < b.play.length; i++) {
      if (!b.play[i]) continue;
      const cx = i % b.W, cy = (i / b.W) | 0;
      x.fillStyle = (cx + cy) % 2 ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.13)";
      x.beginPath();
      x.roundRect(cx * s + s * 0.05, cy * s + s * 0.05, s * 0.9, s * 0.9, s * 0.18);
      x.fill();
    }
    return { c, pad };
  }

  // ---------- geometry
  center(i) {
    const b = this.board;
    return [this.ox + ((i % b.W) + 0.5) * this.cell, this.oy + (((i / b.W) | 0) + 0.5) * this.cell];
  }
  cellAt(px, py) {
    const b = this.board;
    const c = Math.floor((px - this.ox) / this.cell), r = Math.floor((py - this.oy) / this.cell);
    if (c < 0 || r < 0 || c >= b.W || r >= b.H) return -1;
    const i = b.idx(c, r);
    return b.play[i] ? i : -1;
  }
  busy() {
    return !!this.queue || this.state !== "play" || this.needSettle;
  }

  // ---------- input
  bindInput() {
    const cv = this.cv;
    cv.addEventListener("pointerdown", (e) => {
      if (!this.board) return;
      this.kbd = false;
      this.hk.sound.unlock();
      const i = this.cellAt(e.clientX, e.clientY);
      if (i < 0 || this.busy()) return;
      this.idle = 0;
      if (this.mode) return this.useAt(i);
      this.drag = { i, x: e.clientX, y: e.clientY };
      cv.setPointerCapture?.(e.pointerId);
    });
    cv.addEventListener("pointermove", (e) => {
      if (!this.board) return;
      if (this.mode) this.hover = this.cellAt(e.clientX, e.clientY);
      const d = this.drag;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < this.cell * 0.32) return;
      const b = this.board;
      const c = d.i % b.W, r = (d.i / b.W) | 0;
      const [nc, nr] = Math.abs(dx) > Math.abs(dy) ? [c + Math.sign(dx), r] : [c, r + Math.sign(dy)];
      this.drag = null;
      this.sel = -1;
      if (nc < 0 || nr < 0 || nc >= b.W || nr >= b.H) return;
      this.trySwap(d.i, b.idx(nc, nr));
    });
    const up = (e) => {
      const d = this.drag;
      this.drag = null;
      if (!d || this.busy()) return;
      const i = this.cellAt(e.clientX, e.clientY);
      if (i !== d.i) return;
      this.tap(i);
    };
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", () => (this.drag = null));
  }
  tap(i) {
    const b = this.board;
    if (this.sel >= 0 && b.neighbours(this.sel).includes(i)) {
      const a = this.sel;
      this.sel = -1;
      return this.trySwap(a, i);
    }
    this.sel = this.sel === i || !b.movable(i) ? -1 : i;
    if (this.sel >= 0) this.hk.sound.click();
  }
  /** Keyboard play: arrows move, Enter/Space picks a gem, arrows then swap it. */
  key(k) {
    if (!this.board || this.state !== "play") return false;
    const b = this.board;
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    this.kbd = true;
    this.idle = 0;
    if (dirs[k]) {
      const [dx, dy] = dirs[k];
      const c = (this.cursor % b.W) + dx, r = ((this.cursor / b.W) | 0) + dy;
      if (c < 0 || r < 0 || c >= b.W || r >= b.H) return true;
      const j = b.idx(c, r);
      if (this.sel >= 0 && !this.busy()) {
        const a = this.sel;
        this.sel = -1;
        this.cursor = j;
        this.trySwap(a, j);
      } else if (b.play[j]) this.cursor = j;
      else {
        // hop over a gap
        for (let s = 2; s < 9; s++) {
          const c2 = (this.cursor % b.W) + dx * s, r2 = ((this.cursor / b.W) | 0) + dy * s;
          if (c2 < 0 || r2 < 0 || c2 >= b.W || r2 >= b.H) break;
          if (b.play[b.idx(c2, r2)]) {
            this.cursor = b.idx(c2, r2);
            break;
          }
        }
      }
      return true;
    }
    if (k === "Enter" || k === " ") {
      if (this.busy()) return true;
      if (this.mode) this.useAt(this.cursor);
      else this.sel = this.sel === this.cursor || !b.movable(this.cursor) ? -1 : this.cursor;
      return true;
    }
    if (k === "Escape" && (this.mode || this.sel >= 0)) {
      this.mode = null;
      this.sel = -1;
      this.hk.boosterMode?.(null);
      return true;
    }
    return false;
  }
  trySwap(a, b) {
    if (!this.board.canSwap(a, b)) {
      const v = this.visAt(a);
      if (v) v.shake = this.t;
      this.hk.sound.deny();
      return;
    }
    this.hint = null;
    this.run(this.board.swap(a, b), "move");
  }

  // ---------- boosters
  booster(kind) {
    if (this.busy()) return false;
    if (kind === "shuffle") {
      this.hk.boosterUsed(kind);
      this.hk.sound.whoosh();
      this.run(this.board.shuffleBoost(), "boost");
      return true;
    }
    this.mode = this.mode === kind ? null : kind;
    this.hover = this.cursor;
    this.hk.boosterMode?.(this.mode);
    return true;
  }
  useAt(i) {
    const kind = this.mode;
    this.mode = null;
    this.hk.boosterMode?.(null);
    this.hk.boosterUsed(kind);
    if (kind === "hammer") this.run(this.board.hammer(i), "boost");
    if (kind === "breath") this.run(this.board.breath((i / this.board.W) | 0), "boost");
  }

  // ---------- running phases
  run(gen, kind) {
    this.queue = gen;
    this.queueKind = kind;
    this.wait = 0;
    this.advance();
  }
  advance() {
    const r = this.queue.next();
    if (r.done) {
      this.queue = null;
      this.turnEnd(r.value);
      return;
    }
    this.handle(r.value);
  }
  turnEnd() {
    const b = this.board;
    this.pushHud();
    if (this.state === "fever") {
      this.state = "won";
      this.mood = { name: "cheer", until: this.t + 3 };
      setTimeout(() => this.hk.end({ win: true, stars: b.stars(), score: b.score }), 700);
      return;
    }
    if (b.goalsDone() && this.state === "play") {
      this.state = "fever";
      if (b.moves > 0) {
        this.showBanner("Dragon Fever!", "#ffb21f");
        this.hk.sound.roar();
        this.mood = { name: "fire", until: this.t + 2.2 };
        setTimeout(() => this.run(b.fever(), "fever"), 900);
      } else setTimeout(() => this.turnEnd(), 300);
      return;
    }
    if (b.moves <= 0 && this.state === "play") {
      this.state = "out";
      this.mood = { name: "sad", until: this.t + 99 };
      setTimeout(() => this.hk.end({ win: false, score: b.score }), 650);
    }
  }
  /** After running out of moves, the player can buy more and keep going. */
  addMoves(n) {
    this.board.moves += n;
    this.state = "play";
    this.mood = { name: "cheer", until: this.t + 1.2 };
    this.pushHud();
  }

  visAt(i) {
    const g = this.board.gem[i];
    return g ? this.vis.get(g.id) : null;
  }
  handle(events) {
    const b = this.board, snd = this.hk.sound, s = this.cell;
    let wait = 0.04;
    let bigs = 0;
    for (const e of events) {
      switch (e.t) {
        case "swap":
        case "swapBack": {
          for (const [from, to] of [[e.a, e.b], [e.b, e.a]]) {
            const g = b.gem[to];
            const v = g && this.vis.get(g.id);
            if (!v) continue;
            v.tw = { fx: v.x, fy: v.y, tx: to % b.W, ty: (to / b.W) | 0, t0: this.t, d: e.t === "swap" ? 0.17 : 0.2 };
            v.tx = v.tw.tx;
            v.ty = v.tw.ty;
          }
          if (e.t === "swap") snd.swap();
          else snd.deny();
          wait = Math.max(wait, 0.18);
          break;
        }
        case "score": {
          const [x, y] = this.center(e.i);
          this.fx.text(x, y, `+${e.pts}`, s * 0.42, e.color >= 0 ? GEMS[e.color].light : "#fff2c4");
          break;
        }
        case "clear": {
          const v = this.vis.get(e.gem.id);
          if (v) {
            this.vis.delete(e.gem.id);
            const dying = { ...v, die: this.t, into: e.into };
            this.dying.push(dying);
          }
          const [x, y] = this.center(e.i);
          if (e.gem.kind !== EGG && e.gem.color >= 0 && e.into === undefined) this.fx.shards(x, y, GEMS[e.gem.color].base, s, 8);
          if (e.goal) this.flyGoal("color", e.gem.color, x, y, gemSprite(e.gem.color, N, this.sp));
          wait = Math.max(wait, 0.2);
          bigs++;
          break;
        }
        case "make": {
          const c = e.i % b.W, r = (e.i / b.W) | 0;
          const v = this.makeVis(e.gem, c, r, c, r);
          v.pop = 0;
          this.vis.set(e.gem.id, v);
          const [x, y] = this.center(e.i);
          this.fx.ring(x, y, s * 0.2, s * 1.1, e.gem.kind === ORB ? "#ffffff" : GEMS[e.gem.color]?.light || "#fff", 0.45);
          this.fx.sparkle(x, y, s, 8);
          snd.make();
          wait = Math.max(wait, 0.22);
          break;
        }
        case "blast":
          this.blast(e);
          wait = Math.max(wait, e.kind === ORB || e.kind === "mega" ? 0.4 : 0.16);
          break;
        case "fuse": {
          for (const g of [e.ga, e.gb]) {
            const v = this.vis.get(g.id);
            if (v) {
              this.vis.delete(g.id);
              this.dying.push({ ...v, die: this.t, into: e.b });
            }
          }
          const [x, y] = this.center(e.b);
          this.fx.ring(x, y, s * 0.3, s * 2.5, "#fff3c4", 0.5, 0.3);
          this.fx.flash = 0.5;
          this.showBanner(WORDS[6], "#ff7a2e");
          this.mood = { name: "fire", until: this.t + 1.4 };
          snd.roar();
          wait = Math.max(wait, 0.3);
          break;
        }
        case "convert": {
          for (const { i, gem } of e.list) {
            const old = this.visAt(i);
            const c = i % b.W, r = (i / b.W) | 0;
            for (const [id, v] of this.vis) if (v.tx === c && v.ty === r && id !== gem.id) this.vis.delete(id);
            const nv = this.makeVis(gem, c, r, c, r);
            nv.pop = 0.3;
            if (old) Object.assign(nv, { x: old.x, y: old.y });
            this.vis.set(gem.id, nv);
            const [x, y] = this.center(i);
            if (e.from !== undefined) {
              const [fx0, fy0] = this.center(e.from);
              this.fx.bolt(fx0, fy0, x, y, "#c9a8ff");
            }
            this.fx.sparkle(x, y, s, 3);
          }
          if (e.fever) snd.make();
          else snd.prism();
          wait = Math.max(wait, e.fever ? 0.5 : 0.35);
          break;
        }
        case "crate": {
          const [x, y] = this.center(e.i);
          this.rockHit.set(e.i, this.t);
          this.fx.shards(x, y, "#5a4450", s, 6);
          this.fx.fire(x, y, s, 4);
          if (e.hp === 0) this.fx.ring(x, y, s * 0.2, s * 0.9, "#ff9a3c", 0.4);
          if (e.goal) this.flyGoal("crate", undefined, x, y, rockSprite(1, this.sp));
          snd.rock();
          wait = Math.max(wait, 0.16);
          break;
        }
        case "lock": {
          const [x, y] = this.center(e.i);
          this.fx.shards(x, y, "#4fb84f", s, 7);
          snd.vine();
          wait = Math.max(wait, 0.16);
          break;
        }
        case "ice": {
          const [x, y] = this.center(e.i);
          this.fx.shards(x, y, "#dff4ff", s, 6);
          if (e.goal) this.flyGoal("ice", undefined, x, y, iceSprite(1, this.sp));
          snd.ice();
          break;
        }
        case "egg": {
          const v = this.vis.get(e.gem.id);
          if (v) this.vis.delete(e.gem.id);
          const [x, y] = this.center(e.i);
          this.fx.ring(x, y, s * 0.3, s * 1.6, "#ffe9a8", 0.6, 0.25);
          this.fx.sparkle(x, y, s * 1.5, 12, "#b6ffcf");
          if (e.goal) this.flyGoal("egg", undefined, x, y, eggSprite(this.sp));
          this.mood = { name: "cheer", until: this.t + 1.5 };
          snd.hatch();
          wait = Math.max(wait, 0.35);
          break;
        }
        case "fall": {
          for (const sp of e.spawned) {
            const v = this.makeVis(sp.gem, sp.col, -1 - sp.depth, sp.col, -1 - sp.depth);
            this.vis.set(sp.gem.id, v);
          }
          for (const m of e.moves) {
            const v = this.vis.get(m.id);
            if (!v) continue;
            v.tx = m.to % b.W;
            v.ty = (m.to / b.W) | 0;
          }
          this.needSettle = true;
          break;
        }
        case "combo":
          if (e.n >= 2) {
            this.showBanner(WORDS[Math.min(5, e.n)], ["#fff", "#fff", "#ffd34d", "#ff9a3c", "#ff5a7a", "#ff4b3e"][Math.min(5, e.n)]);
            this.mood = { name: e.n >= 4 ? "fire" : "cheer", until: this.t + 1.2 };
            if (e.n >= 4) snd.roar();
          }
          break;
        case "shuffle": {
          for (const m of e.moves) {
            const v = this.vis.get(m.id);
            if (!v) continue;
            v.tw = { fx: v.x, fy: v.y, tx: m.to % b.W, ty: (m.to / b.W) | 0, t0: this.t, d: 0.55, arc: true };
            v.tx = v.tw.tx;
            v.ty = v.tw.ty;
          }
          this.showBanner("Shuffle!", "#9fe3ff");
          wait = Math.max(wait, 0.6);
          break;
        }
        case "hammer": {
          const [x, y] = this.center(e.i);
          this.fx.ring(x, y, s * 0.2, s * 1.4, "#fff", 0.35, 0.3);
          this.fx.shake = 0.35;
          snd.rock();
          wait = Math.max(wait, 0.12);
          break;
        }
        case "breath": {
          this.breath = { row: e.row, t0: this.t };
          this.mood = { name: "fire", until: this.t + 1 };
          snd.roar();
          wait = Math.max(wait, 0.45);
          break;
        }
        case "feverPop":
          this.mood = { name: "fire", until: this.t + 1 };
          wait = Math.max(wait, 0.15);
          break;
      }
    }
    if (bigs) snd.pop(b.combo, bigs > 3 ? 4 : 3);
    this.syncTargets();
    this.wait = wait;
    this.pushHud();
  }
  blast(e) {
    const s = this.cell, snd = this.hk.sound, b = this.board;
    this.hk.buzz?.(e.kind === "mega" || e.kind === ORB ? 50 : 20);
    const [x, y] = this.center(e.i);
    const left = this.ox, right = this.ox + b.W * s, top = this.oy, bottom = this.oy + b.H * s;
    if (e.kind === H || e.kind === "cross") {
      this.fx.beam(left, y, right, y, s * 0.42, "rgba(255,170,60,0.9)");
      for (let k = 0; k < 8; k++) this.fx.fire(lerp(left, right, k / 7), y, s, 1);
    }
    if (e.kind === V || e.kind === "cross") {
      this.fx.beam(x, top, x, bottom, s * 0.42, "rgba(255,170,60,0.9)");
      for (let k = 0; k < 8; k++) this.fx.fire(x, lerp(top, bottom, k / 7), s, 1);
    }
    if (e.kind === H || e.kind === V || e.kind === "cross") snd.streak();
    if (e.kind === "wide") {
      for (const d of [-1, 0, 1]) {
        this.fx.beam(left, y + d * s, right, y + d * s, s * 0.4, "rgba(255,150,40,0.9)");
        this.fx.beam(x + d * s, top, x + d * s, bottom, s * 0.4, "rgba(255,150,40,0.9)");
      }
      this.fx.shake = 0.5;
      snd.streak();
      snd.blaze();
    }
    if (e.kind === BOMB || e.kind === "mega") {
      const big = e.kind === "mega";
      this.fx.ring(x, y, s * 0.3, s * (big ? 5 : 2.6), "#ffd34d", 0.5, 0.35);
      this.fx.ring(x, y, s * 0.2, s * (big ? 4 : 2), "#ff6a2a", 0.4, 0.4);
      for (let k = 0; k < (big ? 26 : 12); k++) this.fx.fire(x + rand(-1, 1) * s * (big ? 3 : 1.5), y + rand(-1, 1) * s * (big ? 3 : 1.5), s, 1);
      this.fx.shake = big ? 0.8 : 0.45;
      if (big) this.fx.flash = 0.6;
      snd.blaze();
    }
    if (e.kind === ORB) {
      for (const c of e.cells.slice(0, 40)) {
        const [tx, ty] = this.center(c);
        this.fx.bolt(x, y, tx, ty, e.color >= 0 ? GEMS[e.color].glow : "#c9a8ff");
      }
      this.fx.ring(x, y, s * 0.3, s * 2, "#ffffff", 0.5, 0.25);
      this.fx.flash = 0.3;
      snd.prism();
    }
  }
  flyGoal(type, color, x, y, img) {
    const tgt = this.hk.goalTarget(type, color);
    if (!tgt) return;
    const key = `${type}|${color}`;
    this.pending.set(key, (this.pending.get(key) || 0) + 1);
    if (this.hk.reduced()) {
      this.pending.set(key, this.pending.get(key) - 1);
      return;
    }
    this.fx.fly(img, x, y, tgt.x, tgt.y, this.cell * 0.85, () => {
      this.pending.set(key, this.pending.get(key) - 1);
      this.hk.sound.goal();
      this.hk.goalHit?.(type, color);
      this.pushHud();
    }, rand(0, 0.08));
  }
  // Keep every visual gem pointed at the board's real cell, whatever happened.
  syncTargets() {
    const b = this.board;
    const alive = new Set();
    for (let i = 0; i < b.gem.length; i++) {
      const g = b.gem[i];
      if (!g) continue;
      alive.add(g.id);
      const c = i % b.W, r = (i / b.W) | 0;
      let v = this.vis.get(g.id);
      if (!v) {
        v = this.makeVis(g, c, r, c, r);
        this.vis.set(g.id, v);
      }
      v.gem = g;
      if (!v.tw) {
        v.tx = c;
        v.ty = r;
      }
    }
    for (const id of [...this.vis.keys()]) if (!alive.has(id)) this.vis.delete(id);
  }
  settled() {
    for (const v of this.vis.values()) if (v.tw || Math.abs(v.y - v.ty) > 0.001 || Math.abs(v.x - v.tx) > 0.001) return false;
    return true;
  }
  showBanner(text, color) {
    this.banner = { text, color, t0: this.t };
  }
  pushHud() {
    const b = this.board;
    if (!b) return;
    this.hk.hud({
      moves: b.moves,
      score: b.score,
      stars: b.level.stars,
      goals: b.goals.map((g) => ({ ...g, show: g.type === "score" ? Math.max(0, g.n - b.score) : Math.max(0, g.left + (this.pending.get(`${g.type}|${g.color}`) || 0)) })),
    });
  }

  // ---------- frame
  frame(dt) {
    if (!this.board) return;
    this.t += dt;
    this.update(dt);
    this.draw();
  }
  update(dt) {
    const b = this.board;
    for (const v of this.vis.values()) {
      if (v.tw) {
        const k = clamp((this.t - v.tw.t0) / v.tw.d, 0, 1);
        const e = easeInOut(k);
        v.x = lerp(v.tw.fx, v.tw.tx, e);
        v.y = lerp(v.tw.fy, v.tw.ty, e) - (v.tw.arc ? Math.sin(k * Math.PI) * 0.6 : 0);
        if (k >= 1) {
          v.tw = null;
          v.x = v.tx;
          v.y = v.ty;
        }
      } else {
        if (v.y < v.ty) {
          v.vy = Math.min(v.vy + 64 * dt, 24);
          v.y += v.vy * dt;
          if (v.y >= v.ty) {
            v.y = v.ty;
            if (v.vy > 4) v.sqv = -Math.min(1, v.vy / 14) * 9;
            v.vy = 0;
          }
        } else if (v.y > v.ty) v.y = Math.max(v.ty, v.y - 14 * dt);
        if (v.x !== v.tx) {
          const d = v.tx - v.x;
          const step = 9 * dt;
          v.x = Math.abs(d) <= step ? v.tx : v.x + Math.sign(d) * step;
        }
      }
      // squash spring on landing
      v.sqv += (-v.sq * 260 - v.sqv * 16) * dt;
      v.sq += v.sqv * dt;
      if (v.pop < 1) v.pop = Math.min(1, v.pop + dt * 3.2);
    }
    this.dying = this.dying.filter((d) => this.t - d.die < 0.28);
    this.fx.calm = this.hk.reduced();
    this.fx.update(dt);
    for (const c of this.clouds) {
      if (this.hk.reduced()) break;
      c.x += c.v * dt;
      if (c.x > this.w + 120) c.x = -260;
    }
    if (this.breath) {
      const k = (this.t - this.breath.t0) / 0.45;
      if (k > 1.2) this.breath = null;
      else {
        const y = this.oy + (this.breath.row + 0.5) * this.cell;
        const x = this.ox + clamp(k, 0, 1) * b.W * this.cell;
        this.fx.fire(x, y, this.cell, 3, 1);
      }
    }
    if (this.queue && this.wait > 0) this.wait -= dt;
    if (this.needSettle && this.settled()) this.needSettle = false;
    if (this.queue && this.wait <= 0 && !this.needSettle) this.advance();
    if (!this.busy() && !this.mode) {
      this.idle += dt;
      if (this.idle > 6 && !this.hint) {
        const m = b.findMoves();
        if (m.length) this.hint = m[Math.floor(rand(0, m.length))];
      }
    } else this.hint = null;
  }

  draw() {
    const x = this.x, b = this.board, s = this.cell, dpr = this.dpr, t = this.t;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, this.w, this.h);
    if (this.scene) x.drawImage(this.scene, 0, 0, this.w, this.h);
    for (const c of this.clouds) x.drawImage(c.img, c.x, c.y, 220 * c.s, 110 * c.s);
    const sh = this.fx.shake && !this.hk.reduced() ? this.fx.shake * s * 0.12 : 0;
    x.save();
    if (sh) x.translate(rand(-sh, sh), rand(-sh, sh));
    const bd = this.backdrop;
    x.drawImage(bd.c, this.ox - bd.pad, this.oy - bd.pad, bd.c.width / dpr, bd.c.height / dpr);
    // egg exits
    if (b.goal("egg")) {
      for (let c = 0; c < b.W; c++) {
        for (let r = b.H - 1; r >= 0; r--) {
          const i = b.idx(c, r);
          if (!b.play[i]) continue;
          const [cx, cy] = this.center(i);
          x.fillStyle = "rgba(182,255,207,0.55)";
          x.beginPath();
          x.moveTo(cx - s * 0.16, cy + s * 0.52);
          x.lineTo(cx + s * 0.16, cy + s * 0.52);
          x.lineTo(cx, cy + s * 0.68);
          x.fill();
          break;
        }
      }
    }
    // ice
    for (let i = 0; i < b.ice.length; i++) {
      if (!b.ice[i]) continue;
      const [cx, cy] = this.center(i);
      x.drawImage(iceSprite(b.ice[i], this.sp), cx - s / 2, cy - s / 2, s, s);
    }
    // booster target preview
    if (this.mode && this.hover >= 0) {
      x.fillStyle = "rgba(255,210,90,0.28)";
      if (this.mode === "breath") {
        const r = (this.hover / b.W) | 0;
        x.beginPath();
        x.roundRect(this.ox, this.oy + r * s, b.W * s, s, s * 0.2);
        x.fill();
      } else {
        const [cx, cy] = this.center(this.hover);
        x.beginPath();
        x.roundRect(cx - s / 2, cy - s / 2, s, s, s * 0.2);
        x.fill();
      }
    }
    // selection
    const selI = this.sel;
    if (selI >= 0) {
      const [cx, cy] = this.center(selI);
      x.save();
      x.strokeStyle = "#fff6c8";
      x.lineWidth = Math.max(2, s * 0.06);
      x.globalAlpha = 0.7 + Math.sin(t * 8) * 0.3;
      x.beginPath();
      x.roundRect(cx - s * 0.47, cy - s * 0.47, s * 0.94, s * 0.94, s * 0.2);
      x.stroke();
      x.restore();
    }
    // gems
    x.save();
    x.beginPath();
    x.rect(this.ox - s, this.oy, b.W * s + s * 2, b.H * s + s);
    x.clip();
    const hintIds = this.hint ? this.hint.map((i) => b.gem[i]?.id) : [];
    for (const v of this.vis.values()) this.drawGem(v, hintIds.includes(v.gem.id));
    for (const d of this.dying) {
      const k = (t - d.die) / 0.28;
      let px = this.ox + (d.x + 0.5) * s, py = this.oy + (d.y + 0.5) * s;
      if (d.into !== undefined) {
        const [ix, iy] = this.center(d.into);
        px = lerp(px, ix, Math.min(1, k * 1.6));
        py = lerp(py, iy, Math.min(1, k * 1.6));
      }
      const sc = d.into !== undefined ? 1 - k * 0.6 : k < 0.3 ? 1 + k * 0.6 : 1.18 * (1 - (k - 0.3) / 0.7);
      x.globalAlpha = 1 - k * 0.5;
      this.blit(d.gem, px, py, sc, sc);
      x.globalAlpha = 1;
    }
    x.restore();
    // vines (on top of their gems) and rocks
    for (let i = 0; i < b.lock.length; i++) {
      if (!b.lock[i]) continue;
      const v = this.visAt(i);
      const [cx, cy] = v ? [this.ox + (v.x + 0.5) * s, this.oy + (v.y + 0.5) * s] : this.center(i);
      x.drawImage(vineSprite(this.sp), cx - s / 2, cy - s / 2, s, s);
    }
    for (let i = 0; i < b.crate.length; i++) {
      if (!b.crate[i]) continue;
      const [cx, cy] = this.center(i);
      const hit = this.rockHit.get(i);
      const wob = hit !== undefined && t - hit < 0.3 ? Math.sin((t - hit) * 50) * (0.3 - (t - hit)) * 0.25 : 0;
      x.save();
      x.translate(cx, cy);
      x.rotate(wob);
      x.drawImage(rockSprite(b.crate[i], this.sp), -s / 2, -s / 2, s, s);
      x.restore();
    }
    // keyboard cursor
    if (this.kbd && this.state === "play") {
      const [cx, cy] = this.center(this.cursor);
      x.save();
      x.strokeStyle = "#ffb21f";
      x.setLineDash([s * 0.12, s * 0.08]);
      x.lineDashOffset = -t * 20;
      x.lineWidth = Math.max(2, s * 0.07);
      x.beginPath();
      x.roundRect(cx - s * 0.5, cy - s * 0.5, s, s, s * 0.22);
      x.stroke();
      x.restore();
    }
    this.fx.draw(x);
    x.restore();
    this.drawPebble();
    if (this.fx.flash > 0 && !this.hk.reduced()) {
      x.fillStyle = `rgba(255,248,225,${this.fx.flash * 0.5})`;
      x.fillRect(0, 0, this.w, this.h);
    }
    this.drawBanner();
  }
  blit(gem, px, py, sx, sy, rot = 0) {
    const x = this.x, s = this.cell;
    const img = gem.kind === EGG ? eggSprite(this.sp) : gem.kind === ORB ? null : gemSprite(gem.color, gem.kind, this.sp);
    x.save();
    x.translate(px, py);
    if (rot) x.rotate(rot);
    x.scale(sx, sy);
    if (img) {
      const w = img.width / this.dpr;
      x.drawImage(img, -w / 2, -w / 2, w, w);
    } else this.drawOrb(s);
    x.restore();
  }
  drawOrb(s) {
    const x = this.x, r = s * 0.38, t = this.t;
    x.save();
    x.shadowColor = "rgba(20,10,40,0.45)";
    x.shadowBlur = r * 0.4;
    x.shadowOffsetY = r * 0.2;
    const cg = x.createConicGradient ? x.createConicGradient(t * 2, 0, 0) : null;
    if (cg) ["#ff4b3e", "#ffc21f", "#35c96a", "#2f9bff", "#a457ff", "#ff5fae", "#ff4b3e"].forEach((c, k) => cg.addColorStop(k / 6, c));
    x.fillStyle = cg || "#c9a8ff";
    x.beginPath();
    x.arc(0, 0, r, 0, TAU);
    x.fill();
    x.restore();
    const g = x.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.05, 0, 0, r);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.35, "rgba(255,255,255,0.25)");
    g.addColorStop(1, "rgba(40,20,80,0.35)");
    x.fillStyle = g;
    x.beginPath();
    x.arc(0, 0, r, 0, TAU);
    x.fill();
    x.strokeStyle = "rgba(255,255,255,0.85)";
    x.lineWidth = r * 0.08;
    x.stroke();
  }
  drawGem(v, hinted) {
    const s = this.cell, t = this.t;
    let px = this.ox + (v.x + 0.5) * s, py = this.oy + (v.y + 0.5) * s;
    if (py < this.oy - s) return;
    let sx = 1 + v.sq * 0.13, sy = 1 - v.sq * 0.15, rot = 0;
    if (v.pop < 1) {
      const e = easeOutBack(v.pop);
      sx *= e;
      sy *= e;
    }
    if (hinted) {
      const w = Math.sin(t * 9) * 0.08;
      rot = w;
      sx *= 1 + Math.abs(w);
      sy *= 1 + Math.abs(w);
    }
    if (v.shake && t - v.shake < 0.3) px += Math.sin((t - v.shake) * 60) * s * 0.06;
    if (v.gem.kind === BOMB) {
      const p = 1 + Math.sin(t * 6) * 0.04;
      sx *= p;
      sy *= p;
      rot += Math.sin(t * 2) * 0.05;
    }
    if (v.gem.kind === EGG) rot += Math.sin(t * 3 + v.gem.id) * 0.08;
    this.blit(v.gem, px, py, sx, sy, rot);
    // streak shimmer
    if ((v.gem.kind === H || v.gem.kind === V) && !this.hk.reduced()) {
      const x = this.x;
      const k = ((t * 0.8 + v.gem.id * 0.13) % 1) * 2 - 0.5;
      x.save();
      x.translate(px, py);
      x.globalCompositeOperation = "lighter";
      x.globalAlpha = 0.35;
      x.fillStyle = "#ffffff";
      if (v.gem.kind === H) x.fillRect((k - 0.5) * s, -s * 0.08, s * 0.16, s * 0.16);
      else x.fillRect(-s * 0.08, (k - 0.5) * s, s * 0.16, s * 0.16);
      x.restore();
    }
  }
  drawPebble() {
    const p = this.pebbleAt;
    if (!p) return;
    const x = this.x, t = this.t;
    const m = this.mood.until > t ? this.mood.name : "idle";
    const pose = { blink: (t % 3.6) < 0.12 ? 1 : 0 };
    let lift = 0;
    if (m === "cheer") {
      const j = Math.abs(Math.sin(t * 7));
      lift = j * 14;
      pose.air = j;
      pose.wings = 1;
    } else if (m === "fire") {
      pose.fire = 1;
      pose.wings = 1;
      if (Math.random() < 0.7) {
        const mx = p.x + MOUTH[0] * p.s, my = p.y + MOUTH[1] * p.s;
        this.fx.fire(mx, my, this.cell * 0.9, 1, 1);
      }
    } else if (m === "sad") {
      pose.duck = 0.5;
      pose.blink = 0.6;
    } else {
      pose.sy = 1 + Math.sin(t * 2.4) * 0.02;
    }
    x.save();
    x.translate(p.x, p.y - lift);
    x.scale(p.s, p.s);
    drawPebble(x, this.hk.skin(), pose, t);
    x.restore();
  }
  drawBanner() {
    const bn = this.banner;
    if (!bn) return;
    const k = (this.t - bn.t0) / 1.1;
    if (k > 1) {
      this.banner = null;
      return;
    }
    const x = this.x;
    const size = Math.min(this.w * 0.11, 64);
    const sc = this.hk.reduced() ? 1 : k < 0.18 ? easeOutBack(k / 0.18) : 1 + (k - 0.18) * 0.08;
    x.save();
    x.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
    x.translate(this.ox + (this.board.W * this.cell) / 2, this.oy + (this.board.H * this.cell) / 2);
    x.rotate(-0.06);
    x.scale(sc, sc);
    x.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.lineJoin = "round";
    x.lineWidth = size * 0.22;
    x.strokeStyle = "#2a1450";
    x.strokeText(bn.text, 0, 0);
    const g = x.createLinearGradient(0, -size / 2, 0, size / 2);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(1, bn.color);
    x.fillStyle = g;
    x.fillText(bn.text, 0, 0);
    x.restore();
  }
}
