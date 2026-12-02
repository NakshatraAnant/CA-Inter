// Academic Command Centre — every number is derived from persisted data; new installs see onboarding, not fake stats.
import { mount, finish, openPalette } from '../app/bootstrap.js';
import { h, icon, btn, card, metric, bar, ring, pct, fmtNum, empty, badge, notice } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { collect, plannedFor } from '../services/stats.js';
import { getSettings } from '../app/state.js';
import { fmtDuration, fmtKey } from '../engines/dates.js';
import { navigate } from '../app/router.js';

export async function render() {
  const v = mount({ crumbs: [{ label: 'Dashboard' }], title: 'Dashboard' });
  v.append(h('div', { class: 'skeleton', style: { height: '120px' } }));
  const [s, last] = await Promise.all([collect(), user.getLastPosition()]);
  v.replaceChildren();
  const goals = getSettings().dailyGoals;
  const hour = new Date().getHours();
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Academic command centre'), h('h1', {}, `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}`), h('div', { class: 'sub' }, `${fmtKey(s.t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · CA Intermediate January 2027 · Group I: 2, 4, 6 Jan · Group II: 8, 10, 12 Jan (as stated in the source documents)`)),
    h('div', { class: 'actions' }, btn('Search', { icon: 'search', onClick: () => openPalette() }), last ? btn('Resume learning', { icon: 'play', cls: 'primary', onClick: () => navigate(`/read/${last.chapterId}?s=${last.sectionId}&resume=1`) }) : btn('Start learning', { icon: 'play', cls: 'primary', onClick: () => navigate('/groups') }))));

  if (s.isNew) v.append(onboarding());

  // Quick actions
  v.append(h('div', { class: 'row mt-1', style: { marginBottom: '20px' } },
    quick('calendar-clock', "Today's revision", '/revision', s.revDue.length ? `${s.revDue.length} due` : null),
    quick('play-circle', 'Continue learning', last ? `/read/${last.chapterId}?s=${last.sectionId}&resume=1` : '/library'),
    quick('zap', 'Start a chapter quiz', '/quiz?mode=chapter'),
    quick('circle-x', 'Incorrect questions', '/questions?status=incorrect', s.frequentWrong.length ? null : null),
    quick('file-clock', 'Launch a mock exam', '/mocks'),
    quick('sigma', 'Formula library', '/formulas')));

  // Progress overview
  const progCard = card('Academic progress', h('div', { class: 'grid cols-3' },
    h('div', { class: 'row nowrap' }, ring(s.all.pct, `${Math.round(s.all.pct)}%`), h('div', {}, h('div', { class: 'muted small' }, 'Combined (sections completed)'), h('div', { class: 'num' }, `${fmtNum(s.all.done)} / ${fmtNum(s.all.total)} sections`))),
    ...s.groups.map(g => h('div', { class: 'row nowrap' }, ring(g.pct, `${Math.round(g.pct)}%`, g.id === 'G1' ? 'var(--g1)' : 'var(--g2)'), h('div', {}, h('div', { class: 'muted small' }, g.name), h('div', { class: 'num' }, `${g.chDone} / ${g.chapters} chapters complete`), h('a', { class: 'small', href: `#/group/${g.id}`, style: { color: 'var(--gold-2)' } }, 'Open group →'))))),
    { hint: 'Reading completion — separate from mastery evidence' });
  const paperRows = h('div', { class: 'list' }, s.papers.map(p => h('a', { class: 'list-item', href: `#/paper/${p.id}` },
    h('span', { class: `badge ${p.group === 'G1' ? 'g1' : 'g2'}` }, `P${p.no}`), h('div', { class: 'grow' }, h('div', { class: 't' }, p.name), h('div', { class: 's' }, `${p.chDone}/${p.chapters} chapters · ${p.attempts} attempts${p.scorePct != null ? ` · score ${Math.round(p.scorePct)}%` : ''}`)),
    h('div', { style: { width: '140px' } }, bar(p.pct, p.group === 'G1' ? 'g1' : 'g2')), h('span', { class: 'small num muted', style: { width: '40px', textAlign: 'right' } }, `${Math.round(p.pct)}%`))));
  const lvlCounts = Object.entries(s.masteryDist).filter(([l]) => +l > 0);
  v.append(h('div', { class: 'grid cols-3' }, h('div', { class: 'span-2 stack' }, progCard, card('Individual papers', paperRows)),
    h('div', { class: 'stack' }, todayCard(s, goals), card('Mastery status', lvlCounts.length ? h('div', { class: 'list' }, lvlCounts.map(([l, n]) => h('div', { class: 'list-item' }, h('span', { class: 'badge gold' }, `L${l}`), h('div', { class: 'grow t' }, ['Not started', 'Introduced / familiarity', 'Understanding', 'Developing / guided', 'Competent / independent', 'Exam ready', 'Mastered'][l]), h('b', { class: 'num' }, n)))) : h('p', { class: 'muted small' }, 'No mastery evidence yet. Mastery is earned through checkpoints, unseen questions, self-assessed answers and Day +3/+7 recalls — never by reading alone.'), { right: h('a', { href: '#/mastery', class: 'small muted' }, 'Tracker →') }))));

  // Performance indicators
  const mockAvg = s.exams.length ? s.exams.reduce((a, e) => a + e.result.total / e.result.max, 0) / s.exams.length : null;
  v.append(h('h2', { class: 'mt-3', style: { fontSize: '15px', marginBottom: '12px' } }, 'Performance indicators'), h('div', { class: 'grid cols-6' },
    metric('Total study time', fmtDuration(s.studySec), 'Active time on this device', 'timer'),
    metric('Questions attempted', fmtNum(s.attemptedQuestions), `${fmtNum(s.attempts.length)} attempts in total`, 'list-checks'),
    metric('Objective accuracy', pct(s.objectiveAccuracy), `${s.objectiveN} auto-checked answers`, 'target'),
    metric('Descriptive (self-assessed)', pct(s.descPct), `${s.descriptiveN} self-assessed answers`, 'pen-line'),
    metric('Revision completion', s.revisions.length ? `${s.revCompleted.length}/${s.revisions.length}` : '—', s.revPassRate != null ? `Recall pass rate ${pct(s.revPassRate)}` : 'No recalls yet', 'calendar-check'),
    metric('Mock examinations', s.exams.length ? pct(mockAvg) : '—', s.exams.length ? `Average estimated score · ${s.exams.length} sat` : 'None sat yet', 'file-clock')));

  // Continue + weaknesses
  const cont = last ? (() => { const info = academic.chapterInfo(last.chapterId); const sec = info?.sections?.find(x => x.id === last.sectionId); return h('div', { class: 'stack' }, h('div', { class: 'row' }, badge(info?.groupName || '', info?.group === 'G2' ? 'g2' : 'g1'), badge(info?.paperName || '', 'outline')), h('div', { style: { fontWeight: 650, fontSize: '15px' } }, info?.title), h('div', { class: 'muted' }, `Section: ${sec?.title || last.sectionId} · ${Math.round((last.scroll || 0) * 100)}% through`), h('div', { class: 'small muted' }, `Last opened ${new Date(last.at).toLocaleString()}`), h('div', {}, btn('Resume exactly here', { icon: 'play', cls: 'primary', onClick: () => navigate(`/read/${last.chapterId}?s=${last.sectionId}&resume=1`) }))); })() : empty('book-open', 'Nothing opened yet', 'Your exact reading position is saved automatically as you study.', btn('Browse chapters', { cls: 'sm', onClick: () => navigate('/library') }));
  const weak = h('div', { class: 'list' });
  for (const w of s.weakChapters) weak.append(h('a', { class: 'list-item', href: `#/read/${w.id}` }, icon('trending-down'), h('div', { class: 'grow' }, h('div', { class: 't' }, w.title), h('div', { class: 's' }, `${w.n} scored attempts`)), badge(`${Math.round(w.pct)}%`, w.pct < 40 ? 'bad' : 'warn')));
  for (const q of s.frequentWrong.slice(0, 4)) weak.append(h('a', { class: 'list-item', href: `#/question/${q.id}` }, icon('repeat'), h('div', { class: 'grow' }, h('div', { class: 't' }, `${q.id} — ${q.q.title}`), h('div', { class: 's' }, `Incorrect ${q.wrongN}× · ${q.q.chapterTitle}`)), badge('repeat', 'bad')));
  for (const r of s.revOverdue.slice(0, 4)) weak.append(h('a', { class: 'list-item', href: '#/revision' }, icon('alarm-clock'), h('div', { class: 'grow' }, h('div', { class: 't' }, r.title), h('div', { class: 's' }, `Recall overdue since ${fmtKey(r.nextDue)}`)), badge('overdue', 'bad')));
  for (const r of s.weakRetention.slice(0, 3)) weak.append(h('a', { class: 'list-item', href: '#/revision' }, icon('brain'), h('div', { class: 'grow' }, h('div', { class: 't' }, r.title), h('div', { class: 's' }, `Poor retention · ${r.failCount} failed recall(s)`)), badge('retention', 'warn')));
  for (const p of s.weakPapers) weak.prepend(h('a', { class: 'list-item', href: `#/paper/${p.id}` }, icon('book-x'), h('div', { class: 'grow' }, h('div', { class: 't' }, `Lowest scoring: Paper ${p.no} ${p.name}`), h('div', { class: 's' }, `${p.attempts} attempts`)), badge(`${Math.round(p.scorePct)}%`, 'bad')));
  v.append(h('div', { class: 'grid cols-2 mt-3' }, card('Continue learning', cont), card('Weakness identification', weak.children.length ? weak : empty('shield-check', 'No weaknesses identified yet', 'Weak chapters, repeated wrong answers, overdue revisions and poor retention appear here once you have practised — based only on your own recorded results.'), { hint: 'From your recorded evidence' })));
  finish();
}

