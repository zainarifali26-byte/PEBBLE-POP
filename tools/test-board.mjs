// Plays many random games on the rules engine and checks it never breaks its own invariants.
import { Board, runAll } from "../src/game/board.js";
const levels = [
  { grid: ["oooooooo", "oooooooo", "oo1111oo", "oo1221oo", "oorroroo", "oooooooo", "oolllloo", "oooooooo"], colors: 5, moves: 30, goals: [{ type: "ice" }, { type: "crate" }], stars: [1000, 5000, 9000] },
  { grid: ["..oooo..", ".oooooo.", "oooeoooo", "oooooooo", "ooXooRoo", "oooooooo", ".oooooo.", "..oooo.."], colors: 4, moves: 30, goals: [{ type: "egg", n: 3 }, { type: "color", color: 1, n: 30 }], stars: [1000, 5000, 9000] },
  { grid: ["ooo.ooo", "ooo.ooo", "ooooooo", "ooooooo", "ooo.ooo", "ooo.ooo"], colors: 6, moves: 25, goals: [{ type: "score", n: 3000 }], stars: [3000, 6000, 9000] },
];
let games = 0, swaps = 0, wins = 0;
const fail = (m, b) => { console.error("FAIL", m); console.error(b.gem.map((g, i) => (i % b.W ? "" : "\n") + (g ? (g.kind === "egg" ? "E" : g.kind === "n" ? g.color : g.kind[0].toUpperCase()) : b.holds(i) ? "_" : "#")).join("")); process.exit(1); };
for (const lv of levels) for (let seed = 1; seed <= 60; seed++) {
  const b = new Board(lv, seed); games++;
  if (b.findGroups().length) fail("start has matches", b);
  while (b.moves > 0 && !b.goalsDone()) {
    const mv = b.findMoves();
    if (!mv.length) fail("no moves after cascade", b);
    const [a, c] = mv[Math.floor(Math.random() * mv.length)];
    const ok = runAll(Math.random() < 0.5 ? b.swap(a, c) : b.swap(c, a));
    if (!ok) fail("listed move did not count", b);
    swaps++;
    for (let i = 0; i < b.gem.length; i++) if (b.holds(i) && !b.gem[i]) fail("hole at " + i, b);
    if (b.findGroups().length) fail("matches left after cascade", b);
    const ids = b.gem.filter(Boolean).map((g) => g.id); if (new Set(ids).size !== ids.length) fail("duplicate gem", b);
  }
  if (b.goalsDone()) { runAll(b.fever()); wins++; for (let i = 0; i < b.gem.length; i++) if (b.holds(i) && !b.gem[i]) fail("hole after fever", b); }
}
// boosters
const b = new Board(levels[0], 5); runAll(b.hammer(20)); runAll(b.breath(3)); runAll(b.shuffleBoost());
for (let i = 0; i < b.gem.length; i++) if (b.holds(i) && !b.gem[i]) fail("hole after boosters", b);
console.log("ok", { games, swaps, wins });
