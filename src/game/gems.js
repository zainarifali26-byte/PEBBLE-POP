// Every gem, special and obstacle is painted in code as a faceted, glossy sprite, cached per size.
// Each colour also has its own shape (drop, leaf, emerald, star, diamond, heart), so the game is
// playable without telling colours apart.
import { TAU, mixHex, hexA } from "./util.js";

export const GEMS = [
  { name: "Ember", base: "#ff4b3e", light: "#ffc2a6", dark: "#9c1220", glow: "#ff7a4d" },
  { name: "Leaf", base: "#35c96a", light: "#c4f7a9", dark: "#0f6d3b", glow: "#6ef08f" },
  { name: "Lagoon", base: "#2f9bff", light: "#c3e8ff", dark: "#0f3f9e", glow: "#5cc0ff" },
  { name: "Sun", base: "#ffc21f", light: "#fff4b5", dark: "#b06a00", glow: "#ffd95a" },
  { name: "Plum", base: "#a457ff", light: "#e6cbff", dark: "#4c1797", glow: "#c38bff" },
  { name: "Blossom", base: "#ff5fae", light: "#ffd3ea", dark: "#a3135f", glow: "#ff8cc6" },
];

// ---------- shapes, as polygons in a unit box (-1..1, y down)
function sample(fn, count) {
  const pts = [];
  for (let k = 0; k < count; k++) pts.push(fn((k / count) * TAU));
  return pts;
}
function normalise(pts, sx = 0.9, sy = 0.9) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = 2 / Math.max(x1 - x0, y1 - y0);
  return pts.map(([x, y]) => [(x - cx) * k * sx, (y - cy) * k * sy]);
}
const SHAPES = [
  // drop (pointed top)
  normalise(sample((t) => [0.92 * Math.sin(t) * Math.sin(t / 2), -Math.cos(t)], 22), 0.86, 0.92),
  // leaf (a tilted almond)
  normalise(
    (() => {
      const pts = [];
      const d = 0.62, R = Math.hypot(d, 1), a0 = Math.atan2(1, -d), a1 = Math.atan2(1, d);
      for (let k = 0; k <= 10; k++) {
        const a = a0 + (k / 10) * (TAU - 2 * a0);
        pts.push([d + R * Math.cos(a), R * Math.sin(a)]);
      }
      for (let k = 1; k < 10; k++) {
        const a = -a1 + (k / 10) * 2 * a1;
        pts.push([-d + R * Math.cos(a), R * Math.sin(a)]);
      }
      const rot = 0.62;
      return pts.map(([x, y]) => [x * Math.cos(rot) - y * Math.sin(rot), x * Math.sin(rot) + y * Math.cos(rot)]);
    })(),
    0.94,
    0.94,
  ),
  // emerald cut
  normalise([[-0.55, -0.85], [0.55, -0.85], [0.85, -0.55], [0.85, 0.55], [0.55, 0.85], [-0.55, 0.85], [-0.85, 0.55], [-0.85, -0.55]], 0.84, 0.84),
  // star
  normalise(sample((t) => { const k = Math.round((t / TAU) * 10); const r = k % 2 ? 0.52 : 1; const a = (k / 10) * TAU - Math.PI / 2; return [r * Math.cos(a), r * Math.sin(a)]; }, 10), 0.98, 0.98),
  // diamond
  normalise([[-0.98, -0.32], [-0.52, -0.86], [0.52, -0.86], [0.98, -0.32], [0, 0.98]], 0.92, 0.9),
  // heart
  normalise(sample((t) => [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))], 28), 0.9, 0.86),
];
export function gemPath(color, r) {
  const p = new Path2D();
  SHAPES[color].forEach(([x, y], k) => (k ? p.lineTo(x * r, y * r) : p.moveTo(x * r, y * r)));
  p.closePath();
  return p;
}

function canvas(w, h = w) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return [c, c.getContext("2d")];
}
const LIGHT = [-0.55, -0.83];

