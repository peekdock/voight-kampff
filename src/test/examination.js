// Sorgucu modunun oturumu: oyuncu elindeki sorulardan seçer, denek cevaplar.
// Deneğin gerçeği (insan / replikant) oyun başında belirlenir ve sadece bedenini
// etkiler; sözleri iki durumda da aynıdır. Bu yüzden yalnızca cevabı okuyan yazı tura atar.
import { clamp } from '../core/rng.js';
import data from '../../data/examiner.json';
import { Interview } from './interview.js';
import { questions, shuffle, isCalm } from './questions.js';
import { applyAnomaly, deviation } from './readings.js';

export const subjects = data.subjects;

// Bu deneğe son oyunlarda sorulanlar desteye girmez. Bir oyunda görülebilecek kartların
// arasında mutlaka bir boş soru vardır: el kitabı onu bir araç olarak anlatır.
// early: gergin denekte boş soru ilk eldedir; onunla başlamak oyuncunun seçimidir.
function makeDeck(rng, asked, SEEN, early) {
  if (early) SEEN = data.hand;
  const deck = shuffle(questions.all.filter((q) => !asked.includes(q.id)), rng);
  if (!deck.slice(0, SEEN).some(isCalm)) {
    const calm = deck.find(isCalm) ?? shuffle(questions.all.filter(isCalm), rng)[0];
    const rest = deck.filter((q) => q !== calm);
    rest.splice(Math.floor(rng.next() * SEEN), 0, calm);
    return rest;
  }
  return deck;
}

const mix = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => mix(v, b[i], k)) : a + (b - a) * k);
const toward = (a, b, k) => Object.fromEntries(Object.entries(a).map(([n, v]) => [n, mix(v, b[n], k)]));

// Vardiyanın kuralları deneğe uygulanır: replikant insana yaklaşır, makine bozulur, denek gerilir.
function harder(s, { blur = 0, anomaly = 1, drift = 1, stress = 0 }) {
  const M = s.machine;
  return {
    ...s, stress: Math.min(0.8, s.stress + stress),
    machine: { initialDrift: M.initialDrift * drift, driftRate: M.driftRate * drift, hiddenDrift: M.hiddenDrift * drift, anomalyRate: M.anomalyRate * anomaly },
    replicant: toward(s.replicant, s.human, blur),
  };
}

export class Examination extends Interview {
  // asked: bu deneğe daha önce sorulan soruların kimlikleri, eskiden yeniye (kayıttaki dizi)
  // rules: vardiyada testin kuralları (shift.js); boşsa tek denekli oyun
  constructor(subject, asked = [], seed, rules = null) {
    super(rules ? harder(subject, rules) : subject, [], seed);
    this.history = asked;
    this.truth = rules?.truth ?? (this.rng.chance(0.5) ? 'human' : 'replicant');
    this.limit = rules?.questions ?? data.questions;
    this.deck = makeDeck(this.rng, asked, this.limit + data.hand - 1, this.subject.nerves);
    this.asked = 0;
    this.pressesLeft = rules?.presses ?? data.presses;
    this.pressCount = 0;
    this.stress = this.subject.stress;
    this.last = null;          // son sorulan soru (üstüne gidilebilir)
  }

  get total() { return this.limit; }
  get done() { return this.asked >= this.total; }
  get hand() { return this.done ? [] : this.deck.slice(0, data.hand); }
  get canPress() { return !!this.last && this.pressesLeft > 0; }

  ask(q) {
    this.deck = this.deck.filter((d) => d !== q);
    this.asked++;
    this.last = q;
    this.history.push(q.id);
    this.history.splice(0, this.history.length - data.questions * 3); // son üç oyun
    const r = this.respond(q, false);
    // boş soru deneği sakinleştirir, yüklü soru gerer
    this.stress = clamp(this.stress + (q.provocation < 0.3 ? -(this.subject.settle ?? 0.3) : q.provocation * 0.06), 0, 1);
    return r;
  }

  press() {
    this.pressesLeft--;
    this.pressCount++;
    const r = this.respond(this.last, true);
    this.stress = clamp(this.stress + 0.25, 0, 1);
    return r;
  }

  respond(q, pressed) {
    const { rng } = this, V = this.subject.vitals, S = this.subject;
    // numb: bu konular deneği etkilemez; tepki söner, insanla replikant birbirine benzer
    const numb = S.numb?.themes.includes(q.theme) ? S.numb : null;
    const P = numb ? { ...toward(S[this.truth], S.human, numb.blur), gain: numb.gain } : S[this.truth];
    const e = this.calib.error(), noise = 1 + this.stress * (S.nerves ?? 0.6);
    let a = (0.25 + q.provocation) * P.gain * (1 + rng.gauss(0, 0.14)) + this.stress * 0.12 + (pressed ? 0.15 : 0);
    a = clamp(a, 0.02, 1.4);
    const couple = clamp(rng.gauss(P.couple[0], P.couple[1] * noise), 0, 1.7);
    // üstüne gidilince hazır cevap biter: replikantın gözü daha da gecikir
    const lag = pressed ? P.lag ?? (this.truth === 'replicant' ? 0.22 : 0) : 0;
    const onset = clamp(rng.gauss(P.onset[0] + lag, P.onset[1] * noise), 0.22, 2.2);
    const rt = clamp(rng.gauss(P.latency[0] * (pressed ? 0.7 : 1), P.latency[1]), 0.5, 5);
    const raw = {
      pupil: V.pupil * (1 + a * 0.3) * (1 + e * 0.01) + rng.gauss(0, 0.03),
      blush: V.blush * (1 + a * 0.4 * couple) * (1 + e * 0.013) + rng.gauss(0, 0.25),
      pulse: V.pulse + a * 12 + this.stress * 7 + e * 0.35 + rng.gauss(0, 1.5),
      resp: V.resp + a * 3.5 + this.stress * 2 + rng.gauss(0, 0.35),
      latency: rt,
      particles: V.particles * (1 + a * 0.16 + rng.gauss(0, 0.04)),
    };
    const anomaly = applyAnomaly(raw, rng, this.subject.machine.anomalyRate);
    const r = {
      n: this.asked, qid: q.id, pair: pressed ? null : q.pair ?? null, pressed,
      score: null, rt, none: false, raw, onset, anomaly, dev: deviation(raw, this.baseline),
    };
    this.readings.push(r);
    return r;
  }

  // Oyuncunun kararı gerçekle karşılaştırılır.
  decide(kind) { return { kind, truth: this.truth, right: kind === this.truth }; }
}
