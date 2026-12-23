// Sorgucu modunun ekranları: teşhis odası (denek seçimi), karar paneli ve mühürlü kayıt.
// Arka planda 3B sahne canlıdır; buradaki paneller onun üstünde durur ve kamerayı
// panelin kapladığı yere göre kaydırır. 3B yüklenemezse portreler kullanılır.
import { h } from './dom.js';
import { t } from '../core/strings.js';
import { save } from '../core/save.js';
import { assets } from '../core/assets.js';
import { bus } from '../core/events.js';
import { subjects } from '../test/examination.js';
import { questions } from '../test/questions.js';
import { readingSections } from './result.js';
import { sgn } from '../machine/gauges.js';
import { sfx } from '../audio/sfx.js';

const X = (k, vars) => t(`examiner.${k}`, vars);
const S = (s, k) => X(`subjects.${s.id}.${k}`);
const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: `x-btn ${cls}`.trim(), text, onclick });
const portrait = (s, cls) => h('img', { class: cls, src: assets.image('images/people', `${s.id}-portrait`) ?? '', alt: '', draggable: 'false' });
const whole = (v) => sgn(Math.round(v) || 0, 0); // −0 yazmasın
const DELAY_MAX = 2, LIVING = 0.5; // sn; ikincisi el kitabındaki "yarım saniye"

const root = h('div', { id: 'examiner', hidden: true });
document.body.append(root);
let cleanup = [], hideTimer = 0;

