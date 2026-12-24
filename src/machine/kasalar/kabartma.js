// Kabartma haritası: kasa çiziminin parçalarına gerçek eğim ve parlaklık verir.
// Kanallar: R,G yüzeyin eğimi (sağa, yukarı; 128 düz), B köşe gölgesi, A parlaklık
// (0–0.8 mattan cilalıya, 0.9 üstü çıplak metal). Koordinatlar kasa tuvaliyle aynıdır
// (BODY.W × BODY.H, y aşağı). Tuval yerine sayı dizisi: ekran kartı sıfırlanınca kaybolmaz.
import * as THREE from 'three';
import { seeded } from '../../scene/paint.js';

// Yumuşatılmış, döşenebilir gürültü (-1..1).
function noiseTile(n, seed, soft) {
  const R = seeded(seed);
  let a = Float32Array.from({ length: n * n }, () => R() * 2 - 1);
  for (let k = 0; k < soft; k++) {
    const b = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const l = (x + n - 1) % n, r = (x + 1) % n, u = ((y + n - 1) % n) * n, d = ((y + 1) % n) * n, c = y * n;
      b[c + x] = (a[c + x] * 2 + a[c + l] + a[c + r] + a[u + x] + a[d + x]) / 6;
    }
    a = b;
  }
  let m = 0; for (const v of a) m = Math.max(m, Math.abs(v));
  return a.map((v) => v / m);
}

export class Kabartma {
  constructor(W, H, scale) {
    this.k = scale;
    this.w = Math.round(W * scale); this.h = Math.round(H * scale);
    const n = this.w * this.h;
    this.nx = new Float32Array(n); this.ny = new Float32Array(n);
    this.ao = new Float32Array(n).fill(1); this.gl = new Float32Array(n).fill(0.4);
  }

  // Alan içindeki her pikseli gezer; fn(i, X, Y) tasarım koordinatı alır.
  each(px, py, w, h, fn) {
    const { k } = this, x0 = Math.max(0, Math.floor(px * k)), x1 = Math.min(this.w, Math.ceil((px + w) * k));
    const y0 = Math.max(0, Math.floor(py * k)), y1 = Math.min(this.h, Math.ceil((py + h) * k));
    for (let y = y0; y < y1; y++) for (let x = x0, i = y * this.w + x0; x < x1; x++, i++) fn(i, (x + 0.5) / k, (y + 0.5) / k);
  }

  mix(i, c, nx, ny, gloss, ao) {
    this.nx[i] += (nx - this.nx[i]) * c; this.ny[i] += (ny - this.ny[i]) * c;
    if (gloss != null) this.gl[i] += (gloss - this.gl[i]) * c;
    if (ao != null) this.ao[i] += (ao - this.ao[i]) * c;
  }

  // Yuvarlak köşeli parça. dir 1: dışa pahlı (çıkıntı), -1: içe pahlı (yuva).
  // bevel: pahın genişliği, slope: kenardaki eğim, tilt: yüzün kendi eğimi (yukarı).
  rr(px, py, w, h, r, { dir = 1, bevel = 10, slope = 0.7, tilt = 0, gloss = null, ao = 1, clipY = Infinity } = {}) {
    r = Math.min(r, w / 2, h / 2);
    const cx = px + w / 2, cy = py + h / 2, ex = w / 2 - r, ey = h / 2 - r;
    this.each(px, py, w, Math.min(h, clipY - py), (i, X, Y) => {
      const qx = X - cx, qy = Y - cy, ax = Math.abs(qx) - ex, ay = Math.abs(qy) - ey, sx = qx < 0 ? -1 : 1, sy = qy < 0 ? -1 : 1;
      let d, gx = 0, gy = 0;
      if (ax < -bevel - r && ay < -bevel - r) { // düz iç alan
        this.nx[i] = 0; this.ny[i] = tilt; this.ao[i] = ao; if (gloss != null) this.gl[i] = gloss;
        return;
      }
      if (ax > 0 && ay > 0) { const l = Math.sqrt(ax * ax + ay * ay) || 1; d = l - r; gx = (ax / l) * sx; gy = (ay / l) * sy; }
      else if (ax > ay) { d = ax - r; gx = sx; } else { d = ay - r; gy = sy; }
      const c = Math.min(1, 0.5 - d * this.k);
      if (c <= 0) return;
      const t = Math.max(0, 1 + d / bevel), s = dir * slope * t * (2 - t);
      this.mix(i, c, gx * s, -gy * s + tilt * (1 - t), gloss, ao);
    });
  }