// A faceted body: bevel facets shaded by their angle to the light, then a bright table and a gloss.
function facetBody(x, pts, r, pal, inner = 0.56) {
  const cx = 0, cy = -0.06 * r;
  const outer = pts.map(([px, py]) => [px * r, py * r]);
  const inn = outer.map(([px, py]) => [cx + (px - cx) * inner, cy + (py - cy) * inner]);
  // soft drop shadow
  x.save();
  x.shadowColor = "rgba(20,10,40,0.45)";
  x.shadowBlur = r * 0.22;
  x.shadowOffsetY = r * 0.12;
  x.beginPath();
  outer.forEach(([px, py], k) => (k ? x.lineTo(px, py) : x.moveTo(px, py)));
  x.closePath();
  x.fillStyle = pal.dark;
  x.fill();
  x.restore();
  for (let k = 0; k < outer.length; k++) {
    const a = outer[k], b = outer[(k + 1) % outer.length], c = inn[(k + 1) % inn.length], d = inn[k];
    let nx = b[1] - a[1], ny = -(b[0] - a[0]);
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (nx * mx + ny * my < 0) (nx = -nx), (ny = -ny);
    const lit = nx * LIGHT[0] + ny * LIGHT[1];
    x.beginPath();
    x.moveTo(a[0], a[1]);
    x.lineTo(b[0], b[1]);
    x.lineTo(c[0], c[1]);
    x.lineTo(d[0], d[1]);
    x.closePath();
    x.fillStyle = lit > 0 ? mixHex(pal.base, pal.light, lit * 0.78) : mixHex(pal.base, pal.dark, -lit * 0.72);
    x.fill();
    x.strokeStyle = x.fillStyle;
    x.lineWidth = 0.6;
    x.stroke();
  }
  // table
  x.beginPath();
  inn.forEach(([px, py], k) => (k ? x.lineTo(px, py) : x.moveTo(px, py)));
  x.closePath();
  const tg = x.createLinearGradient(-r * 0.5, -r * 0.6, r * 0.45, r * 0.55);
  tg.addColorStop(0, mixHex(pal.base, pal.light, 0.55));
  tg.addColorStop(0.55, pal.base);
  tg.addColorStop(1, mixHex(pal.base, pal.dark, 0.25));
  x.fillStyle = tg;
  x.fill();
  // inner glow from below (light passing through)
  x.save();
  x.clip();
  const ig = x.createRadialGradient(r * 0.1, r * 0.55, 0, r * 0.1, r * 0.55, r * 0.7);
  ig.addColorStop(0, hexA(pal.light, 0.5));
  ig.addColorStop(1, hexA(pal.light, 0));
  x.fillStyle = ig;
  x.fillRect(-r, -r, r * 2, r * 2);
  x.restore();
  // rim
  x.beginPath();
  outer.forEach(([px, py], k) => (k ? x.lineTo(px, py) : x.moveTo(px, py)));
  x.closePath();
  x.strokeStyle = hexA(mixHex(pal.dark, "#000000", 0.35), 0.7);
  x.lineWidth = Math.max(1, r * 0.045);
  x.lineJoin = "round";
  x.stroke();
  // gloss
  x.save();
  x.globalCompositeOperation = "screen";
  const gl = x.createRadialGradient(-r * 0.32, -r * 0.42, 0, -r * 0.32, -r * 0.42, r * 0.42);
  gl.addColorStop(0, "rgba(255,255,255,0.95)");
  gl.addColorStop(0.35, "rgba(255,255,255,0.35)");
  gl.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = gl;
  x.beginPath();
  x.ellipse(-r * 0.3, -r * 0.4, r * 0.36, r * 0.2, -0.6, 0, TAU);
  x.fill();
  x.restore();
  x.fillStyle = "rgba(255,255,255,0.9)";
  x.beginPath();
  x.arc(r * 0.3, r * 0.32, r * 0.055, 0, TAU);
  x.fill();
}

