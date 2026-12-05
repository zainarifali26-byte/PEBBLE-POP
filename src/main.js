// Pebble Pop: screens, world map, dialogs, saving, coins and boosters. The level itself lives in game/play.js.
import "./style.css";
import { Sound } from "./game/Sound.js";
import { Play } from "./game/play.js";
import { getLevel, CHAPTERS, LEVELS } from "./game/levels.js";
import { SKINS, skinById } from "./game/skins.js";
import { gemSprite, eggSprite, iceSprite, rockSprite, vineSprite, GEMS } from "./game/gems.js";
import { paintScene, paintLand } from "./game/scene.js";
import { drawPebble } from "./game/pebble-draw.js";
import { load, save, reset, today } from "./game/store.js";
import { anim, squash, reduced, EASE, DUR } from "./motion.js";
import { TAU, fmt } from "./game/util.js";
import { checkCreatorCode } from "./game/secret.js";
import { crazyInit, crazyLoaded, crazyPlaying, crazyHappy, crazyBreakAd, crazyRewardAd, crazyReady, crazyStripWeb } from "./crazy.js";

const $ = (id) => document.getElementById(id);
const PRICES = { hammer: 90, breath: 120, shuffle: 60 };
const MORE_MOVES = 100;
const SKIN_PRICE = [0, 400, 800, 1200, 1800, 2500];
const DAILY = [
  { coins: 50 },
  { boost: "hammer", n: 1 },
  { coins: 80 },
  { boost: "breath", n: 1 },
  { coins: 120 },
  { boost: "shuffle", n: 2 },
  { coins: 250, boost: "hammer", n: 2 },
];
const BOOST_NAME = { hammer: "Hammer", breath: "Dragon breath", shuffle: "Shuffle" };
const GAME_URL = "https://pebble-pop.vercel.app";

let data = load();
const sound = new Sound(data.settings);
let screen = "title";
let current = 1; // level being played
let paused = false;
let rewardUsed = false; // a rewarded ad was watched in this level: skip the break ad after it
let adBusy = false;

document.documentElement.classList.toggle("reduce-motion", !!data.settings.reduce);
const isReduced = () => reduced();
const persist = () => save(data);
// creator mode (unlocked with the creator code): every level, unlimited boosters, coins, moves and looks
const vip = () => !!data.creator;
const coinText = () => (vip() ? "∞" : fmt(data.coins));
const buzz = (ms) => data.settings.vibrate && navigator.vibrate?.(ms);

// ---------- screens
function show(name) {
  screen = name;
  if (name !== "game") crazyPlaying(false);
  for (const [id, n] of [["titleScreen", "title"], ["mapScreen", "map"], ["gameScreen", "game"]]) $(id).hidden = n !== name;
  if (name === "map") openMap();
  if (name === "title") startTitle();
}

