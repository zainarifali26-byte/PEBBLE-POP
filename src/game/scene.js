// Painted backdrops for the five lands (same hand-made look as Pebble Run): sky, sun or moon,
// layered hills and a few land-specific details. Painted once per size, then reused every frame.
import { CHAPTERS } from "./levels.js";
import { TAU, mulberry32, mixHex, hexA } from "./util.js";

function ridge(x, w, h, base, amp, seed, jag, color, fill2) {
  const rng = mulberry32(seed);
  const pts = [];
  const steps = 18;
  let phase = rng() * 10;
  for (let k = 0; k <= steps; k++) {
    const px = (k / steps) * w;
    phase += 0.6 + rng() * 0.6;
    const n = jag ? (k % 2 ? -0.35 : 0.55) * amp * (0.6 + rng() * 0.6) : Math.sin(phase) * amp * 0.6 + Math.sin(phase * 0.37) * amp * 0.4;
    pts.push([px, base - Math.abs(n) - amp * 0.2]);
  }
  x.beginPath();
  x.moveTo(0, h);
  x.lineTo(pts[0][0], pts[0][1]);
  for (let k = 1; k < pts.length; k++) {
    if (jag) x.lineTo(pts[k][0], pts[k][1]);
    else {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
      x.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
    }
  }
  x.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  x.lineTo(w, h);
  x.closePath();
  const g = x.createLinearGradient(0, base - amp, 0, h);
  g.addColorStop(0, color);
  g.addColorStop(1, fill2 || mixHex(color, "#000000", 0.25));
  x.fillStyle = g;
  x.fill();
  return pts;
}

/** Paints land `ch` into a new canvas of w x h device pixels. */
export function paintScene(ch, w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  const L = CHAPTERS[ch];
  const rng = mulberry32(ch * 101 + 7);
  const night = ch === 4;
  const sky = x.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, L.sky[0]);
  sky.addColorStop(0.55, L.sky[1]);
  sky.addColorStop(1, L.sky[2]);
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h);
  const u = Math.min(w, h);
  // sun or moon
  const sx = w * 0.78, sy = h * 0.16;
  const glow = x.createRadialGradient(sx, sy, 0, sx, sy, u * 0.45);
  glow.addColorStop(0, night ? "rgba(200,210,255,0.45)" : "rgba(255,246,210,0.85)");
  glow.addColorStop(1, "rgba(255,240,200,0)");
  x.fillStyle = glow;
  x.fillRect(0, 0, w, h);
  x.fillStyle = night ? "#eef0ff" : "#fff8dc";
  x.beginPath();
  x.arc(sx, sy, u * (night ? 0.06 : 0.075), 0, TAU);
  x.fill();
  if (night) {
    x.fillStyle = "#262a6e";
    x.beginPath();
    x.arc(sx + u * 0.025, sy - u * 0.015, u * 0.055, 0, TAU);
    x.fill();
    for (let k = 0; k < 140; k++) {
      x.globalAlpha = 0.3 + rng() * 0.7;
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.arc(rng() * w, rng() * h * 0.6, rng() * 1.6 * (u / 600) + 0.4, 0, TAU);
      x.fill();
    }
    x.globalAlpha = 1;
  }
  const jag = ch === 1 || ch === 2;
  const far = mixHex(L.hill[2], L.sky[1], 0.55);
  const farPts = ridge(x, w, h, h * 0.58, h * 0.16, ch * 3 + 1, jag, far);
  if (ch === 2) {
    // snow caps on the far peaks
    x.fillStyle = "rgba(255,255,255,0.85)";
    for (let k = 1; k < farPts.length; k += 2) {
      const [px, py] = farPts[k];
      if (py < h * 0.5) {
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px - w * 0.025, py + h * 0.04);
        x.lineTo(px + w * 0.025, py + h * 0.04);
        x.fill();
      }
    }
  }
  ridge(x, w, h, h * 0.7, h * 0.1, ch * 3 + 2, false, mixHex(L.hill[1], L.sky[2], 0.3));
  const near = ridge(x, w, h, h * 0.84, h * 0.07, ch * 3 + 3, false, L.hill[0], L.hill[2]);
  // land details along the near hills
  for (let k = 0; k < 14; k++) {
    const px = rng() * w;
    const idx = Math.min(near.length - 1, Math.round((px / w) * (near.length - 1)));
    const py = near[idx][1] + h * 0.03 + rng() * h * 0.08;
    const s = u * (0.025 + rng() * 0.03);
    x.save();
    x.translate(px, py);
    if (ch === 0) {
      x.fillStyle = "#6b4a2a";
      x.fillRect(-s * 0.12, -s * 0.9, s * 0.24, s * 0.9);
      x.fillStyle = mixHex("#3f8a4c", "#8fcf72", rng());
      x.beginPath();
      x.arc(0, -s * 1.2, s * 0.7, 0, TAU);
      x.fill();
      x.fillStyle = "rgba(255,255,255,0.18)";
      x.beginPath();
      x.arc(-s * 0.2, -s * 1.4, s * 0.3, 0, TAU);
      x.fill();
    } else if (ch === 1) {
      x.fillStyle = mixHex("#7d3424", "#b65a37", rng());
      x.beginPath();
      x.moveTo(-s * 0.5, 0);
      x.lineTo(-s * 0.3, -s * 1.6);
      x.lineTo(s * 0.35, -s * 1.7);
      x.lineTo(s * 0.5, 0);
      x.fill();
      x.fillStyle = "rgba(255,170,90,0.35)";
      x.fillRect(-s * 0.3, -s * 1.6, s * 0.65, s * 0.15);
    } else if (ch === 2) {
      x.fillStyle = "#2f5a6e";
      for (let t = 0; t < 3; t++) {
        x.beginPath();
        x.moveTo(0, -s * (1.9 - t * 0.5));
        x.lineTo(-s * (0.4 + t * 0.15), -s * (1.0 - t * 0.45));
        x.lineTo(s * (0.4 + t * 0.15), -s * (1.0 - t * 0.45));
        x.fill();
      }
      x.fillStyle = "rgba(255,255,255,0.9)";
      x.beginPath();
      x.moveTo(0, -s * 1.9);
      x.lineTo(-s * 0.18, -s * 1.5);
      x.lineTo(s * 0.18, -s * 1.5);
      x.fill();
    } else if (ch === 3) {
      x.fillStyle = "#e8d8f0";
      x.fillRect(-s * 0.1, -s * 0.7, s * 0.2, s * 0.7);
      x.fillStyle = mixHex("#b6ff3c", "#6b3fb5", rng() * 0.6);
      x.beginPath();
      x.ellipse(0, -s * 0.75, s * 0.5, s * 0.3, 0, Math.PI, TAU);
      x.fill();
      x.fillStyle = "rgba(255,255,255,0.7)";
      x.beginPath();
      x.arc(-s * 0.18, -s * 0.85, s * 0.07, 0, TAU);
      x.arc(s * 0.15, -s * 0.9, s * 0.05, 0, TAU);
      x.fill();
    } else {
      const g = x.createLinearGradient(0, -s * 1.5, 0, 0);
      g.addColorStop(0, "#ffe9a8");
      g.addColorStop(1, "#ffb21f");
      x.shadowColor = "#ffb21f";
      x.shadowBlur = s;
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(0, -s * 1.5);
      x.lineTo(s * 0.3, -s * 0.4);
      x.lineTo(0, 0);
      x.lineTo(-s * 0.3, -s * 0.4);
      x.fill();
    }
    x.restore();
  }
  // gentle vignette so the board stands out
  const v = x.createRadialGradient(w / 2, h / 2, u * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, hexA(night ? "#05061a" : "#1e1838", 0.35));
  x.fillStyle = v;
  x.fillRect(0, 0, w, h);
  return c;
}

