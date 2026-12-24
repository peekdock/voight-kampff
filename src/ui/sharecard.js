// Paylaşım kartı: sorgunun sonunda gözün, kararın, okumaların ve adresin tek görseli
// (1080 × 1350). Kart tarayıcıda çizilir, hiçbir yere gönderilmez; oyuncu isterse
// telefonun paylaş menüsüne verir ya da kaydeder.
import { h } from './dom.js';
import { t, SITE, LANG, langHref, ITCH } from '../core/strings.js';
import { sgn } from '../machine/gauges.js';

const W = 1080, H = 1350, EYE_H = 800, M = 56;
const MONO = '"Plex Mono", ui-monospace, monospace', TITLE = 'Jost, Futura, sans-serif', TEXT = '"Source Sans 3", Arial, sans-serif';
const EYE_BAR = '#3fb5a4', SKIN_BAR = '#d08a2e';
// Karara göre gözün ışığı: insanda fosfor yeşili, replikantta amber, belirsizde soluk gri.
const LOOK = {
  human: { ink: '#6dffc9', hot: [0.75, 1, 0.92], css: '109,255,201', verdict: '#eef5f1' },
  replicant: { ink: '#ff8a1c', hot: [1, 0.86, 0.6], css: '255,176,92', verdict: '#ffc56a' },
  unsure: { ink: '#93b3ac', hot: [0.86, 1, 0.97], css: '176,206,199', verdict: 'rgba(214,230,224,.86)' },
};
const URL_TEXT = SITE.replace('https://', '');
const link = () => SITE + (ITCH ? (LANG === 'tr' ? '/tr/' : '/') : langHref(LANG));

const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
let mark;

// Harf aralıklı yazı (tarayıcıların tuval desteği farklı olduğu için harf harf çizilir).
function spaced(x, text, px, py, gap, align = 'left') {
  const cs = [...text], w = cs.reduce((s, c) => s + x.measureText(c).width + gap, -gap);
  let at = align === 'right' ? px - w : px;
  x.textAlign = 'left';
  for (const c of cs) { x.fillText(c, at, py); at += x.measureText(c).width + gap; }
  return w;
}
// Kelime kelime satırlara böler; iki satıra taşan yazının satırları yakın boyda olur.
function wrap(x, text, max) {
  const out = [''];
  for (const w of text.split(' ')) {
    const l = out[out.length - 1], n = l ? `${l} ${w}` : w;
    if (l && x.measureText(n).width > max) out.push(w); else out[out.length - 1] = n;
  }
  if (out.length === 2 && x.measureText(out[1]).width < x.measureText(out[0]).width * 0.75) {
    const tight = wrap(x, text, max - 24);
    if (tight.length === 2) return tight;
  }
  return out;
}

