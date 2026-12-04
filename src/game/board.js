// The rules of Pebble Pop, with no drawing. The board runs as generators that yield "phases"
// (lists of events), so the game can animate every step and the tuning bot can run a whole level instantly.
import { mulberry32 } from "./util.js";

export const N = "n"; // plain gem
export const H = "h"; // streak gem: clears its row
export const V = "v"; // streak gem: clears its column
export const BOMB = "bomb"; // blaze gem: clears a diamond around it
export const ORB = "orb"; // prism orb: clears every gem of one colour
export const EGG = "egg"; // dragon egg: walk it down to the bottom row

const SPECIAL = new Set([H, V, BOMB, ORB]);
let uid = 1;

export class Board {
  /**
   * level: { grid: string[], colors, moves, goals: [{ type, color?, n? }], stars: [a, b, c] }
   * Grid legend: "." no cell, "o" cell, "1"/"2" ice (one or two layers), "r"/"R"/"X" lava rock (1/2/3 hits),
   * "l" vine-wrapped gem (falls, but cannot be swapped until a match frees it), "k" vine-locked gem on ice, "e" dragon egg.
   */
  constructor(level, seed = 1) {
    this.level = level;
    this.rng = mulberry32(seed);
    this.H = level.grid.length;
    this.W = level.grid[0].length;
    const n = this.W * this.H;
    this.play = new Array(n).fill(false);
    this.ice = new Array(n).fill(0);
    this.crate = new Array(n).fill(0);
    this.lock = new Array(n).fill(0);
    this.gem = new Array(n).fill(null);
    this.colors = level.colors;
    this.moves = level.moves;
    this.score = 0;
    this.combo = 0;
    this.spawnsSinceEgg = 0;
    const eggCells = [];
    level.grid.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        const i = r * this.W + c;
        if (ch === ".") return;
        this.play[i] = true;
        if (ch === "1") this.ice[i] = 1;
        if (ch === "2") this.ice[i] = 2;
        if (ch === "r") this.crate[i] = 1;
        if (ch === "R") this.crate[i] = 2;
        if (ch === "X") this.crate[i] = 3;
        if (ch === "l") this.lock[i] = 1;
        if (ch === "k") (this.lock[i] = 1), (this.ice[i] = 1);
        if (ch === "e") eggCells.push(i);
      });
    });
    this.goals = level.goals.map((g) => {
      let total = g.n;
      if (g.type === "ice") total = this.ice.reduce((a, v) => a + (v > 0 ? 1 : 0), 0);
      if (g.type === "crate") total = this.crate.reduce((a, v) => a + (v > 0 ? 1 : 0), 0);
      return { ...g, n: total, left: total };
    });
    this.target = level.stars[0];
    for (const i of eggCells) this.gem[i] = { id: uid++, color: -1, kind: EGG };
    this.fillStart();
  }

  // ---------- helpers
  idx(c, r) {
    return r * this.W + c;
  }
  holds(i) {
    return i >= 0 && i < this.play.length && this.play[i] && !this.crate[i];
  }
  movable(i) {
    return this.holds(i) && !!this.gem[i] && !this.lock[i];
  }
  colorAt(i) {
    const g = this.gem[i];
    return g && g.kind !== ORB && g.kind !== EGG && this.holds(i) ? g.color : -1;
  }
  goal(type, color) {
    return this.goals.find((g) => g.type === type && (color === undefined || g.color === color));
  }
  eggsOnBoard() {
    return this.gem.reduce((a, g) => a + (g && g.kind === EGG ? 1 : 0), 0);
  }
  randColor() {
    return Math.floor(this.rng() * this.colors);
  }
  newGem() {
    const eg = this.goal("egg");
    this.spawnsSinceEgg++;
    if (eg && eg.left > this.eggsOnBoard()) {
      const on = this.eggsOnBoard();
      if ((on < 2 && this.spawnsSinceEgg > 7 && this.rng() < 0.14) || (on === 0 && this.spawnsSinceEgg > 14)) {
        this.spawnsSinceEgg = 0;
        return { id: uid++, color: -1, kind: EGG };
      }
    }
    return { id: uid++, color: this.randColor(), kind: N };
  }

  // A start position with no ready-made matches and at least one move.
  fillStart() {
    const empty = [];
    for (let i = 0; i < this.play.length; i++) if (this.holds(i) && !this.gem[i]) empty.push(i);
    for (let tries = 0; tries < 60; tries++) {
      for (const i of empty) this.gem[i] = null;
      for (const i of empty) {
        let c;
        let guard = 0;
        do c = this.randColor();
        while (guard++ < 20 && this.wouldMatch(i, c));
        this.gem[i] = { id: uid++, color: c, kind: N };
      }
      if (!this.findGroups().length && this.findMoves().length) return;
    }
  }
  wouldMatch(i, c) {
    const x = i % this.W;
    const y = (i / this.W) | 0;
    const at = (cx, cy) => (cx >= 0 && cy >= 0 && cx < this.W && cy < this.H ? this.colorAt(this.idx(cx, cy)) : -2);
    return (at(x - 1, y) === c && at(x - 2, y) === c) || (at(x, y - 1) === c && at(x, y - 2) === c);
  }

  // ---------- matching
  findRuns() {
    const runs = [];
    const scan = (outer, inner, at, dir) => {
      for (let o = 0; o < outer; o++) {
        let start = 0;
        for (let k = 1; k <= inner; k++) {
          const prev = this.colorAt(at(o, start));
          const cur = k < inner ? this.colorAt(at(o, k)) : -9;
          if (cur !== prev || prev < 0) {
            if (prev >= 0 && k - start >= 3) {
              const cells = [];
              for (let m = start; m < k; m++) cells.push(at(o, m));
              runs.push({ cells, dir, color: prev });
            }
            start = k;
          }
        }
      }
    };
    scan(this.H, this.W, (r, c) => this.idx(c, r), "h");
    scan(this.W, this.H, (c, r) => this.idx(c, r), "v");
    return runs;
  }
  findGroups() {
    const runs = this.findRuns();
    const groups = [];
    const owner = new Map();
    for (const run of runs) {
      const hits = new Set(run.cells.filter((c) => owner.has(c)).map((c) => owner.get(c)));
      let g;
      if (!hits.size) {
        g = { cells: new Set(), runs: [], color: run.color };
        groups.push(g);
      } else {
        const list = [...hits];
        g = list[0];
        for (const other of list.slice(1)) {
          other.cells.forEach((c) => (g.cells.add(c), owner.set(c, g)));
          g.runs.push(...other.runs);
          groups.splice(groups.indexOf(other), 1);
        }
      }
      run.cells.forEach((c) => (g.cells.add(c), owner.set(c, g)));
      g.runs.push(run);
    }
    return groups;
  }
  matchAt(i) {
    const c = this.colorAt(i);
    if (c < 0) return false;
    const x = i % this.W;
    const y = (i / this.W) | 0;
    const count = (dx, dy) => {
      let n = 0;
      for (let cx = x + dx, cy = y + dy; cx >= 0 && cy >= 0 && cx < this.W && cy < this.H && this.colorAt(this.idx(cx, cy)) === c; cx += dx, cy += dy) n++;
      return n;
    };
    return count(-1, 0) + count(1, 0) >= 2 || count(0, -1) + count(0, 1) >= 2;
  }
  isCombo(a, b) {
    if (!a || !b || a.kind === EGG || b.kind === EGG) return false;
    return a.kind === ORB || b.kind === ORB || (SPECIAL.has(a.kind) && SPECIAL.has(b.kind));
  }
  neighbours(i) {
    const x = i % this.W;
    const out = [];
    if (x > 0) out.push(i - 1);
    if (x < this.W - 1) out.push(i + 1);
    if (i - this.W >= 0) out.push(i - this.W);
    if (i + this.W < this.play.length) out.push(i + this.W);
    return out;
  }
  /** Every swap that does something: [[a, b], ...]. */
  findMoves() {
    const out = [];
    for (let i = 0; i < this.play.length; i++) {
      if (!this.movable(i)) continue;
      const x = i % this.W;
      for (const j of [x < this.W - 1 ? i + 1 : -1, i + this.W]) {
        if (j < 0 || j >= this.play.length || !this.movable(j)) continue;
        const a = this.gem[i];
        const b = this.gem[j];
        if (this.isCombo(a, b)) {
          out.push([i, j]);
          continue;
        }
        this.gem[i] = b;
        this.gem[j] = a;
        if (this.matchAt(i) || this.matchAt(j)) out.push([i, j]);
        this.gem[i] = a;
        this.gem[j] = b;
      }
    }
    return out;
  }

  // ---------- clearing
  specialFor(group, prefer) {
    const max = Math.max(...group.runs.map((r) => r.cells.length));
    const dirs = new Set(group.runs.map((r) => r.dir));
    let kind = null;
    if (max >= 5) kind = ORB;
    else if (dirs.size === 2) kind = BOMB;
    else if (max === 4) kind = group.runs[0].dir === "h" ? H : V;
    if (!kind) return null;
    let pos = prefer.find((p) => group.cells.has(p));
    if (pos === undefined && kind === BOMB) {
      const h = new Set(group.runs.filter((r) => r.dir === "h").flatMap((r) => r.cells));
      pos = group.runs.filter((r) => r.dir === "v").flatMap((r) => r.cells).find((c) => h.has(c));
    }
    if (pos === undefined) {
      const long = group.runs.reduce((a, r) => (r.cells.length > a.cells.length ? r : a));
      pos = long.cells[(long.cells.length - 1) >> 1];
    }
    return { pos, kind, color: kind === ORB ? -1 : group.color };
  }
  blastCells(kind, i, color) {
    const x = i % this.W;
    const y = (i / this.W) | 0;
    const out = [];
    if (kind === H) for (let c = 0; c < this.W; c++) out.push(this.idx(c, y));
    else if (kind === V) for (let r = 0; r < this.H; r++) out.push(this.idx(x, r));
    else if (kind === BOMB) out.push(...this.diamond(i, 2));
    else if (kind === ORB) {
      const c = color >= 0 ? color : this.commonColor();
      for (let k = 0; k < this.gem.length; k++) if (this.colorAt(k) === c) out.push(k);
    }
    return out.filter((k) => this.play[k] && k !== i);
  }
  diamond(i, r) {
    const x = i % this.W;
    const y = (i / this.W) | 0;
    const out = [];
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const cx = x + dx;
        const cy = y + dy;
        if (Math.abs(dx) + Math.abs(dy) <= r && cx >= 0 && cy >= 0 && cx < this.W && cy < this.H) out.push(this.idx(cx, cy));
      }
    return out;
  }
  commonColor() {
    const count = new Array(this.colors).fill(0);
    for (let k = 0; k < this.gem.length; k++) {
      const c = this.colorAt(k);
      if (c >= 0) count[c]++;
    }
    return count.indexOf(Math.max(...count));
  }
  mult() {
    return this.combo + 1;
  }
  addScore(pts) {
    this.score += pts;
    return pts;
  }
  countGoal(type, color) {
    const g = this.goal(type, color);
    if (g && g.left > 0) {
      g.left--;
      return true;
    }
    return false;
  }

  // One cell takes a hit (from a match or a blast). Specials it holds go off and add cells to `next`.
  hit(i, ev, next, into) {
    if (!this.play[i]) return;
    if (this.crate[i]) {
      this.crate[i]--;
      const done = this.crate[i] === 0 && this.countGoal("crate");
      ev.push({ t: "crate", i, hp: this.crate[i], goal: done, pts: this.addScore(60 * this.mult()) });
      return;
    }
    if (this.lock[i]) {
      this.lock[i] = 0;
      ev.push({ t: "lock", i, pts: this.addScore(40 * this.mult()) });
      return;
    }
    const g = this.gem[i];
    if (g && g.kind === EGG) return;
    if (g) {
      this.gem[i] = null;
      const goal = g.kind !== ORB && this.countGoal("color", g.color);
      ev.push({ t: "clear", i, gem: g, into, goal, pts: into === undefined ? this.addScore(20 * this.mult()) : 0 });
      if (SPECIAL.has(g.kind)) {
        const cells = this.blastCells(g.kind, i, -1);
        ev.push({ t: "blast", i, kind: g.kind, color: g.color, cells });
        cells.forEach((k) => next.add(k));
      }
    }
    if (this.ice[i]) {
      this.ice[i]--;
      const done = this.ice[i] === 0 && this.countGoal("ice");
      ev.push({ t: "ice", i, level: this.ice[i], goal: done, pts: this.addScore(40 * this.mult()) });
    }
  }
  // Hits spread in waves (each special that goes off makes the next wave), one phase per wave.
  *waves(cells, intoMap = new Map(), done = new Set()) {
    let wave = new Set(cells);
    while (wave.size) {
      const next = new Set();
      const ev = [];
      for (const i of wave) {
        if (done.has(i)) continue;
        done.add(i);
        this.hit(i, ev, next, intoMap.get(i));
      }
      if (ev.length) yield ev;
      wave = next;
    }
  }
  *clearGroups(groups, prefer) {
    const cells = new Set();
    const intoMap = new Map();
    const makes = [];
    const ev = [];
    for (const g of groups) {
      const sp = this.specialFor(g, prefer);
      const size = g.cells.size;
      const center = sp ? sp.pos : [...g.cells][(size - 1) >> 1];
      ev.push({ t: "score", i: center, color: g.color, pts: this.addScore((60 + 40 * (size - 3)) * this.mult()) });
      for (const c of g.cells) {
        if (sp && c === sp.pos) {
          const old = this.gem[c];
          if (old && old.kind !== N) cells.add(c); // a special on the spot still goes off
          else if (old) {
            this.gem[c] = null;
            if (this.lock[c]) this.lock[c] = 0;
            const goal = this.countGoal("color", old.color);
            ev.push({ t: "clear", i: c, gem: old, into: c, goal, pts: 0 });
            if (this.ice[c]) {
              this.ice[c]--;
              ev.push({ t: "ice", i: c, level: this.ice[c], goal: this.ice[c] === 0 && this.countGoal("ice"), pts: this.addScore(40) });
            }
          }
          continue;
        }
        cells.add(c);
        if (sp) intoMap.set(c, sp.pos);
      }
      if (sp) makes.push(sp);
      for (const c of g.cells) for (const nb of this.neighbours(c)) if (this.crate[nb]) cells.add(nb);
    }
    if (ev.length) yield ev;
    const done = new Set(makes.map((m) => m.pos).filter((p) => !cells.has(p)));
    yield* this.waves(cells, intoMap, done);
    if (makes.length) {
      const out = [];
      for (const m of makes) {
        if (!this.holds(m.pos)) continue;
        const gem = { id: uid++, color: m.color, kind: m.kind };
        this.gem[m.pos] = gem;
        out.push({ t: "make", i: m.pos, gem, pts: this.addScore({ [H]: 120, [V]: 120, [BOMB]: 200, [ORB]: 300 }[m.kind]) });
      }
      yield out;
    }
  }

  // ---------- falling
  *settle() {
    for (let round = 0; round < 12; round++) {
      const moved = new Map(); // id -> { from, to }
      const spawned = [];
      const depth = new Array(this.W).fill(0);
      let changed = true;
      let guard = 0;
      while (changed && guard++ < 200) {
        changed = false;
        for (let r = this.H - 1; r >= 0; r--) {
          for (let c = 0; c < this.W; c++) {
            const i = this.idx(c, r);
            if (!this.holds(i) || this.gem[i]) continue;
            let k = i - this.W;
            while (k >= 0 && !this.play[k]) k -= this.W;
            if (k < 0) {
              const gem = this.newGem();
              this.gem[i] = gem;
              spawned.push({ gem, col: c, depth: depth[c]++ });
              moved.set(gem.id, { from: -1, to: i });
              changed = true;
              continue;
            }
            if (this.holds(k) && this.gem[k]) {
              this.move(k, i, moved);
              changed = true;
              continue;
            }
            if (this.holds(k) && !this.gem[k]) continue;
            // straight down is blocked (rock or vine): slide in from a diagonal
            const order = r % 2 ? [-1, 1] : [1, -1];
            for (const dc of order) {
              const nc = c + dc;
              if (nc < 0 || nc >= this.W || r === 0) continue;
              const n = this.idx(nc, r - 1);
              const below = this.idx(nc, r);
              if (this.holds(n) && this.gem[n] && !(this.holds(below) && !this.gem[below])) {
                this.move(n, i, moved);
                changed = true;
                break;
              }
            }
          }
        }
      }
      const moves = [...moved.entries()].map(([id, m]) => ({ id, from: m.from, to: m.to })).filter((m) => m.from !== m.to);
      if (moves.length) yield [{ t: "fall", moves, spawned }];
      // dragon eggs that reached the bottom of their column hatch out
      const out = [];
      for (let c = 0; c < this.W; c++) {
        for (let r = this.H - 1; r >= 0; r--) {
          const i = this.idx(c, r);
          if (!this.play[i]) continue;
          if (this.holds(i) && this.gem[i] && this.gem[i].kind === EGG) {
            const gem = this.gem[i];
            this.gem[i] = null;
            const goal = this.countGoal("egg");
            out.push({ t: "egg", i, gem, goal, pts: this.addScore(1000) });
          }
          break;
        }
      }
      if (!out.length) return;
      yield out;
    }
  }
  move(from, to, moved) {
    const g = this.gem[from];
    this.gem[to] = g;
    this.gem[from] = null;
    this.lock[to] = this.lock[from]; // vines stay wrapped round their gem as it falls
    this.lock[from] = 0;
    const m = moved.get(g.id);
    if (m) m.to = to;
    else moved.set(g.id, { from, to });
  }

  *cascade() {
    this.combo = 0;
    for (let guard = 0; guard < 60; guard++) {
      yield* this.settle();
      const groups = this.findGroups();
      if (!groups.length) break;
      this.combo++;
      yield [{ t: "combo", n: this.combo }];
      yield* this.clearGroups(groups, []);
    }
    if (!this.findMoves().length) yield* this.shuffle();
  }
  *shuffle() {
    const spots = [];
    for (let i = 0; i < this.gem.length; i++) if (this.movable(i) && this.gem[i].kind !== EGG) spots.push(i);
    const gems = spots.map((i) => this.gem[i]);
    for (let tries = 0; tries < 80; tries++) {
      for (let k = gems.length - 1; k > 0; k--) {
        const j = Math.floor(this.rng() * (k + 1));
        [gems[k], gems[j]] = [gems[j], gems[k]];
      }
      spots.forEach((s, k) => (this.gem[s] = gems[k]));
      if (tries > 40) for (const s of spots) if (this.gem[s].kind === N) this.gem[s].color = this.randColor();
      if (!this.findGroups().length && this.findMoves().length) break;
    }
    yield [{ t: "shuffle", moves: spots.map((s) => ({ id: this.gem[s].id, to: s })) }];
  }

  // ---------- player actions
  canSwap(a, b) {
    return this.movable(a) && this.movable(b) && this.neighbours(a).includes(b);
  }
  /** Swaps a (the dragged gem) into b. Returns true when the move counted. */
  *swap(a, b) {
    if (!this.canSwap(a, b)) return false;
    const ga = this.gem[a];
    const gb = this.gem[b];
    this.gem[a] = gb;
    this.gem[b] = ga;
    yield [{ t: "swap", a, b }];
    if (this.isCombo(ga, gb)) {
      this.moves--;
      this.combo = 0;
      yield* this.fuse(ga, gb, b, a);
      yield* this.cascade();
      return true;
    }
    const groups = this.findGroups();
    if (!groups.length) {
      this.gem[a] = ga;
      this.gem[b] = gb;
      yield [{ t: "swapBack", a, b }];
      return false;
    }
    this.moves--;
    this.combo = 0;
    yield* this.clearGroups(groups, [b, a]);
    yield* this.cascade();
    return true;
  }
  // Two specials (or a prism orb) swapped together.
  *fuse(ga, gb, at, from) {
    this.gem[at] = null;
    this.gem[from] = null;
    const done = new Set([at, from]);
    const orb = ga.kind === ORB ? ga : gb.kind === ORB ? gb : null;
    const other = orb === ga ? gb : ga;
    yield [{ t: "fuse", a: from, b: at, ga, gb }];
    let cells = [];
    if (orb && other.kind === ORB) {
      cells = this.play.map((p, k) => (p ? k : -1)).filter((k) => k >= 0);
      yield [{ t: "blast", i: at, kind: "mega", cells }];
    } else if (orb) {
      const c = other.color;
      const targets = [];
      for (let k = 0; k < this.gem.length; k++) if (this.colorAt(k) === c) targets.push(k);
      if (other.kind !== N) {
        const conv = targets.map((k) => {
          const kind = other.kind === BOMB ? BOMB : this.rng() < 0.5 ? H : V;
          this.gem[k] = { id: uid++, color: c, kind };
          return { i: k, gem: this.gem[k] };
        });
        yield [{ t: "convert", list: conv, from: at }];
      }
      yield [{ t: "blast", i: at, kind: ORB, color: c, cells: targets }];
      cells = targets;
    } else {
      const lines = (k) => k === H || k === V;
      const x = at % this.W;
      const y = (at / this.W) | 0;
      const set = new Set();
      if (lines(ga.kind) && lines(gb.kind)) {
        for (let c = 0; c < this.W; c++) set.add(this.idx(c, y));
        for (let r = 0; r < this.H; r++) set.add(this.idx(x, r));
      } else if (ga.kind === BOMB && gb.kind === BOMB) {
        this.diamond(at, 4).forEach((k) => set.add(k));
      } else {
        for (let d = -1; d <= 1; d++) {
          if (y + d >= 0 && y + d < this.H) for (let c = 0; c < this.W; c++) set.add(this.idx(c, y + d));
          if (x + d >= 0 && x + d < this.W) for (let r = 0; r < this.H; r++) set.add(this.idx(x + d, r));
        }
      }
      cells = [...set].filter((k) => this.play[k]);
      yield [{ t: "blast", i: at, kind: lines(ga.kind) && lines(gb.kind) ? "cross" : ga.kind === BOMB && gb.kind === BOMB ? "mega" : "wide", cells }];
    }
    this.addScore(500);
    yield* this.waves(cells, new Map(), done);
  }
  /** Booster: smash one cell. */
  *hammer(i) {
    if (!this.play[i]) return false;
    this.combo = 0;
    yield [{ t: "hammer", i }];
    yield* this.waves([i]);
    yield* this.cascade();
    return true;
  }
  /** Booster: Pebble breathes fire along a whole row. */
  *breath(row) {
    this.combo = 0;
    const cells = [];
    for (let c = 0; c < this.W; c++) if (this.play[this.idx(c, row)]) cells.push(this.idx(c, row));
    yield [{ t: "breath", row, cells }];
    yield* this.waves(cells);
    yield* this.cascade();
    return true;
  }
  *shuffleBoost() {
    yield* this.shuffle();
    yield* this.cascade();
    return true;
  }
  /** Goals done with moves to spare: every move left becomes a streak gem, and they all go off. */
  *fever() {
    let left = this.moves;
    for (let guard = 0; guard < 40; guard++) {
      if (left > 0) {
        const pool = [];
        for (let i = 0; i < this.gem.length; i++) if (this.movable(i) && this.gem[i].kind === N) pool.push(i);
        const list = [];
        for (let k = 0; k < Math.min(left, pool.length); k++) {
          const j = k + Math.floor(this.rng() * (pool.length - k));
          [pool[k], pool[j]] = [pool[j], pool[k]];
          const g = this.gem[pool[k]];
          this.gem[pool[k]] = { id: uid++, color: g.color, kind: this.rng() < 0.5 ? H : V };
          list.push({ i: pool[k], gem: this.gem[pool[k]] });
          this.addScore(300);
        }
        left = 0;
        this.moves = 0;
        if (list.length) yield [{ t: "convert", list, fever: true }];
      }
      const specials = [];
      for (let i = 0; i < this.gem.length; i++) if (this.holds(i) && this.gem[i] && SPECIAL.has(this.gem[i].kind)) specials.push(i);
      if (!specials.length) break;
      this.combo = 0;
      yield [{ t: "feverPop", cells: specials }];
      yield* this.waves(specials);
      yield* this.cascade();
    }
  }

  // ---------- status
  goalsDone() {
    return this.goals.every((g) => (g.type === "score" ? this.score >= g.n : g.left <= 0));
  }
  stars() {
    const s = this.level.stars;
    if (!this.goalsDone()) return 0;
    return this.score >= s[2] ? 3 : this.score >= s[1] ? 2 : 1;
  }
}

/** Runs a generator to the end with no animation (bot, tests). Returns the generator's value. */
export function runAll(gen) {
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}