/** A soft cloud sprite. */
export function cloudSprite(w, tint = "#ffffff") {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = w * 0.5;
  const x = c.getContext("2d");
  const h = w * 0.5;
  // puffy lobes over a flat base, lit from above, with a soft edge
  const lobes = [[0.24, 0.66, 0.15], [0.4, 0.5, 0.21], [0.6, 0.42, 0.25], [0.78, 0.62, 0.16]];
  const shape = () => {
    x.beginPath();
    for (const [cx, cy, r] of lobes) {
      x.moveTo(cx * w + r * w, cy * h);
      x.arc(cx * w, cy * h, r * w, 0, TAU);
    }
    x.roundRect(w * 0.12, h * 0.58, w * 0.76, h * 0.26, h * 0.13);
  };
  const g = x.createLinearGradient(0, h * 0.1, 0, h * 0.86);
  g.addColorStop(0, tint);
  g.addColorStop(0.6, tint);
  g.addColorStop(1, "rgba(206,214,238,0.9)");
  x.shadowColor = "rgba(255,255,255,0.6)";
  x.shadowBlur = w * 0.03;
  x.fillStyle = g;
  shape();
  x.fill();
  x.shadowBlur = 0;
  // soft underside shade
  x.save();
  shape();
  x.clip();
  const s = x.createLinearGradient(0, h * 0.62, 0, h * 0.86);
  s.addColorStop(0, "rgba(120,130,180,0)");
  s.addColorStop(1, "rgba(120,130,180,0.22)");
  x.fillStyle = s;
  x.fillRect(0, 0, w, h);
  x.restore();
  return c;
}

/** A tall strip of land `ch` for the world map: the land's sky with rolling hill bands all the way down. */
export function paintLand(ch, w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  const L = CHAPTERS[ch];
  const rng = mulberry32(ch * 31 + 5);
  const sky = x.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, L.sky[0]);
  sky.addColorStop(0.5, L.sky[1]);
  sky.addColorStop(1, L.sky[2]);
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h);
  if (ch === 4) {
    for (let k = 0; k < h / 6; k++) {
      x.globalAlpha = 0.3 + rng() * 0.7;
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.arc(rng() * w, rng() * h, rng() * 1.5 + 0.4, 0, TAU);
      x.fill();
    }
    x.globalAlpha = 1;
  }
  const band = 420;
  for (let y = band * 0.7, k = 0; y < h + band; y += band, k++) {
    const jag = (ch === 1 || ch === 2) && k % 2 === 0;
    ridge(x, w, Math.min(h, y + band), y, band * 0.22, ch * 50 + k, jag, mixHex(L.hill[k % 2 ? 0 : 1], L.sky[1], 0.25), mixHex(L.hill[2], "#000000", 0.1));
    for (let d = 0; d < 4; d++) {
      const px = rng() * w, py = y + band * (0.15 + rng() * 0.6);
      x.fillStyle = hexA(L.hill[2], 0.35);
      x.beginPath();
      x.ellipse(px, py, 18 + rng() * 26, 6 + rng() * 6, 0, 0, TAU);
      x.fill();
    }
  }
  return c;
}
