// Sorgucu modunun kâğıtları: bekleyen deneklerin dosyaları, karar formu ve mühürlü kayıt.
// Sorgu raporuyla aynı kapta (#result) ve aynı kâğıt görünümündedir.
import { h } from './dom.js';
import { t } from '../core/strings.js';
import { save } from '../core/save.js';
import { subjects } from '../test/examination.js';
import { result, readingSections } from './result.js';

const X = (k, vars) => t(`examiner.${k}`, vars);
const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: `btn ${cls}`.trim(), text, onclick });

function meta(s) {
  const S = `subjects.${s.id}`;
  return h('dl', { class: 'meta' },
    h('dt', { text: t('report.subject') }), h('dd', { text: `${s.number} · ${X(`${S}.name`)}` }),
    h('dt', { text: X('age') }), h('dd', { text: X(`${S}.age`) }),
    h('dt', { text: X('job') }), h('dd', { text: X(`${S}.job`) }),
    h('dt', { text: X('state') }), h('dd', { text: X(`${S}.file`) }));
}

export const casefile = {
  list({ onOpen, onBack }) {
    const files = subjects.map((s) => {
      const rec = save.data.examiner?.[s.id];
      return h('section', { class: 'file' },
        meta(s),
        h('div', { class: 'file-foot' },
          h('span', { class: 'rec', text: X(`record.${!rec ? 'none' : rec.last ? 'right' : 'wrong'}`) }),
          btn(X('open'), () => onOpen(s))));
    });
    result.paper([
      h('h2', { id: 'result-title', text: X('filesTitle') }),
      h('p', { class: 'hint', text: X('filesHint') }),
      ...files,
      h('h3', { text: X('notesTitle') }),
      h('ul', { class: 'manual' }, X('notes').map((n) => h('li', { text: n }))),
      h('div', { class: 'actions' }, btn(X('back'), onBack)),
    ]);
  },

  decide(iv, { onDecide }) {
    let sent = false;
    const pick = (kind) => { if (!sent) { sent = true; onDecide(kind); } };
    result.paper([
      h('h2', { id: 'result-title', text: t('report.title') }),
      meta(iv.subject),
      ...readingSections(iv),
      h('h3', { text: X('decideTitle') }),
      h('p', { class: 'hint', text: X('decideHint') }),
      h('div', { class: 'actions verdicts' },
        btn(t('report.stamp.human'), () => pick('human'), 'big'),
        btn(t('report.stamp.replicant'), () => pick('replicant'), 'big')),
    ]);
  },

  reveal(iv, v, { onAgain, onFiles, onMenu }) {
    const recs = Object.values(save.data.examiner ?? {});
    const total = recs.reduce((s, r) => s + r.played, 0), right = recs.reduce((s, r) => s + r.right, 0);
    result.paper([
      h('h2', { id: 'result-title', text: X('openedTitle') }),
      h('p', { class: 'who', text: `${iv.subject.number} · ${X(`subjects.${iv.subject.id}.name`)}` }),
      h('div', { class: 'stamp-line' }, h('div', { class: `stamped inline ${v.kind}`, text: t(`report.stamp.${v.kind}`) })),
      h('div', { class: 'opened' },
        h('p', { class: 'truth', text: X(`truth.${v.truth}`) }),
        h('p', { text: X(`outcome.${v.kind}_${v.truth}`) }),
        h('p', { text: X(`subjects.${iv.subject.id}.why.${v.truth}`) }),
        h('p', { class: 'hint', text: X('score', { right, total }) })),
      h('div', { class: 'actions' }, btn(X('files'), onFiles), btn(X('again'), onAgain), btn(X('back'), onMenu)),
    ]);
  },

  hide() { result.hide(); },
};