  // Parçanın dışına düşen yumuşak temas gölgesi.
  shade(px, py, w, h, r, spread, amount) {
    const cx = px + w / 2, cy = py + h / 2, ex = w / 2 - r, ey = h / 2 - r;
    this.each(px - spread, py - spread, w + spread * 2, h + spread * 2, (i, X, Y) => {
      const ax = Math.abs(X - cx) - ex, ay = Math.abs(Y - cy) - ey;
      if (ax < 0 && ay < 0) return;
      const mx = Math.max(ax, 0), my = Math.max(ay, 0), d = Math.sqrt(mx * mx + my * my) - r;
      if (d <= 0 || d >= spread) return;
      const k = 1 - d / spread;
      this.ao[i] *= 1 - amount * k * k;
    });
  }

  // Kubbe (vida, düğme, mercek, mafsal).
  dome(cx, cy, r, { slope = 0.8, gloss = null, ao = 1, pow = 1 } = {}) {
    this.each(cx - r, cy - r, r * 2, r * 2, (i, X, Y) => {
      const dx = X - cx, dy = Y - cy, l = Math.sqrt(dx * dx + dy * dy), c = Math.min(1, 0.5 - (l - r) * this.k);
      if (c <= 0) return;
      const s = slope * Math.pow(Math.min(1, l / r), pow) / (l || 1);
      this.mix(i, c, dx * s, -dy * s, gloss, ao);
    });
  }

  // Silindir çubuk (kamera kolu).
  rod(x0, y0, x1, y1, w, { slope = 0.9, gloss = null } = {}) {
    const vx = x1 - x0, vy = y1 - y0, L = vx * vx + vy * vy, h = w / 2;
    this.each(Math.min(x0, x1) - h, Math.min(y0, y1) - h, Math.abs(vx) + w, Math.abs(vy) + w, (i, X, Y) => {
      const t = Math.max(0, Math.min(1, ((X - x0) * vx + (Y - y0) * vy) / L)), dx = X - x0 - vx * t, dy = Y - y0 - vy * t;
      const l = Math.sqrt(dx * dx + dy * dy), c = Math.min(1, 0.5 - (l - h) * this.k);
      if (c <= 0) return;
      this.mix(i, c, (dx / h) * slope, (-dy / h) * slope, gloss, 1);
    });
  }

  // Yan yana ince yuvalar (ortak.js'teki slots ile aynı ölçüler).
  slots(px, py, w, h, n) {
    for (let i = 0; i < n; i++) this.rr(px + (i * w) / n, py, (w / n) * 0.42, h, 99, { dir: -1, bevel: 6, slope: 0.85, gloss: 0.12, ao: 0.5 });
  }

  // Boyanın portakal kabuğu dokusu ve parlaklıktaki silinme, parmak izi lekeleri.
  finish(orange = 0.022, smudge = 0.16) {
    const N = 128, a = noiseTile(N, 11, 2), b = noiseTile(N, 23, 2), s = noiseTile(N, 37, 8), z = 1 / (9 * this.k);
    for (let y = 0, i = 0; y < this.h; y++) for (let x = 0; x < this.w; x++, i++) {
      const j = (y & 127) * N + (x & 127), m = (((y * z * 2.1) | 0) & 127) * N + (((x * z * 2.1) | 0) & 127);
      const g = this.gl[i], paint = g > 0.4 && g < 0.55 ? 1 : 0.12; // yalnızca boyalı metal pürüzlü
      this.nx[i] += a[j] * orange * paint; this.ny[i] += b[j] * orange * paint;
      this.gl[i] = g > 0.88 ? g : Math.max(0.05, Math.min(0.8, g + (s[j] * 0.7 + s[m] * 0.6) * smudge * paint));
    }
  }

  texture() {
    const n = this.w * this.h, d = new Uint8Array(n * 4);
    for (let y = 0, i = 0; y < this.h; y++) for (let x = 0, o = (this.h - 1 - y) * this.w * 4; x < this.w; x++, i++, o += 4) {
      d[o] = 128 + Math.max(-1, Math.min(1, this.nx[i])) * 127; d[o + 1] = 128 + Math.max(-1, Math.min(1, this.ny[i])) * 127;
      d[o + 2] = this.ao[i] * 255; d[o + 3] = this.gl[i] * 255;
    }
    const t = new THREE.DataTexture(d, this.w, this.h);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }
}