// ---------- game hooks
const goalEls = new Map();
const play = new Play($("gameCanvas"), {
  sound,
  skin: () => skinById(data.skin),
  reduced: isReduced,
  buzz,
  freeRect() {
    const w = innerWidth, h = innerHeight;
    const land = matchMedia("(orientation: landscape) and (max-height: 620px)").matches;
    const hud = $("hud").getBoundingClientRect();
    const bo = $("boosters").getBoundingClientRect();
    if (land) {
      const left = hud.right + 8, right = bo.left - 8;
      return { left, right, top: 8, bottom: h - 8, width: right - left };
    }
    const top = hud.bottom + 6, bottom = bo.top - 10;
    return { left: 8, right: w - 8, top, bottom, width: w - 16 };
  },
  hud: renderHud,
  goalTarget(type, color) {
    const el = goalEls.get(`${type}|${color}`);
    if (!el) return null;
    const r = el.querySelector("canvas").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  },
  goalHit(type, color) {
    const el = goalEls.get(`${type}|${color}`);
    if (el && !isReduced()) {
      el.classList.remove("bump");
      void el.offsetWidth;
      el.classList.add("bump");
    }
  },
  boosterUsed(kind) {
    if (!vip()) {
      data.boosters[kind] = Math.max(0, (data.boosters[kind] || 0) - 1);
      persist();
    }
    renderBoosters();
  },
  boosterMode(mode) {
    document.querySelectorAll("[data-boost]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.boost === mode)));
    const hint = $("boostHint");
    hint.textContent = mode === "hammer" ? "Tap a tile to smash it" : mode === "breath" ? "Tap a row for Pebble to burn" : "";
    hint.classList.toggle("show", !!mode);
  },
  end: onLevelEnd,
});

// ---------- HUD
function iconFor(goal, px = 76) {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const x = c.getContext("2d");
  let img;
  if (goal.type === "color") img = gemSprite(goal.color, "n", px * 0.8);
  else if (goal.type === "ice") img = iceSprite(2, px * 0.8);
  else if (goal.type === "crate") img = rockSprite(2, px * 0.8);
  else if (goal.type === "egg") img = eggSprite(px * 0.8);
  if (img) {
    const w = img.width;
    x.drawImage(img, (px - w) / 2, (px - w) / 2, w, w);
  } else {
    // score goal: a gold star
    x.translate(px / 2, px / 2);
    x.fillStyle = "#ffc24b";
    x.strokeStyle = "#9a6608";
    x.lineWidth = px * 0.05;
    x.beginPath();
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? px * 0.18 : px * 0.4, a = (k / 10) * TAU - Math.PI / 2;
      k ? x.lineTo(Math.cos(a) * r, Math.sin(a) * r) : x.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    x.closePath();
    x.fill();
    x.stroke();
  }
  return c;
}
function goalLabel(g) {
  if (g.type === "color") return `${GEMS[g.color].name} gems`;
  if (g.type === "ice") return "ice tiles";
  if (g.type === "crate") return "lava rocks";
  if (g.type === "egg") return "dragon eggs";
  return "points";
}
function goalChip(g, count) {
  const li = document.createElement("li");
  li.className = "goal";
  li.append(iconFor(g));
  const b = document.createElement("b");
  b.textContent = g.type === "score" ? fmt(count) : String(count);
  li.append(b);
  const sr = document.createElement("span");
  sr.className = "sr-only";
  sr.textContent = ` ${goalLabel(g)}`;
  li.append(sr);
  return li;
}
function buildHudGoals(level) {
  const ul = $("hudGoals");
  ul.replaceChildren();
  goalEls.clear();
  for (const g of play.board.goals) {
    const li = goalChip(g, g.n);
    li.dataset.key = `${g.type}|${g.color}`;
    goalEls.set(li.dataset.key, li);
    ul.append(li);
  }
  $("hudLevel").textContent = `Level ${level.n} · ${CHAPTERS[level.chapter].name}`;
}
let lastMoves = -1;
function renderHud(st) {
  const mv = $("hudMoves");
  mv.textContent = st.moves;
  mv.parentElement.classList.toggle("low", st.moves <= 5);
  if (st.moves !== lastMoves && lastMoves >= 0 && !isReduced()) anim(mv, [{ transform: "scale(1.25)" }, { transform: "none" }], { duration: DUR.base, easing: EASE.spring });
  lastMoves = st.moves;
  $("hudScore").textContent = fmt(st.score);
  const [s1, s2, s3] = st.stars;
  const marks = [s1 || s2 * 0.5, s2, s3];
  $("scoreFill").style.transform = `scaleX(${Math.min(1, st.score / s3)})`;
  document.querySelectorAll(".scorebar__star").forEach((el, k) => {
    el.style.left = `${(marks[k] / s3) * 100}%`;
    el.classList.toggle("on", st.score >= marks[k]);
  });
  for (const g of st.goals) {
    const el = goalEls.get(`${g.type}|${g.color}`);
    if (!el) continue;
    el.querySelector("b").textContent = g.type === "score" ? fmt(g.show) : String(g.show);
    el.classList.toggle("done", g.show <= 0);
  }
  $("scorebar").setAttribute("aria-label", `Score ${fmt(st.score)}`);
}
function renderBoosters() {
  document.querySelectorAll("[data-count]").forEach((el) => {
    const n = data.boosters[el.dataset.count] || 0;
    el.textContent = vip() ? "∞" : n > 0 ? String(n) : "+";
    el.classList.toggle("buy", !vip() && n <= 0);
  });
}

// ---------- levels
function openStart(n) {
  current = n;
  const lv = getLevel(n);
  $("startLand").textContent = CHAPTERS[lv.chapter].name;
  $("startTitle").textContent = `Level ${n}`;
  const st = data.stars[n - 1] || 0;
  $("startStars").replaceChildren(...[0, 1, 2].map((k) => starIcon(k < st)));
  $("startStars").setAttribute("aria-label", `Best: ${st} of 3 stars`);
  const goals = $("startGoals");
  goals.replaceChildren();
  for (const g of lv.goals) {
    const count = g.type === "ice" ? lv.grid.join("").replace(/[^12k]/g, "").length : g.type === "crate" ? lv.grid.join("").replace(/[^rRX]/g, "").length : g.n;
    goals.append(goalChip(g, count));
  }
  const tip = $("startTip");
  tip.hidden = !lv.tip;
  tip.textContent = lv.tip ? `Tip: ${lv.tip}` : "";
  openDialog($("startDialog"));
}
function starIcon(on) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("class", `ico ico--star${on ? " on" : ""}`);
  s.setAttribute("aria-hidden", "true");
  if (!on) s.style.fill = "#e4dfee";
  const u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  u.setAttribute("href", "#i-star");
  s.append(u);
  return s;
}
function startLevel(n) {
  current = n;
  closeAll();
  show("game");
  paused = false;
  lastMoves = -1;
  const lv = getLevel(n);
  // the HUD must be laid out before the board measures the free space
  play.board = null;
  requestAnimationFrame(() => {
    play.start(lv, (Date.now() ^ (n * 2654435761)) >>> 0);
    rewardUsed = false;
    crazyPlaying(true);
    buildHudGoals(lv);
    play.resize(); // the goal chips change the HUD height
    play.pushHud();
    renderBoosters();
    $("gameCanvas").focus({ preventScroll: true });
    if (!data.seenTips.includes(n) && lv.tip) data.seenTips.push(n);
    data.stats.played++;
    persist();
  });
  sound.startMusic();
}
function onLevelEnd(res) {
  crazyPlaying(false);
  if (res.win) return showWin(res);
  showLose();
}
function showWin(res) {
  const n = current;
  const old = data.stars[n - 1] || 0;
  const oldBest = data.best[n - 1] || 0;
  const stars = Math.max(1, res.stars);
  lastWin = { level: n, stars };
  let coins = old === 0 ? 10 + stars * 15 : 5 + Math.max(0, stars - old) * 15;
  data.stars[n - 1] = Math.max(old, stars);
  data.best[n - 1] = Math.max(oldBest, res.score);
  data.unlocked = Math.max(data.unlocked, Math.min(LEVELS, n + 1));
  data.coins += coins;
  data.stats.won++;
  persist();
  $("winTitle").textContent = n === LEVELS ? "You beat Pebble Pop!" : ["", "Level complete!", "Great job!", "Perfect!"][stars];
  $("winScore").textContent = fmt(res.score);
  $("winBest").hidden = !(res.score > oldBest && oldBest > 0);
  $("winCoins").querySelector("b").textContent = `+${coins}`;
  $("winNext").hidden = n >= LEVELS;
  const box = $("winStars");
  box.replaceChildren(...[0, 1, 2].map(() => starIcon(false)));
  box.setAttribute("aria-label", `${stars} of 3 stars`);
  sound.win();
  openDialog($("winDialog"));
  if (n % 20 === 0) crazyHappy(); // a land is complete
  // stars land one by one, each with a pop and a chime
  [...box.children].forEach((el, k) => {
    if (k >= stars) return;
    setTimeout(() => {
      el.classList.add("on");
      el.style.fill = "";
      sound.star(k);
      buzz(15);
      anim(el, [{ transform: "scale(0) rotate(-40deg)" }, { transform: "scale(1.35) rotate(8deg)" }, { transform: "none" }], { duration: 520, easing: EASE.spring });
    }, isReduced() ? 0 : 350 + k * 380);
  });
  winPebble();
}
let winRaf = 0;
let lastWin = { level: 1, stars: 1 };
function winPebble() {
  const c = $("winPebble");
  const x = c.getContext("2d");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  c.width = 220 * dpr;
  c.height = 150 * dpr;
  cancelAnimationFrame(winRaf);
  const t0 = performance.now();
  const step = (now) => {
    const t = (now - t0) / 1000;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, 220, 150);
    const j = isReduced() ? 0 : Math.abs(Math.sin(t * 5));
    x.save();
    x.translate(96, 140 - j * 18);
    x.scale(2.4, 2.4);
    drawPebble(x, skinById(data.skin), { air: j, wings: 1, blink: t % 3 < 0.1 ? 1 : 0 }, t);
    x.restore();
    if ($("winDialog").open) winRaf = requestAnimationFrame(step);
  };
  winRaf = requestAnimationFrame(step);
}
function showLose() {
  const ul = $("loseGoals");
  ul.replaceChildren();
  const b = play.board;
  for (const g of b.goals) {
    const left = g.type === "score" ? Math.max(0, g.n - b.score) : g.left;
    if (left > 0) ul.append(goalChip(g, left));
  }
  const broke = !vip() && data.coins < MORE_MOVES;
  $("loseCost").textContent = vip() ? "Free" : MORE_MOVES;
  $("loseMore").disabled = broke;
  $("loseAd").hidden = !crazyReady() || rewardUsed;
  $("loseText").textContent = broke ? "So close! Win levels or open the daily gift to earn coins for extra moves." : "So close! Here is what was left:";
  sound.lose();
  openDialog($("loseDialog"));
}

