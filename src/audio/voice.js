// Seslendirme: assets/audio/voice/<dil>/<kimlik>.(ogg|mp3|wav) varsa satırla birlikte çalar.
// Kimlik = metin anahtar yolu, noktalar tireye dönüşür (ör. lines-sit, questions-q1-lines-0).
// Önce oyunun dilindeki kayıt aranır, yoksa İngilizce kayıt çalar (Türkçe altyazıyla,
// filmdeki gibi). Hiç kayıt yoksa hiçbir şey çalmaz.
import { audio } from './engine.js';
import { LANG } from '../core/strings.js';

let current = null, ear = null, bins = null, peak = 0.2, turn = 0;

// Çalan sesin o anki frekansları: ağız hareketi buradan gelir (people.js).
function band(lo, hi) {
  const hz = audio.ctx.sampleRate / ear.fftSize, a = Math.floor(lo / hz), b = Math.ceil(hi / hz);
  let s = 0;
  for (let i = a; i < b; i++) s += bins[i];
  return s / ((b - a) * 255);
}

function dir(id) {
  if (!id || !audio.ready) return null;
  for (const d of [`voice/${LANG}`, 'voice/en']) if (audio.has(d, id)) return d;
  return null;
}

export const voice = {
  has: (id) => !!dir(id),
  // Çalınan sesin süresini (sn) döndürür, yoksa null.
  async play(id) {
    const d = dir(id);
    if (!d) return null;
    const mineTurn = ++turn;
    const buf = await audio.load(d, id);
    if (!buf || mineTurn !== turn) return null; // inerken satır geçildi ya da yenisi başladı
    current?.stop(0.05);
    const mine = current = audio.playBuffer(buf, audio.voice);
    if (!ear) { ear = audio.ctx.createAnalyser(); ear.fftSize = 1024; ear.smoothingTimeConstant = 0.35; bins = new Uint8Array(ear.frequencyBinCount); }
    mine.gain.connect(ear);
    mine.src.onended = () => { mine.gain.disconnect(); if (current === mine) current = null; };
    return buf.duration;
  },
  // Sırası gelecek kaydı önceden indirir; söz altyazıyla aynı anda başlasın.
  preload(id) { const d = dir(id); return d ? audio.load(d, id) : null; },
  // Ağız biçimi 0..1: açıklık, dişlerin arası (s, i) ve yuvarlaklık (o, u). Ses yoksa null.
  mouth() {
    if (!current || !ear) return null;
    ear.getByteFrequencyData(bins);
    const mid = band(300, 3200), hiss = band(3500, 8000), low = band(180, 600), front = band(1400, 2800);
    peak = Math.max(peak * 0.999, mid, 0.2);
    const open = Math.max(0, mid / peak - 0.22) / 0.78;
    return { open, wide: open * Math.min(1, (front + hiss) / (low + 0.05)), round: open * Math.max(0, 1 - (front / (low + 0.05)) * 1.15) };
  },
  stop() { turn++; current?.stop(0.08); current = null; },
};
