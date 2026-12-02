// Performance Analytics — every chart is computed from persisted records; empty states when data is insufficient.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, pct, fmtNum, metric } from '../app/ui.js';
import * as academic from '../services/academic.js';
import { collect } from '../services/stats.js';
import { getSettings } from '../app/state.js';
import { heatClass, groupBy, accuracyOf, dailySeries } from '../engines/analytics-engine.js';
import { CATEGORIES } from '../engines/mistake-engine.js';
import { LEVEL_LABELS } from '../engines/mastery-engine.js';
import { today, addDays, fmtDuration } from '../engines/dates.js';
import { chart, palette } from '../components/charts.js';
import { navigate } from '../app/router.js';

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Performance Analytics' }] });
  const s = await collect(); const p = palette(); const t = today(); const focus = await (await import('../services/user.js')).focusLog();
  const th = getSettings().heatThresholds;
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Measure'), h('h1', {}, 'Performance Analytics'), h('div', { class: 'sub' }, 'Built only from your recorded study time, attempts, recalls, mocks and mastery evidence. Thresholds are configurable and do not predict ICAI results.'))));
  if (s.isNew) v.append(h('div', { class: 'card', style: { marginBottom: '16px' } }, empty('chart-column-big', 'Analytics will appear as you study', 'Study time, accuracy, revision and mock trends are drawn from your own activity — nothing is pre-filled.', btn('Start learning', { cls: 'primary', onClick: () => navigate('/groups') }))));
  const chStudied = [...s.progress.keys()].length; const chDone = s.groups.reduce((a, g) => a + g.chDone, 0);
  const mockScores = s.exams.map(e => e.result.total / e.result.max);
  v.append(h('div', { class: 'grid cols-6' }, metric('Study hours', (s.studySec / 3600).toFixed(1), `${fmtDuration(s.todaySec)} today`, 'timer'), metric('Chapters studied', chStudied, `${chDone} completed`, 'book-open'), metric('Questions attempted', fmtNum(s.attemptedQuestions), `${fmtNum(s.attempts.length)} attempts`, 'list-checks'), metric('Overall accuracy', pct(s.objectiveAccuracy), 'Auto-checked MCQs', 'target'), metric('Revision completion', s.revisions.length ? pct(s.revCompleted.length / s.revisions.length) : '—', `${s.revHistory.length} recalls`, 'calendar-check'), metric('Mock average', mockScores.length ? pct(mockScores.reduce((a, b) => a + b, 0) / mockScores.length) : '—', `${s.exams.length} mocks (estimated)`, 'file-clock')));
  // trends
  const study = dailySeries(s.sessions, x => x.date, x => Math.round(x.seconds / 60), 30, t, addDays);
  const att = dailySeries(s.attempts, x => x.date, () => 1, 30, t, addDays);
  const lab = study.labels.map(k => k.slice(5));
  v.append(h('div', { class: 'grid cols-2 mt-3' },
    card('Progress trend — last 30 days', chart('line', { labels: lab, datasets: [{ label: 'Study minutes', data: study.values, borderColor: p.gold, backgroundColor: 'rgba(212,175,55,.15)', fill: true, tension: .3, pointRadius: 0, yAxisID: 'y' }, { label: 'Question attempts', data: att.values, borderColor: p.g1, tension: .3, pointRadius: 0, yAxisID: 'y1' }] }, { scales: { y1: { position: 'right', beginAtZero: true, grid: { display: false } } } }, { isEmpty: !study.values.some(Boolean) && !att.values.some(Boolean) })),
    card('Mock score trend (estimated)', chart('line', { labels: s.exams.slice().sort((a, b) => a.submittedAt - b.submittedAt).map(e => academic.getMock(e.mockId)?.code), datasets: [{ label: 'Score %', data: s.exams.slice().sort((a, b) => a.submittedAt - b.submittedAt).map(e => Math.round(e.result.total / e.result.max * 100)), borderColor: p.ok, backgroundColor: p.ok, tension: .2 }] }, { scales: { y: { max: 100 } } }, { emptyText: 'Sit a mock examination to see this trend.' }))));
  // group + paper analytics
  v.append(h('div', { class: 'grid cols-2 mt-3' },
    card('Group I vs Group II', chart('bar', { labels: ['Sections complete %', 'Score % (practice)', 'Accuracy %'], datasets: s.groups.map(g => { const ga = s.attempts.filter(a => a.group === g.id); const sc = ga.filter(a => a.maxMarks > 0); return { label: g.name, data: [Math.round(g.pct), sc.length ? Math.round(sc.reduce((x, a) => x + a.marksAwarded, 0) / sc.reduce((x, a) => x + a.maxMarks, 0) * 100) : 0, Math.round((accuracyOf(ga) || 0) * 100)], backgroundColor: g.id === 'G1' ? p.g1 : p.g2, borderRadius: 6 }; }) }, { scales: { y: { max: 100 } } }, { isEmpty: s.isNew })),
    card('Subject comparison — papers', chart('bar', { labels: s.papers.map(x => `P${x.no}`), datasets: [{ label: 'Completion %', data: s.papers.map(x => Math.round(x.pct)), backgroundColor: p.border, borderRadius: 6 }, { label: 'Practice score %', data: s.papers.map(x => Math.round(x.scorePct || 0)), backgroundColor: p.gold, borderRadius: 6 }] }, { scales: { y: { max: 100 } } }, { isEmpty: s.isNew }))));
  // heatmap
  const heat = h('div', { class: 'heat' });
  for (const g of academic.getCatalog().groups) for (const pp of g.papers) for (const c of pp.chapters) {
    const perf = s.chPerf[c.id]; const m = s.mastery.get(c.id);
    const score = m?.evidenceCount ? m.total : perf?.pct ?? null; const n = (m?.evidenceCount || 0) + (perf?.n || 0);
    heat.append(h('a', { class: `heat-cell ${heatClass(score, n, th)}`, href: `#/read/${c.id}`, title: `${c.title}\n${score != null ? `Evidence score ${Math.round(score)}` : 'Not assessed'}` }, h('b', {}, c.id), h('span', { class: 'clamp-2' }, c.title.replace(/^\w+ Chapter [\w() ]+ — /, '')), h('span', { class: 'small' }, score != null ? `${Math.round(score)}` : '—')));
  }
  v.append(card('Chapter heatmap', h('div', {}, h('div', { class: 'legend', style: { marginBottom: '10px' } }, h('span', {}, h('i', { style: { background: 'var(--ok)' } }), `Strong (≥ ${th.strong})`), h('span', {}, h('i', { style: { background: 'var(--warn)' } }), `Developing (≥ ${th.developing})`), h('span', {}, h('i', { style: { background: 'var(--bad)' } }), 'Weak / failed evidence'), h('span', {}, h('i', { style: { background: 'var(--none)' } }), 'Not assessed'), h('a', { href: '#/settings', class: 'small', style: { color: 'var(--gold-2)', marginLeft: 'auto' } }, 'Change thresholds')), heat), { cls: 'mt-3', hint: 'Mastery evidence score where available, otherwise practice score %' }));
  // question analytics
  const scored = s.attempts.filter(a => a.maxMarks > 0);
  const byDiff = groupBy(s.attempts.filter(a => a.correct != null), a => (a.difficulty || 'n/a').split(/\s/)[0]);
  const marksBucket = (m) => m <= 2 ? '1–2' : m <= 5 ? '3–5' : m <= 10 ? '6–10' : '11+';
  const byMarks = groupBy(scored, a => marksBucket(a.maxMarks)); const byType = groupBy(scored, a => a.type || 'n/a');
  const avgTime = s.attempts.filter(a => a.timeSec).length ? s.attempts.filter(a => a.timeSec).reduce((x, a) => x + a.timeSec, 0) / s.attempts.filter(a => a.timeSec).length : null;
  const freq = {}; s.attempts.forEach(a => { if (a.questionId) freq[a.questionId] = (freq[a.questionId] || 0) + 1; }); const freqDist = {}; Object.values(freq).forEach(n => { const k = n >= 4 ? '4+' : String(n); freqDist[k] = (freqDist[k] || 0) + 1; });
  const pctOf = (list) => list.length ? Math.round(list.reduce((x, a) => x + a.marksAwarded, 0) / list.reduce((x, a) => x + a.maxMarks, 0) * 100) : 0;
  v.append(h('div', { class: 'grid cols-3 mt-3' },
    card('Correctness by difficulty', chart('bar', { labels: Object.keys(byDiff), datasets: [{ label: 'Accuracy %', data: Object.values(byDiff).map(l => Math.round(accuracyOf(l) * 100)), backgroundColor: p.ok, borderRadius: 6 }] }, { scales: { y: { max: 100 } } }, { cls: 'sm' })),
    card('Performance by marks', chart('bar', { labels: ['1–2', '3–5', '6–10', '11+'].filter(k => byMarks[k]), datasets: [{ label: 'Score %', data: ['1–2', '3–5', '6–10', '11+'].filter(k => byMarks[k]).map(k => pctOf(byMarks[k])), backgroundColor: p.gold, borderRadius: 6 }] }, { scales: { y: { max: 100 } } }, { cls: 'sm' })),
    card('Performance by question type', chart('bar', { labels: Object.keys(byType), datasets: [{ label: 'Score %', data: Object.values(byType).map(pctOf), backgroundColor: p.g2, borderRadius: 6 }] }, { scales: { y: { max: 100 } } }, { cls: 'sm' }))));
  const errCount = {}; s.mistakes.forEach(m => { const k = m.category || 'uncategorised'; errCount[k] = (errCount[k] || 0) + 1; });
  const md = Object.entries(s.masteryDist).filter(([l]) => +l > 0);
  const revDone = dailySeries(s.revHistory, x => x.date, () => 1, 30, t, addDays);
  v.append(h('div', { class: 'grid cols-4 mt-3' },
    card('Error breakdown', chart('doughnut', { labels: Object.keys(errCount).map(k => CATEGORIES.find(c => c.id === k)?.name || k), datasets: [{ data: Object.values(errCount), backgroundColor: [p.bad, p.warn, p.info, p.memory, p.trap, p.muted] }] }, {}, { cls: 'sm' })),
    card('Mastery distribution', chart('doughnut', { labels: md.map(([l]) => `L${l} ${LEVEL_LABELS.G1[l]}`), datasets: [{ data: md.map(([, n]) => n), backgroundColor: [p.muted, p.info, p.memory, p.warn, p.gold, p.ok] }] }, {}, { cls: 'sm' })),
    card('Revision completion (30 days)', chart('bar', { labels: revDone.labels.map(k => k.slice(5)), datasets: [{ label: 'Recalls', data: revDone.values, backgroundColor: p.info, borderRadius: 4 }] }, {}, { cls: 'sm' })),
    card('Attempt frequency', chart('bar', { labels: Object.keys(freqDist).sort(), datasets: [{ label: 'Questions attempted n times', data: Object.keys(freqDist).sort().map(k => freqDist[k]), backgroundColor: p.g1, borderRadius: 4 }] }, {}, { cls: 'sm' }))));
  v.append(h('div', { class: 'grid cols-2 mt-3' }, card('Question statistics', h('dl', { class: 'kv' }, h('dt', {}, 'Average time per attempt'), h('dd', {}, avgTime ? fmtDuration(avgTime) : '—'), h('dt', {}, 'Repeated errors (≥2 wrong)'), h('dd', {}, s.frequentWrong.length), h('dt', {}, 'Self-assessed answers'), h('dd', {}, `${s.descriptiveN} · average ${pct(s.descPct)}`), h('dt', {}, 'Focus sessions'), h('dd', {}, focus.length ? `${focus.filter(f => f.completed).length} completed · ${focus.reduce((a, f) => a + f.actualMin, 0)} focused minutes` : 'None yet — start one from the timer in the top bar'), h('dt', {}, 'Open mistakes'), h('dd', {}, s.openMistakes.length))),
    card('Repeated errors', s.frequentWrong.length ? h('div', { class: 'list' }, s.frequentWrong.map(x => h('a', { class: 'list-item', href: `#/question/${x.id}` }, badge(`${x.wrongN}×`, 'bad'), h('div', { class: 'grow t' }, `${x.id} — ${x.q.title}`)))) : h('p', { class: 'muted small' }, 'No question answered incorrectly more than once.'))));
  finish();
}