function quick(ic, label, href, b) { return h('a', { class: 'chip', href: '#' + href }, icon(ic), label, b ? h('span', { class: 'badge gold' }, b) : null); }

function todayCard(s, goals) {
  const plan = getSettings().studyPlan || 'both';
  const planned = plannedFor(s.t, plan);
  const body = h('div', { class: 'stack' });
  for (const p of planned) {
    const g = p.plan.group;
    if (p.day) body.append(h('div', {}, h('div', { class: 'row' }, badge(g === 'G1' ? 'Group I plan' : 'Group II Plan A', g === 'G1' ? 'g1' : 'g2'), h('span', { class: 'small muted' }, p.day.label)),
      h('ul', { style: { margin: '6px 0 0', paddingLeft: '18px', fontSize: '13px' } }, p.plan.columns.slice(1).map((c, i) => p.day.cells[i + 1] ? h('li', {}, h('b', {}, c + ': '), p.day.cells[i + 1]) : null))));
    else body.append(h('div', { class: 'small muted' }, `${g === 'G1' ? 'Group I' : 'Group II'} source plan runs ${p.first.label} – ${p.last.label}; no entry for today.`));
  }
  const goalRow = (label, val, target, unit = '') => h('div', {}, h('div', { class: 'row small' }, h('span', { class: 'muted' }, label), h('span', { class: 'spacer' }), h('span', { class: 'num' }, `${val}${unit} / ${target}${unit}`)), bar(target ? val / target * 100 : 0, val >= target ? 'ok' : ''));
  const revToday = s.revHistory.filter(x => x.date === s.t).length;
  const chToday = [...s.progress.values()].filter(p => p.doneToday > 0).length;
  body.append(h('div', { class: 'divider' }), h('div', { class: 'stack', style: { gap: '8px' } },
    goalRow('Study time', Math.round(s.todaySec / 60), goals.minutes, 'm'), goalRow('Chapters worked on (sections completed)', chToday, goals.chapters), goalRow('Questions', s.todayAttempts.length, goals.questions), goalRow('Revisions', revToday, goals.revisions)),
    upcomingTests(s),
    h('div', { class: 'row small' }, s.revDue.length ? h('a', { href: '#/revision', class: 'badge gold' }, `${s.revDue.length} revision${s.revDue.length > 1 ? 's' : ''} due`) : h('span', { class: 'muted' }, 'No revisions due'), s.retestDue.length ? h('a', { href: '#/mistakes', class: 'badge bad' }, `${s.retestDue.length} mistake retest${s.retestDue.length > 1 ? 's' : ''} due`) : null,
      s.allExams.some(e => e.status === 'in-progress') ? h('a', { href: '#/mocks', class: 'badge info' }, 'Mock in progress') : null, s.quizzes.some(q => q.status === 'in-progress') ? h('a', { href: '#/quiz', class: 'badge info' }, 'Quiz in progress') : null));
  return card("Today's learning", body, { hint: 'From the source study plans', right: h('a', { href: '#/settings', class: 'small muted' }, 'Goals →') });
}

