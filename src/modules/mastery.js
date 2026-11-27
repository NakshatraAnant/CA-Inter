// Personal Mastery Tracker — evidence-based, separate Group I / Group II frameworks with source labels.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, modal, pct, fmtDateTime, bar } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { DIMENSIONS, LEVEL_LABELS, LEVEL_RULES } from '../engines/mastery-engine.js';
import { chart, palette } from '../components/charts.js';
import { navigate, setQuery } from '../app/router.js';

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Mastery Tracker' }] });
  const gid = query.g || 'G1'; const g = academic.groupOf(gid);
  const [mast, prog, attempts, revs] = await Promise.all([user.masteryAll(), user.allProgress(), user.attempts(), user.revisions()]);
  const fw = academic.getReferences().frameworks[gid];
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Evidence-based measurement'), h('h1', {}, 'Mastery Tracker'), h('div', { class: 'sub' }, 'Mastery is computed only from recorded evidence — checkpoints, closed-book recalls, unseen questions, self-assessed answers, Day +3/+7 recalls and timing. Reading progress is shown separately and never adds to the mastery score.')),
    h('div', { class: 'actions' }, h('div', { class: 'seg' }, ['G1', 'G2'].map(x => h('button', { class: x === gid ? 'on' : '', onclick: () => { setQuery({ g: x }); render({ query: { g: x } }); } }, x === 'G1' ? 'Group I' : 'Group II'))))));
  v.append(h('div', { class: 'grid cols-2' },
    card(`${g.name} framework (source)`, h('div', {}, h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, h('th', {}, 'Dimension'), h('th', {}, 'Weight'), h('th', {}, 'Evidence required (source)'), h('th', {}, 'Evidence used in CA MASTERY'))), h('tbody', {}, (fw?.dimensions || []).map((d, i) => h('tr', {}, h('td', {}, d.name), h('td', { class: 'num' }, `${d.weight}%`), h('td', { class: 'small' }, d.evidence), h('td', { class: 'small muted' }, ['Five-level checkpoints, closed-book recall, formula recall', 'Unseen bank/quiz/mock questions (hint-free flagged)', 'Self-assessment rubric: format, keywords, structure, conclusion', 'Day +3 and Day +7 recall scores', 'Time taken vs suggested time × correctness'][i]))))),
      h('p', { class: 'small muted mt-1' }, fw?.masteryLevelsText || ''))),
    card('Level rules (app-defined thresholds)', h('div', {}, h('table', { class: 'dtable' }, h('tbody', {}, LEVEL_RULES.map(r => h('tr', {}, h('td', {}, badge(`L${r.level}`, 'gold')), h('td', {}, h('b', {}, LEVEL_LABELS[gid][r.level])), h('td', { class: 'small' }, r.rule))))), h('p', { class: 'small muted mt-1' }, 'These are internal learning metrics — not ICAI marking criteria and not exam predictions.')))));
  const chapters = g.papers.flatMap(p => p.chapters.map(c => ({ c, p, m: mast.get(c.id), pr: prog.get(c.id), att: attempts.filter(a => a.chapterId === c.id), rev: revs.find(r => r.id === c.id) })));
  const dist = Array(7).fill(0); chapters.forEach(x => dist[x.m?.level || 0]++);
  const p = palette();
  v.append(h('div', { class: 'grid cols-3 mt-3' }, card('Mastery distribution', chart('bar', { labels: LEVEL_LABELS[gid], datasets: [{ label: 'Chapters', data: dist, backgroundColor: [p.border, p.muted, p.info, p.memory, p.warn, p.gold, p.ok], borderRadius: 6 }] }, {}, { cls: 'sm', isEmpty: dist.slice(1).every(x => !x) })),
    h('div', { class: 'span-2' }, card('Average dimension scores (chapters with evidence)', (() => { const withEv = chapters.filter(x => x.m?.evidenceCount); if (!withEv.length) return empty('gauge', 'No evidence recorded yet', 'Answer checkpoint questions, practise, self-assess and complete recalls to build evidence.'); return chart('radar', { labels: DIMENSIONS.map(d => d.name), datasets: [{ label: g.name, data: DIMENSIONS.map(d => { const s = withEv.map(x => x.m.dims[d.id].score).filter(x => x != null); return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length * 100) : 0; }), backgroundColor: 'rgba(212,175,55,.18)', borderColor: p.gold, pointBackgroundColor: p.gold }] }, {}, { cls: 'sm' }); })()))));
  const table = h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, ['Chapter', 'Learning progress', 'Practice', 'Revision', ...DIMENSIONS.map(d => `${d.name.split(' ')[0]} /${d.weight}`), 'Score', 'Level', ''].map(t => h('th', {}, t)))),
    h('tbody', {}, chapters.map(({ c, p: pp, m, pr, att, rev }) => {
      const read = c.sections.length ? Math.min(100, (pr?.done || 0) / c.sections.length * 100) : 0;
      const scored = att.filter(a => a.maxMarks > 0); const prac = scored.length ? scored.reduce((x, a) => x + a.marksAwarded, 0) / scored.reduce((x, a) => x + a.maxMarks, 0) : null;
      return h('tr', {}, h('td', {}, h('a', { href: `#/read/${c.id}`, style: { fontWeight: 600 } }, c.title.slice(0, 64)), h('div', { class: 'mono small muted' }, c.id)),
        h('td', { style: { minWidth: '90px' } }, bar(read), h('span', { class: 'small muted' }, `${Math.round(read)}%`)),
        h('td', { class: 'small num' }, att.length ? `${att.length} · ${pct(prac)}` : '—'),
        h('td', { class: 'small' }, rev ? (rev.status === 'completed' ? badge('done', 'ok') : `stage ${rev.stage + 1}/4`) : '—'),
        ...DIMENSIONS.map(d => { const s = m?.dims[d.id]; return h('td', { class: 'num small' }, s?.score != null ? `${Math.round(s.score * d.weight)}` : h('span', { class: 'muted' }, '—')); }),
        h('td', { class: 'num' }, h('b', {}, m?.total ?? 0)), h('td', {}, badge(m?.label || LEVEL_LABELS[gid][0], (m?.level || 0) >= 5 ? 'ok' : (m?.level || 0) >= 3 ? 'gold' : 'outline')),
        h('td', {}, m?.evidenceCount ? btn('Evidence', { cls: 'xs', onClick: () => evidence(c) }) : null));
    })));
  v.append(card(`${g.name} — chapter mastery`, h('div', { class: 'table-wrap', style: { maxHeight: '70vh' } }, table), { cls: 'mt-3', hint: 'Progress, practice and revision shown separately from verified mastery evidence' }));
  finish();
}

