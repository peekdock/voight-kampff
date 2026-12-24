// Mevcut kasa: üç modül yan yana (sol monitör, ortada CRT, sağ monitör), körük
// orta modülün üstünde, sağda metal kolun ucunda kayıt kamerası. Modüller düz
// önlü alçak bir kaidenin üstüne oturur.
// Renk şeması tek yerden seçilir: VARSAYILAN_RENK (geliştirirken adres çubuğunda ?renk=<ad>).
// "terminal" şemalarında 80'ler ayrıntıları var: ortada ekran siperliği, yan modüllerin
// altında koyu bant, rozet; her modülün üst şeridinde üretici logosu ve ünite adı,
// LED çubuğu orta modülün altındaki yuvada. "wear" kullanılmış boyalı metal görünümü verir.
import { lg, rg, rr, seeded } from '../../scene/paint.js';
import { t } from '../../core/strings.js';
import { PAL, TAU, label, screw, slots, box, bezel, knob, weather } from './ortak.js';

export const L = {
  left: { x: 104, y: 612, w: 488, h: 372 },
  right: { x: 1456, y: 612, w: 488, h: 372 },
  crt: { x: 700, y: 572, w: 580, h: 332 },
  led: { x: 750, y: 1103, w: 320, h: 20 },   // orta modülün alt yuvası
  bellows: { x: 700, y: 100, w: 640, h: 350 },
  intake: { x: 881, y: 235 },
  keys: [{ x: 1344, y: 742 }, { x: 1344, y: 806 }, { x: 1344, y: 870 }],
  keySize: { w: 52, h: 50 },
  alarm: { x: 128, y: 1046, w: 300, h: 34 },
  stressLamp: { x: 540, y: 1064 },
  recLamp: { x: 1846, y: 214 },
  calLamp: { x: 1510, y: 1064 },
};

export const RENKLER = {
  metalKirli: { name: 'Kirli gri-beyaz metal', center: 'metal', sides: 'metal', arm: 'metal', terminal: true, clean: true, wear: true },
  beyazTemiz: { name: 'Beyaz · temiz', center: 'beyaz', sides: 'beyaz', arm: 'beyaz', terminal: true, clean: true },
  siyah80: { name: 'Siyah', center: 'siyah', sides: 'siyah', arm: 'siyah', terminal: true },
};
const VARSAYILAN_RENK = 'metalKirli';
const fromUrl = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('renk') : null;
export const RENK_NAME = RENKLER[fromUrl] ? fromUrl : VARSAYILAN_RENK;
export const RENK = RENKLER[RENK_NAME];

// Yan modülün alt kısmındaki koyu bant (80'ler terminal); lambalar ve düğmeler üstünde.
const TRIM_Y = 1030;
function trim(x, px) {
  x.save();
  rr(x, px, 540, 620, 610, 22); x.clip();
  x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(px, TRIM_Y - 4, 620, 4);
  x.fillStyle = lg(x, 0, TRIM_Y, 0, 1150, [[0, '#2e3033'], [1, '#141516']]);
  x.fillRect(px, TRIM_Y, 620, 1150 - TRIM_Y);
  x.fillStyle = 'rgba(255,255,255,0.13)'; x.fillRect(px, TRIM_Y, 620, 2);
  x.restore();
}

// Üretici logosu: eğik kalın yazı ve yanında üç eğik şerit. Genişliğini döndürür.
function logo(x, px, py, size, ink) {
  const name = t('kasa.maker');
  x.save();
  x.font = `italic 600 ${size}px "Source Sans 3", sans-serif`;
  x.textBaseline = 'middle';
  if ('letterSpacing' in x) x.letterSpacing = `${size * 0.02}px`;
  x.fillStyle = ink; x.strokeStyle = ink; x.lineWidth = size * 0.06;
  x.fillText(name, px, py); x.strokeText(name, px, py);
  const w = x.measureText(name).width;
  const h = size * 0.56, sw = size * 0.2, sk = h * 0.42;
  let sx = px + w + size * 0.22;
  for (const c of ['#c43a2f', '#c43a2f', '#3b5ba8']) {
    x.fillStyle = c;
    x.beginPath(); x.moveTo(sx + sk, py - h / 2); x.lineTo(sx + sk + sw, py - h / 2); x.lineTo(sx + sw, py + h / 2); x.lineTo(sx, py + h / 2); x.closePath(); x.fill();
    sx += sw + size * 0.07;
  }
  x.restore();
  return sx - px;
}