// Upcoming tests: unfinished quizzes/mocks first, then the next unsat mock of each paper in the source's
// difficulty order (diagnostic → ICAI level → challenging), as the source's mock strategy recommends.
function upcomingTests(s) {
  const items = [];
  for (const e of s.allExams.filter(x => x.status === 'in-progress')) items.push(h('a', { class: 'list-item', href: `#/exam/${e.id}` }, icon('timer'), h('div', { class: 'grow' }, h('div', { class: 't' }, e.title), h('div', { class: 's' }, 'Mock in progress — resume')), h('span', { class: 'badge info' }, 'Resume')));
  for (const q of s.quizzes.filter(x => x.status === 'in-progress').slice(0, 2)) items.push(h('a', { class: 'list-item', href: `#/quiz/${q.id}` }, icon('timer-reset'), h('div', { class: 'grow' }, h('div', { class: 't' }, q.title), h('div', { class: 's' }, `${Object.keys(q.answers).length}/${q.items.length} answered`)), h('span', { class: 'badge info' }, 'Resume')));
  const sat = new Set(s.allExams.filter(e => e.status === 'submitted').map(e => e.mockId));
  for (const p of academic.allPapers()) {
    const next = academic.allMocks().filter(m => m.paper === p.id).find(m => !sat.has(m.id));
    if (next) items.push(h('a', { class: 'list-item', href: `#/mock/${next.id}` }, icon('file-clock'), h('div', { class: 'grow' }, h('div', { class: 't' }, `Mock ${next.code} — ${p.short}`), h('div', { class: 's' }, next.level || 'AI-created practice paper')), h('span', { class: `badge ${p.group === 'G1' ? 'g1' : 'g2'}` }, `P${p.no}`)));
  }
  return h('div', {}, h('div', { class: 'divider' }), h('div', { class: 'label-sm', style: { marginBottom: '4px' } }, 'Upcoming tests'), items.length ? h('div', { class: 'list' }, items.slice(0, 6)) : h('div', { class: 'small muted' }, 'All 12 mock papers sat — use “Sit again” in the Mock Centre.'));
}