// ---------- world map
const STEP = 116;
let mapBuilt = 0;
function nodePos(k, ch) {
  return { x: 50 + Math.sin(k * 0.78 + ch * 1.3) * 28, y: k };
}
function buildMap() {
  const map = $("map");
  map.replaceChildren();
  const w = map.clientWidth || innerWidth;
  const totalStars = data.stars.reduce((a, s) => a + (s || 0), 0);
  $("mapStars").textContent = totalStars;
  for (let ch = CHAPTERS.length - 1; ch >= 0; ch--) {
    const land = document.createElement("section");
    land.className = "land";
    const H = 20 * STEP + 200;
    land.style.height = `${H}px`;
    land.setAttribute("aria-label", CHAPTERS[ch].name);
    const bg = paintLand(ch, Math.round(w * Math.min(devicePixelRatio || 1, 1.5)), Math.round(H * Math.min(devicePixelRatio || 1, 1.5)));
    bg.className = "land__bg";
    land.append(bg);
    const title = document.createElement("h3");
    title.className = "land__name";
    title.style.top = "96px";
    title.innerHTML = `${CHAPTERS[ch].name}<small>Levels ${ch * 20 + 1}–${ch * 20 + 20}</small>`;
    land.append(title);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "path");
    svg.setAttribute("viewBox", `0 0 100 ${H}`);
    svg.setAttribute("preserveAspectRatio", "none");
    const pts = [];
    for (let k = 0; k < 20; k++) {
      const p = nodePos(k, ch);
      pts.push([p.x, H - 70 - k * STEP]);
    }
    let d = `M ${pts[0][0]} ${H + 30}`;
    pts.forEach(([px, py], k) => {
      const [qx, qy] = k ? pts[k - 1] : [pts[0][0], H + 30];
      d += ` C ${qx} ${(qy + py) / 2}, ${px} ${(qy + py) / 2}, ${px} ${py}`;
    });
    d += ` C ${pts[19][0]} ${pts[19][1] - 60}, ${pts[19][0]} ${-20}, ${pts[19][0]} ${-30}`;
    for (const [stroke, width, dash] of [["rgba(30,24,56,0.25)", 18, ""], ["rgba(255,250,240,0.85)", 10, ""], ["rgba(255,194,75,0.9)", 4, "2 10"]]) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", stroke);
      path.setAttribute("stroke-width", width);
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      if (dash) path.setAttribute("stroke-dasharray", dash);
      svg.append(path);
    }
    land.append(svg);
    for (let k = 0; k < 20; k++) {
      const n = ch * 20 + k + 1;
      const [px, py] = pts[k];
      const btn = document.createElement("button");
      btn.type = "button";
      const st = data.stars[n - 1] || 0;
      const locked = n > (vip() ? LEVELS : data.unlocked);
      btn.className = `node${locked ? " node--locked" : st ? " node--done" : ""}${n === data.unlocked ? " node--current" : ""}`;
      btn.style.left = `${px}%`;
      btn.style.top = `${py}px`;
      btn.dataset.level = n;
      btn.setAttribute("aria-label", locked ? `Level ${n}, locked` : `Level ${n}${st ? `, ${st} of 3 stars` : ""}`);
      if (locked) {
        btn.disabled = true;
        btn.innerHTML = `<svg class="ico" aria-hidden="true"><use href="#i-lock" /></svg>`;
      } else {
        btn.textContent = n;
        if (st || n < data.unlocked) {
          const stars = document.createElement("span");
          stars.className = "node__stars";
          stars.setAttribute("aria-hidden", "true");
          for (let s = 0; s < 3; s++) stars.innerHTML += `<svg class="ico${s < st ? " on" : ""}"><use href="#i-star" /></svg>`;
          btn.append(stars);
        }
        btn.addEventListener("click", () => {
          sound.unlock();
          sound.click();
          openStart(n);
        });
      }
      land.append(btn);
      if (n === data.unlocked) {
        // Pebble sits on top of the current level, facing the next one
        const pc = document.createElement("canvas");
        pc.className = "map__pebble";
        pc.style.left = `${px}%`;
        pc.style.top = `${py - 29}px`;
        pc.width = 176;
        pc.height = 126;
        const nx = k < 19 ? pts[k + 1][0] : nodePos(0, ch + 1).x;
        pc.dataset.flip = nx < px ? "1" : "0";
        land.append(pc);
      }
    }
    map.append(land);
  }
  mapBuilt = w;
}
function openMap() {
  const map = $("map");
  if (mapBuilt !== (map.clientWidth || innerWidth) || mapDirty) buildMap();
  mapDirty = false;
  $("mapCoins").textContent = coinText();
  $("giftDot").hidden = data.daily.last === today();
  const cur = map.querySelector(".node--current") || map.querySelector(`[data-level="${data.unlocked}"]`);
  if (cur) {
    const r = cur.offsetTop + cur.parentElement.offsetTop - map.clientHeight * 0.55;
    map.scrollTo({ top: r, behavior: "instant" });
  }
}
let mapDirty = true;
function drawMapPebble(t) {
  const pc = document.querySelector(".map__pebble");
  if (!pc) return;
  const x = pc.getContext("2d");
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, pc.width, pc.height);
  const j = isReduced() ? 0 : Math.abs(Math.sin(t * 3)) * 0.5;
  // The drawing reaches about 56 units behind, 40 ahead and 72 up from its feet, so it never touches the edges
  x.translate(88, 120 - j * 16);
  if (pc.dataset.flip === "1") x.scale(-1, 1);
  x.scale(1.5, 1.5);
  drawPebble(x, skinById(data.skin), { air: j, wings: j > 0.1 ? 1 : 0, blink: t % 3.4 < 0.12 ? 1 : 0 }, t);
}

