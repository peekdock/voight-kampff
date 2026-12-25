// Sahnenin üstündeki tam ekran paneller. Sorgucu modu: teşhis odası (denek seçimi), karar
// paneli ve mühürlü kayıt. Denek modu: sorgu raporu.
// Arka planda 3B sahne canlıdır; buradaki paneller onun üstünde durur ve kamerayı
// panelin kapladığı yere göre kaydırır. 3B yüklenemezse portreler kullanılır.
import { h } from './dom.js';
import { t, LANG } from '../core/strings.js';
import { save } from '../core/save.js';
import { assets } from '../core/assets.js';
import { bus } from '../core/events.js';
import { subjects } from '../test/examination.js';
import { readingsChart, readingSections } from './readings.js';
import { sfx } from '../audio/sfx.js';
import { openShare } from './sharecard.js';
import { SIZE, STRIKES, DAWN } from '../test/shift.js';

const X = (k, vars) => t(`examiner.${k}`, vars);
const S = (s, k) => X(`subjects.${s.id}.${k}`);
const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: `x-btn ${cls}`.trim(), text, onclick });
const portrait = (s, cls) => h('img', { class: cls, src: assets.image('images/people', `${s.id}-portrait`) ?? '', alt: '', draggable: 'false' });
const rawNumbers = (iv) => h('details', { class: 'x-raw' }, h('summary', { text: X('numbers') }), readingSections(iv));
// panel geniş ekranda sağda, telefonda altta; sahne kalan yere kadrajlanır
const beside = (stage) => (r) => stage.rig.setPanel(innerWidth >= 900 ? { side: r.width / innerWidth, top: 0, bottom: 0 } : { side: 0, top: 0, bottom: r.height });

const root = h('div', { id: 'examiner', hidden: true });
document.body.append(root);
let cleanup = [], hideTimer = 0;

function open(cls, kids, label) {
  clearTimeout(hideTimer);
  close();
  root.className = cls;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', label);
  root.replaceChildren(...kids.filter(Boolean));
  root.hidden = false;
  void root.offsetWidth; // başlangıç hâli işlensin, geçiş oradan başlasın
  root.classList.add('on');
}
function close() { cleanup.forEach((f) => f()); cleanup = []; }

// Panelin boyu değiştikçe (içerik, ekran dönmesi) sahnenin kadrajı da değişir.
function track(el, fn) {
  const run = () => fn(el.getBoundingClientRect());
  const ro = new ResizeObserver(run);
  ro.observe(el); addEventListener('resize', run);
  cleanup.push(() => { ro.disconnect(); removeEventListener('resize', run); });
  run();
}

// Sorgucu neye baktı (interview.verdict): cevapların içeriği, hızı ve tutarlılığı.
function examinerNotes(iv, v) {
  const n = iv.total, none = iv.readings.filter((r) => r.none).length, fast = v.odd - none;
  const w = v.words, b = v.body;
  const tone = v.hollow > 2 ? 'recited' : b >= 0.5 ? (w >= 0.55 ? 'warm' : w <= 0.4 ? 'betrayed' : 'mixed') : b < 0.42 && w <= 0.45 ? 'cold' : 'mixed';
  return [
    t(`report.why.${tone}`),
    fast > 1 ? t('report.why.fast', { n: fast, total: n }) : '',
    none > 1 ? t('report.why.none', { n: none, total: n }) : '',
    v.inconsistent ? t('report.why.split') : '',
  ].filter(Boolean);
}

