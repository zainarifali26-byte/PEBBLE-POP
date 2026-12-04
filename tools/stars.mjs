// Re-sets only the star scores in src/game/levels-data.js. Moves, score targets and goal sizes stay as tuned.
// The bot plays every level RUNS times with its tuned moves; the star scores come from its winning scores.
import { writeFileSync } from "node:fs";
import { getLevel, LEVELS } from "../src/game/levels.js";
import { TUNED } from "../src/game/levels-data.js";
import { play, starScores } from "./tune.mjs";

const RUNS = +(process.env.RUNS || 40);
const out = TUNED.map((t, i) => {
  const lv = getLevel(i + 1);
  const wins = [];
  for (let s = 1; s <= RUNS; s++) {
    const r = play(lv, s + 3000, lv.moves);
    if (r.done) wins.push(r.score);
  }
  const [s2, s3] = starScores(wins.length ? wins : [t.target || 1000], t.target);
  return { ...t, stars: [t.target, s2, s3] };
});
if (out.length !== LEVELS) throw new Error("level count mismatch");
writeFileSync(new URL("../src/game/levels-data.js", import.meta.url), `// Written by tools/tune.mjs (bot play-testing). moves, score target, star scores, bot win rate.\nexport const TUNED = ${JSON.stringify(out)};\n`);
console.log("stars updated for", out.length, "levels");