const cache = new Map();
/** Sprite for one gem (colour 0-5, kind n/h/v/bomb) at pixel size s (the cell size in device pixels). */
export function gemSprite(color, kind, s) {
  const key = `${color}|${kind}|${s | 0}`;
  let c = cache.get(key);
  if (c) return c;
  const pad = s * 0.25;
  const [cv, x] = canvas(s + pad * 2);
  x.translate(cv.width / 2, cv.height / 2);
  const pal = GEMS[color];
  const r = s * 0.43;
  if (kind === "bomb") {
    // blaze gem: a flame ring with the gem inside
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      x.save();
      x.rotate(a);
      const fg = x.createLinearGradient(0, -r * 1.12, 0, -r * 0.6);
      fg.addColorStop(0, "rgba(255,240,150,0)");
      fg.addColorStop(0.35, "#ffd34d");
      fg.addColorStop(1, "#ff5a1f");
      x.fillStyle = fg;
      x.beginPath();
      x.moveTo(-r * 0.2, -r * 0.62);
      x.quadraticCurveTo(-r * 0.12, -r * 0.95, 0, -r * 1.15);
      x.quadraticCurveTo(r * 0.12, -r * 0.95, r * 0.2, -r * 0.62);
      x.closePath();
      x.fill();
      x.restore();
    }
    x.fillStyle = "#3a1208";
    x.beginPath();
    x.arc(0, 0, r * 0.8, 0, TAU);
    x.fill();
    x.strokeStyle = "#ffb02e";
    x.lineWidth = r * 0.09;
    x.stroke();
    facetBody(x, SHAPES[color], r * 0.66, pal);
  } else {
    facetBody(x, SHAPES[color], r, pal);
    if (kind === "h" || kind === "v") {
      x.save();
      if (kind === "v") x.rotate(Math.PI / 2);
      x.clip(gemPath(color, r));
      for (const y of [-0.2, 0.2]) {
        const bg = x.createLinearGradient(0, (y - 0.09) * r, 0, (y + 0.09) * r);
        bg.addColorStop(0, "rgba(255,255,255,0)");
        bg.addColorStop(0.5, "rgba(255,255,255,0.95)");
        bg.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = bg;
        x.fillRect(-r * 1.2, (y - 0.12) * r, r * 2.4, r * 0.24);
      }
      x.restore();
      x.save();
      if (kind === "v") x.rotate(Math.PI / 2);
      x.fillStyle = "#fff6d6";
      x.strokeStyle = hexA(pal.dark, 0.9);
      x.lineWidth = r * 0.05;
      for (const side of [-1, 1]) {
        x.beginPath();
        x.moveTo(side * r * 1.12, 0);
        x.lineTo(side * r * 0.86, -r * 0.2);
        x.lineTo(side * r * 0.86, r * 0.2);
        x.closePath();
        x.fill();
        x.stroke();
      }
      x.restore();
    }
  }
  cache.set(key, cv);
  return cv;
}