export const casefile = {
  loading() { open('wait', [h('p', { class: 'x-wait', text: X('loading') })], X('filesTitle')); },

  // Teşhis odası. Duvarın önünde üç kişi durur, ötekiler sağdaki düğmeyle gelir (telefonda altı portre birden).
  // Seçim ışığı taşır; "İçeri al" deneği odaya çağırır.
  list(stage, { onOpen, onBack, first = 0 }) {
    const L = stage.view === 'lineup' ? stage.lineup : null;
    let sel = -1, manual = false, gone = false, group = Math.floor(first / 3);
    const tabs = subjects.map((s, i) => h('button', {
      type: 'button', class: 'x-tab', onclick: () => pick(i),
      onpointerenter: () => { if (L) L.hover = i % 3; }, onpointerleave: () => { if (L) L.hover = -1; },
    }, portrait(s, 'face'), h('span', { class: 'no', text: s.number }), h('span', { class: 'nm', text: S(s, 'name') })));
    const groups = Math.ceil(subjects.length / 3), of = (g) => subjects.slice(g * 3, g * 3 + 3);
    const more = h('button', { type: 'button', class: 'x-more', onclick: () => pick(((group + 1) % groups) * 3) });
    const body = h('div', { class: 'x-file' });
    const call = btn(X('open'), () => { if (!gone) { gone = true; root.classList.remove('on'); onOpen(subjects[sel], sel); } }, 'main');
    const book = btn(X('manual'), () => { manual = !manual; draw(); });
    const panel = h('section', { class: 'x-panel' }, body, h('div', { class: 'x-actions' }, call, book, btn(X('back'), () => { if (!gone) { gone = true; onBack(); } }, 'quiet')));

    function draw() {
      const s = subjects[sel], rec = save.data.examiner?.[s.id];
      book.textContent = X(manual ? 'manualClose' : 'manual');
      book.setAttribute('aria-pressed', String(manual));
      body.classList.toggle('manual', manual);
      body.replaceChildren(...(manual ? [
        h('h3', { text: X('notesTitle') }), h('ul', {}, X('notes').map((n) => h('li', { text: n }))),
      ] : [
        h('div', { class: 'x-id' },
          h('p', { class: 'x-kick', text: t('hud.subject', { n: s.number }) }),
          h('h2', { text: S(s, 'name') }),
          h('p', { class: 'x-facts' }, h('span', { text: S(s, 'age') }), h('span', { text: S(s, 'job') })),
          h('p', { class: `x-rec ${!rec ? '' : rec.last ? 'right' : 'wrong'}`, text: X(`record.${!rec ? 'none' : rec.last ? 'right' : 'wrong'}`) })),
        h('p', { class: 'x-note', text: S(s, 'file') }),
      ]));
    }
    function pick(i, quiet = false) {
      i = (i + subjects.length) % subjects.length;
      if (gone || (i === sel && !manual)) return;
      if (i !== sel && !quiet) sfx.play('relay');
      sel = i; manual = false;
      if (L) {
        L.sel = i % 3; L.hover = -1;
        const g = Math.floor(i / 3);
        if (g !== group) { group = g; stage.showLineup(of(g).map((s) => s.id)).catch((e) => console.warn('[denekler]', e)); }
        const next = of((g + 1) % groups);
        more.replaceChildren(...next.map((s) => portrait(s, 'face')), h('span', { text: X('filesMore', { n: next.length }) }));
        tabs.forEach((b, k) => b.classList.toggle('other', Math.floor(k / 3) !== g));
      }
      tabs.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      draw();
    }

    open(`list${L ? '' : ' flat'}`, [
      h('header', { class: 'x-head' }, h('h1', { text: X('filesTitle') }), h('p', { text: X('filesHint') })),
      h('div', { class: 'x-tabs', style: { '--n': subjects.length } }, tabs), L && groups > 1 ? more : null, panel,
    ], X('filesTitle'));
    pick(first, true);

    track(panel, (r) => {
      root.style.setProperty('--panel', `${r.height}px`);
      if (L) { L.panel = r.height / innerHeight; L.frame(); root.classList.toggle('single', L.single); root.style.setProperty('--gap', `${L.gapPx}px`); }
    });
    // ok tuşları, 1–6 ve parmakla kaydırma
    const key = (e) => { if (e.code === 'ArrowLeft') pick(sel - 1); else if (e.code === 'ArrowRight') pick(sel + 1); };
    let x0 = null;
    const down = (e) => { x0 = e.clientX; };
    const up = (e) => { if (x0 != null && e.pointerType !== 'mouse' && Math.abs(e.clientX - x0) > 40) pick(sel + (e.clientX < x0 ? 1 : -1)); x0 = null; };
    addEventListener('keydown', key); root.addEventListener('pointerdown', down); root.addEventListener('pointerup', up);
    const off = bus.on('input', ({ action, index }) => { if (action === 'choice' && index < subjects.length) pick(index); });
    cleanup.push(() => { off(); removeEventListener('keydown', key); root.removeEventListener('pointerdown', down); root.removeEventListener('pointerup', up); });
    call.focus({ preventScroll: true });
  },

  // Denek karşında oturur, okumalar yanında; kararı oyuncu verir.
  decide(stage, iv, { onDecide }) {
    let sent = false;
    const s = iv.subject;
    const pick = (kind) => { if (!sent) { sent = true; root.classList.remove('on'); onDecide(kind); } };
    const panel = h('section', { class: 'x-panel', tabindex: '-1' },
      h('div', { class: 'x-id row' }, stage.seated ? null : portrait(s, 'thumb'),
        h('div', {}, h('p', { class: 'x-kick', text: `${t('hud.subject', { n: s.number })} · ${S(s, 'age')} · ${S(s, 'job')}` }), h('h2', { text: S(s, 'name') }))),
      h('p', { class: 'x-note', text: S(s, 'file') }),
      readingsChart(iv),
      rawNumbers(iv),
      h('div', { class: 'x-verdict' },
        h('p', { text: X('decideHint') }),
        h('div', { class: 'x-actions' },
          btn(t('report.stamp.human'), () => pick('human'), 'big'),
          btn(t('report.stamp.replicant'), () => pick('replicant'), 'big'))));
    open('decide', [panel], X('decideTitle'));
    track(panel, beside(stage));
    panel.focus({ preventScroll: true });
  },

  // Denek modunun sonu: sorgucunun kararı, nedeni ve okumalar. Karar sesle birlikte belirir.
  report(stage, iv, v, { onAgain, onMenu }) {
    const share = btn(t('share.button'), () => openShare(stage, {
      kind: v.kind, verdict: t(`report.stamp.${v.kind}`), kicker: t('share.kicker'), line: examinerNotes(iv, v)[0], subject: t('hud.subject', { n: iv.subject.number }),
      ask: t('share.ask'), text: t(`share.text.${v.kind}`), readings: iv.readings, baseline: iv.baseline,
    }, root));
    const panel = h('section', { class: `x-panel ${v.kind}`, tabindex: '-1' },
      h('header', { class: 'x-top' },
        h('p', { class: 'x-kick', text: `${t('report.title')} · ${t('hud.subject', { n: iv.subject.number })} · ${t('brand.era')}` }),
        h('h2', { class: 'truth', text: t(`report.stamp.${v.kind}`) }),
        h('p', { class: 'x-out', text: examinerNotes(iv, v).join(' ') }),
        h('p', { class: 'x-hint', text: t('report.decisionHint') })),
      readingsChart(iv, { times: true }),
      rawNumbers(iv),
      h('div', { class: 'x-actions' }, btn(t('report.again'), onAgain, 'main'), share, btn(t('report.menu'), onMenu, 'quiet')));
    open('report', [panel], t('report.title'));
    track(panel, beside(stage));
    panel.focus({ preventScroll: true });
  },

  // Mühürlü kayıt: satırlar sırayla belirir (examiner.css); göz parıltısını çağıran başlatır.
  reveal(stage, iv, v, { onAgain, onFiles, onMenu }) {
    const recs = Object.values(save.data.examiner ?? {});
    const total = recs.reduce((s, r) => s + r.played, 0), right = recs.reduce((s, r) => s + r.right, 0);
    const again = btn(X('again'), onAgain);
    const share = btn(t('share.button'), () => openShare(stage, {
      kind: v.truth, verdict: t(`report.stamp.${v.kind}`), kicker: `${t('share.mine')} · ${S(iv.subject, 'name').toLocaleUpperCase(LANG)}`, line: t(`share.line.${v.kind}_${v.truth}`),
      subject: t('hud.subject', { n: iv.subject.number }), ask: t('share.askMine'), text: t(`share.${v.right ? 'right' : 'wrong'}`, { name: S(iv.subject, 'name') }),
      readings: iv.readings, baseline: iv.baseline,
    }, root));
    const panel = h('section', { class: `x-panel ${v.truth}` },
      stage.seated ? null : portrait(iv.subject, 'thumb'),
      h('p', { class: 'x-kick', text: `${X('openedTitle')} · ${iv.subject.number} · ${S(iv.subject, 'name')}` }),
      h('h2', { class: 'truth', text: X(`truth.${v.truth}`) }),
      h('p', { class: `x-call ${v.right ? 'right' : 'wrong'}`, text: X(v.right ? 'callRight' : 'callWrong', { kind: t(`report.stamp.${v.kind}`) }) }),
      h('p', { class: 'x-out', text: X(`outcome.${v.kind}_${v.truth}`) }),
      h('p', { class: 'x-why', text: X(`subjects.${iv.subject.id}.why.${v.truth}`) }),
      h('p', { class: 'x-score', text: X('score', { right, total }) }),
      h('div', { class: 'x-actions' }, btn(X('files'), onFiles, 'main'), again, share, btn(X('back'), onMenu, 'quiet')));
    open('reveal', [panel], X('openedTitle'));
    track(panel, (r) => stage.rig.setPanel({ side: 0, top: 0, bottom: Math.min(innerHeight * 0.56, r.height * 0.86) }));
  },

  // Vardiya masası: son haber, onun sonucu, sıradaki dosya ve testin kuralları.
  desk(stage, shift, { onNext, onMenu }) {
    const W = (k, v) => X(`shift.${k}`, v), s = shift.subject, c = shift.cfg, r = shift.rules(), n = shift.news;
    const name = (id) => X(`subjects.${id}.name`);
    const pick = (list) => list[(shift.s.night + shift.step) % list.length];
    const tier = shift.step && shift.cfg.tier !== shift.tierBefore ? W(`tier.${c.tier}`) : null;
    let sent = false;
    const once = (f) => () => { if (!sent) { sent = true; root.classList.remove('on'); f(); } };
    const go = btn(W('call'), once(onNext), 'main');
    const panel = h('section', { class: 'x-panel', tabindex: '-1' },
      h('header', { class: 'x-top' },
        h('p', { class: 'x-kick', text: `${W('title', { n: shift.s.night })} · ${c.time}` }),
        h('p', { class: 'x-pips', role: 'img', 'aria-label': W('progress', { n: shift.step + 1, total: SIZE }) },
          [...Array(SIZE)].map((_, i) => h('i', { class: i < shift.step ? 'done' : i === shift.step ? 'now' : '' })),
          h('span', { text: W('progress', { n: shift.step + 1, total: SIZE }) }))),
      h('div', { class: `x-news ${shift.effect ? 'bad' : ''}` },
        h('p', { class: 'x-out', text: !shift.step ? pick(W('start')) : !n ? W('waiting') : pick(W(`news.${n.kind}_${n.truth}`, { name: name(n.id) })) }),
        shift.effect ? h('p', { class: 'x-effect', text: W(`effect.${shift.effect}`) }) : null,
        h('p', { class: 'x-marks' }, h('span', { text: W('strikes') }), [...Array(STRIKES)].map((_, i) => h('i', { class: i < shift.strikes ? 'on' : '' })), h('b', { text: `${shift.strikes} / ${STRIKES}` }))),
      h('div', { class: 'x-next' },
        h('div', { class: 'x-id row' }, portrait(s, 'thumb'), h('div', {},
          h('p', { class: 'x-kick', text: `${W('next')} · ${t('hud.subject', { n: s.number })}` }),
          h('h2', { text: name(s.id) }),
          h('p', { class: 'x-facts' }, h('span', { text: S(s, 'age') }), h('span', { text: S(s, 'job') })))),
        shift.again ? h('p', { class: 'x-twin', text: W('again') }) : null,
        h('p', { class: 'x-note', text: S(s, 'file') }),
        tier ? h('p', { class: 'x-tier', text: tier }) : null,
        h('p', { class: 'x-rule', text: W(r.presses > 1 ? 'rule' : 'ruleOne', { q: r.questions, p: r.presses }) })),
      h('details', { class: 'x-raw' }, h('summary', { text: X('manual') }), h('ul', {}, X('notes').map((k) => h('li', { text: k })))),
      h('div', { class: 'x-actions' }, go, btn(W('later'), once(onMenu), 'quiet')));
    open('desk', [panel], W('title', { n: shift.s.night }));
    track(panel, beside(stage));
    go.focus({ preventScroll: true });
  },

  // Sabah raporu: gecenin dosyaları sırayla açılır.
  dawn(stage, shift, { best, onNew, onMenu }) {
    const W = (k, v) => X(`shift.${k}`, v), L = shift.log, n = L.length, right = shift.right, out = shift.over === 'suspended';
    const count = (kind, truth) => L.filter((e) => e.kind === kind && e.truth === truth).length;
    const free = count('human', 'replicant'), lost = count('replicant', 'human');
    const rank = out ? 'out' : right === SIZE ? 'all' : right >= SIZE - 2 ? 'good' : 'poor';
    const toll = [free ? W(free > 1 ? 'free' : 'freeOne', { n: free }) : '', lost ? W(lost > 1 ? 'lost' : 'lostOne', { n: lost }) : ''].filter(Boolean).join(' ');
    let sent = false;
    const once = (f) => () => { if (!sent) { sent = true; f(); } };
    const share = btn(t('share.button'), () => openShare(stage, {
      kind: out ? 'replicant' : 'human', verdict: `${right} / ${n}`, kicker: W('cardKicker', { n: shift.s.night }), line: toll || W('clean'),
      subject: out ? W('cardOut') : DAWN, ask: t('share.askMine'), text: W(out ? 'textOut' : 'text', { right, total: n }), readings: L.map((e) => ({ ...e.best, none: false })), baseline: null,
    }, root));
    const panel = h('section', { class: `x-panel ${rank}`, tabindex: '-1' },
      h('header', { class: 'x-top' },
        h('p', { class: 'x-kick', text: `${W('title', { n: shift.s.night })} · ${out ? shift.cfg.time : DAWN}` }),
        h('h2', { class: 'truth', text: W('score', { right, total: n }) }),
        h('p', { class: 'x-out', text: W(`rank.${rank}`) }),
        toll ? h('p', { class: 'x-hint', text: toll }) : null),
      h('ol', { class: 'x-log' }, L.map((e, i) => {
        const s = subjects.find((k) => k.id === e.id), ok = e.kind === e.truth;
        return h('li', { class: ok ? 'right' : 'wrong', style: { '--i': i } }, portrait(s, 'thumb'),
          h('div', {}, h('b', { text: S(s, 'name') }), h('span', { text: W('stamped', { kind: t(`report.stamp.${e.kind}`) }) })),
          h('div', { class: 'open' }, h('b', { text: t(`report.stamp.${e.truth}`) }), h('span', { text: W(ok ? 'ok' : 'no') })));
      })),
      h('p', { class: 'x-score', text: W('best', { n: best, total: SIZE }) }),
      h('div', { class: 'x-actions' }, btn(W('new'), once(onNew), 'main'), share, btn(X('back'), once(onMenu), 'quiet')));
    open('dawn', [panel], W('title', { n: shift.s.night }));
    track(panel, beside(stage));
    panel.focus({ preventScroll: true });
  },

  // Kamera kadrajı burada bozulmaz (ekran henüz kararmamış olabilir); sıradaki sahne sıfırlar.
  hide() {
    close();
    root.classList.remove('on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { root.hidden = true; root.replaceChildren(); }, 600);
  },
};