// ---------- title
let titleBg = null;
const titleGems = [];
function startTitle() {
  const c = $("titleCanvas");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  titleBg = paintScene(0, Math.round(innerWidth * Math.min(dpr, 1.5)), Math.round(innerHeight * Math.min(dpr, 1.5)));
  titleGems.length = 0;
  for (let k = 0; k < 16; k++) titleGems.push({ x: Math.random(), y: Math.random(), c: k % 6, s: 0.6 + Math.random() * 0.7, v: 0.02 + Math.random() * 0.03, r: Math.random() * TAU, vr: (Math.random() - 0.5) * 0.8 });
}
function drawTitle(t, dt) {
  const c = $("titleCanvas");
  const x = c.getContext("2d");
  const dpr = c.width / innerWidth;
  const w = innerWidth, h = innerHeight;
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (titleBg) x.drawImage(titleBg, 0, 0, w, h);
  const size = Math.min(w, h) * 0.09;
  for (const g of titleGems) {
    if (!isReduced()) {
      g.y -= g.v * dt;
      g.r += g.vr * dt;
    }
    if (g.y < -0.15) (g.y = 1.1), (g.x = Math.random());
    const img = gemSprite(g.c, "n", Math.round(size * g.s * dpr));
    const sw = img.width / dpr;
    x.save();
    x.globalAlpha = 0.9;
    x.translate(g.x * w, g.y * h);
    x.rotate(Math.sin(g.r) * 0.3);
    x.drawImage(img, -sw / 2, -sw / 2, sw, sw);
    x.restore();
  }
  // Pebble flies a lazy loop across the sky
  const k = isReduced() ? 0.3 : (t * 0.06) % 1;
  const px = -120 + k * (w + 240), py = h * 0.22 + Math.sin(t * 1.4) * 24;
  x.save();
  x.translate(px, py + 50);
  x.scale(Math.min(w, h) / 260, Math.min(w, h) / 260);
  drawPebble(x, skinById(data.skin), { air: 1, wings: 1, blink: t % 3 < 0.1 ? 1 : 0 }, t);
  x.restore();
}

