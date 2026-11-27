// Question Bank — all 993 indexed source questions with filtering, practice sets and per-question history.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, empty, debounce, paginate, pager, toast, fmtDateTime, promptDialog, confirmDialog, notice } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { questionCard, questionMeta, TYPE_LABEL, provenanceBadge } from '../components/question.js';
import { filterQuestions } from '../engines/quiz-engine.js';
import { questionStatus, chapterPerformance } from '../engines/analytics-engine.js';
import { navigate, setQuery } from '../app/router.js';
import { getKV, setKV } from '../app/state.js';

const VIEWS = [['all', 'All questions'], ['unattempted', 'Unattempted'], ['incorrect', 'Incorrect'], ['bookmarked', 'Bookmarked'], ['weak', 'Weak-topic questions'], ['chapters', 'Chapter practice sets'], ['custom', 'Custom practice sets']];

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Question Bank' }] });
  const [attempts, bms] = await Promise.all([user.attempts(), user.bookmarkSet()]);
  const status = questionStatus(attempts);
  const all = academic.allQuestions();
  const state = { view: query.view || (query.status === 'incorrect' ? 'incorrect' : 'all'), group: query.group || '', paper: query.paper || '', chapter: query.chapter || '', text: query.text || query.q || '', difficulty: query.difficulty || '', type: query.type || '', marks: query.marks || '', time: query.time || '', status: query.status || '', prov: query.prov || '', page: +query.page || 1, open: query.open || '' };
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Practice'), h('h1', {}, 'Question Bank'), h('div', { class: 'sub' }, `${all.length} indexed practice questions from both source documents (Group I: ${all.filter(q => q.group === 'G1').length}, Group II: ${all.filter(q => q.group === 'G2').length}). Every one is labelled AI-created by the source — none is an ICAI question. ${all.filter(q => q.autoCheck).length} MCQs are auto-checked against the source key; the rest use self-assessment against the model solution.`)),
    h('div', { class: 'actions' }, btn('Quiz from current filter', { icon: 'zap', cls: 'primary', onClick: () => startQuizFromFilter() }))));
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, VIEWS.map(([k, l]) => h('button', { class: state.view === k ? 'on' : '', role: 'tab', onclick: () => { state.view = k; state.page = 1; [...tabs.children].forEach(b => b.classList.toggle('on', b.textContent === l)); draw(); } }, l)));
  v.append(tabs);
  const filterBox = h('div', { class: 'card tight', style: { marginBottom: '14px' } }); v.append(filterBox);
  const out = h('div'); v.append(out);

  const papers = academic.allPapers();
  function filters() {
    const chOpts = academic.studyChapters().filter(c => (!state.paper || c.paper === state.paper) && (!state.group || c.group === state.group));
    const f = (k, label, opts) => h('div', { class: 'field' }, h('label', {}, label), h('select', { class: 'select', onchange: (e) => { state[k] = e.target.value; if (k === 'group') state.paper = state.chapter = ''; if (k === 'paper') state.chapter = ''; state.page = 1; filters(); draw(); } }, opts.map(([a, b]) => h('option', { value: a, selected: String(state[k]) === a }, b))));
    const txt = h('input', { class: 'input', placeholder: 'ID (e.g. FM-07-02) or words in the title', value: state.text, 'aria-label': 'Search by question ID or title' });
    txt.addEventListener('input', debounce(() => { state.text = txt.value.trim(); state.page = 1; draw(); }, 180));
    filterBox.replaceChildren(h('div', { class: 'filters' },
      h('div', { class: 'field', style: { flex: '2 1 220px' } }, h('label', {}, 'Question ID / title'), txt),
      f('group', 'Group', [['', 'Both'], ['G1', 'Group I'], ['G2', 'Group II']]),
      f('paper', 'Paper', [['', 'All papers'], ...papers.filter(p => !state.group || p.group === state.group).map(p => [p.id, `P${p.no} ${p.short}`])]),
      f('chapter', 'Chapter', [['', 'All chapters'], ...chOpts.map(c => [c.id, `${c.id} — ${c.title.replace(/^\w+ Chapter [\w() ]+ — /, '').slice(0, 50)}`]), ...academic.getCatalog().groups.filter(g => g.challengeBank).map(g => [g.challengeBank.id, 'Master-Level Challenge Bank'])]),
      f('difficulty', 'Difficulty', [['', 'Any'], ['easy', 'Easy'], ['moderate', 'Moderate'], ['difficult', 'Difficult'], ['hard', 'Hard']]),
      f('type', 'Type', [['', 'Any type'], ...Object.entries(TYPE_LABEL)]),
      f('marks', 'Marks', [['', 'Any'], ['1-2', '1–2'], ['3-5', '3–5'], ['6-10', '6–10'], ['11-99', '11+']]),
      f('time', 'Suggested time', [['', 'Any'], ['5', '≤ 5 min'], ['10', '≤ 10 min'], ['20', '≤ 20 min']]),
      f('status', 'Your status', [['', 'Any'], ['unattempted', 'Unattempted'], ['attempted', 'Attempted'], ['correct', 'Last attempt correct'], ['incorrect', 'Last attempt incorrect']]),
      f('prov', 'Provenance', [['', 'Any'], ['ai-created', 'AI-created practice'], ['ai-created-master', 'AI-created master challenge']]),
      h('div', { class: 'field', style: { flex: '0 0 auto' } }, h('label', {}, ' '), btn('Reset', { cls: 'ghost', icon: 'rotate-ccw', onClick: () => { Object.assign(state, { group: '', paper: '', chapter: '', text: '', difficulty: '', type: '', marks: '', time: '', status: '', prov: '', page: 1 }); filters(); draw(); } }))));
    finish(filterBox);
  }
  function current() {
    const [mn, mx] = state.marks ? state.marks.split('-').map(Number) : [null, null];
    let st = state.status; if (state.view === 'unattempted') st = 'unattempted'; if (state.view === 'incorrect') st = 'incorrect';
    let list = filterQuestions(all, { group: state.group || null, paper: state.paper || null, chapter: state.chapter || null, difficulty: state.difficulty ? [state.difficulty] : null, types: state.type ? [state.type] : null, minMarks: mn, maxMarks: mx, maxTime: state.time ? +state.time : null, status: st || null, bookmarked: state.view === 'bookmarked', provenance: state.prov || null, text: state.text || null }, { status, bookmarks: bms });
    if (state.view === 'weak') { const perf = chapterPerformance(attempts); const weak = new Set(Object.entries(perf).filter(([, p]) => p.n >= 2 && p.pct != null && p.pct < 50).map(([k]) => k)); list = list.filter(q => weak.has(q.chapterId) && status.get(q.id)?.last !== 'correct'); }
    return list;
  }
  async function startQuizFromFilter() {
    const list = current(); if (!list.length) { toast('No questions in the current filter', 'warn'); return; }
    const { createQuiz } = await import('./quiz.js');
    const id = await createQuiz({ mode: 'custom', title: `Question Bank selection (${list.length})`, pool: list, count: Math.min(list.length, 20), randomise: true, timeLimitMin: 0, feedback: 'immediate' });
    navigate(`/quiz/${id}`);
  }
  async function draw() {
    setQuery(state);
    out.replaceChildren();
    if (state.view === 'chapters') return drawChapterSets();
    if (state.view === 'custom') return drawCustomSets();
    filterBox.hidden = false;
    const list = current();
    const pg = paginate(list, state.page, 20);
    out.append(h('div', { class: 'row', style: { marginBottom: '10px' } }, h('span', { class: 'muted small' }, `${list.length} question${list.length === 1 ? '' : 's'}`), h('span', { class: 'spacer' }), list.length ? btn('Save as practice set', { icon: 'save', cls: 'sm ghost', onClick: async () => { const name = await promptDialog({ title: 'Save custom practice set', label: 'Name', value: `My set ${new Date().toLocaleDateString()}` }); if (!name) return; const sets = (await getKV('practiceSets', [])) || []; sets.push({ id: 'PS' + Date.now(), name, ids: list.slice(0, 200).map(q => q.id), at: Date.now() }); await setKV('practiceSets', sets); toast('Practice set saved', 'ok'); } }) : null));
    if (state.view === 'weak' && !list.length) out.append(notice('info', 'Weak-topic questions appear once a chapter has at least two scored attempts below 50%. They are drawn only from your recorded results.'));
    out.append(list.length ? h('div', { class: 'stack' }, pg.slice.map(q => row(q))) : empty('search-x', 'No questions match', 'Adjust the filters or the selected view.'), pager(pg, (p) => { state.page = p; draw(); window.scrollTo(0, 0); }));
    finish(out);
  }
  function row(q) {
    const st = status.get(q.id);
    const holder = h('div');
    const head = h('div', { class: 'card tight', style: { cursor: 'pointer' }, onclick: (e) => { if (e.target.closest('a,button')) return; toggle(); } },
      h('div', { class: 'row' }, h('span', { class: 'mono small', style: { color: 'var(--gold-2)' } }, q.id), h('b', { style: { flex: '1 1 240px' } }, q.title), ...questionMeta(q),
        st ? badge(st.last === 'correct' ? 'Last: correct' : st.last === 'incorrect' ? 'Last: incorrect' : 'Self-assessed', st.last === 'correct' ? 'ok' : st.last === 'incorrect' ? 'bad' : 'info') : badge('Unattempted', 'outline'), bms.has('question:' + q.id) ? icon('bookmark-check') : null),
      h('div', { class: 'small muted mt-1' }, `${q.chapterTitle} · ${q.sectionTitle}`, ' · ', provenanceBadge(q), ' · ', h('a', { href: `#/question/${q.id}`, style: { color: 'var(--gold-2)' } }, 'Open'), ' · ', h('a', { href: `#/read/${q.chapterId}?s=${q.sectionId}#q-${q.id}`, style: { color: 'var(--gold-2)' } }, 'In chapter')));
    let open = false;
    const toggle = () => { open = !open; if (open) { const c = questionCard(q, { kind: 'bank', showLinks: true }); holder.replaceChildren(c); finish(c); } else holder.replaceChildren(); };
    if (state.open === q.id) setTimeout(toggle);
    return h('div', {}, head, holder);
  }
  function drawChapterSets() {
    filterBox.hidden = true;
    const groups = academic.getCatalog().groups;
    out.append(h('p', { class: 'muted small', style: { marginBottom: '12px' } }, 'Each chapter’s source question bank as a ready-made practice set.'), ...groups.map(g => h('div', { class: 'mt-2' }, h('h3', { style: { marginBottom: '10px' } }, g.name), h('div', { class: 'grid cols-3' }, g.papers.flatMap(p => p.chapters.filter(c => c.questionCount).map(c => {
      const qs = academic.questionsOfChapter(c.id); const att = qs.filter(q => status.has(q.id)).length; const right = qs.filter(q => status.get(q.id)?.last === 'correct').length;
      return h('div', { class: `card tight ${g.id === 'G1' ? 'g1' : 'g2'}` }, h('div', { class: 'mono small muted' }, c.id), h('div', { style: { fontWeight: 600, margin: '4px 0' } }, c.title), h('div', { class: 'small muted' }, `${qs.length} questions · ${att} attempted · ${right} correct`), h('div', { class: 'row mt-1' }, btn('Browse', { cls: 'xs', onClick: () => { state.view = 'all'; state.chapter = c.id; state.page = 1; [...tabs.children].forEach((b, i) => b.classList.toggle('on', i === 0)); filters(); draw(); } }), btn('Practise', { cls: 'xs primary', icon: 'zap', onClick: () => navigate(`/quiz?chapter=${c.id}&start=1`) })));
    })), g.challengeBank ? h('a', { class: 'card tight', href: `#/questions?chapter=${g.challengeBank.id}` }, h('b', {}, 'Master-Level Challenge Bank'), h('div', { class: 'small muted' }, `${g.challengeBank.questionCount} questions`)) : null))));
    finish(out);
  }
  async function drawCustomSets() {
    filterBox.hidden = true;
    const sets = (await getKV('practiceSets', [])) || [];
    if (!sets.length) { out.append(empty('folder-plus', 'No custom practice sets yet', 'Filter the bank, then use “Save as practice set”. Incorrect-question sets can also be generated from Mistake Intelligence.')); return finish(out); }
    out.append(h('div', { class: 'stack' }, sets.map(s => h('div', { class: 'card tight row' }, icon('folder'), h('div', { style: { flex: 1 } }, h('b', {}, s.name), h('div', { class: 'small muted' }, `${s.ids.length} questions · saved ${new Date(s.at).toLocaleDateString()}`)),
      btn('Practise', { cls: 'sm primary', icon: 'zap', onClick: async () => { const { createQuiz } = await import('./quiz.js'); const id = await createQuiz({ mode: 'custom', title: s.name, pool: s.ids.map(academic.getQuestion).filter(Boolean), count: s.ids.length, randomise: false, timeLimitMin: 0, feedback: 'immediate' }); navigate(`/quiz/${id}`); } }),
      btn('', { cls: 'sm icon ghost', icon: 'trash-2', title: 'Delete set', onClick: async () => { if (await confirmDialog({ title: 'Delete practice set?', body: s.name, confirm: 'Delete', danger: true })) { await setKV('practiceSets', sets.filter(x => x.id !== s.id)); draw(); } } })))));
    finish(out);
  }
  filters(); draw(); finish();
}