// d: { kind (gözün rengi), verdict, kicker, line, subject, ask, readings }
async function draw(stage, d) {
  const look = LOOK[d.kind], eye = stage.machine.crt.eye, base = d.baseline?.pupil ?? 3.6;
  const glyphs = `${d.kicker}${d.verdict}${d.line}${d.ask}İŞĞÜÖÇışğ%+−0123456789`;
  await Promise.all([`400 28px ${MONO}`, `600 40px ${MONO}`, `200 120px ${TITLE}`, `400 40px ${TEXT}`, `600 34px ${TEXT}`].map((f) => document.fonts.load(f, glyphs)));
  mark ??= await load(`${import.meta.env.BASE_URL}brand/wordmark.png`);

  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#04080a'; x.fillRect(0, 0, W, H);

  // göz: en büyük tepkinin anı, iris ortada
  const good = d.readings.filter((r) => !r.none && r.anomaly !== 'pupil');
  const mm = Math.max(base, ...good.map((r) => r.raw.pupil));
  const shot = eye.snapshot(stage.renderer, { height: EYE_H, pupil: mm, ink: look.ink, hot: look.hot });
  const ox = W / 2 - shot.cx;
  x.drawImage(shot.canvas, ox, 0);
  const small = document.createElement('canvas'); small.width = 90; small.height = 66;
  small.getContext('2d').drawImage(c, 0, 0, W, EYE_H, 0, 0, 90, 66);
  x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.2; x.imageSmoothingQuality = 'high'; x.drawImage(small, 0, 0, W, EYE_H); x.restore();
  // tüp: tarama çizgileri, köşe kararması, aşağıda zemine karışma
  x.fillStyle = 'rgba(0,0,0,.26)'; for (let y = 0; y < EYE_H; y += 4) x.fillRect(0, y, W, 1.6);
  let g = x.createRadialGradient(W / 2, shot.cy, 300, W / 2, shot.cy, 760);
  g.addColorStop(0, 'rgba(4,8,10,0)'); g.addColorStop(1, 'rgba(4,8,10,.92)'); x.fillStyle = g; x.fillRect(0, 0, W, EYE_H);
  g = x.createLinearGradient(0, EYE_H - 190, 0, EYE_H);
  g.addColorStop(0, 'rgba(4,8,10,0)'); g.addColorStop(1, '#04080a'); x.fillStyle = g; x.fillRect(0, EYE_H - 190, W, 191);

  // nişangâh ve ölçü
  const ink = (a) => `rgba(${look.css},${a})`, R = shot.R + 20, pr = shot.pr, { cy } = shot, px = shot.px + ox;
  x.strokeStyle = ink(0.45); x.lineWidth = 2;
  for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2; x.beginPath(); x.arc(W / 2, cy, R, a - 0.42, a + 0.42); x.stroke(); }
  x.strokeStyle = ink(0.95); x.lineWidth = 3;
  for (const a of [Math.PI * 0.75, Math.PI * 1.75]) { x.beginPath(); x.arc(px, cy, pr + 9, a - 0.5, a + 0.5); x.stroke(); }
  x.lineWidth = 2; x.beginPath(); x.moveTo(px - 11, cy); x.lineTo(px + 11, cy); x.moveTo(px, cy - 11); x.lineTo(px, cy + 11); x.stroke();
  const lx = px - pr * 0.7071 - 7, ly = cy + pr * 0.7071 + 7;
  x.beginPath(); x.moveTo(lx, ly); x.lineTo(216, 664); x.lineTo(M, 664); x.stroke();
  x.fillStyle = ink(1); x.textBaseline = 'alphabetic';
  x.font = `600 40px ${MONO}`; x.fillText(`${mm.toFixed(1)} ${t('units.mm')}`, M, 646);

  x.font = `600 26px ${MONO}`; x.fillStyle = ink(0.92);
  spaced(x, t('share.test'), M, 78, 4.5); spaced(x, d.subject, W - M, 78, 4.5, 'right');

  // karar
  const pad = 968;
  x.font = `400 27px ${MONO}`; x.fillStyle = 'rgba(168,212,205,.8)'; spaced(x, d.kicker, M, 838, 4);
  let size = 128; x.font = `200 ${size}px ${TITLE}`;
  const vw = [...d.verdict].reduce((s, ch) => s + x.measureText(ch).width, 0) + (d.verdict.length - 1) * size * 0.07;
  size = Math.min(size, size * (pad / vw)); x.font = `200 ${size}px ${TITLE}`;
  x.fillStyle = look.verdict; spaced(x, d.verdict, M - size * 0.06, 850 + size * 0.86, size * 0.07);
  x.font = `400 38px ${TEXT}`; x.fillStyle = 'rgba(233,240,236,.93)';
  wrap(x, d.line, pad).slice(0, 2).forEach((l, i) => x.fillText(l, M, 1026 + i * 48));

  // her soruya verilen tepkinin izi: yukarı göz bebeği, aşağı kızarma
  const rs = d.readings, y0 = 1164, max = Math.max(12, ...rs.map((r) => Math.max(r.dev.pupil, r.dev.blush))), step = Math.min(54, 400 / rs.length);
  x.fillStyle = 'rgba(168,212,205,.3)'; x.fillRect(M, y0 - 1, step * rs.length - (step - 22), 2);
  rs.forEach((r, i) => {
    const bar = (v, dir, col) => {
      const k = Math.max(4, Math.min(1, Math.max(0, v) / max) * 44), bx = M + i * step;
      x.fillStyle = col; x.beginPath();
      if (x.roundRect) x.roundRect(bx, dir < 0 ? y0 - 3 - k : y0 + 3, 22, k, dir < 0 ? [4, 4, 0, 0] : [0, 0, 4, 4]); else x.rect(bx, dir < 0 ? y0 - 3 - k : y0 + 3, 22, k);
      x.fill();
    };
    bar(r.dev.pupil, -1, EYE_BAR); bar(r.dev.blush, 1, SKIN_BAR);
  });
  const mean = (f, bad) => { const l = rs.filter((r) => r.anomaly !== bad); return l.length ? l.reduce((s, r) => s + f(r), 0) / l.length : 0; };
  [[`${sgn(mean((r) => r.dev.pupil, 'pupil'), 0)}%`, t('share.pupil'), EYE_BAR], [`${sgn(mean((r) => r.dev.blush, 'blush'), 0)}%`, t('share.flush'), SKIN_BAR],
    [`${mean((r) => r.onset).toFixed(2)} ${t('units.sec')}`, t('share.delay'), null]].forEach(([v, label, col], i) => {
    const mx = 500 + [0, 168, 336][i];
    x.fillStyle = '#eef5f1'; x.font = `600 38px ${MONO}`; x.fillText(v, mx, 1160);
    x.font = `400 24px ${MONO}`; x.fillStyle = 'rgba(190,220,214,.85)';
    if (col) { x.fillStyle = col; x.beginPath(); x.rect(mx, 1181, 15, 15); x.fill(); x.fillStyle = 'rgba(190,220,214,.85)'; }
    x.fillText(label, mx + (col ? 24 : 0), 1196);
  });

  // imza ve davet
  x.fillStyle = 'rgba(168,212,205,.22)'; x.fillRect(M, 1234, W - M * 2, 1.5);
  if (mark) { const mh = 31; x.drawImage(mark, M, 1259, (mark.width / mark.height) * mh, mh); }
  x.font = `400 22px ${MONO}`; x.fillStyle = 'rgba(168,212,205,.72)'; x.fillText(t('share.fan'), M, 1322);
  x.textAlign = 'right';
  x.font = `600 36px ${TEXT}`; x.fillStyle = '#f1e9df'; x.fillText(d.ask, W - M, 1286);
  x.font = `600 27px ${MONO}`; x.fillStyle = '#ffc56a'; x.fillText(URL_TEXT, W - M, 1322);
  return c;
}