// ---------- dialogs
function openDialog(d) {
  if (!d.open) d.showModal();
  d.querySelectorAll("[data-setting]").forEach((i) => (i.checked = !!data.settings[i.dataset.setting]));
}
function closeAll() {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
}
document.addEventListener("click", (e) => {
  const open = e.target.closest("[data-open]");
  if (open) {
    sound.click();
    const d = document.querySelector(open.dataset.open);
    if (d.id === "shopDialog") renderShop();
    if (d.id === "dailyDialog") renderDaily();
    if (d.id === "helpDialog") renderHelp();
    if (d.id === "aboutDialog") aboutPebble();
    openDialog(d);
  }
  const close = e.target.closest("[data-close]");
  if (close) close.closest("dialog").close();
});
document.querySelectorAll("dialog").forEach((d) => {
  // click on the dimmed backdrop closes (not for end-of-level cards, which need a choice)
  d.addEventListener("click", (e) => {
    if (e.target === d && !["winDialog", "loseDialog"].includes(d.id)) d.close();
  });
  d.addEventListener("cancel", (e) => {
    if (["winDialog", "loseDialog"].includes(d.id)) e.preventDefault();
  });
  d.addEventListener("close", () => {
    if (d.id === "pauseDialog") {
      paused = false;
      if (screen === "game" && play.state === "play") crazyPlaying(true);
    }
  });
});
document.addEventListener("change", (e) => {
  const key = e.target.dataset?.setting;
  if (!key) return;
  data.settings[key] = e.target.checked;
  document.querySelectorAll(`[data-setting="${key}"]`).forEach((i) => (i.checked = e.target.checked));
  if (key === "sound") sound.setSfx(e.target.checked);
  if (key === "music") sound.setMusic(e.target.checked);
  if (key === "reduce") document.documentElement.classList.toggle("reduce-motion", e.target.checked);
  persist();
});
let toastTimer = 0;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2400);
}
function confirmAsk(title, text, yes) {
  $("confirmTitle").textContent = title;
  $("confirmText").textContent = text;
  const btn = $("confirmYes");
  const fresh = btn.cloneNode(true);
  btn.replaceWith(fresh);
  fresh.addEventListener("click", () => {
    $("confirmDialog").close();
    yes();
  });
  openDialog($("confirmDialog"));
}