export async function renderOne({ params }) {
  const q = academic.getQuestion(params.id);
  if (!q) { const v = mount({ crumbs: [{ label: 'Question Bank', href: '/questions' }, { label: params.id }] }); v.append(empty('circle-help', `No question with ID ${params.id}`, 'IDs are exact, e.g. AA-01-02 or CMA-13-07.')); return finish(); }
  const v = mount({ crumbs: [{ label: 'Question Bank', href: '/questions' }, { label: q.chapterTitle, href: `/read/${q.chapterId}?s=${q.sectionId}` }, { label: q.id }] });
  user.setStudyContext(q.paper);
  const sib = academic.questionsOfChapter(q.chapterId); const i = sib.findIndex(x => x.id === q.id);
  v.append(h('div', { class: 'row', style: { marginBottom: '8px' } }, i > 0 ? h('a', { class: 'btn sm', href: `#/question/${sib[i - 1].id}` }, icon('chevron-left'), sib[i - 1].id) : null, h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, `${i + 1} of ${sib.length} in this chapter`), h('span', { class: 'spacer' }), i < sib.length - 1 ? h('a', { class: 'btn sm', href: `#/question/${sib[i + 1].id}` }, sib[i + 1].id, icon('chevron-right')) : null));
  v.append(questionCard(q, { kind: 'bank', showLinks: true }));
  const [hist, mis] = await Promise.all([user.attemptsOf(q.id), user.mistakes()]);
  const myMis = mis.filter(m => m.questionId === q.id);
  v.append(h('div', { class: 'grid cols-2 mt-2' },
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, 'Your attempt history'), h('span', { class: 'hint' }, 'Auditable, never deleted')), hist.length ? h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, ['When', 'Mode', 'Result', 'Time'].map(t => h('th', {}, t)))), h('tbody', {}, hist.slice().reverse().map(a => h('tr', {}, h('td', {}, fmtDateTime(a.at)), h('td', {}, a.kind), h('td', {}, a.correct === true ? badge('Correct', 'ok') : a.correct === false ? badge(`Incorrect ${a.choice ? `(${a.choice})` : ''}`, 'bad') : badge(`${a.marksAwarded}/${a.maxMarks} self`, 'info')), h('td', { class: 'num' }, `${a.timeSec || 0}s`))))) : h('p', { class: 'muted small' }, 'Not attempted yet.')),
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, 'Source & links')), h('dl', { class: 'kv' }, h('dt', {}, 'Source heading'), h('dd', {}, q.heading), h('dt', {}, 'Index location'), h('dd', {}, q.indexLocation || '—'), h('dt', {}, 'Chapter'), h('dd', {}, h('a', { href: `#/read/${q.chapterId}?s=${q.sectionId}#q-${q.id}`, style: { color: 'var(--gold-2)' } }, q.chapterTitle)), h('dt', {}, 'Section'), h('dd', {}, q.sectionTitle), h('dt', {}, 'Auto-check'), h('dd', {}, q.autoCheck ? `Yes — source key (${[].concat(q.answer).join(', ')})` : 'No — self-assessment against model solution'), h('dt', {}, 'Logged mistakes'), h('dd', {}, myMis.length ? h('a', { href: '#/mistakes', style: { color: 'var(--gold-2)' } }, `${myMis.length} (${myMis.filter(m => m.status === 'open').length} open)`) : '0')),
      academic.formulasOfChapter(q.chapterId).length ? h('div', { class: 'mt-2' }, h('a', { class: 'btn sm', href: `#/formulas?chapter=${q.chapterId}` }, icon('sigma'), 'Chapter formulas')) : null)));
  finish();
}