function onboarding() {
  const a = academic.getAudit();
  return h('div', { class: 'card', style: { marginBottom: '20px', background: 'linear-gradient(135deg, var(--surface), var(--surface-2))' } },
    h('div', { class: 'row', style: { alignItems: 'flex-start' } }, h('div', { style: { flex: '1 1 420px' } }, h('div', { class: 'eyebrow' }, 'Welcome to CA MASTERY'), h('h2', { style: { fontSize: '19px', marginBottom: '8px' } }, 'Your complete Group I and Group II library is ready — offline, on this device.'),
      h('p', { class: 'muted' }, `${a.totals.chapters} chapters and units, ${fmtNum(a.totals.sections)} sections, ${fmtNum(a.totals.questions)} indexed practice questions, ${a.totals.mockPapers} full-length mock papers, ${a.totals.concepts} five-level concepts and ${a.totals.formulas} formula entries were extracted from your two source documents. Nothing on this dashboard is invented: it fills in as you study.`),
      h('div', { class: 'row mt-2' }, btn('Explore Group I', { icon: 'layers', onClick: () => navigate('/group/G1') }), btn('Explore Group II', { icon: 'layers', onClick: () => navigate('/group/G2') }), btn('View coverage audit', { icon: 'shield-check', cls: 'ghost', onClick: () => navigate('/audit') }))),
      h('div', { class: 'stack', style: { flex: '1 1 300px' } }, ...[['1', 'Read a chapter', 'Mark sections complete as you go — finishing a chapter schedules your Day +1 recall.'], ['2', 'Practise', 'MCQs are auto-checked against the source key; descriptive answers are self-assessed against model solutions.'], ['3', 'Revise & measure', 'Recalls at Day +1, +3, +7, +14 feed retention; mastery uses five evidence dimensions.']].map(([n, t, d]) => h('div', { class: 'row nowrap', style: { alignItems: 'flex-start' } }, h('span', { class: 'badge gold' }, n), h('div', {}, h('b', {}, t), h('div', { class: 'small muted' }, d)))))));
}