// Logonun genişliği (yazı + şeritler), ortalamak için.
function logoWidth(x, size) {
  x.save();
  x.font = `italic 600 ${size}px "Source Sans 3", sans-serif`;
  if ('letterSpacing' in x) x.letterSpacing = `${size * 0.02}px`;
  const w = x.measureText(t('kasa.maker')).width;
  x.restore();
  return w + size * 0.22 + 3 * size * 0.27;
}

// Modülün üst şeridi: solda logo, sağda ünite adı.
function header(x, p, x0, x1, y, unit, size = 30) {
  logo(x, x0, y, size, p.ink);
  label(x, p, unit, x1, y, { size: 16, align: 'right', spacing: 0.3 });
}

// Kullanılmış boyalı metal: kir mantıklı yerlerde birikir. Modül kenar ve köşelerinde
// koyuluk, köşelerden kalkmış boya, yukarıdan aşağı ince kir akıntıları, üst kenarda toz,
// tuş ve düğmelerin çevresinde parmak izi, vidaların altında hafif pas akıntısı, çizikler.
const MODS = [[40, 540, 620, 610], [1388, 540, 620, 610], [628, 452, 792, 698], [1774, 156, 182, 116]];
function wear(x) {
  const R = seeded(202);
  x.save();
  x.globalCompositeOperation = 'source-atop';
  for (const [px, py, w, h] of MODS) {
    for (let i = 0; i < 12; i++) {
      const k = i / 12, inset = 2 + k * 26;
      x.strokeStyle = `rgba(40,32,20,${0.45 * (1 - k) * 0.22})`; x.lineWidth = 4;
      rr(x, px + inset, py + inset, w - inset * 2, h - inset * 2, Math.max(4, 22 - inset * 0.5)); x.stroke();
    }
    x.fillStyle = lg(x, 0, py + h - 60, 0, py + h, [[0, 'rgba(50,40,26,0)'], [1, 'rgba(50,40,26,0.22)']]); x.fillRect(px, py + h - 60, w, 60);
    for (let i = 0; i < 70; i++) {
      const side = Math.floor(R() * 4);
      const ex = side === 0 ? px + R() * 8 : side === 1 ? px + w - R() * 8 : px + R() * w;
      const ey = side === 2 ? py + R() * 8 : side === 3 ? py + h - R() * 8 : py + R() * h;
      x.fillStyle = `rgba(${R() < 0.7 ? '62,62,58' : '130,116,90'},${0.35 + R() * 0.45})`;
      x.beginPath(); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU, r = 1 + R() * 4; x.lineTo(ex + Math.cos(a) * r * 1.4, ey + Math.sin(a) * r); } x.closePath(); x.fill();
    }
    for (let i = 0; i < 16; i++) {
      const sx = px + 10 + R() * (w - 20), sw = 2 + R() * 8, sy = py + R() * h * 0.4, sh = 60 + R() * h * 0.6;
      x.fillStyle = lg(x, 0, sy, 0, sy + sh, [[0, `rgba(60,62,56,${0.1 * (0.5 + R())})`], [1, 'rgba(60,62,56,0)']]); x.fillRect(sx, sy, sw, sh);
    }
    for (let i = 0; i < 160; i++) { const dy = Math.pow(R(), 2) * 40; x.fillStyle = `rgba(${R() < 0.6 ? '200,196,186' : '120,112,96'},${0.2 * (0.3 + R() * 0.7)})`; x.fillRect(px + R() * w, py - 28 + dy, 1 + R() * 1.6, 1 + R() * 1.2); }
    for (let i = 0; i < 40; i++) { const sx = px + R() * w, sy = py + R() * h, l = 6 + R() * 40, a = (R() - 0.5) * 1.2; x.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(30,32,32,0.18)'; x.lineWidth = 1; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l); x.stroke(); }
  }
  // parmak izleri: tuşlar ve düğmeler
  const print = (cx, cy, s, a, rot) => {
    x.save(); x.translate(cx, cy); x.rotate(rot);
    x.fillStyle = rg(x, 0, 0, 0, 0, 0, 16 * s, [[0, `rgba(70,60,44,${a})`], [1, 'rgba(70,60,44,0)']]); x.beginPath(); x.ellipse(0, 0, 12 * s, 16 * s, 0, 0, TAU); x.fill();
    x.strokeStyle = `rgba(60,52,38,${a * 0.7})`; x.lineWidth = 0.8;
    for (let i = 1; i < 6; i++) { x.beginPath(); x.ellipse(0, 1, i * 2 * s, i * 2.7 * s, 0, Math.PI * (1.1 + R() * 0.2), Math.PI * (1.9 + R() * 0.2)); x.stroke(); }
    x.restore();
  };
  for (const k of L.keys) print(k.x + 26 + (R() - 0.5) * 20, k.y + 39, 1.1, 0.22, R());
  for (const kx of [1770, 1890]) print(kx - 18, 1042, 1, 0.18, -0.4);
  // vidaların altına akan pas
  for (const [sx, sy] of [[66, 566], [634, 566], [652, 474], [1396, 474], [1414, 566], [1982, 566]]) {
    x.fillStyle = lg(x, 0, sy, 0, sy + 60, [[0, 'rgba(120,70,30,0.25)'], [1, 'rgba(120,70,30,0)']]); x.fillRect(sx - 2, sy + 4, 4, 60);
  }
  x.restore();
}