// ---------- shop
function renderShop() {
  $("shopCoins").textContent = coinText();
  const row = $("shopBoosters");
  row.replaceChildren();
  for (const kind of ["hammer", "breath", "shuffle"]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "shop-item";
    b.innerHTML = `<svg class="ico" aria-hidden="true"><use href="#i-${kind === "breath" ? "flame" : kind}" /></svg><span>${BOOST_NAME[kind]}</span><span class="sr-only">, you have ${data.boosters[kind] || 0}.</span><span class="price"><svg class="ico ico--coin" aria-hidden="true"><use href="#i-coin" /></svg>${PRICES[kind]}</span>`;
    b.addEventListener("click", () => buyBooster(kind, renderShop));
    row.append(b);
  }
  const grid = $("shopSkins");
  grid.replaceChildren();
  SKINS.forEach((s, k) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "skin";
    const owned = vip() || data.owned.includes(s.id);
    b.setAttribute("aria-pressed", String(data.skin === s.id));
    const c = document.createElement("canvas");
    c.width = 180;
    c.height = 120;
    const x = c.getContext("2d");
    x.translate(84, 112);
    x.scale(1.9, 1.9);
    drawPebble(x, s, { blink: 0 }, 0.5);
    b.append(c);
    const name = document.createElement("span");
    name.textContent = s.name;
    b.append(name);
    const sm = document.createElement("small");
    sm.innerHTML = data.skin === s.id ? "Wearing" : owned ? "Owned" : `<svg class="ico ico--coin" aria-hidden="true"><use href="#i-coin" /></svg>${SKIN_PRICE[k]}`;
    b.append(sm);
    b.addEventListener("click", () => {
      if (owned) {
        data.skin = s.id;
        persist();
        sound.click();
        renderShop();
        mapDirty = true;
        return;
      }
      if (data.coins < SKIN_PRICE[k]) return toast(`You need ${SKIN_PRICE[k] - data.coins} more coins`);
      confirmAsk(`Unlock ${s.name}?`, `This look costs ${SKIN_PRICE[k]} coins.`, () => {
        data.coins -= SKIN_PRICE[k];
        data.owned.push(s.id);
        data.skin = s.id;
        persist();
        sound.coin();
        toast(`${s.name} unlocked!`);
        renderShop();
        mapDirty = true;
        $("mapCoins").textContent = coinText();
      });
    });
    grid.append(b);
  });
}
function buyBooster(kind, after) {
  if (vip()) return toast("Boosters are unlimited in creator mode");
  if (data.coins < PRICES[kind]) return toast(`You need ${PRICES[kind] - data.coins} more coins`);
  confirmAsk(`Buy ${BOOST_NAME[kind]}?`, `One ${BOOST_NAME[kind].toLowerCase()} costs ${PRICES[kind]} coins. You have ${fmt(data.coins)}.`, () => {
    data.coins -= PRICES[kind];
    data.boosters[kind] = (data.boosters[kind] || 0) + 1;
    persist();
    sound.coin();
    toast(`+1 ${BOOST_NAME[kind]}`);
    renderBoosters();
    $("mapCoins").textContent = coinText();
    after?.();
  });
}

// ---------- daily gift
function dailyState() {
  const t = today();
  const claimed = data.daily.last === t;
  const continues = data.daily.last === today(-1);
  const streak = claimed ? data.daily.streak : continues ? data.daily.streak : 0;
  return { claimed, day: claimed ? (streak - 1) % 7 : streak % 7 };
}
function rewardText(r) {
  const parts = [];
  if (r.coins) parts.push(`${r.coins} coins`);
  if (r.boost) parts.push(`${r.n} ${BOOST_NAME[r.boost].toLowerCase()}`);
  return parts.join(" + ");
}
function renderDaily() {
  const st = dailyState();
  const ol = $("dailyDays");
  ol.replaceChildren();
  DAILY.forEach((r, k) => {
    const li = document.createElement("li");
    li.className = `day${k < st.day || (st.claimed && k === st.day) ? " got" : ""}${k === st.day && !st.claimed ? " today" : ""}`;
    li.innerHTML = `Day ${k + 1}<svg class="ico${r.coins ? " ico--coin" : ""}" aria-hidden="true"><use href="#i-${r.coins ? "coin" : r.boost === "breath" ? "flame" : r.boost}" /></svg><b>${r.coins ? r.coins : `×${r.n}`}</b><span class="sr-only">${rewardText(r)}</span>`;
    ol.append(li);
  });
  $("dailyClaim").disabled = st.claimed;
  $("dailyClaim").lastChild.textContent = st.claimed ? "Come back tomorrow" : "Open today's gift";
}
$("dailyClaim").addEventListener("click", () => {
  const st = dailyState();
  if (st.claimed) return;
  const r = DAILY[st.day];
  if (r.coins) data.coins += r.coins;
  if (r.boost) data.boosters[r.boost] = (data.boosters[r.boost] || 0) + r.n;
  data.daily = { last: today(), streak: (data.daily.last === today(-1) ? data.daily.streak : 0) + 1 };
  persist();
  sound.coin();
  sound.make();
  buzz(20);
  toast(`You got ${rewardText(r)}!`);
  renderDaily();
  $("giftDot").hidden = true;
  $("mapCoins").textContent = coinText();
});

// ---------- how to play
function renderHelp() {
  const list = $("helpList");
  if (list.childElementCount) return;
  const rows = [
    [(x, s) => x.drawImage(gemSprite(0, "n", s), 0, 0, s, s), "Swap two gems next to each other to make a line of 3 or more of the same kind."],
    [(x, s) => x.drawImage(gemSprite(2, "h", s), 0, 0, s, s), "Line up 4 for a streak gem. It clears its whole row or column."],
    [(x, s) => x.drawImage(gemSprite(3, "bomb", s), 0, 0, s, s), "Make an L or T shape for a blaze gem. It burns everything around it."],
    [(x, s) => { x.translate(s / 2, s / 2); const g = x.createConicGradient(0, 0, 0); ["#ff4b3e", "#ffc21f", "#35c96a", "#2f9bff", "#a457ff", "#ff5fae", "#ff4b3e"].forEach((c, k) => g.addColorStop(k / 6, c)); x.fillStyle = g; x.beginPath(); x.arc(0, 0, s * 0.32, 0, TAU); x.fill(); }, "Line up 5 for a prism orb. Swap it with any gem to clear every gem of that kind."],
    [(x, s) => x.drawImage(iceSprite(1, s), 0, 0, s, s), "Ice: match on top of it to melt it. Thick ice takes two hits."],
    [(x, s) => x.drawImage(rockSprite(2, s), 0, 0, s, s), "Lava rocks crack when you match next to them or blast them."],
    [(x, s) => { x.drawImage(gemSprite(1, "n", s), 0, 0, s, s); x.drawImage(vineSprite(s), 0, 0, s, s); }, "Vines hold a gem in place. Match it to set it free."],
    [(x, s) => x.drawImage(eggSprite(s), 0, 0, s, s), "Dragon eggs: clear the gems under them until they reach the bottom row."],
  ];
  for (const [draw, text] of rows) {
    const row = document.createElement("div");
    row.className = "help__row";
    const c = document.createElement("canvas");
    c.width = c.height = 104;
    const x = c.getContext("2d");
    x.translate(0, 0);
    draw(x, 104);
    row.append(c);
    const p = document.createElement("p");
    p.textContent = text;
    row.append(p);
    list.append(row);
  }
  const p = document.createElement("p");
  p.className = "dlg__fine";
  p.textContent = "Swap two special gems together for a giant combo. Finish with moves to spare and Pebble's Dragon Fever turns them into bonus points. Keyboard: arrows to move, Enter to pick, arrow to swap.";
  list.append(p);
}

