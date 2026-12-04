// Lets a bot play every level many times, then writes moves and star scores to src/game/levels-data.js.
// The bot looks one move ahead with a human-like rule of thumb (plus a little randomness), so the numbers
// leave room for a person to plan specials and combos.
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Board, runAll } from "../src/game/board.js";
import { buildLevel, LEVELS } from "../src/game/levels.js";

const RUNS = +(process.env.RUNS || 14);
const q = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; };
const round = (v, step) => Math.max(step, Math.round(v / step) * step);

// 2 stars: most wins get it. 3 stars: about half of the bot's wins, i.e. a clean win with moves to spare.
export function starScores(wins, target) {
  const s2 = round(Math.max(q(wins, 0.25), (target || 0) * 1.15), 500);
  const s3 = round(Math.max(q(wins, 0.5), s2 * 1.12), 500);
  return [s2, s3];
}

function pickMove(b, rnd) {
  const moves = b.findMoves();
  let best = null, bestV = -1;
  const goalColor = new Set(b.goals.filter((g) => g.type === "color" && g.left > 0).map((g) => g.color));
  const wantIce = b.goals.some((g) => g.type === "ice" && g.left > 0);
  const wantRock = b.goals.some((g) => g.type === "crate" && g.left > 0);
  for (const [a, c] of moves) {
    for (const [x, y] of [[a, c], [c, a]]) {
      const ga = b.gem[x], gc = b.gem[y];
      let v;
      if (b.isCombo(ga, gc)) v = 22;
      else {
        b.gem[x] = gc; b.gem[y] = ga;
        const groups = b.findGroups();
        b.gem[x] = ga; b.gem[y] = gc;
        v = 0;
        for (const g of groups) {
          const max = Math.max(...g.runs.map((r) => r.cells.length));
          v += g.cells.size + (max >= 5 ? 9 : new Set(g.runs.map((r) => r.dir)).size === 2 ? 6 : max === 4 ? 4 : 0);
          for (const i of g.cells) {
            if (goalColor.has(g.color)) v += 1.5;
            if (wantIce && b.ice[i]) v += 2.5;
            if (wantRock) for (const nb of b.neighbours(i)) if (b.crate[nb]) v += 2.5;
            if (b.lock[i]) v += 1.5;
            v += ((i / b.W) | 0) / b.H; // low matches cause more cascades
          }
          if (b.gem[x] && b.gem[x].kind !== "n") v += 3;
        }
      }
      v += rnd() * 2.2;
      if (v > bestV) { bestV = v; best = [x, y]; }
    }
  }
  return best;
}
export function play(level, seed, maxMoves) {
  const lv = { ...level, moves: maxMoves };
  const b = new Board(lv, seed);
  let r = seed * 13 + 7;
  const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  let used = 0;
  while (b.moves > 0 && !b.goalsDone()) {
    const mv = pickMove(b, rnd);
    if (!mv) break;
    runAll(b.swap(mv[0], mv[1]));
    used++;
  }
  const done = b.goalsDone();
  if (done) runAll(b.fever());
  return { done, used, score: b.score };
}

// Full tune only when run directly; tools/stars.mjs imports play() and starScores().
if (import.meta.url === pathToFileURL(process.argv[1]).href) tuneAll();

function tuneAll() {
const out = [];
const t0 = Date.now();
for (let n = 1; n <= LEVELS; n++) {
  let scale = 1, level;
  // shrink collect goals until a level fits in a sensible number of moves
  for (let k = 0; k < 5; k++) {
    level = buildLevel(n, scale);
    const adjustable = level.goals.some((g) => g.type === "color" || g.type === "egg");
    if (!adjustable || level.goals.some((g) => g.type === "score")) break;
    const used = [];
    for (let s = 1; s <= 8; s++) { const r = play(level, s + 900, 70); used.push(r.done ? r.used : 99); }
    if (q(used, 0.75) <= 30) break;
    scale *= 0.8;
  }
  const hasScore = level.goals.some((g) => g.type === "score");
  // how hard: easy early, a gentle climb, and a tougher "boss" every 10th level
  const ch = Math.floor((n - 1) / 20);
  let p = 0.92 - ch * 0.07 - ((n - 1) % 20) * 0.006;
  if (n % 10 === 0) p -= 0.12;
  if (n <= 5) p = 0.98;
  let moves, target = 0;
  if (hasScore) {
    moves = n <= 3 ? 18 : 20 + Math.floor(n / 25);
    const scores = [];
    for (let s = 1; s <= RUNS; s++) {
      const lv = { ...level, goals: level.goals.filter((g) => g.type !== "score").concat([{ type: "score", n: 1e9 }]) };
      scores.push(play(lv, s, moves).score);
    }
    target = round(q(scores, 1 - p), 500);
    const lv = { ...level, goals: level.goals.map((g) => (g.type === "score" ? { ...g, n: target } : g)) };
    if (level.goals.length > 1) {
      const used = [];
      for (let s = 1; s <= RUNS; s++) { const r = play(lv, s + 100, 70); used.push(r.done ? r.used : 99); }
      moves = Math.max(moves, Math.min(40, q(used, p) + 1));
    }
    level.goals = lv.goals;
  } else {
    const used = [];
    for (let s = 1; s <= RUNS; s++) { const r = play(level, s, 70); used.push(r.done ? r.used : 99); }
    moves = Math.min(40, Math.max(10, q(used, p) + 1));
  }
  const lv = { ...level, moves, stars: [target, 1e9, 1e9] };
  const wins = [];
  for (let s = 1; s <= RUNS; s++) { const r = play(lv, s + 500, moves); if (r.done) wins.push(r.score); }
  const base = wins.length ? wins : [target || 1000];
  const [s2, s3] = starScores(base, target);
  out.push({ moves, target, stars: [target, s2, s3], scale: +scale.toFixed(3), botWin: +(wins.length / RUNS).toFixed(2) });
  process.stdout.write(`${n}:${moves}/${(wins.length / RUNS).toFixed(2)} `);
}
writeFileSync(new URL("../src/game/levels-data.js", import.meta.url), `// Written by tools/tune.mjs (bot play-testing). moves, score target, star scores, bot win rate.\nexport const TUNED = ${JSON.stringify(out)};\n`);
console.log("\ndone in", ((Date.now() - t0) / 1000).toFixed(0), "s");
}
