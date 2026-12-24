// Oyuncunun sorgusu: sorular, temel, okumalar ve sorgucunun kararı.
// Karar makineden değil, sorgucudan gelir. Sözün kendisi, gözün ve tenin tepkisi,
// gerçek tepki süreleri ve aynı duyguya verilen cevapların tutarlılığı tartılır.
import { rng as makeRng } from '../core/rng.js';
import { Calibration } from './calibration.js';
import { isCalm } from './questions.js';
import { restSample, answerReading, bodySignal } from './readings.js';
import { computeBaseline } from './baseline.js';
import { crossReference } from './crossref.js';

const WORDS = 0.3;                     // sözün ağırlığı; kalanı bedenindir
const HOLLOW = 0.38;                   // iyi bir söz bundan küçük tepkiyle geldiyse ezberdir
const HUMAN = 0.52, REPLICANT = 0.38;  // eşikler; arası belirsiz

export class Interview {
  constructor(subject, list, seed = Date.now() & 0xffff) {
    this.subject = subject;
    this.rng = makeRng(seed);
    this.calib = new Calibration(subject.machine ?? {}, this.rng);
    this.calib.enabled = true;
    this.list = list;
    this.rest = [];
    this.baseline = null;
    this.readings = [];
  }

  get total() { return this.list.length; }

  sampleRest() { this.rest.push(restSample({ subject: this.subject, calib: this.calib, rng: this.rng })); }
  finishBaseline() { this.baseline = computeBaseline(this.rest); return this.baseline; }

  answer(q, option, rt) {
    const r = answerReading({
      subject: this.subject, q, score: option?.score ?? null, heat: option?.heat ?? 0, rt,
      calib: this.calib, rng: this.rng, baseline: this.baseline,
    });
    r.n = this.readings.length + 1;
    r.option = option?.id ?? null;
    r.calm = isCalm(q);
    r.body = bodySignal(r);
    this.readings.push(r);
    return r;
  }

  crossref() { return crossReference(this.readings); }

  // Sorgucunun değerlendirmesi (oyuncuya yalnızca sonuç ve ham veri gösterilir).
  // words, body: 0..1. Boş soruların içeriği sayılmaz, süresi sayılır.
  verdict() {
    const R = this.readings.filter((r) => !r.calm);
    const mean = (f) => R.reduce((s, r) => s + f(r), 0) / R.length;
    const words = mean((r) => (r.score ?? 0) / 2), body = mean((r) => r.body);
    const odd = this.readings.filter((r) => r.none || r.rt < 1.0).length;
    const inconsistent = this.crossref().filter((g) => {
      const s = g.list.map((r) => r.score ?? 0);
      return Math.max(...s) - Math.min(...s) >= 2;
    }).length;
    const hollow = R.filter((r) => r.score === 2 && r.body < HOLLOW).length;
    const eff = words * WORDS + body * (1 - WORDS) - hollow * 0.05 - odd * 0.1 - inconsistent * 0.03;
    const kind = eff >= HUMAN ? 'human' : eff <= REPLICANT ? 'replicant' : 'unsure';
    return { kind, eff, words, body, hollow, odd, inconsistent };
  }

  update(dt) { this.calib.update(dt); }
}