// ---------- wiring
$("playBtn").addEventListener("click", () => {
  sound.unlock();
  sound.click();
  if (data.settings.music) sound.startMusic();
  show("map");
  if (data.stats.played === 0) setTimeout(() => openStart(1), 400);
});
$("mapHome").addEventListener("click", () => show("title"));
$("startGo").addEventListener("click", () => startLevel(current));
// On CrazyGames, a break ad may play between levels (the platform decides how often).
async function afterBreak(fn) {
  if (adBusy) return;
  adBusy = true;
  if (!rewardUsed) await crazyBreakAd();
  adBusy = false;
  fn();
}
$("winNext").addEventListener("click", () =>
  afterBreak(() => {
    closeAll();
    mapDirty = true;
    if (current < LEVELS) openStartAfterMap(current + 1);
  }),
);
function openStartAfterMap(n) {
  show("map");
  setTimeout(() => openStart(n), 250);
}
$("winAgain").addEventListener("click", () => afterBreak(() => startLevel(current)));
$("winMap").addEventListener("click", () => {
  closeAll();
  mapDirty = true;
  show("map");
});
$("loseMore").addEventListener("click", () => {
  if (!vip()) {
    if (data.coins < MORE_MOVES) return;
    data.coins -= MORE_MOVES;
    persist();
  }
  sound.coin();
  closeAll();
  play.addMoves(5);
  crazyPlaying(true);
});
$("loseAd").addEventListener("click", async () => {
  if (adBusy) return;
  adBusy = true;
  const btn = $("loseAd");
  btn.disabled = true;
  const ok = await crazyRewardAd();
  adBusy = false;
  btn.disabled = false;
  if (!ok) {
    btn.hidden = true;
    return toast("No ad is available right now.");
  }
  rewardUsed = true;
  sound.coin();
  closeAll();
  play.addMoves(5);
  crazyPlaying(true);
});
$("loseAgain").addEventListener("click", () => afterBreak(() => startLevel(current)));
$("loseMap").addEventListener("click", () => {
  closeAll();
  mapDirty = true;
  show("map");
});
$("pauseBtn").addEventListener("click", () => {
  sound.click();
  paused = true;
  crazyPlaying(false);
  openDialog($("pauseDialog"));
});
$("pauseRestart").addEventListener("click", () => startLevel(current));
$("pauseMap").addEventListener("click", () => {
  closeAll();
  mapDirty = true;
  show("map");
});
document.querySelectorAll("[data-boost]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const kind = btn.dataset.boost;
    sound.unlock();
    if (!vip() && (data.boosters[kind] || 0) <= 0) return buyBooster(kind);
    if (!play.booster(kind)) toast("Wait for the gems to settle");
    else sound.click();
  }),
);
$("resetBtn").addEventListener("click", () =>
  confirmAsk("Reset all progress?", "Stars, coins, boosters and looks on this device will be deleted. This cannot be undone.", () => {
    data = reset();
    persist();
    mapDirty = true;
    renderCodeBtn();
    renderBoosters();
    closeAll();
    toast("Progress reset");
    show("map");
  }),
);
// ---------- creator code
let codeFails = 0;
let codeWaitUntil = 0;
function shake(el) {
  anim(el, [{ transform: "none" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "none" }], { duration: 260, easing: EASE.out });
}
function renderCodeBtn() {
  $("codeBtnText").textContent = vip() ? "Creator mode is on: turn off" : "Creator code";
  $("coinChip").classList.toggle("chip--vip", vip());
}
function refreshAfterCreator() {
  persist();
  mapDirty = true;
  renderCodeBtn();
  renderBoosters();
  if (screen === "map") openMap();
}
$("codeBtn").addEventListener("click", () => {
  sound.click();
  if (vip()) {
    return confirmAsk("Turn off creator mode?", "Levels, boosters, coins and looks go back to what you earned yourself. The code turns it on again any time.", () => {
      data.creator = false;
      refreshAfterCreator();
      closeAll();
      toast("Creator mode is off");
    });
  }
  $("codeInput").value = "";
  $("codeInput").type = "password";
  $("codeShow").checked = false;
  $("codeMsg").textContent = "";
  $("codeMsg").classList.remove("bad");
  openDialog($("codeDialog"));
  $("codeInput").focus();
});
$("codeShow").addEventListener("change", (e) => {
  $("codeInput").type = e.target.checked ? "text" : "password";
});
$("codeForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("codeMsg"), input = $("codeInput"), go = $("codeGo");
  const fail = (text) => {
    msg.textContent = text;
    msg.classList.add("bad");
    sound.deny();
    shake(input);
    input.focus();
  };
  const wait = Math.ceil((codeWaitUntil - Date.now()) / 1000);
  if (wait > 0) return fail(`Too many tries. Wait ${wait} seconds.`);
  if (!input.value.trim()) return fail("Type the code first.");
  msg.classList.remove("bad");
  msg.textContent = "Checking…";
  go.disabled = true;
  let ok = false;
  try {
    ok = await checkCreatorCode(input.value);
  } catch {
    go.disabled = false;
    return fail("This browser cannot check codes here. Open the game at pebble-pop.vercel.app.");
  }
  go.disabled = false;
  if (!ok) {
    codeFails++;
    if (codeFails >= 5) {
      codeFails = 0;
      codeWaitUntil = Date.now() + 30000;
    }
    input.select();
    return fail("That code is not right.");
  }
  codeFails = 0;
  data.creator = true;
  refreshAfterCreator();
  closeAll();
  sound.win();
  buzz(30);
  toast("Creator mode on. All unlocked!");
});
renderCodeBtn();