function open(cls, kids, label) {
  clearTimeout(hideTimer);
  close();
  root.className = cls;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', label);
  root.replaceChildren(...kids);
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

// ---- okumaların grafiği: her satır bir cevap; solda gözün gecikmesi, sağda göz ve kızarma ----
function readingsChart(iv) {
  const rs = iv.readings;
  const top = Math.max(12, ...rs.map((r) => Math.max(r.dev.pupil, r.dev.blush)));
  const w = (v) => `${Math.max(0, Math.min(1, v / top)) * 100}%`;
  const mean = rs.reduce((s, r) => s + r.onset, 0) / rs.length;
  return h('div', { class: 'x-chart' },
    h('div', { class: 'x-row x-cols' },
      h('span', { class: 'q' }),
      h('span', { class: 'delay' }, h('b', { text: X('chart.delay') }), 
        h('small', { class: 'legend' }, h('i', { class: 'k ref' }), `${LIVING} ${t('units.sec')}`, h('span', { text: X('chart.delayHint', { v: mean.toFixed(2) }) }))),
      h('span', { class: 'react' }, h('b', { text: X('chart.react') }),
        h('small', { class: 'legend' }, h('i', { class: 'k eye' }), X('chart.eye'), h('i', { class: 'k skin' }), X('chart.skin')))),
    rs.map((r, k) => h('div', { class: 'x-row', style: { '--i': k } },
      h('span', { class: 'q' }, questions.short(r.qid), r.pressed ? h('em', { text: X('pressMark') }) : null),
      h('span', { class: 'delay' },
        h('span', { class: 'track', style: { '--ref': `${(LIVING / DELAY_MAX) * 100}%` } },
          h('i', { class: 'dot', style: { left: `${Math.min(1, r.onset / DELAY_MAX) * 100}%` } })),
        h('span', { class: 'v', text: `${r.onset.toFixed(2)} ${t('units.sec')}` })),
      h('span', { class: 'react' },
        h('span', { class: 'bars' },
          h('i', { class: 'bar eye', style: { width: w(r.dev.pupil) } }), h('i', { class: 'bar skin', style: { width: w(r.dev.blush) } })),
        h('span', { class: 'v', text: `${whole(r.dev.pupil)} / ${whole(r.dev.blush)} %` })))));
}

export const casefile = {
  loading() { open('wait', [h('p', { class: 'x-wait', text: X('loading') })], X('filesTitle')); },

  // Teşhis odası. Seçim ışığı taşır; "İçeri al" deneği odaya çağırır.
  list(stage, { onOpen, onBack, first = 0 }) {
    const L = stage.view === 'lineup' ? stage.lineup : null;
    let sel = -1, manual = false, gone = false;
    const tabs = subjects.map((s, i) => h('button', {
      type: 'button', class: 'x-tab', onclick: () => pick(i),
      onpointerenter: () => { if (L) L.hover = i; }, onpointerleave: () => { if (L) L.hover = -1; },
    }, portrait(s, 'face'), h('span', { class: 'no', text: s.number }), h('span', { class: 'nm', text: S(s, 'name') })));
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
      if (L) L.sel = i;
      tabs.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
      draw();
    }

    open(`list${L ? '' : ' flat'}`, [
      h('header', { class: 'x-head' }, h('h1', { text: X('filesTitle') }), h('p', { text: X('filesHint') })),
      h('div', { class: 'x-tabs' }, tabs), panel,
    ], X('filesTitle'));
    pick(first, true);

    track(panel, (r) => {
      root.style.setProperty('--panel', `${r.height}px`);
      if (L) { L.panel = r.height / innerHeight; L.frame(); root.classList.toggle('single', L.single); root.style.setProperty('--gap', `${L.gapPx}px`); }
    });
    // ok tuşları, 1–3 ve parmakla kaydırma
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
      h('details', { class: 'x-raw' }, h('summary', { text: X('numbers') }), readingSections(iv)),
      h('div', { class: 'x-verdict' },
        h('p', { text: X('decideHint') }),
        h('div', { class: 'x-actions' },
          btn(t('report.stamp.human'), () => pick('human'), 'big'),
          btn(t('report.stamp.replicant'), () => pick('replicant'), 'big'))));
    open('decide', [panel], X('decideTitle'));
    track(panel, (r) => stage.rig.setPanel(innerWidth >= 900 ? { side: r.width / innerWidth, top: 0, bottom: 0 } : { side: 0, top: 0, bottom: r.height }));
    panel.focus({ preventScroll: true });
  },

  // Mühürlü kayıt: satırlar sırayla belirir (examiner.css); göz parıltısını çağıran başlatır.
  reveal(stage, iv, v, { onAgain, onFiles, onMenu }) {
    const recs = Object.values(save.data.examiner ?? {});
    const total = recs.reduce((s, r) => s + r.played, 0), right = recs.reduce((s, r) => s + r.right, 0);
    const again = btn(X('again'), onAgain);
    const panel = h('section', { class: `x-panel ${v.truth}` },
      stage.seated ? null : portrait(iv.subject, 'thumb'),
      h('p', { class: 'x-kick', text: `${X('openedTitle')} · ${iv.subject.number} · ${S(iv.subject, 'name')}` }),
      h('h2', { class: 'truth', text: X(`truth.${v.truth}`) }),
      h('p', { class: `x-call ${v.right ? 'right' : 'wrong'}`, text: X(v.right ? 'callRight' : 'callWrong', { kind: t(`report.stamp.${v.kind}`) }) }),
      h('p', { class: 'x-out', text: X(`outcome.${v.kind}_${v.truth}`) }),
      h('p', { class: 'x-why', text: X(`subjects.${iv.subject.id}.why.${v.truth}`) }),
      h('p', { class: 'x-score', text: X('score', { right, total }) }),
      h('div', { class: 'x-actions' }, btn(X('files'), onFiles, 'main'), again, btn(X('back'), onMenu, 'quiet')));
    open('reveal', [panel], X('openedTitle'));
    track(panel, (r) => stage.rig.setPanel({ side: 0, top: 0, bottom: Math.min(innerHeight * 0.56, r.height * 0.86) }));
  },

  // Kamera kadrajı burada bozulmaz (ekran henüz kararmamış olabilir); sıradaki sahne sıfırlar.
  hide() {
    close();
    root.classList.remove('on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { root.hidden = true; root.replaceChildren(); }, 600);
  },
};