/** Dragon egg sprite (speckled, glossy). */
export function eggSprite(s) {
  const key = `egg|${s | 0}`;
  let c = cache.get(key);
  if (c) return c;
  const pad = s * 0.25;
  const [cv, x] = canvas(s + pad * 2);
  x.translate(cv.width / 2, cv.height / 2);
  const r = s * 0.42;
  const egg = new Path2D();
  egg.ellipse(0, r * 0.08, r * 0.74, r * 0.92, 0, 0, TAU);
  x.save();
  x.shadowColor = "rgba(20,10,40,0.45)";
  x.shadowBlur = r * 0.25;
  x.shadowOffsetY = r * 0.12;
  x.fillStyle = "#e9d5a8";
  x.fill(egg);
  x.restore();
  const g = x.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, r * 0.1, r * 1.05);
  g.addColorStop(0, "#fffbee");
  g.addColorStop(0.55, "#f2dfae");
  g.addColorStop(1, "#b98d4c");
  x.fillStyle = g;
  x.fill(egg);
  x.save();
  x.clip(egg);
  const spots = [[-0.3, -0.2, 0.16], [0.25, -0.45, 0.11], [0.32, 0.12, 0.17], [-0.18, 0.42, 0.13], [0.05, 0.7, 0.1], [-0.5, 0.2, 0.09], [0.0, -0.05, 0.08]];
  for (const [sx, sy, sr] of spots) {
    const sg = x.createRadialGradient(sx * r, sy * r, 0, sx * r, sy * r, sr * r);
    sg.addColorStop(0, "#2f9a6c");
    sg.addColorStop(1, "#1f6b52");
    x.fillStyle = sg;
    x.beginPath();
    x.ellipse(sx * r, sy * r, sr * r, sr * r * 0.85, sx, 0, TAU);
    x.fill();
  }
  x.restore();
  x.strokeStyle = "rgba(110,72,30,0.55)";
  x.lineWidth = r * 0.05;
  x.stroke(egg);
  x.fillStyle = "rgba(255,255,255,0.85)";
  x.beginPath();
  x.ellipse(-r * 0.3, -r * 0.42, r * 0.16, r * 0.26, -0.5, 0, TAU);
  x.fill();
  cache.set(key, cv);
  return cv;
}

/** Ice layer on a tile (1 = thin, 2 = thick). */
export function iceSprite(level, s) {
  const key = `ice|${level}|${s | 0}`;
  let c = cache.get(key);
  if (c) return c;
  const [cv, x] = canvas(s);
  const m = s * 0.04, w = s - m * 2, rr = s * 0.16;
  const g = x.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, level > 1 ? "rgba(235,250,255,0.92)" : "rgba(220,245,255,0.62)");
  g.addColorStop(1, level > 1 ? "rgba(140,200,240,0.88)" : "rgba(150,210,245,0.5)");
  x.fillStyle = g;
  x.beginPath();
  x.roundRect(m, m, w, w, rr);
  x.fill();
  x.strokeStyle = "rgba(255,255,255,0.9)";
  x.lineWidth = s * 0.035;
  x.stroke();
  x.strokeStyle = level > 1 ? "rgba(90,150,210,0.7)" : "rgba(255,255,255,0.75)";
  x.lineWidth = s * 0.02;
  const cracks = level > 1 ? [[0.2, 0.25, 0.45, 0.5, 0.35, 0.8], [0.6, 0.15, 0.55, 0.45, 0.85, 0.6], [0.45, 0.5, 0.7, 0.85]] : [[0.18, 0.3, 0.38, 0.45, 0.3, 0.7], [0.65, 0.2, 0.8, 0.42]];
  for (const cr of cracks) {
    x.beginPath();
    for (let k = 0; k < cr.length; k += 2) (k ? x.lineTo : x.moveTo).call(x, cr[k] * s, cr[k + 1] * s);
    x.stroke();
  }
  x.fillStyle = "rgba(255,255,255,0.7)";
  x.beginPath();
  x.ellipse(s * 0.28, s * 0.2, s * 0.14, s * 0.05, -0.5, 0, TAU);
  x.fill();
  cache.set(key, cv);
  return cv;
}