// ---------- sharing and the developer card
async function shareText(text) {
  try {
    if (navigator.share) {
      await navigator.share({ title: "Pebble Pop", text, url: GAME_URL });
      return;
    }
  } catch (err) {
    if (err?.name === "AbortError") return;
  }
  try {
    await navigator.clipboard.writeText(`${text} ${GAME_URL}`);
    toast("Link copied. Paste it anywhere to share");
  } catch {
    toast(`Share this link: ${GAME_URL}`);
  }
}
$("shareGame").addEventListener("click", () => shareText("Swap shining gems with Pebble the dragon. Free, no ads, and it plays offline."));
$("winShare").addEventListener("click", () => shareText(`I just cleared level ${lastWin.level} of Pebble Pop with ${lastWin.stars} ${lastWin.stars === 1 ? "star" : "stars"}!`));
let aboutRaf = 0;
function aboutPebble() {
  const c = $("aboutPebble"), x = c.getContext("2d");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  c.width = 200 * dpr;
  c.height = 130 * dpr;
  cancelAnimationFrame(aboutRaf);
  const t0 = performance.now();
  const step = (now) => {
    const t = (now - t0) / 1000;
    const j = isReduced() ? 0 : Math.abs(Math.sin(t * 2.2)) * 0.6;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, 200, 130);
    x.save();
    x.translate(92, 122 - j * 10);
    x.scale(2.1, 2.1);
    drawPebble(x, skinById(data.skin), { air: j, wings: j > 0.1 ? 1 : 0, blink: t % 3.2 < 0.12 ? 1 : 0 }, t);
    x.restore();
    if ($("aboutDialog").open && !isReduced()) aboutRaf = requestAnimationFrame(step);
  };
  aboutRaf = requestAnimationFrame(step);
}

document.querySelectorAll("[data-squash]").forEach(squash);

addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]")) return;
  if (screen === "game") {
    if (play.key(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === "Escape" || e.key === "p" || e.key === "P") {
      // without this, the same Esc press would close the pause card it just opened
      e.preventDefault();
      $("pauseBtn").click();
    }
  }
});
addEventListener("resize", () => {
  if (screen === "game" && play.board) play.resize();
  if (screen === "title") startTitle();
  if (screen === "map" && Math.abs(mapBuilt - innerWidth) > 40) buildMap();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    sound.suspend();
    if (screen === "game" && play.state === "play" && !document.querySelector("dialog[open]")) {
      paused = true;
      openDialog($("pauseDialog"));
    }
  } else sound.resume();
});

// install as an app
let installEvt = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvt = e;
  $("installBtn").hidden = false;
});
$("installBtn").addEventListener("click", async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice;
  installEvt = null;
  $("installBtn").hidden = true;
});
if ("serviceWorker" in navigator && import.meta.env.MODE === "production") {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

// ---------- main loop
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const t = now / 1000;
  if (screen === "title") drawTitle(t, dt);
  else if (screen === "map") drawMapPebble(t);
  else if (screen === "game" && !paused) play.frame(dt);
  requestAnimationFrame(loop);
}
crazyStripWeb();
const crazyStart = crazyInit((on) => sound.setHush(on));
document.fonts.load('700 40px "Fredoka"').finally(() => {
  show("title");
  requestAnimationFrame(loop);
  crazyStart.then(crazyLoaded);
});
if (import.meta.env.DEV) window.__pp = { play, get data() { return data; }, startLevel, openStart, show };
