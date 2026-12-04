// 100 levels across five lands. Each level is built from a seed (shape, obstacles, goals), then its moves
// and star scores come from levels-data.js, which tools/tune.mjs writes by letting a bot play every level.
import { mulberry32 } from "./util.js";
import { TUNED } from "./levels-data.js";

export const LEVELS = 100;
export const CHAPTERS = [
  { name: "Sunny Meadow", sky: ["#6cb6ea", "#bfe3f5", "#fff0cf"], hill: ["#8fcf72", "#5fae5a", "#3f8a4c"], tint: "#2f9a6c" },
  { name: "Ember Canyon", sky: ["#f08a4b", "#ffc07a", "#ffe6b8"], hill: ["#d9824f", "#b65a37", "#7d3424"], tint: "#cf4a21" },
  { name: "Frost Peaks", sky: ["#6f9fe0", "#cfe6ff", "#f4fbff"], hill: ["#e8f4ff", "#a9cdf0", "#6f9fd0"], tint: "#3f86d6" },
  { name: "Venom Marsh", sky: ["#5a4fb0", "#a58bd8", "#e2f2b4"], hill: ["#7bb85a", "#4f8a4a", "#2f5a3e"], tint: "#6b3fb5" },
  { name: "Starfall Night", sky: ["#0c0f33", "#262a6e", "#5b4f9a"], hill: ["#3a3478", "#28245a", "#17153a"], tint: "#ffb21f" },
];
export const chapterOf = (n) => Math.min(CHAPTERS.length - 1, Math.floor((n - 1) / 20));

// Board shapes ("o" cell, "." gap). All are left-right symmetric and at most 9x9.
const SHAPES = {
  small: ["ooooooo", "ooooooo", "ooooooo", "ooooooo", "ooooooo", "ooooooo", "ooooooo"],
  full: ["oooooooo", "oooooooo", "oooooooo", "oooooooo", "oooooooo", "oooooooo", "oooooooo", "oooooooo"],
  corners: [".oooooo.", "oooooooo", "oooooooo", "oooooooo", "oooooooo", "oooooooo", "oooooooo", ".oooooo."],
  wide: ["ooooooooo", "ooooooooo", "ooooooooo", "ooooooooo", "ooooooooo", "ooooooooo", "ooooooooo", "ooooooooo"],
  diamond: ["...ooo...", "..ooooo..", ".ooooooo.", "ooooooooo", "ooooooooo", "ooooooooo", ".ooooooo.", "..ooooo..", "...ooo..."],
  heart: [".ooo.ooo.", "ooooooooo", "ooooooooo", "ooooooooo", ".ooooooo.", "..ooooo..", "...ooo...", "....o...."],
  ring: ["oooooooo", "oooooooo", "oooooooo", "ooo..ooo", "ooo..ooo", "oooooooo", "oooooooo", "oooooooo"],
  twin: ["oooo.oooo", "oooo.oooo", "oooo.oooo", "ooooooooo", "ooooooooo", "oooo.oooo", "oooo.oooo", "oooo.oooo"],
  cross: ["..ooooo..", "..ooooo..", "ooooooooo", "ooooooooo", "ooooooooo", "ooooooooo", "ooooooooo", "..ooooo..", "..ooooo.."],
  arch: ["ooooooooo", "ooooooooo", "ooooooooo", "ooooooooo", "ooo...ooo", "ooo...ooo", "ooo...ooo", "ooo...ooo"],
  tall: ["ooooooo", "ooooooo", "ooooooo", "ooooooo", "ooooooo", "ooooooo", "ooooooo", "ooooooo", "ooooooo"],
  hourglass: ["ooooooooo", ".ooooooo.", "..ooooo..", "..ooooo..", "..ooooo..", ".ooooooo.", "ooooooooo", "ooooooooo"],
};
const SHAPE_ORDER = [
  ["small", "full", "corners", "full", "small"],
  ["full", "corners", "wide", "heart", "ring", "diamond"],
  ["wide", "diamond", "twin", "cross", "corners", "tall"],
  ["full", "arch", "heart", "ring", "wide", "hourglass"],
  ["diamond", "twin", "cross", "hourglass", "arch", "heart", "ring", "wide"],
];

// Which goals each level uses. The first levels teach one idea at a time.
const SCRIPT = {
  1: ["score"], 2: ["color"], 3: ["score"], 4: ["color", "color"], 5: ["ice"], 6: ["color"], 7: ["ice"],
  8: ["score"], 9: ["ice", "color"], 10: ["score"], 21: ["crate"], 22: ["crate", "color"], 41: ["ice2"],
  45: ["vine"], 46: ["vine", "color"], 61: ["egg"], 62: ["egg", "color"], 63: ["egg"],
};
const POOLS = [
  ["score", "color", "ice", "color", "ice", "score"],
  ["crate", "color", "ice", "crate", "score", "crate"],
  ["ice2", "vine", "crate", "color", "ice2", "score"],
  ["egg", "vine", "ice", "crate", "egg", "color"],
  ["egg", "ice2", "crate", "vine", "color", "score"],
];
// Lessons shown the first time a mechanic appears.
export const TIPS = {
  1: "Swap two gems next to each other to line up 3 or more of the same colour.",
  3: "Line up 4 for a streak gem, an L or T shape for a blaze gem, and 5 in a row for a prism orb.",
  5: "Ice! Make matches on top of the frozen tiles to melt them.",
  12: "Swap two special gems together for a huge combo.",
  21: "Lava rocks crack when you match right next to them.",
  41: "Some ice is twice as thick now. Hit it twice.",
  45: "Vines hold gems in place. Match a wrapped gem to free it.",
  61: "Dragon eggs! Clear the gems below them and walk each egg to the bottom row.",
};