async function evidence(c) {
  const m = await user.masteryOf(c.id, c.group);
  modal((close) => h('div', {}, h('h2', {}, c.title), h('p', { class: 'small muted' }, `${m.label} · ${m.total}/100 from ${m.evidenceCount} evidence items (most recent 12 per dimension count, recency-weighted)`),
    h('div', { class: 'grid cols-2 mt-1' }, DIMENSIONS.map(d => h('div', {}, h('div', { class: 'row small' }, h('b', {}, d.name), h('span', { class: 'spacer' }), h('span', { class: 'num' }, m.dims[d.id].score != null ? `${Math.round(m.dims[d.id].score * 100)}% · n=${m.dims[d.id].n}` : 'no evidence')), bar((m.dims[d.id].score || 0) * 100)))),
    h('div', { class: 'table-wrap mt-2', style: { maxHeight: '40vh' } }, h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, ['When', 'Dimension', 'Score', 'Source'].map(t => h('th', {}, t)))), h('tbody', {}, m.evidence.slice().sort((a, b) => b.at - a.at).map(e => h('tr', {}, h('td', {}, fmtDateTime(e.at)), h('td', {}, e.dimension), h('td', { class: 'num' }, pct(e.score)), h('td', { class: 'small muted' }, `${e.source || ''}${e.questionId ? ' · ' + e.questionId : ''}${e.independent ? ' · hint-free' : ''}`)))))),
    h('div', { class: 'foot' }, btn('Close', { cls: 'primary', onClick: () => close() }))), { cls: 'lg', label: 'Evidence history' });
}
