// Vardiya: bir gecede altı denek, gittikçe zorlaşan testler ve sonuçları olan kararlar.
// Durum düz bir nesnede tutulur (save.data.shift) ve her karardan sonra kaydedilir.
// Bir kararın haberi bir denek sonra gelir: 1. deneğin sonucu, 2. denekten sonra öğrenilir.
import cfg from '../../data/shift.json';
import { rng as makeRng } from '../core/rng.js';
import { subjects } from './examination.js';
import { shuffle } from './questions.js';

export const SIZE = cfg.steps.length, STRIKES = cfg.strikes, DAWN = cfg.dawn;
const wrong = (e) => e.kind !== e.truth;

// Üç yüz iki kez gelir, aynı yüz üst üste gelmez. Gecede 2–4 replikant vardır; sayısı belli olmaz.
function queue(rng) {
  const ids = subjects.map((s) => s.id), a = shuffle(ids, rng);
  let b = shuffle(ids, rng);
  while (b[0] === a[a.length - 1]) b = shuffle(ids, rng);
  const made = 2 + Math.floor(rng.next() * 3);
  const truth = shuffle([...Array(SIZE)].map((_, i) => (i < made ? 'replicant' : 'human')), rng);
  return [...a, ...b].map((id, i) => ({ id, truth: truth[i] }));
}

export class Shift {
  constructor(state) { this.s = state; }

  static start(night, seed = Date.now() & 0xffffff) {
    const rng = makeRng(seed);
    return new Shift({ night, queue: queue(rng), log: [], over: null });
  }
  // Kayıttaki vardiya; bozuk ya da eski biçimliyse yok sayılır.
  static resume(s) {
    const ok = s && Array.isArray(s.queue) && s.queue.length === SIZE && Array.isArray(s.log) && s.queue.every((q) => subjects.some((x) => x.id === q.id));
    return ok ? new Shift(s) : null;
  }

  get step() { return this.s.log.length; }
  get log() { return this.s.log; }
  get over() { return this.s.over; }            // null | 'dawn' | 'suspended'
  get next() { return this.over ? null : this.s.queue[this.step]; }
  get subject() { return subjects.find((x) => x.id === this.next.id); }
  // aynı yüz bu gece daha önce geldi mi
  get again() { return this.log.some((e) => e.id === this.next.id); }
  // haberi gelmiş son karar (en son verilen kararın haberi daha yoldadır)
  get news() { return this.log[this.step - 2] ?? null; }
  get strikes() { return this.log.slice(0, this.over === 'dawn' ? undefined : Math.max(0, this.step - 1)).filter(wrong).length; }
  get right() { return this.log.filter((e) => !wrong(e)).length; }
  get cfg() { return cfg.steps[Math.min(this.step, SIZE - 1)]; }
  get tierBefore() { return cfg.steps[Math.max(0, this.step - 1)].tier; }
  get effect() { const n = this.news; return !n || !wrong(n) ? null : n.truth === 'replicant' ? 'nerves' : 'cut'; }

  // Sıradaki testin kuralları (Examination'a verilir).
  rules() {
    const c = this.cfg, e = this.effect;
    return { ...c, truth: this.next.truth, questions: c.questions - (e === 'cut' ? cfg.cut : 0), stress: e === 'nerves' ? cfg.nerves : 0 };
  }

  // Kararı dosyalar. best: gecenin kartındaki iz için en güçlü okuma.
  file(kind, readings) {
    const { id, truth } = this.next;
    const best = [...readings].sort((a, b) => b.dev.pupil - a.dev.pupil).find((r) => r.anomaly !== 'pupil') ?? readings[0];
    const onset = readings.reduce((s, r) => s + r.onset, 0) / readings.length;
    this.log.push({ id, truth, kind, best: { raw: { pupil: best.raw.pupil }, dev: { pupil: best.dev.pupil, blush: best.dev.blush }, anomaly: best.anomaly, onset } });
    if (this.step >= SIZE) this.s.over = 'dawn';
    else if (this.strikes >= STRIKES) this.s.over = 'suspended';
  }
}