const toBlob = (c) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('kart'))), 'image/jpeg', 0.93));
const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: `x-btn ${cls}`.trim(), text, onclick });

// Kartı hazırlar ve önizleme penceresinde gösterir. behind: arkada kalan panel (etkisizleşir).
export async function openShare(stage, d, behind) {
  if (document.getElementById('share')) return;
  const back = document.activeElement;
  const text = `${d.text} ${link()}`, name = `voight-kampff-${d.kind}.jpg`;
  let url = null, dead = false;
  const note = h('p', { class: 'note', role: 'status', text: t('share.making') });
  const img = h('img', { alt: t('share.alt', { verdict: d.verdict }), width: W, height: H });
  const row = h('div', { class: 'x-actions' });
  const box = h('div', { id: 'share', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('share.button'), tabindex: '-1' }, img, h('div', { class: 'side' }, note, row));
  const close = () => {
    dead = true; box.remove(); behind.inert = false; removeEventListener('keydown', key, true);
    if (url) setTimeout(() => URL.revokeObjectURL(url), 30000);
    back?.focus?.({ preventScroll: true });
  };
  const key = (e) => { if (e.code === 'Escape') { e.preventDefault(); close(); } if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); };
  addEventListener('keydown', key, true);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  behind.inert = true;
  document.body.append(box); box.focus({ preventScroll: true });
  row.append(btn(t('share.close'), close, 'quiet'));

  let file;
  try {
    const blob = await toBlob(await draw(stage, d));
    if (dead) return;
    file = new File([blob], name, { type: 'image/jpeg' });
    url = URL.createObjectURL(blob);
  } catch (e) { console.warn('[kart]', e); note.textContent = t('share.failed'); return; }
  img.src = url; box.classList.add('ready'); note.textContent = '';

  const save = () => { const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); note.textContent = t('share.saved'); };
  const send = async () => {
    try { await navigator.share({ files: [file], text }); }
    catch (e) { if (e.name !== 'AbortError') save(); } // gömülü sayfada paylaş menüsü kapalı olabilir
  };
  const copy = async () => { try { await navigator.clipboard.writeText(text); note.textContent = t('share.copied'); } catch { note.textContent = text; } };
  const phone = matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] });
  row.prepend(...[phone ? btn(t('share.send'), send, 'main') : null, btn(t('share.save'), save, phone ? '' : 'main'), btn(t('share.copy'), copy)].filter(Boolean));
  row.firstChild.focus({ preventScroll: true });
}