/** Lava rock (hp 1-3: more glowing cracks as it weakens). */
export function rockSprite(hp, s) {
  const key = `rock|${hp}|${s | 0}`;
  let c = cache.get(key);
  if (c) return c;
  const [cv, x] = canvas(s);
  x.translate(s / 2, s / 2);
  const r = s * 0.46;
  const pts = [[-0.9, -0.5], [-0.55, -0.92], [0.2, -0.95], [0.85, -0.62], [0.95, 0.1], [0.75, 0.82], [0.0, 0.95], [-0.7, 0.85], [-0.98, 0.25]];
  const p = new Path2D();
  pts.forEach(([px, py], k) => (k ? p.lineTo(px * r, py * r) : p.moveTo(px * r, py * r)));
  p.closePath();
  x.save();
  x.shadowColor = "rgba(0,0,0,0.5)";
  x.shadowBlur = r * 0.25;
  x.shadowOffsetY = r * 0.1;
  const g = x.createLinearGradient(-r, -r, r, r);
  const tone = ["#6a5058", "#4f3a44", "#3a2a33"][hp - 1] || "#4f3a44";
  g.addColorStop(0, mixHex(tone, "#ffffff", 0.25));
  g.addColorStop(1, mixHex(tone, "#000000", 0.45));
  x.fillStyle = g;
  x.fill(p);
  x.restore();
  // facets
  x.save();
  x.clip(p);
  x.fillStyle = "rgba(255,255,255,0.08)";
  x.beginPath();
  x.moveTo(-r, -r);
  x.lineTo(r * 0.3, -r);
  x.lineTo(-r * 0.2, r * 0.1);
  x.lineTo(-r, r * 0.2);
  x.fill();
  x.fillStyle = "rgba(0,0,0,0.18)";
  x.beginPath();
  x.moveTo(r, 0);
  x.lineTo(r, r);
  x.lineTo(-r * 0.1, r);
  x.closePath();
  x.fill();
  // glowing cracks
  const cracks = [
    [[-0.5, -0.6], [-0.15, -0.15], [0.35, -0.3], [0.6, 0.15]],
    [[-0.15, -0.15], [-0.3, 0.45], [0.1, 0.7]],
    [[0.35, -0.3], [0.6, -0.65]],
    [[-0.3, 0.45], [-0.7, 0.5]],
    [[0.6, 0.15], [0.35, 0.6]],
  ].slice(0, 6 - hp * 1.5);
  x.lineCap = "round";
  x.lineJoin = "round";
  for (const [w, col] of [[0.16, "rgba(255,120,30,0.35)"], [0.07, "#ff8a2a"], [0.03, "#ffe08a"]]) {
    x.strokeStyle = col;
    x.lineWidth = r * w;
    for (const cr of cracks) {
      x.beginPath();
      cr.forEach(([px, py], k) => (k ? x.lineTo(px * r, py * r) : x.moveTo(px * r, py * r)));
      x.stroke();
    }
  }
  x.restore();
  x.strokeStyle = "rgba(20,10,20,0.6)";
  x.lineWidth = r * 0.05;
  x.stroke(p);
  cache.set(key, cv);
  return cv;
}

/** Vines wrapped round a gem. */
export function vineSprite(s) {
  const key = `vine|${s | 0}`;
  let c = cache.get(key);
  if (c) return c;
  const [cv, x] = canvas(s);
  x.lineCap = "round";
  const strand = (a, b, cpa, cpb) => {
    for (const [w, col] of [[0.11, "#1f5a2c"], [0.07, "#3f9a45"], [0.025, "#9be07a"]]) {
      x.strokeStyle = col;
      x.lineWidth = s * w;
      x.beginPath();
      x.moveTo(a[0] * s, a[1] * s);
      x.bezierCurveTo(cpa[0] * s, cpa[1] * s, cpb[0] * s, cpb[1] * s, b[0] * s, b[1] * s);
      x.stroke();
    }
  };
  strand([0.05, 0.2], [0.95, 0.8], [0.4, 0.05], [0.6, 0.95]);
  strand([0.05, 0.82], [0.95, 0.18], [0.35, 0.95], [0.65, 0.05]);
  const leaf = (lx, ly, a) => {
    x.save();
    x.translate(lx * s, ly * s);
    x.rotate(a);
    x.fillStyle = "#4fb84f";
    x.beginPath();
    x.ellipse(0, -s * 0.06, s * 0.05, s * 0.09, 0, 0, TAU);
    x.fill();
    x.strokeStyle = "#1f5a2c";
    x.lineWidth = s * 0.012;
    x.stroke();
    x.restore();
  };
  leaf(0.22, 0.2, -0.8);
  leaf(0.8, 0.78, 2.3);
  leaf(0.78, 0.25, 0.8);
  leaf(0.24, 0.8, -2.2);
  cache.set(key, cv);
  return cv;
}

export function clearSpriteCache() {
  cache.clear();
}
