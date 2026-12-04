// Particles and screen effects: gem shards, sparkles, shock rings, streak beams, fire, lightning,
// floating score numbers and gems that fly in an arc to their goal.
import { TAU, rand } from "./util.js";

// With reduced motion these moving particles are skipped; beams, bolts and numbers just fade.
const MOVING = new Set(["shard", "spark", "ember", "ring"]);

export class FX {
  constructor() {
    this.list = [];
    this.shake = 0;
    this.flash = 0;
    this.calm = false;
  }
  clear() {
    this.list.length = 0;
    this.shake = 0;
    this.flash = 0;
  }
  add(p) {
    if (this.calm && MOVING.has(p.t)) return p;
    if (this.list.length < 900) this.list.push(p);
    return p;
  }
  shards(x, y, color, s, n = 9) {
    for (let k = 0; k < n; k++) {
      const a = rand(0, TAU), v = rand(2.5, 7) * s;
      this.add({ t: "shard", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3 * s, r: rand(0.07, 0.14) * s, rot: rand(0, TAU), vr: rand(-12, 12), color, life: rand(0.45, 0.75), age: 0 });
    }
    for (let k = 0; k < 4; k++) this.add({ t: "spark", x: x + rand(-0.3, 0.3) * s, y: y + rand(-0.3, 0.3) * s, r: rand(0.12, 0.22) * s, life: rand(0.35, 0.6), age: 0, color: "#ffffff" });
  }
  sparkle(x, y, s, n = 6, color = "#fff6c8") {
    for (let k = 0; k < n; k++) this.add({ t: "spark", x: x + rand(-0.5, 0.5) * s, y: y + rand(-0.5, 0.5) * s, r: rand(0.1, 0.24) * s, life: rand(0.4, 0.8), age: -rand(0, 0.2), color });
  }
  ring(x, y, r0, r1, color, life = 0.45, w = 0.12) {
    this.add({ t: "ring", x, y, r0, r1, color, life, age: 0, w });
  }
  beam(x0, y0, x1, y1, w, color, life = 0.38) {
    this.add({ t: "beam", x0, y0, x1, y1, w, color, life, age: 0 });
  }
  fire(x, y, s, n = 3, dirX = 0) {
    for (let k = 0; k < n; k++) this.add({ t: "ember", x: x + rand(-0.2, 0.2) * s, y: y + rand(-0.2, 0.2) * s, vx: dirX * s * rand(3, 6) + rand(-1, 1) * s, vy: -rand(1, 3) * s, r: rand(0.18, 0.4) * s, life: rand(0.35, 0.65), age: 0 });
  }
  bolt(x0, y0, x1, y1, color, life = 0.35) {
    const pts = [[x0, y0]];
    const n = 7;
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const nx = -(y1 - y0), ny = x1 - x0, len = Math.hypot(nx, ny) || 1;
      const off = rand(-0.12, 0.12) * len;
      pts.push([x0 + (x1 - x0) * t + (nx / len) * off, y0 + (y1 - y0) * t + (ny / len) * off]);
    }
    pts.push([x1, y1]);
    this.add({ t: "bolt", pts, color, life, age: 0 });
  }
  text(x, y, str, size, color = "#ffffff", life = 0.9) {
    this.add({ t: "text", x, y, str, size, color, life, age: 0 });
  }
  /** A sprite that flies along a curve to (tx, ty), then calls done(). */
  fly(img, x, y, tx, ty, size, done, delay = 0) {
    const cx = (x + tx) / 2 + rand(-60, 60), cy = Math.min(y, ty) - rand(60, 140);
    this.add({ t: "fly", img, x0: x, y0: y, cx, cy, tx, ty, size, life: 0.62, age: -delay, done });
  }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    const list = this.list;
    for (let k = list.length - 1; k >= 0; k--) {
      const p = list[k];
      p.age += dt;
      if (p.t === "shard") {
        p.vy += p.r * 110 * dt; // gravity scales with the cell size
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      } else if (p.t === "ember") {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
      }
      if (p.age >= p.life) {
        if (p.done) p.done();
        list.splice(k, 1);
      }
    }
  }

  draw(x) {
    for (const p of this.list) {
      if (p.age < 0) continue;
      const k = p.age / p.life;
      if (p.t === "shard") {
        x.save();
        x.globalAlpha = 1 - k;
        x.translate(p.x, p.y);
        x.rotate(p.rot);
        x.fillStyle = p.color;
        x.beginPath();
        x.moveTo(0, -p.r);
        x.lineTo(p.r * 0.9, p.r * 0.7);
        x.lineTo(-p.r * 0.9, p.r * 0.7);
        x.closePath();
        x.fill();
        x.fillStyle = "rgba(255,255,255,0.6)";
        x.beginPath();
        x.moveTo(0, -p.r);
        x.lineTo(p.r * 0.3, 0);
        x.lineTo(-p.r * 0.5, 0.2 * p.r);
        x.fill();
        x.restore();
      } else if (p.t === "spark") {
        const a = Math.sin(k * Math.PI);
        x.save();
        x.globalAlpha = a;
        x.translate(p.x, p.y);
        x.rotate(k * 2);
        x.fillStyle = p.color;
        const r = p.r * (0.5 + a * 0.5);
        x.beginPath();
        for (let i = 0; i < 8; i++) {
          const rr = i % 2 ? r * 0.22 : r;
          const ang = (i / 8) * TAU;
          i ? x.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr) : x.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        x.closePath();
        x.fill();
        x.restore();
      } else if (p.t === "ring") {
        const e = 1 - (1 - k) * (1 - k);
        x.save();
        x.globalAlpha = (1 - k) * 0.9;
        x.strokeStyle = p.color;
        x.lineWidth = Math.max(1, p.w * (p.r1 - p.r0) * (1 - k) + 1);
        x.beginPath();
        x.arc(p.x, p.y, p.r0 + (p.r1 - p.r0) * e, 0, TAU);
        x.stroke();
        x.restore();
      } else if (p.t === "beam") {
        x.save();
        x.globalCompositeOperation = "lighter";
        const w = p.w * (1 - k * 0.6);
        const ang = Math.atan2(p.y1 - p.y0, p.x1 - p.x0), len = Math.hypot(p.x1 - p.x0, p.y1 - p.y0);
        x.translate(p.x0, p.y0);
        x.rotate(ang);
        const g = x.createLinearGradient(0, -w, 0, w);
        g.addColorStop(0, "rgba(255,180,60,0)");
        g.addColorStop(0.35, p.color);
        g.addColorStop(0.5, "rgba(255,255,240,1)");
        g.addColorStop(0.65, p.color);
        g.addColorStop(1, "rgba(255,180,60,0)");
        x.globalAlpha = 1 - k;
        x.fillStyle = g;
        x.fillRect(0, -w, len, w * 2);
        x.restore();
      } else if (p.t === "ember") {
        x.save();
        x.globalCompositeOperation = "lighter";
        const r = p.r * (1 - k * 0.6);
        const g = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, `rgba(255,${(240 - k * 140) | 0},120,${0.9 * (1 - k)})`);
        g.addColorStop(0.5, `rgba(255,${(120 - k * 60) | 0},30,${0.6 * (1 - k)})`);
        g.addColorStop(1, "rgba(255,60,0,0)");
        x.fillStyle = g;
        x.beginPath();
        x.arc(p.x, p.y, r, 0, TAU);
        x.fill();
        x.restore();
      } else if (p.t === "bolt") {
        x.save();
        x.globalCompositeOperation = "lighter";
        x.globalAlpha = 1 - k;
        x.lineJoin = "round";
        for (const [w, col] of [[7, p.color], [2.5, "#ffffff"]]) {
          x.strokeStyle = col;
          x.lineWidth = w;
          x.beginPath();
          p.pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
          x.stroke();
        }
        x.restore();
      } else if (p.t === "text") {
        const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.55 : k < 0.3 ? 1.15 - ((k - 0.15) / 0.15) * 0.15 : 1;
        x.save();
        x.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
        x.translate(p.x, p.y - k * p.size * 1.4);
        x.scale(pop, pop);
        x.font = `700 ${p.size}px Fredoka, system-ui, sans-serif`;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.lineWidth = p.size * 0.18;
        x.strokeStyle = "rgba(30,20,60,0.85)";
        x.lineJoin = "round";
        x.strokeText(p.str, 0, 0);
        x.fillStyle = p.color;
        x.fillText(p.str, 0, 0);
        x.restore();
      } else if (p.t === "fly") {
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const u = 1 - e;
        const px = u * u * p.x0 + 2 * u * e * p.cx + e * e * p.tx;
        const py = u * u * p.y0 + 2 * u * e * p.cy + e * e * p.ty;
        const sz = p.size * (1 - 0.45 * e);
        x.save();
        x.globalAlpha = k > 0.92 ? (1 - k) / 0.08 : 1;
        x.drawImage(p.img, px - sz / 2, py - sz / 2, sz, sz);
        x.restore();
      }
    }
  }
}
