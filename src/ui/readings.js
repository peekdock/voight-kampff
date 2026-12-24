// Bir sorgunun okumaları: grafik (karar ekranı ve rapor) ve bütün rakamların dökümü.
// Makine yalnızca ham veriyi verir; yorum sorgucunundur.
import { h } from './dom.js';
import { t } from '../core/strings.js';
import { questions } from '../test/questions.js';
import { sgn } from '../machine/gauges.js';

const X = (k, vars) => t(`examiner.${k}`, vars);
const DELAY_MAX = 2, LIVING = 0.5; // sn; ikincisi el kitabındaki "yarım saniye"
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

// Okumaların grafiği: her satır bir cevap; solda gözün gecikmesi, sağda göz ve kızarma.
// times: sorunun altında cevabın kaç saniyede geldiği de yazar (denek oyuncuyken).
export function readingsChart(iv, { times = false } = {}) {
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
      h('span', { class: 'q' }, questions.short(r.qid),
        r.pressed ? h('em', { text: X('pressMark') }) : null,
        times ? h('em', { text: r.none ? t('report.noAnswer') : t('report.answered', { v: f2(r.rt) }) }) : null,
        r.anomaly ? h('em', { class: 'anom', text: t('report.anomaly') }) : null),
      h('span', { class: 'delay' },
        h('span', { class: 'track', style: { '--ref': `${(LIVING / DELAY_MAX) * 100}%` } },
          h('i', { class: 'dot', style: { left: `${Math.min(1, r.onset / DELAY_MAX) * 100}%` } })),
        h('span', { class: 'v', text: `${r.onset.toFixed(2)} ${t('units.sec')}` })),
      h('span', { class: 'react' },
        h('span', { class: 'bars' },
          h('i', { class: 'bar eye', style: { width: w(r.dev.pupil) } }), h('i', { class: 'bar skin', style: { width: w(r.dev.blush) } })),
        h('span', { class: 'v', text: `${sgn(r.dev.pupil, 0)} / ${sgn(r.dev.blush, 0)} %` })))));
}