export default {
  name: 'Mevcut',
  tint: '#f4f3f1',
  L,
  key: '#e6e2da',
  paint(x, W, H, renk = RENK) {
    const PB = PAL[renk.base ?? 'siyah'], PS = PAL[renk.sides], PC = PAL[renk.center], PA = PAL[renk.arm];
    const T = !!renk.terminal;
    // koyu bant üstündeki yazılar her zaman açık renk
    const DARK = { ink: 'rgba(235,232,226,0.72)', inkHi: 'rgba(0,0,0,0.6)' };
    const lampInk = T ? DARK : PS;

    // kaide: düz önlü alçak kutu, üst yüzü modüllerin altında, altında kauçuk ayaklar
    x.fillStyle = 'rgba(0,0,0,0.5)'; rr(x, 36, 1172, W - 66, 104, 12); x.fill();
    x.fillStyle = lg(x, 0, 1140, 0, 1160, [[0, PB.hi], [1, PB.top]]);
    x.beginPath(); x.moveTo(46, 1140); x.lineTo(W - 46, 1140); x.lineTo(W - 28, 1160); x.lineTo(28, 1160); x.closePath(); x.fill();
    x.fillStyle = lg(x, 0, 1158, 0, 1258, [[0, PB.face], [0.55, PB.mid], [1, PB.low]]);
    rr(x, 28, 1158, W - 56, 100, 10); x.fill();
    x.fillStyle = PB.glint; x.fillRect(40, 1160, W - 80, 2);
    x.strokeStyle = PB.edge; x.lineWidth = 2; rr(x, 28, 1158, W - 56, 100, 10); x.stroke();
    for (const fx of [110, 640, W - 780, W - 250]) {
      x.fillStyle = '#070808'; rr(x, fx, 1254, 140, 24, 6); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(fx + 6, 1256, 128, 2);
    }
    slots(x, PB, 90, 1184, 340, 46, 16);
    slots(x, PB, W - 430, 1184, 340, 46, 16);
    if (T) {
      // logo + makine adı, birlikte ortalı
      const text = `${t('kasa.machine')}  ${t('kasa.model')}`;
      x.save(); x.font = '600 22px "Plex Mono", monospace'; if ('letterSpacing' in x) x.letterSpacing = `${22 * 0.32}px`;
      const tw = x.measureText(text).width; x.restore();
      const lw = logoWidth(x, 34), x0 = W / 2 - (lw + 36 + tw) / 2;
      logo(x, x0, 1208, 34, 'rgba(150,150,146,0.75)');
      label(x, PB, text, x0 + lw + 36, 1208, { size: 22, spacing: 0.32 });
    } else {
      label(x, PB, `${t('kasa.machine')}  ${t('kasa.model')}`, W / 2, 1208, { size: 22, align: 'center', spacing: 0.32 });
    }

    // sol modül
    box(x, PS, 40, 540, 620, 610, { top: 30, radius: 22 });
    bezel(x, PS, L.left);
    if (T) trim(x, 40);
    if (T) header(x, PS, 96, 606, 562, t('kasa.unitLeft'), 26);
    else { label(x, PS, t('kasa.panelLeft'), 300, 567, { size: 18 }); slots(x, PS, 80, 556, 200, 20, 10, false); }
    screw(x, PS, 66, 566); screw(x, PS, 634, 566); screw(x, PS, 66, 1124); screw(x, PS, 634, 1124);
    x.fillStyle = PS.socket; rr(x, L.alarm.x - 12, L.alarm.y - 9, L.alarm.w + 24, L.alarm.h + 18, 8); x.fill();
    x.fillStyle = PS.socket; x.beginPath(); x.arc(L.stressLamp.x, L.stressLamp.y, 22, 0, TAU); x.fill();
    if (T) {
      label(x, lampInk, t('kasa.anomaly'), L.alarm.x - 4, 1112, { size: 15 });
      label(x, lampInk, t('kasa.stress'), L.stressLamp.x, 1112, { size: 15, align: 'center' });
    } else {
      label(x, PS, t('kasa.anomaly'), L.alarm.x - 4, L.alarm.y - 26, { size: 15 });
      label(x, PS, t('kasa.stress'), L.stressLamp.x, L.stressLamp.y - 42, { size: 15, align: 'center' });
    }

    // sağ modül
    box(x, PS, 1388, 540, 620, 610, { top: 30, radius: 22 });
    bezel(x, PS, L.right);
    if (T) trim(x, 1388);
    if (T) header(x, PS, 1444, 1862, 562, t('kasa.unitRight'), 26);
    else { label(x, PS, t('kasa.panelRight'), 1436, 567, { size: 18 }); slots(x, PS, 1760, 556, 200, 20, 10, false); }
    screw(x, PS, 1414, 566); screw(x, PS, 1982, 566); screw(x, PS, 1414, 1124); screw(x, PS, 1982, 1124);
    x.fillStyle = PS.socket; x.beginPath(); x.arc(L.calLamp.x, L.calLamp.y, 17, 0, TAU); x.fill();
    label(x, lampInk, t('kasa.calib'), L.calLamp.x + 32, L.calLamp.y, { size: 15 });
    knob(x, 1770, 1066); knob(x, 1890, 1066);

    // sensör kolu
    x.lineCap = 'round';
    x.strokeStyle = lg(x, 1880, 0, 1960, 0, [[0, '#1b1d1b'], [0.5, '#5d605b'], [1, '#1b1d1b']]);
    x.lineWidth = 24;
    x.beginPath(); x.moveTo(1900, 548); x.lineTo(1940, 382); x.lineTo(1880, 252); x.stroke();
    for (const [jx, jy] of [[1940, 382], [1900, 548]]) {
      x.fillStyle = rg(x, jx - 5, jy - 5, 2, jx, jy, 20, [[0, PA.hi], [1, PA.low]]);
      x.beginPath(); x.arc(jx, jy, 20, 0, TAU); x.fill();
    }
    x.fillStyle = 'rgba(0,0,0,0.3)'; rr(x, 1778, 162, 182, 116, 16); x.fill();
    x.fillStyle = lg(x, 0, 156, 0, 272, [[0, PA.hi], [1, PA.low]]); rr(x, 1774, 156, 182, 116, 16); x.fill();
    x.strokeStyle = PA.edge; x.lineWidth = 2; rr(x, 1774, 156, 182, 116, 16); x.stroke();
    x.fillStyle = '#0b0c0b'; x.beginPath(); x.arc(1832, 214, 32, 0, TAU); x.fill();
    x.strokeStyle = PA.glint; x.lineWidth = 3; x.stroke();
    x.fillStyle = rg(x, 1824, 204, 0, 1832, 214, 26, [[0, 'rgba(160,200,200,0.5)'], [0.4, 'rgba(40,60,60,0.4)'], [1, 'rgba(0,0,0,0)']]);
    x.beginPath(); x.arc(1832, 214, 26, 0, TAU); x.fill();
    x.lineCap = 'butt';

    // orta modül (CRT)
    box(x, PC, 628, 452, 792, 698, { top: 28, radius: 26 });
    x.fillStyle = lg(x, 0, 418, 0, 452, [[0, '#3a3d3e'], [1, '#151617']]);
    rr(x, 690, 418, 668, 34, 8); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(704, 420, 640, 2);
    bezel(x, PC, L.crt, { pad: 44, radius: 40, hood: T });
    if (T) header(x, PC, 684, 1380, 484, t('kasa.unitCenter'));
    x.fillStyle = '#0a0b0b'; rr(x, L.led.x - 10, L.led.y - 7, L.led.w + 20, L.led.h + 14, 5); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(L.led.x - 8, L.led.y + L.led.h + 7, L.led.w + 16, 1.5);
    for (let r = 0; r < 7; r++) for (let q = 0; q < 3; q++) {
      x.fillStyle = PC.slot; x.beginPath(); x.arc(1354 + q * 16, 584 + r * 20, 4.2, 0, TAU); x.fill();
    }
    for (const k of L.keys) { x.fillStyle = PC.slot; rr(x, k.x - 6, k.y - 6, L.keySize.w + 12, L.keySize.h + 12, 7); x.fill(); }
    label(x, PC, `${t('kasa.channel')} 06`, L.crt.x - 6, 972, { size: 17 });
    label(x, PC, t('kasa.focus'), L.crt.x + L.crt.w + 6, 972, { size: 17, align: 'right' });
    slots(x, PC, 760, 1006, 520, 72, 24);
    x.fillStyle = PC.socket; rr(x, 660, 1100, 60, 28, 6); x.fill();
    if (T) {
      // çıkarma düğmesi
      x.fillStyle = lg(x, 0, 1102, 0, 1124, [[0, '#d9d6cf'], [1, '#8f8c86']]); rr(x, 1100, 1104, 50, 18, 4); x.fill();
      // renk şeritli rozet
      x.fillStyle = '#1b1c1d'; rr(x, 1196, 1098, 150, 30, 3); x.fill();
      ['#e0a43a', '#d9cf5a', '#6bb07c', '#5a8fbf'].forEach((c, i) => { x.fillStyle = c; x.fillRect(1206 + i * 16, 1106, 12, 14); });
      label(x, DARK, t('kasa.model'), 1336, 1113, { size: 13, align: 'right', spacing: 0.12 });
    }
    screw(x, PC, 652, 474); screw(x, PC, 1396, 474); screw(x, PC, 652, 1124); screw(x, PC, 1396, 1124);

    if (renk.wear) wear(x);
    weather(x, W, H, PC, { from: 320, dirt: !renk.clean });
  },
  // Çizilen parçaların eğimi ve parlaklığı (paint ile aynı ölçüler, aynı sıra).
  relief(k, W) {
    const BOYA = 0.52, PLASTIK = 0.72, MAT = 0.15, METAL = 0.95;
    // kaide
    k.rr(28, 1138, W - 56, 24, 6, { bevel: 4, slope: 0.3, tilt: 0.8, gloss: 0.5 });
    k.rr(28, 1158, W - 56, 100, 10, { bevel: 9, slope: 0.75, gloss: 0.5 });
    k.slots(90, 1184, 340, 46, 16); k.slots(W - 430, 1184, 340, 46, 16);
    for (const [px, py, w] of [[40, 540, 620], [1388, 540, 620], [628, 452, 792]]) k.shade(px, 1140, w, 10, 4, 34, 0.55);

    const module = (px, py, w, h, top, r) => {
      k.shade(px, py, w, h, r, 40, 0.4);
      k.rr(px, py - top, w, top + r + 6, r, { bevel: 12, slope: 0.86, tilt: 0.72, gloss: BOYA });
      k.rr(px, py, w, h, r, { bevel: 15, slope: 0.82, gloss: BOYA });
    };
    // Tüp çerçevesi: dışta ince pah, sonra ekrana doğru inen parlak eğim, dipte mat yuva.
    const frame = (s, pad, r, hood) => {
      const x0 = s.x - pad, y0 = s.y - pad, w = s.w + pad * 2, h = s.h + pad * 2;
      if (hood) {
        const hp = Math.round(pad * 0.4);
        k.shade(x0 - hp, y0 - hp, w + hp * 2, h * 0.74, r + hp, 26, 0.4);
        k.rr(x0 - hp, y0 - hp, w + hp * 2, h * 0.74, r + hp, { bevel: 13, slope: 0.84, gloss: BOYA + 0.06 });
      } else k.shade(x0, y0, w, h, r, 14, 0.35);
      k.rr(x0, y0, w, h, r, { bevel: 7, slope: 0.7, gloss: PLASTIK });
      const i = pad * 0.3;
      k.rr(x0 + i, y0 + i, w - i * 2, h - i * 2, r * 0.85, { dir: -1, bevel: pad - i - 6, slope: 0.74, gloss: PLASTIK });
      k.rr(s.x - 10, s.y - 10, s.w + 20, s.h + 20, 18, { dir: -1, bevel: 8, slope: 0.6, gloss: MAT, ao: 0.6 });
    };
    const screwAt = (px, py) => { k.shade(px - 6, py - 6, 12, 12, 6, 7, 0.4); k.dome(px, py, 7, { slope: 0.75, gloss: METAL }); };
    const socket = (px, py, w, h, r) => k.rr(px, py, w, h, r, { dir: -1, bevel: 6, slope: 0.8, gloss: 0.35, ao: 0.75 });

    for (const [px, s] of [[40, L.left], [1388, L.right]]) {
      module(px, 540, 620, 610, 30, 22);
      frame(s, 34, 30);
      // koyu alt bant: üstünde ince oluk
      k.rr(px + 2, TRIM_Y, 616, 118, 20, { bevel: 12, slope: 0.72, gloss: 0.6 });
      k.rr(px + 2, TRIM_Y - 5, 616, 6, 1, { dir: -1, bevel: 3, slope: 0.8, gloss: MAT, ao: 0.6 });
      for (const sx of [px + 26, px + 594]) { screwAt(sx, 566); screwAt(sx, 1124); }
    }
    socket(L.alarm.x - 12, L.alarm.y - 9, L.alarm.w + 24, L.alarm.h + 18, 8);
    socket(L.stressLamp.x - 22, L.stressLamp.y - 22, 44, 44, 22);
    socket(L.calLamp.x - 17, L.calLamp.y - 17, 34, 34, 17);
    for (const kx of [1770, 1890]) {
      k.shade(kx - 28, 1038, 56, 56, 28, 14, 0.5);
      k.dome(kx, 1066, 28, { slope: 0.85, gloss: 0.7, pow: 3 });
      k.dome(kx, 1066, 18, { slope: 0.35, gloss: 0.78 });
    }

    // sensör kolu ve kamerası
    k.rod(1900, 548, 1940, 382, 24, { gloss: METAL }); k.rod(1940, 382, 1880, 252, 24, { gloss: METAL });
    k.dome(1940, 382, 20, { slope: 0.85, gloss: 0.6 }); k.dome(1900, 548, 20, { slope: 0.85, gloss: 0.6 });
    k.rr(1774, 156, 182, 116, 16, { bevel: 16, slope: 0.84, gloss: BOYA });
    k.rr(1800, 182, 64, 64, 32, { dir: -1, bevel: 8, slope: 0.8, gloss: PLASTIK });
    k.dome(1832, 214, 26, { slope: 0.8, gloss: 0.8 });

    // orta modül
    module(628, 452, 792, 698, 28, 26);
    k.rr(690, 418, 668, 34, 8, { bevel: 9, slope: 0.8, tilt: 0.3, gloss: 0.6 });
    frame(L.crt, 44, 40, true);
    socket(L.led.x - 10, L.led.y - 7, L.led.w + 20, L.led.h + 14, 5);
    for (let r = 0; r < 7; r++) for (let q = 0; q < 3; q++) k.dome(1354 + q * 16, 584 + r * 20, 5, { slope: -0.8, gloss: MAT, ao: 0.6 });
    for (const s of L.keys) socket(s.x - 8, s.y - 8, L.keySize.w + 16, L.keySize.h + 16, 8);
    k.slots(760, 1006, 520, 72, 24);
    socket(660, 1100, 60, 28, 6);
    k.rr(1100, 1104, 50, 18, 4, { bevel: 6, slope: 0.7, gloss: 0.6 });
    k.rr(1196, 1098, 150, 30, 3, { bevel: 4, slope: 0.6, gloss: PLASTIK });
    for (const sx of [652, 1396]) { screwAt(sx, 474); screwAt(sx, 1124); }
    k.finish();
  },
};