function goalSet(n) {
  const ch = chapterOf(n);
  if (SCRIPT[n]) return SCRIPT[n];
  const rng = mulberry32(n * 977);
  const pool = POOLS[ch];
  const a = pool[Math.floor(rng() * pool.length)];
  let b = pool[Math.floor(rng() * pool.length)];
  const two = n > 10 && rng() < 0.45 + ch * 0.08;
  if (!two || b === a || (a === "score") !== (b === "score")) return [a];
  if (b === "score") b = "color";
  return [a, b];
}

function mirror(grid, c, r, ch) {
  const row = [...grid[r]];
  const w = row.length;
  if (row[c] !== ".") row[c] = ch;
  if (row[w - 1 - c] !== ".") row[w - 1 - c] = ch;
  grid[r] = row.join("");
}

/** The full definition of level n (1-based), with the tuned moves and star scores. */
export function getLevel(n) {
  const tuned = TUNED[n - 1] || { moves: 25, stars: [2000, 5000, 9000], target: 2000, scale: 1 };
  const level = buildLevel(n, tuned.scale || 1);
  const scoreGoal = level.goals.find((g) => g.type === "score");
  if (scoreGoal) scoreGoal.n = tuned.target;
  return { ...level, moves: tuned.moves, stars: tuned.stars };
}

/** Shape, obstacles and goals for level n. `scale` shrinks collect goals (set by the tuner). */
export function buildLevel(n, scale = 1) {
  const ch = chapterOf(n);
  const rng = mulberry32(n * 7919 + 13);
  const order = SHAPE_ORDER[ch];
  const shape = n <= 4 ? (n <= 2 ? "small" : "full") : order[Math.floor(rng() * order.length)];
  const grid = SHAPES[shape].slice();
  const H = grid.length;
  const W = grid[0].length;
  const goalsWanted = goalSet(n);
  const colors = n <= 8 ? 4 : n >= 85 && rng() < 0.4 ? 6 : 5;
  const goals = [];
  const cells = () => {
    const out = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < Math.ceil(W / 2); c++) if (grid[r][c] === "o") out.push([c, r]);
    return out;
  };
  const pickCells = (count, rows) => {
    const list = cells().filter(([, r]) => !rows || (r >= rows[0] && r <= rows[1]));
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    return list.slice(0, count);
  };
  const usedColors = new Set();
  const strength = Math.min(1, (n % 20) / 20 + ch * 0.12);
  for (const g of goalsWanted) {
    if (g === "score") goals.push({ type: "score" });
    if (g === "color") {
      let color;
      do color = Math.floor(rng() * colors);
      while (usedColors.has(color));
      usedColors.add(color);
      goals.push({ type: "color", color, n: Math.round((18 + strength * 22 + rng() * 6) * scale) });
    }
    if (g === "ice" || g === "ice2") {
      const count = Math.round(6 + strength * 10 + rng() * 4);
      for (const [c, r] of pickCells(count, [Math.floor(H * 0.25), H - 1])) mirror(grid, c, r, g === "ice2" && rng() < 0.6 ? "2" : "1");
      goals.push({ type: "ice" });
    }
    if (g === "crate") {
      // lava rocks in short runs so gems can always slide round them
      const count = Math.round(3 + strength * 5);
      for (const [c, r] of pickCells(count, [2, H - 2])) {
        const row = grid[r];
        if (row[c - 1] === "r" || row[c - 1] === "R" || row[c + 1] === "r" || row[c + 1] === "R") continue;
        const hp = ch >= 3 && rng() < 0.3 ? "X" : ch >= 1 && rng() < 0.45 ? "R" : "r";
        mirror(grid, c, r, hp);
      }
      goals.push({ type: "crate" });
    }
    if (g === "vine") {
      for (const [c, r] of pickCells(Math.round(4 + strength * 6), [1, H - 1])) mirror(grid, c, r, rng() < 0.3 ? "k" : "l");
      goals.push({ type: "color", color: Math.floor(rng() * colors), n: Math.round((16 + strength * 14) * scale) });
    }
    if (g === "egg") {
      const count = Math.max(1, Math.round((2 + strength * 2.5) * scale));
      const top = cells().filter(([, r]) => r <= 1);
      const [c, r] = top[Math.floor(rng() * top.length)];
      const row = [...grid[r]];
      row[c] = "e";
      grid[r] = row.join("");
      goals.push({ type: "egg", n: count });
    }
  }
  // de-duplicate colour goals that ended up on the same colour
  const seen = new Set();
  const finalGoals = goals.filter((g) => (g.type === "color" ? !seen.has(g.color) && seen.add(g.color) : true));
  return { n, chapter: ch, shape, grid, colors, moves: 25, goals: finalGoals, stars: [0, 0, 0], tip: TIPS[n] };
}
