// Mistake Intelligence Centre — auditable mistake log, categories, repeats, retests and corrective practice.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, toast, modal, confirmDialog, fmtDateTime, pct, notice } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { CATEGORIES, analyse } from '../engines/mistake-engine.js';
import { today, fmtKey } from '../engines/dates.js';
import { chart, palette } from '../components/charts.js';
import { navigate } from '../app/router.js';

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Mistake Intelligence' }] });
  const all = (await user.mistakes()).sort((a, b) => (b.id || 0) - (a.id || 0));
  const attemptsBy = {}; for (const a of await user.attempts()) if (a.questionId) (attemptsBy[a.questionId] ||= []).push(a);
  const t = today();
  const fw = academic.getReferences().frameworks;
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Error intelligence'), h('h1', {}, 'Mistake Intelligence'), h('div', { class: 'sub' }, `${fw.G1?.errorTypesText || ''} Mistakes are never erased: a later correct answer marks them resolved and keeps the full history.`)),
    h('div', { class: 'actions' }, btn('Practise open mistakes', { icon: 'target', cls: 'primary', disabled: !all.some(m => m.status === 'open' && academic.getQuestion(m.questionId)), onClick: practiseOpen }))));
  if (!all.length) { v.append(empty('notebook-tabs', 'No mistakes logged yet', 'When you answer incorrectly (or self-mark below 50%) you are offered a one-click log with an error category. They appear here with retest dates 3 days later.')); return finish(); }
  const an = analyse(all); const p = palette();
  const open = all.filter(m => m.status === 'open'); const due = open.filter(m => m.retestDate <= t);
  v.append(h('div', { class: 'grid cols-4' }, mt('Total logged', all.length), mt('Open', open.length), mt('Retest due', due.length), mt('Resolved', all.filter(m => m.status === 'resolved').length)));
  v.append(h('div', { class: 'grid cols-3 mt-2' },
    card('Error categories', chart('doughnut', { labels: Object.keys(an.byCat).map(k => CATEGORIES.find(c => c.id === k)?.name || k), datasets: [{ data: Object.values(an.byCat), backgroundColor: [p.bad, p.warn, p.info, p.memory, p.trap, p.muted, p.border] }] }, {}, { cls: 'sm' })),
    card('Chapter-wise mistakes', h('div', { class: 'list' }, an.byChapter.slice(0, 8).map(c => h('div', { class: 'list-item' }, h('div', { class: 'grow' }, h('div', { class: 't' }, c.title || c.chapterId || 'Mock paper'), h('div', { class: 's' }, `${c.n} logged · ${c.open} open`)), c.chapterId ? h('a', { class: 'btn xs', href: `#/read/${c.chapterId}` }, 'Concept') : null)))),
    card('Repeated mistakes', an.repeated.length ? h('div', { class: 'list' }, an.repeated.slice(0, 8).map(r => h('a', { class: 'list-item', href: academic.getQuestion(r.questionId) ? `#/question/${r.questionId}` : '#/mistakes' }, badge(`${r.n}×`, 'bad'), h('div', { class: 'grow t' }, `${r.questionId} — ${r.title || ''}`)))) : h('p', { class: 'small muted' }, 'No question has been logged more than once.'))));
  let filter = query.f || 'open';
  const seg = h('div', { class: 'seg' }); const list = h('div', { class: 'stack mt-2' });
  v.append(h('div', { class: 'row mt-3' }, h('h2', { style: { fontSize: '15px' } }, 'Mistake history'), h('span', { class: 'spacer' }), seg), list);
  const draw = () => {
    seg.replaceChildren(...[['open', 'Open'], ['due', 'Retest due'], ['resolved', 'Resolved'], ['all', 'All']].map(([k, l]) => h('button', { class: filter === k ? 'on' : '', onclick: () => { filter = k; draw(); } }, l)));
    const rows = all.filter(m => filter === 'all' || (filter === 'open' && m.status === 'open') || (filter === 'resolved' && m.status === 'resolved') || (filter === 'due' && m.status === 'open' && m.retestDate <= t));
    list.replaceChildren(...(rows.length ? rows.map(row) : [empty('check', 'Nothing in this view', '')]));
    finish(list);
  };
  function row(m) {
    const q = academic.getQuestion(m.questionId);
    const cat = CATEGORIES.find(c => c.id === m.category);
    return h('div', { class: 'card tight' }, h('div', { class: 'row', style: { alignItems: 'flex-start' } },
      h('div', { style: { flex: '1 1 360px', minWidth: 0 } }, h('div', { class: 'row' }, badge(m.status, m.status === 'open' ? (m.retestDate <= t ? 'bad' : 'warn') : 'ok'), cat ? badge(cat.name, 'outline') : badge('uncategorised', 'outline'), h('span', { class: 'mono small', style: { color: 'var(--gold-2)' } }, m.questionId), m.source === 'mock' ? badge('mock', 'info') : null),
        h('div', { style: { fontWeight: 600, margin: '6px 0 4px' } }, m.snapshot?.title || m.questionId),
        h('dl', { class: 'kv small' }, h('dt', {}, 'Logged'), h('dd', {}, fmtKey(m.at)), h('dt', {}, 'Your response'), h('dd', {}, m.response || '—'), h('dt', {}, 'Correct response'), h('dd', {}, m.correctResponse || '—'), m.concept ? [h('dt', {}, 'Correct concept'), h('dd', {}, m.concept)] : null, m.correctiveAction ? [h('dt', {}, 'Corrective action'), h('dd', {}, m.correctiveAction)] : null,
          h('dt', {}, 'Previous attempts'), h('dd', {}, (() => { const l = attemptsBy[m.questionId] || []; return l.length ? `${l.length} — ${l.filter(a => a.correct === true || (a.correct == null && a.maxMarks && a.marksAwarded >= a.maxMarks / 2)).length} correct/passed, latest ${new Date(Math.max(...l.map(a => a.at))).toLocaleDateString()}` : (m.source === 'mock' ? 'Mock item' : 'none recorded'); })()),
          h('dt', {}, 'Retest'), h('dd', {}, m.status === 'resolved' ? `Resolved ${fmtKey(m.resolvedAt)}` : `${fmtKey(m.retestDate)}${m.retestDate <= t ? ' — due' : ''}`), m.retests?.length ? [h('dt', {}, 'Retest history'), h('dd', {}, m.retests.map(r => `${fmtKey(r.date)}: ${r.correct ? '✓' : '✗'}`).join(' · '))] : null)),
      h('div', { class: 'stack', style: { gap: '6px' } }, q ? btn('Retest now', { icon: 'rotate-ccw', cls: 'sm primary', onClick: () => navigate(`/question/${q.id}`) }) : null, q ? btn('Original concept', { icon: 'book-open', cls: 'sm', onClick: () => navigate(`/read/${q.chapterId}?s=${q.sectionId}`) }) : m.mockId ? btn('Mock paper', { icon: 'file-clock', cls: 'sm', onClick: () => navigate(`/mock/${m.mockId}`) }) : null,
        q ? btn('Corrective questions', { icon: 'list-checks', cls: 'sm', onClick: () => navigate(`/questions?chapter=${q.chapterId}&status=unattempted`) }) : null,
        btn('Edit', { icon: 'pencil', cls: 'sm ghost', onClick: () => edit(m) }))));
  }
  function edit(m) {
    const sel = h('select', { class: 'select' }, CATEGORIES.map(c => h('option', { value: c.id, selected: m.category === c.id }, `${c.name} — ${c.hint}`)));
    const concept = h('textarea', { class: 'textarea', style: { minHeight: '70px' }, placeholder: 'The correct academic idea, in your words' }, m.concept || '');
    const action = h('textarea', { class: 'textarea', style: { minHeight: '70px' }, placeholder: 'What you will do differently' }, m.correctiveAction || '');
    const date = h('input', { class: 'input', type: 'date', value: m.retestDate });
    modal((close) => h('div', {}, h('h2', {}, `Mistake — ${m.questionId}`), h('div', { class: 'field mt-1' }, h('label', {}, 'Error category'), sel), h('div', { class: 'field mt-1' }, h('label', {}, 'Correct academic concept'), concept), h('div', { class: 'field mt-1' }, h('label', {}, 'Corrective action'), action), h('div', { class: 'field mt-1' }, h('label', {}, 'Retest date'), date),
      h('div', { class: 'foot' }, btn('Cancel', { cls: 'ghost', onClick: () => close() }), btn('Save', { cls: 'primary', onClick: async () => { await user.updateMistake({ ...m, category: sel.value, concept: concept.value, correctiveAction: action.value, retestDate: date.value || m.retestDate }); close(); render({ query: { f: filter } }); } }))), { label: 'Edit mistake' });
  }
  async function practiseOpen() {
    const ids = [...new Set(all.filter(m => m.status === 'open').map(m => m.questionId))].filter(id => academic.getQuestion(id));
    const { createQuiz } = await import('./quiz.js');
    const id = await createQuiz({ mode: 'weakness', title: `Wrong-question practice (${ids.length})`, items: ids.map(i => ({ kind: 'q', id: i })), feedback: 'immediate' });
    navigate(`/quiz/${id}`);
  }
  draw(); finish();
}
function mt(l, v) { return h('div', { class: 'card tight metric' }, h('div', { class: 'label' }, l), h('div', { class: 'value' }, v)); }
