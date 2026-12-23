// Sorgu sonunda masaya bırakılan kâğıt rapor: temel, okumalar, çapraz referans
// ve sorgucunun damgası. Makine yalnızca ham veriyi verir; damga sorgucunundur.
import { $, h } from './dom.js';
import { t } from '../core/strings.js';
import { questions } from '../test/questions.js';
import { sgn } from '../machine/gauges.js';

const f1 = (v) => v.toFixed(1);
const f2 = (v) => v.toFixed(2);

// Temel, okuma tablosu ve çapraz referans (iki modun raporunda da aynı).
export function readingSections(iv) {
  const C = (k) => t(`report.cols.${k}`), S = (k) => t(`report.short.${k}`);
  const b = iv.baseline;
  const rows = iv.readings.map((r) => h('tr', {},
    h('td', { text: String(r.n).padStart(2, '0') }),
    h('td', { class: 'q', text: questions.short(r.qid) + (r.pressed ? ` (${t('examiner.pressMark')})` : '') }),
    h('td', { text: r.none ? t('report.noAnswer') : `${f2(r.rt)} ${t('units.sec')}` }),
    h('td', { class: r.anomaly === 'pupil' ? 'anom' : null, text: sgn(r.dev.pupil) }),
    h('td', { text: f2(r.onset) }),
    h('td', { class: r.anomaly === 'blush' ? 'anom' : null, text: sgn(r.dev.blush) }),
    h('td', { class: r.anomaly === 'pulse' ? 'anom' : null, text: sgn(r.dev.pulse, 0) }),
    h('td', { class: r.anomaly === 'particles' ? 'anom' : null, text: sgn(r.dev.particles) }),
  ));

  const cross = iv.crossref().map((g) => h('div', { class: 'pairblock' },
    h('p', { class: 'pair' }, `${t(`pairs.${g.pair}`)} `, h('span', { class: 'spread', text: `· ${S('pupil')} ${f1(g.spread)}` })),
    h('p', { class: 'pairline', text: g.list.map((r) => `${questions.short(r.qid)}: ${S('pupil')} ${sgn(r.dev.pupil)} · ${S('blush')} ${sgn(r.dev.blush)} · ${r.none ? '—' : f2(r.rt) + ` ${t('units.sec')}`}`).join('   /   ') }),
  ));

  return [
    h('h3', { text: t('report.baselineTitle') }),
    h('p', { class: 'base', text: b ? `${t('channels.pupil')} ${f2(b.pupil)} ${t('units.mm')} · ${t('channels.blush')} ${f1(b.blush)} · ${t('channels.pulse')} ${Math.round(b.pulse)} · ${t('channels.resp')} ${f1(b.resp)} · ${t('channels.particles')} ${Math.round(b.particles)}` : '—' }),
    h('h3', { text: t('report.readingsTitle') }),
    h('table', {},
      h('thead', {}, h('tr', {}, ['n', 'q', 'rt', 'pupil', 'onset', 'blush', 'pulse', 'particles'].map((k) => h('th', { text: C(k) })))),
      h('tbody', {}, rows)),
    cross.length ? h('h3', { text: t('report.crossTitle') }) : null,
    cross.length ? h('p', { class: 'hint', text: t('report.crossHint') }) : null,
    ...cross,
  ];
}

export const result = {
  el: $('#result'),

  show(iv, verdict, { onAgain, onMenu } = {}) {
    const again = h('button', { type: 'button', class: 'btn', text: t('report.again'), onclick: () => onAgain?.() });
    this.paper([
      h('h2', { id: 'result-title', text: t('report.title') }),
      h('dl', { class: 'meta' },
        h('dt', { text: t('report.subject') }), h('dd', { text: t('hud.subject', { n: iv.subject.number }) }),
        h('dt', { text: t('report.operator') }), h('dd', { text: t('report.operatorName') }),
        h('dt', { text: t('report.date') }), h('dd', { text: t('brand.era') }),
      ),
      ...readingSections(iv),
      h('h3', { text: t('report.decisionTitle') }),
      h('p', { class: 'hint', text: t('report.decisionHint') }),
      h('div', { class: 'actions' }, again,
        h('button', { type: 'button', class: 'btn', text: t('report.menu'), onclick: () => onMenu?.() })),
      h('div', { class: `stamped ${verdict.kind}`, text: t(`report.stamp.${verdict.kind}`) }),
    ]);
    again.focus({ preventScroll: true });
  },

  // Kâğıdı içeriğiyle masaya koyar (açıksa yenisiyle değiştirir).
  paper(kids) {
    clearTimeout(this.hideTimer);
    this.el.replaceChildren(h('article', { class: 'paper', tabindex: '-1' }, kids));
    this.el.hidden = false;
    requestAnimationFrame(() => this.el.classList.add('on'));
    this.el.firstElementChild.focus({ preventScroll: true });
  },

  hide() {
    this.el.classList.remove('on');
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => { this.el.hidden = true; }, 600);
  },
};
