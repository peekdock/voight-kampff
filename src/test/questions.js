// Soru deposu: 35 soru, her oyunda 7'si. Sorular 5 ellik bir desteye bölünür ve deste
// bitene kadar hiçbiri tekrar etmez; yeni deste de son iki oyunun sorularıyla başlamaz.
import data from '../../data/questions.json';
import { t, lines } from '../core/strings.js';

const byId = new Map(data.questions.map((q) => [q.id, q]));
const N = data.perGame;

export function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const isCalm = (q) => q.theme === 'notr'; // boş soru: karara girmez

// Bir elin kusurları: hayvan yığılması, birden çok boş soru, aynı duyguyu iki kez yoklayan
// en az iki çiftin olmaması ve yeni sorulmuş sorular.
function flaws(hand, recent) {
  const n = (f) => hand.filter(f).length;
  const cores = {};
  for (const id of hand) { const p = byId.get(id).pair; if (p) cores[p] = (cores[p] ?? 0) + 1; }
  const pairs = Object.values(cores).filter((c) => c > 1).length;
  return Math.max(0, n((id) => byId.get(id).theme === 'hayvan') - 3) + Math.max(0, n((id) => isCalm(byId.get(id))) - 1)
    + Math.max(0, 2 - pairs) + 3 * n((id) => recent.includes(id));
}

// recent: son sorulanlar, eskiden yeniye. Yeni oyuncunun ilk eli kaplumbağayla açılır.
function makeBag(rng, recent) {
  const ids = shuffle([...byId.keys()], rng);
  const near = [recent, recent.slice(-N)]; // 1. el son iki oyundan, 2. el son oyundan uzak durur
  const cost = (k) => flaws(ids.slice(k * N, k * N + N), near[k] ?? []);
  if (!recent.length) { const i = ids.indexOf(data.first); [ids[0], ids[i]] = [ids[i], ids[0]]; }
  const hands = ids.length / N | 0;
  const costs = Array.from({ length: hands }, (_, k) => cost(k));
  // rastgele değiş tokuş: iki eli birlikte kötüleştirmeyen her değişim kalır, kusur bitince durur
  for (let s = 0; s < 6000 && costs.some(Boolean); s++) {
    const i = Math.floor(rng.next() * ids.length), j = Math.floor(rng.next() * ids.length);
    const a = i / N | 0, b = j / N | 0;
    if (a === b || a >= hands || b >= hands || (!recent.length && (!i || !j))) continue;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const ca = cost(a), cb = cost(b);
    if (ca + cb > costs[a] + costs[b]) [ids[i], ids[j]] = [ids[j], ids[i]];
    else { costs[a] = ca; costs[b] = cb; }
  }
  return Array.from({ length: hands }, (_, k) => {
    const hand = ids.slice(k * N, k * N + N);
    // oyun boş soruyla açılmaz
    const c = isCalm(byId.get(hand[0])) ? 1 + Math.floor(rng.next() * (N - 1)) : 0;
    [hand[0], hand[c]] = [hand[c], hand[0]];
    return hand;
  });
}

const valid = (h) => Array.isArray(h) && h.length === N && h.every((id) => byId.has(id));

export const questions = {
  timeLimit: data.timeLimit,
  all: data.questions,
  get: (id) => byId.get(id),
  // Sıradaki el. store: kayıt ({ bag, asked }). El, ilk sorusu sorulunca harcanır (spend):
  // girişte sayfayı yenileyen oyuncu soru kaybetmez.
  deal(store, rng) {
    if (!valid(store.bag?.[0])) store.bag = makeBag(rng, (store.asked ?? []).filter((id) => byId.has(id)));
    return store.bag[0].map((id) => byId.get(id));
  },
  // Kayıt arada sıfırlanmış olabilir: deste yoksa yalnızca sorulanlar yazılır.
  spend(store, list) {
    store.bag?.shift();
    store.asked = [...(store.asked ?? []), ...list.map((q) => q.id)].slice(-2 * N);
  },
  options(q, rng) {
    return shuffle(q.options, rng).map((o) => ({ ...o, text: t(`questions.${q.id}.options.${o.id}`) }));
  },
  lines: (id) => lines(`questions.${id}.lines`),
  prompt: (id) => t(`questions.${id}.prompt`),
  short: (id) => t(`questions.${id}.short`),
};
