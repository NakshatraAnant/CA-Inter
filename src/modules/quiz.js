// Quiz & Tests — ten quiz modes, configurable, timed, auto-saved, deterministic MCQ scoring from source keys.
import { mount, finish, onCleanup } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, toast, confirmDialog, notice, pct, fmtDateTime, refreshIcons, $$ } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { renderNodes } from '../components/content.js';
import { questionMeta, mistakePrompt, TYPE_LABEL } from '../components/question.js';
import { filterQuestions, buildQuiz, scoreQuiz, quizWeight, shuffle } from '../engines/quiz-engine.js';
import { questionStatus, chapterPerformance } from '../engines/analytics-engine.js';
import { clock, fmtDuration, today } from '../engines/dates.js';
import { chart, palette } from '../components/charts.js';
import { navigate } from '../app/router.js';

export const MODES = [
  { id: 'quick', name: 'Quick Quiz', icon: 'zap', desc: '10 random auto-checked MCQs across everything (or one group).' },
  { id: 'chapter', name: 'Chapter Quiz', icon: 'book-open', desc: 'All or some questions from one chapter.' },
  { id: 'topic', name: 'Topic Quiz', icon: 'list-tree', desc: 'Questions from selected sections of a chapter.' },
  { id: 'group', name: 'Group Quiz', icon: 'layers', desc: 'Mixed questions across Group I or Group II.' },
  { id: 'paper', name: 'Paper Quiz', icon: 'file-text', desc: 'Questions from one paper.' },
  { id: 'custom', name: 'Custom Quiz', icon: 'sliders-horizontal', desc: 'Choose chapters, types, difficulty, marks and time.' },
  { id: 'weakness', name: 'Weakness-Based Quiz', icon: 'trending-down', desc: 'From your incorrect questions, open mistakes and weak chapters.' },
  { id: 'formula', name: 'Formula Quiz', icon: 'sigma', desc: 'Recall formulas from the source formula sheets (self-rated).' },
  { id: 'recall', name: 'Closed-Book Recall', icon: 'brain', desc: 'Explain five-level concepts from memory, then compare (self-rated).' },
  { id: 'revision', name: 'Revision Quiz', icon: 'calendar-clock', desc: 'Questions from chapters whose revision is due or recently learned.' },
];

export async function createQuiz({ mode, title, pool, items, count = 10, randomise = true, timeLimitMin = 0, feedback = 'immediate', maxMarks, config = {} }) {
  const now = Date.now();
  let list = items;
  if (!list) { const b = buildQuiz(pool, { count, randomise, maxMarks }); list = b.questionIds.map(id => ({ kind: 'q', id })); config.seed = b.seed; }
  const quiz = { id: 'QZ' + now, mode, title, items: list, config: { ...config, count, randomise, timeLimitMin, feedback }, answers: {}, flags: {}, times: {}, checked: {}, startedAt: now, endsAt: timeLimitMin ? now + timeLimitMin * 60000 : null, status: 'in-progress', current: 0 };
  await user.saveQuiz(quiz); return quiz.id;
}

export async function renderBuilder({ query }) {
  const v = mount({ crumbs: [{ label: 'Quiz & Tests' }] });
  const [quizzes, attempts, revs, mistakes] = await Promise.all([user.quizzes(), user.attempts(), user.revisions(), user.mistakes()]);
  const status = questionStatus(attempts);
  const preset = query.chapter ? 'chapter' : query.paper ? 'paper' : (query.mode || 'quick');
  let mode = MODES.find(m => m.id === preset) ? preset : 'quick';
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Assessment'), h('h1', {}, 'Quiz & Tests'), h('div', { class: 'sub' }, 'Build a quiz from the source question bank. MCQs are scored deterministically from the source answer keys; descriptive answers are self-assessed against model solutions and reported separately.'))));
  const inprog = quizzes.filter(q => q.status === 'in-progress').sort((a, b) => b.startedAt - a.startedAt);
  if (inprog.length) v.append(card('Resume an unfinished quiz', h('div', { class: 'list' }, inprog.map(q => h('div', { class: 'list-item' }, icon('timer'), h('div', { class: 'grow' }, h('div', { class: 't' }, q.title), h('div', { class: 's' }, `${q.items.length} items · started ${fmtDateTime(q.startedAt)} · ${Object.keys(q.answers).length} answered`)), btn('Resume', { cls: 'sm primary', onClick: () => navigate(`/quiz/${q.id}`) }), btn('', { cls: 'sm icon ghost', icon: 'trash-2', title: 'Discard', onClick: async () => { if (await confirmDialog({ title: 'Discard this quiz?', body: 'Unsubmitted answers will be lost. Nothing is recorded.', confirm: 'Discard', danger: true })) { q.status = 'discarded'; await user.saveQuiz(q); renderBuilder({ query }); } } }))))), { cls: '' });
  const modeGrid = h('div', { class: 'grid cols-4', style: { margin: '16px 0' } });
  const form = h('div', { class: 'card' });
  v.append(modeGrid, form);
  const drawModes = () => { modeGrid.replaceChildren(...MODES.map(m => h('button', { class: `card link tight ${m.id === mode ? 'g1' : ''}`, style: { textAlign: 'left', ...(m.id === mode ? { borderColor: 'var(--gold)' } : {}) }, onclick: () => { mode = m.id; drawModes(); drawForm(); } }, h('div', { class: 'row nowrap' }, icon(m.icon), h('b', {}, m.name)), h('div', { class: 'small muted mt-1' }, m.desc)))); finish(modeGrid); };
  const cfg = { group: query.group || '', paper: query.paper || '', chapter: query.chapter || '', sections: [], count: 10, marks: '', difficulty: [], types: [], time: 0, randomise: true, feedback: 'immediate', autoOnly: false };
  function drawForm() {
    form.replaceChildren();
    const sel = (label, key, opts, onchange) => h('div', { class: 'field' }, h('label', {}, label), h('select', { class: 'select', onchange: (e) => { cfg[key] = e.target.value; onchange?.(); drawForm(); } }, opts.map(([a, b]) => h('option', { value: a, selected: String(cfg[key]) === String(a) }, b))));
    const num = (label, key, min, max) => h('div', { class: 'field' }, h('label', {}, label), h('input', { class: 'input', type: 'number', min, max, value: cfg[key], oninput: (e) => cfg[key] = e.target.value }));
    const multi = (label, key, opts) => h('div', { class: 'field', style: { flex: '1 1 100%' } }, h('label', {}, label), h('div', { class: 'row' }, opts.map(([a, b]) => h('button', { type: 'button', class: `chip ${cfg[key].includes(a) ? 'on' : ''}`, onclick: (e) => { const i = cfg[key].indexOf(a); if (i >= 0) cfg[key].splice(i, 1); else cfg[key].push(a); e.currentTarget.classList.toggle('on'); } }, b))));
    const papers = academic.allPapers();
    const chapters = academic.studyChapters().filter(c => (!cfg.group || c.group === cfg.group) && (!cfg.paper || c.paper === cfg.paper));
    const fields = [];
    const m = MODES.find(x => x.id === mode);
    if (['quick', 'group', 'weakness', 'revision', 'recall', 'formula', 'custom'].includes(mode)) fields.push(sel('Group', 'group', [['', 'Both groups'], ['G1', 'Group I'], ['G2', 'Group II']], () => { cfg.paper = ''; cfg.chapter = ''; }));
    if (['paper', 'chapter', 'topic', 'custom', 'formula', 'recall'].includes(mode)) fields.push(sel('Paper', 'paper', [['', mode === 'paper' ? 'Choose a paper…' : 'All papers'], ...papers.filter(p => !cfg.group || p.group === cfg.group).map(p => [p.id, `Paper ${p.no} — ${p.name}`])], () => { cfg.chapter = ''; }));
    if (['chapter', 'topic', 'formula', 'recall', 'custom'].includes(mode)) fields.push(sel(mode === 'custom' ? 'Chapter (optional)' : 'Chapter', 'chapter', [['', mode === 'chapter' || mode === 'topic' ? 'Choose a chapter…' : 'All chapters'], ...chapters.map(c => [c.id, `${c.id} — ${c.title.slice(0, 60)}`])], () => { cfg.sections = []; }));
    if (mode === 'topic' && cfg.chapter) { const qs = academic.questionsOfChapter(cfg.chapter); const secs = [...new Map(qs.map(q => [q.sectionId, q.sectionTitle])).entries()]; fields.push(multi('Topics (sections with questions)', 'sections', secs)); }
    fields.push(num(mode === 'formula' || mode === 'recall' ? 'Number of items' : 'Number of questions', 'count', 1, 100));
    if (!['formula', 'recall'].includes(mode)) {
      fields.push(num('Max total marks (optional)', 'marks', 0, 300));
      fields.push(multi('Difficulty', 'difficulty', [['easy', 'Easy'], ['moderate', 'Moderate'], ['difficult', 'Difficult'], ['hard', 'Hard']]));
      fields.push(multi('Question types', 'types', Object.entries(TYPE_LABEL)));
    }
    fields.push(num('Time limit (minutes, 0 = untimed)', 'time', 0, 300));
    fields.push(h('div', { class: 'field' }, h('label', {}, 'Order'), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cfg.randomise, onchange: (e) => cfg.randomise = e.target.checked }), 'Randomise')));
    if (!['formula', 'recall'].includes(mode)) fields.push(h('div', { class: 'field' }, h('label', {}, 'Feedback'), h('div', { class: 'seg' }, [['immediate', 'After each question'], ['end', 'At the end']].map(([a, b]) => h('button', { type: 'button', class: cfg.feedback === a ? 'on' : '', onclick: (e) => { cfg.feedback = a; [...e.currentTarget.parentElement.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); } }, b)))));
    if (mode === 'quick') { cfg.autoOnly = true; }
    const startBtn = btn(`Start ${m.name}`, { icon: 'play', cls: 'primary', onClick: start });
    form.append(h('div', { class: 'card-head' }, icon(m.icon), h('h2', {}, m.name), h('span', { class: 'hint' }, m.desc)), h('div', { class: 'filters' }, fields), h('div', { class: 'row mt-2' }, h('span', { class: 'small muted', id: 'pool-n' }), h('span', { class: 'spacer' }), startBtn));
    finish(form);
  }
  function poolFor() {
    const f = { group: cfg.group || null, paper: cfg.paper || null, difficulty: cfg.difficulty.length ? cfg.difficulty : null, types: cfg.types.length ? cfg.types : null };
    const all = academic.allQuestions();
    switch (mode) {
      case 'quick': return filterQuestions(all, { ...f, autoOnly: true });
      case 'chapter': return cfg.chapter ? filterQuestions(all, { ...f, chapter: cfg.chapter }) : [];
      case 'topic': return cfg.chapter ? filterQuestions(all, { ...f, chapter: cfg.chapter }).filter(q => !cfg.sections.length || cfg.sections.includes(q.sectionId)) : [];
      case 'group': return filterQuestions(all, f);
      case 'paper': return cfg.paper ? filterQuestions(all, f) : [];
      case 'custom': return filterQuestions(all, { ...f, chapter: cfg.chapter || null });
      case 'weakness': {
        const wrong = new Set([...status.entries()].filter(([, s]) => s.last === 'incorrect').map(([k]) => k));
        mistakes.filter(m => m.status === 'open').forEach(m => wrong.add(m.questionId));
        const perf = chapterPerformance(attempts); const weakCh = new Set(Object.entries(perf).filter(([, p]) => p.n >= 2 && p.pct != null && p.pct < 50).map(([k]) => k));
        return filterQuestions(all, f).filter(q => wrong.has(q.id) || (weakCh.has(q.chapterId) && status.get(q.id)?.last !== 'correct'));
      }
      case 'revision': { const t = today(); const ch = new Set(revs.filter(r => r.status !== 'completed').map(r => r.id)); return filterQuestions(all, f).filter(q => ch.has(q.chapterId)); }
      default: return [];
    }
  }
  async function start() {
    const count = Math.max(1, Math.min(100, +cfg.count || 10));
    const timeLimitMin = Math.max(0, +cfg.time || 0);
    if (mode === 'formula') {
      let fs = academic.allFormulas().filter(f => (!cfg.group || f.group === cfg.group) && (!cfg.paper || f.paper === cfg.paper) && (!cfg.chapter || f.chapterId === cfg.chapter));
      if (!fs.length) return toast('No formula entries for this selection in the source formula sheets.', 'warn');
      if (cfg.randomise) fs = shuffle(fs, Date.now() & 0xffffffff);
      const id = await createQuiz({ mode, title: 'Formula Quiz', items: fs.slice(0, count).map(f => ({ kind: 'formula', id: f.id })), count, timeLimitMin, feedback: 'immediate' });
      return navigate(`/quiz/${id}`);
    }
    if (mode === 'recall') {
      let cs = academic.allConcepts().filter(c => (!cfg.group || c.group === cfg.group) && (!cfg.paper || c.paper === cfg.paper) && (!cfg.chapter || c.chapterId === cfg.chapter));
      if (!cs.length) return toast('No five-level concepts for this selection.', 'warn');
      if (cfg.randomise) cs = shuffle(cs, Date.now() & 0xffffffff);
      const id = await createQuiz({ mode, title: 'Closed-Book Recall', items: cs.slice(0, count).map(c => ({ kind: 'recall', id: c.id })), count, timeLimitMin, feedback: 'immediate' });
      return navigate(`/quiz/${id}`);
    }
    const pool = poolFor();
    if (!pool.length) return toast(mode === 'weakness' ? 'No weaknesses recorded yet — attempt some questions first.' : mode === 'revision' ? 'No chapters are in your revision schedule yet.' : 'No questions match. Choose a paper/chapter or relax the filters.', 'warn');
    const scope = cfg.chapter ? academic.chapterInfo(cfg.chapter)?.title : cfg.paper ? academic.paperOf(cfg.paper)?.name : cfg.group ? academic.groupOf(cfg.group).name : 'All papers';
    const id = await createQuiz({ mode, title: `${MODES.find(m => m.id === mode).name} — ${scope}`, pool, count, randomise: cfg.randomise, timeLimitMin, feedback: cfg.feedback, maxMarks: +cfg.marks || undefined, config: { scope } });
    navigate(`/quiz/${id}`);
  }
  drawModes(); drawForm();
  if (query.start && (query.chapter || query.paper)) { mode = query.chapter ? 'chapter' : 'paper'; cfg.count = 10; return start(); }
  // history
  const done = quizzes.filter(q => q.status === 'submitted').sort((a, b) => b.submittedAt - a.submittedAt);
  v.append(card('Quiz history', done.length ? h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, ['Quiz', 'When', 'Score', 'Accuracy', 'Time', ''].map(t => h('th', {}, t)))), h('tbody', {}, done.slice(0, 30).map(q => h('tr', {}, h('td', {}, q.title), h('td', {}, fmtDateTime(q.submittedAt)), h('td', { class: 'num' }, q.result ? `${q.result.marks}/${q.result.max}` : '—'), h('td', { class: 'num' }, pct(q.result?.accuracy)), h('td', { class: 'num' }, fmtDuration(q.result?.timeSec)), h('td', {}, h('a', { class: 'btn xs', href: `#/quiz/${q.id}/result` }, 'Results')))))) : empty('history', 'No quizzes taken yet', 'Completed quizzes and their results appear here.'), { cls: 'mt-3' }));
  finish();
}

// ───────── run ─────────
export async function renderRun({ params }) {
  const quiz = await user.getQuiz(params.id);
  if (!quiz) return navigate('/quiz');
  if (quiz.status === 'submitted') return navigate(`/quiz/${quiz.id}/result`, { replace: true });
  const v = mount({ crumbs: [{ label: 'Quiz & Tests', href: '/quiz' }, { label: quiz.title }] });
  const items = quiz.items;
  let enteredAt = Date.now();
  const timerEl = h('span', { class: 'timer', 'aria-live': 'off' });
  const paletteEl = h('div', { class: 'palette-grid', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(40px, 1fr))' } });
  const stage = h('div');
  const progress = h('div', { class: 'bar', style: { marginTop: '10px' } }, h('i'));
  v.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, h('h1', { style: { fontSize: '20px' } }, quiz.title), h('span', { class: 'spacer' }), quiz.endsAt ? timerEl : badge('Untimed', 'outline'), btn('Submit quiz', { icon: 'send', cls: 'primary', onClick: () => submit(false) })), progress,
    h('div', { class: 'grid', style: { gridTemplateColumns: 'minmax(0,1fr) 240px', marginTop: '16px', alignItems: 'start' } }, stage, h('div', { class: 'card tight', style: { position: 'sticky', top: '76px' } }, h('div', { class: 'label-sm', style: { marginBottom: '8px' } }, 'Question palette'), paletteEl, h('div', { class: 'exam-legend' }, h('div', {}, h('span', { class: 'badge ok' }, '1'), ' answered'), h('div', {}, h('span', { class: 'badge', style: { boxShadow: 'inset 0 0 0 2px var(--c-memory)' } }, '1'), ' marked for review'), h('div', { class: 'small' }, 'Keys: j next · k previous')))));
  const save = () => user.saveQuiz(quiz);
  const accTime = () => { const it = items[quiz.current]; const k = it.kind + ':' + it.id; quiz.times[k] = (quiz.times[k] || 0) + Math.round((Date.now() - enteredAt) / 1000); enteredAt = Date.now(); };
  const key = (it) => it.kind + ':' + it.id;
  function drawPalette() {
    paletteEl.replaceChildren(...items.map((it, i) => h('button', { class: `pq ${quiz.answers[key(it)] != null ? 'ans' : ''} ${quiz.flags[key(it)] ? 'rev' : ''} ${i === quiz.current ? 'cur' : ''}`, 'aria-label': `Item ${i + 1}`, onclick: () => go(i) }, i + 1)));
    const n = Object.keys(quiz.answers).length; progress.firstChild.style.width = `${n / items.length * 100}%`;
  }
  function go(i) { if (i < 0 || i >= items.length) return; accTime(); quiz.current = i; save(); draw(); }
  function draw() {
    const it = items[quiz.current]; const k = key(it); stage.replaceChildren();
    const flagBtn = btn(quiz.flags[k] ? 'Marked for review' : 'Mark for review', { icon: 'flag', cls: `sm ${quiz.flags[k] ? 'on' : 'ghost'}`, onClick: () => { quiz.flags[k] = !quiz.flags[k]; save(); draw(); } });
    const nav = h('div', { class: 'row mt-2' }, btn('Previous', { icon: 'chevron-left', cls: 'sm', disabled: quiz.current === 0, onClick: () => go(quiz.current - 1) }), flagBtn, h('span', { class: 'spacer' }), quiz.current < items.length - 1 ? btn('Save & next', { icon: 'chevron-right', cls: 'sm primary', onClick: () => go(quiz.current + 1) }) : btn('Finish & submit', { icon: 'send', cls: 'sm primary', onClick: () => submit(false) }));
    const head = h('div', { class: 'row', style: { marginBottom: '10px' } }, h('span', { class: 'badge gold' }, `${quiz.current + 1} / ${items.length}`));
    if (it.kind === 'q') {
      const q = academic.getQuestion(it.id);
      head.append(h('span', { class: 'mono small', style: { color: 'var(--gold-2)' } }, q.id), h('b', {}, q.title), ...questionMeta(q));
      const body = h('div', { class: 'card' }, head, h('div', { class: 'doc-inline', style: { fontFamily: 'var(--font-read)', fontSize: '16px', lineHeight: 1.65 } }, renderNodes(q.body, { levelMode: 'flat' })));
      const checked = quiz.checked[k];
      if (q.autoCheck) {
        const opts = h('div', { class: 'options', role: 'radiogroup' }, q.options.map(o => {
          const isSel = quiz.answers[k] === o.key; const cls = checked ? ([].concat(q.answer).includes(o.key) ? 'correct' : isSel ? 'wrong' : '') : isSel ? 'sel' : '';
          return h('button', { class: `opt ${cls}`, role: 'radio', 'aria-checked': String(isSel), disabled: !!checked, onclick: () => { quiz.answers[k] = o.key; save(); draw(); drawPalette(); } }, h('span', { class: 'k' }, o.key), h('span', {}, o.text));
        }));
        body.append(opts);
        if (quiz.config.feedback === 'immediate' && quiz.answers[k] && !checked) body.append(btn('Check answer', { icon: 'check', cls: 'sm', onClick: () => { quiz.checked[k] = true; save(); draw(); } }));
        if (checked) { const ok = quiz.answers[k] === [].concat(q.answer)[0]; body.append(h('div', { class: `result-line ${ok ? 'ok' : 'bad'}` }, icon(ok ? 'circle-check' : 'circle-x'), ok ? 'Correct' : `Incorrect — source key (${q.answer})`), h('div', { class: 'solution-wrap doc-inline', style: { fontFamily: 'var(--font-read)' } }, renderNodes(q.solution || [], { levelMode: 'flat' }))); }
      } else {
        const ta = h('textarea', { class: 'textarea answer-area', placeholder: 'Write your answer / working. You will self-assess it against the model solution.', oninput: (e) => { quiz.answers[k] = e.target.value; saveDeb(); } }, quiz.answers[k] || '');
        body.append(h('div', { class: 'mt-1' }, ta), h('label', { class: 'check mt-1' }, h('input', { type: 'checkbox', checked: quiz.answers[k] === '[on paper]', onchange: (e) => { quiz.answers[k] = e.target.checked ? '[on paper]' : ''; save(); drawPalette(); } }), 'I answered this on paper'));
        if (quiz.config.feedback === 'immediate') body.append(selfMarkBlock(q, k));
      }
      stage.append(body, nav);
    } else if (it.kind === 'formula') {
      const f = academic.allFormulas().find(x => x.id === it.id);
      const hidden = h('div', { class: 'callout solution', hidden: !quiz.checked[k] }, h('div', { class: 'callout-head' }, h('span', { class: 'callout-lab' }, 'Source formula')), h('div', { class: 'mono', style: { fontSize: '15px' } }, f.expression), f.cells.length > 2 ? h('div', { class: 'small mt-1' }, f.columns.map((c, i) => i !== f.formulaCol && f.cells[i] && i !== 0 ? h('div', {}, h('b', {}, c + ': '), f.cells[i]) : null)) : null);
      const prompt = f.formulaCol === 0 ? `${f.name} — ${f.cells[1] || ''}` : f.name;
      stage.append(h('div', { class: 'card' }, head, h('div', { class: 'small muted' }, `${f.category} · ${f.chapterTitle}`), h('h2', { style: { fontSize: '19px', margin: '10px 0' } }, `Write the formula: ${prompt}`),
        h('textarea', { class: 'textarea', placeholder: 'Write the formula from memory…', oninput: (e) => { quiz.answers[k + ':text'] = e.target.value; saveDeb(); } }, quiz.answers[k + ':text'] || ''),
        h('div', { class: 'row mt-1' }, quiz.checked[k] ? null : btn('Reveal', { icon: 'eye', cls: 'sm', onClick: () => { quiz.checked[k] = true; save(); draw(); } })), hidden,
        quiz.checked[k] ? h('div', { class: 'row mt-1' }, h('span', { class: 'small muted' }, 'Did you recall it correctly?'), btn('Yes, correct', { cls: `sm ${quiz.answers[k] === 'right' ? 'ok' : ''}`, onClick: () => { quiz.answers[k] = 'right'; save(); draw(); drawPalette(); } }), btn('Partly', { cls: `sm ${quiz.answers[k] === 'partial' ? 'on' : ''}`, onClick: () => { quiz.answers[k] = 'partial'; save(); draw(); drawPalette(); } }), btn('No', { cls: `sm ${quiz.answers[k] === 'wrong' ? 'danger' : ''}`, onClick: () => { quiz.answers[k] = 'wrong'; save(); draw(); drawPalette(); } })) : null), nav);
    } else if (it.kind === 'recall') {
      const c = academic.getConcept(it.id);
      const holder = h('div', { hidden: !quiz.checked[k] });
      if (quiz.checked[k]) academic.getChapter(c.chapterId).then(ch => { const s = ch.sections.find(x => x.id === c.sectionId); c.levels.filter(l => l.lvl >= 3).forEach(l => { const n = s.nodes[l.nodeIndex]; if (n) holder.append(h('div', { class: 'callout level' }, h('div', { class: 'callout-head' }, h('span', { class: 'lvl-num' }, l.lvl), h('span', { class: 'callout-ti' }, l.title)), h('div', { class: 'callout-body doc-inline', style: { fontFamily: 'var(--font-read)' } }, renderNodes(n.body, { levelMode: 'flat' })))); }); finish(holder); });
      stage.append(h('div', { class: 'card' }, head, h('div', { class: 'small muted' }, academic.chapterInfo(c.chapterId)?.title), h('h2', { style: { fontSize: '19px', margin: '10px 0' } }, `Explain from memory: ${c.title}`),
        h('textarea', { class: 'textarea', placeholder: 'Rule, purpose, exceptions, keywords…', oninput: (e) => { quiz.answers[k + ':text'] = e.target.value; saveDeb(); } }, quiz.answers[k + ':text'] || ''),
        quiz.checked[k] ? null : btn('Compare with source (Levels 3–5)', { icon: 'eye', cls: 'sm mt-1', onClick: () => { quiz.checked[k] = true; save(); draw(); } }), holder,
        quiz.checked[k] ? h('div', { class: 'row mt-1' }, h('span', { class: 'small muted' }, 'How complete was your recall?'), [['1', 'Complete'], ['0.75', 'Mostly'], ['0.5', 'Half'], ['0.25', 'Fragments'], ['0', 'None']].map(([val, l]) => btn(l, { cls: `sm ${quiz.answers[k] === val ? 'on' : ''}`, onClick: () => { quiz.answers[k] = val; save(); draw(); drawPalette(); } }))) : null), nav);
    }
    drawPalette(); finish(stage);
  }
  function selfMarkBlock(q, k) {
    const max = quizWeight(q);
    if (!quiz.checked[k]) return btn('Reveal model solution & self-mark', { icon: 'eye', cls: 'sm mt-1', onClick: () => { quiz.checked[k] = true; save(); draw(); } });
    const inp = h('input', { class: 'input', type: 'number', min: 0, max, step: 0.5, value: quiz.answers[k + ':marks'] ?? '', style: { width: '100px' }, oninput: (e) => { quiz.answers[k + ':marks'] = e.target.value; saveDeb(); } });
    return h('div', {}, h('div', { class: 'solution-wrap doc-inline', style: { fontFamily: 'var(--font-read)' } }, renderNodes(q.solution || [], { levelMode: 'flat' })), h('div', { class: 'rubric' }, h('div', { class: 'row' }, h('b', {}, 'Self-assessment'), h('span', { class: 'small muted' }, `Marks you would award (0–${max})`), inp)));
  }
  let st; const saveDeb = () => { clearTimeout(st); st = setTimeout(() => { save(); drawPalette(); }, 400); };
  async function submit(auto) {
    accTime();
    if (!auto) {
      const unanswered = items.filter(it => quiz.answers[key(it)] == null || quiz.answers[key(it)] === '').length;
      const flagged = items.filter(it => quiz.flags[key(it)]).length;
      if (!await confirmDialog({ title: 'Submit quiz?', body: h('div', {}, h('p', {}, `${items.length - unanswered} of ${items.length} answered.`), unanswered ? h('p', {}, `${unanswered} unanswered will score zero.`) : null, flagged ? h('p', {}, `${flagged} marked for review.`) : null), confirm: 'Submit' })) return;
    }
    clearInterval(tick);
    await finalize(quiz);
    navigate(`/quiz/${quiz.id}/result`);
  }
  let tick = null;
  if (quiz.endsAt) { const upd = () => { const left = Math.round((quiz.endsAt - Date.now()) / 1000); timerEl.textContent = clock(left); timerEl.classList.toggle('low', left < 120); if (left <= 0) { clearInterval(tick); toast('Time is up — quiz submitted automatically.', 'warn'); submit(true); } }; upd(); tick = setInterval(upd, 1000); onCleanup(() => clearInterval(tick)); }
  const keyH = (e) => { if (e.detail.key === 'j') go(quiz.current + 1); if (e.detail.key === 'k') go(quiz.current - 1); };
  document.addEventListener('cam:key', keyH); onCleanup(() => document.removeEventListener('cam:key', keyH));
  onCleanup(() => { accTime(); save(); });
  draw(); finish();
}

// Score + record attempts/evidence exactly once.
export async function finalize(quiz) {
  if (quiz.status === 'submitted') return quiz;
  const key = (it) => it.kind + ':' + it.id;
  const qItems = quiz.items.filter(it => it.kind === 'q').map(it => academic.getQuestion(it.id)).filter(Boolean);
  const answers = {};
  for (const q of qItems) { const k = 'q:' + q.id; const a = quiz.answers[k]; answers[q.id] = { choice: q.autoCheck ? a ?? null : undefined, text: q.autoCheck ? undefined : a, selfMarks: !q.autoCheck && quiz.answers[k + ':marks'] !== undefined && quiz.answers[k + ':marks'] !== '' ? +quiz.answers[k + ':marks'] : undefined, timeSec: quiz.times[k] || 0, attempted: !!a }; }
  const result = scoreQuiz(qItems, answers);
  // formula / recall items (self-rated)
  const extra = quiz.items.filter(it => it.kind !== 'q').map(it => { const a = quiz.answers[key(it)]; const score = it.kind === 'formula' ? ({ right: 1, partial: 0.5, wrong: 0 }[a] ?? null) : (a != null ? +a : null); return { ...it, score, timeSec: quiz.times[key(it)] || 0 }; });
  quiz.result = { ...result, extra, rated: extra.filter(e => e.score != null).length, extraAvg: extra.filter(e => e.score != null).length ? extra.filter(e => e.score != null).reduce((a, e) => a + e.score, 0) / extra.filter(e => e.score != null).length : null };
  quiz.status = 'submitted'; quiz.submittedAt = Date.now();
  await user.saveQuiz(quiz);
  for (const r of result.rows) {
    if (r.status === 'unanswered' || r.status === 'unmarked') continue;
    await user.recordAttempt({ questionId: r.id, kind: 'quiz', quizId: quiz.id, choice: r.choice, correct: r.auto ? r.status === 'correct' : null, marksAwarded: r.marks, maxMarks: r.max, timeSec: r.timeSec, independent: true });
  }
  for (const e of extra) {
    if (e.score == null) continue;
    const chapterId = e.kind === 'formula' ? academic.allFormulas().find(f => f.id === e.id)?.chapterId : academic.getConcept(e.id)?.chapterId;
    if (chapterId && academic.chapterInfo(chapterId)?.kind === 'chapter') await user.addEvidence({ topicId: chapterId, dimension: 'concept', score: e.score, source: e.kind === 'formula' ? 'formula-quiz' : 'closed-book-recall', ref: e.id });
  }
  return quiz;
}

export async function renderResult({ params }) {
  const quiz = await user.getQuiz(params.id); if (!quiz) return navigate('/quiz');
  if (quiz.status !== 'submitted') await finalize(quiz);
  const v = mount({ crumbs: [{ label: 'Quiz & Tests', href: '/quiz' }, { label: 'Results' }] });
  const r = quiz.result;
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Quiz results'), h('h1', {}, quiz.title), h('div', { class: 'sub' }, `Submitted ${fmtDateTime(quiz.submittedAt)}`)),
    h('div', { class: 'actions' }, btn('Retest same questions', { icon: 'rotate-ccw', onClick: async () => { const id = await createQuiz({ mode: quiz.mode, title: `${quiz.title} (retest)`, items: quiz.items, timeLimitMin: quiz.config.timeLimitMin, feedback: quiz.config.feedback }); navigate(`/quiz/${id}`); } }),
      r.rows.some(x => x.status === 'incorrect' || x.status === 'unanswered') ? btn('Retest incorrect only', { icon: 'target', cls: 'primary', onClick: async () => { const items = r.rows.filter(x => x.status === 'incorrect' || x.status === 'unanswered').map(x => ({ kind: 'q', id: x.id })); const id = await createQuiz({ mode: 'weakness', title: `${quiz.title} — incorrect retest`, items, feedback: 'immediate' }); navigate(`/quiz/${id}`); } }) : null)));
  const timeTaken = Math.round(((quiz.submittedAt || Date.now()) - quiz.startedAt) / 1000);
  v.append(h('div', { class: 'grid cols-6' },
    metricBox('Marks obtained', r.max ? `${r.marks}` : '—', r.max ? `of ${r.max} maximum` : 'No scored questions'), metricBox('Accuracy (auto-checked)', pct(r.accuracy), 'MCQs only'),
    metricBox('Correct', r.correct, ''), metricBox('Incorrect', r.incorrect, ''), metricBox('Unanswered', r.unanswered + (r.unmarked ? ` (+${r.unmarked} unmarked)` : ''), ''), metricBox('Time taken', fmtDuration(timeTaken), quiz.config.timeLimitMin ? `Limit ${quiz.config.timeLimitMin} min` : 'Untimed')));
  if (r.unmarked) v.append(h('div', { class: 'mt-2' }, notice('warn', `${r.unmarked} descriptive answer(s) were not self-marked, so they are excluded from marks. Open them below to see the model solution.`)));
  if (r.extra?.length) v.append(h('div', { class: 'mt-2' }, notice('info', `${r.rated} of ${r.extra.length} recall/formula items self-rated · average ${pct(r.extraAvg)} — recorded as conceptual-understanding evidence.`)));
  const p = palette();
  if (r.rows.length) v.append(h('div', { class: 'grid cols-2 mt-3' },
    card('Chapter-wise performance', chart('bar', { labels: r.byChapter.map(c => c.key.slice(0, 28)), datasets: [{ label: 'Marks %', data: r.byChapter.map(c => c.max ? Math.round(c.marks / c.max * 100) : 0), backgroundColor: p.gold, borderRadius: 6 }] }, { indexAxis: 'y', scales: { x: { max: 100 } } }, { cls: 'sm' })),
    card('Difficulty-wise performance', chart('bar', { labels: r.byDifficulty.map(c => c.key), datasets: [{ label: 'Correct', data: r.byDifficulty.map(c => c.correct), backgroundColor: p.ok, borderRadius: 6 }, { label: 'Attempted', data: r.byDifficulty.map(c => c.n), backgroundColor: p.border, borderRadius: 6 }] }, {}, { cls: 'sm' }))));
  const list = h('div', { class: 'stack mt-3' });
  for (const row of r.rows) {
    const q = academic.getQuestion(row.id);
    const det = h('details', { class: 'card tight' }, h('summary', { style: { cursor: 'pointer' } }, h('span', { class: 'row', style: { display: 'inline-flex' } }, badge(row.status, row.status === 'correct' ? 'ok' : row.status === 'incorrect' ? 'bad' : 'outline'), h('span', { class: 'mono small', style: { color: 'var(--gold-2)' } }, q.id), h('b', {}, q.title), h('span', { class: 'small muted' }, `${row.marks}/${row.max} · ${row.timeSec}s`))),
      h('div', { class: 'doc-inline mt-1', style: { fontFamily: 'var(--font-read)' } }, renderNodes(q.body, { levelMode: 'flat' })),
      q.autoCheck ? h('p', { class: 'small' }, `Your answer: ${row.choice ? `(${row.choice})` : '—'} · Source key: (${[].concat(q.answer).join(', ')})`) : null,
      h('div', { class: 'solution-wrap doc-inline', style: { fontFamily: 'var(--font-read)' } }, renderNodes(q.solution || [], { levelMode: 'flat' })),
      !q.autoCheck && quiz.answers['q:' + q.id] && quiz.answers['q:' + q.id] !== '[on paper]' ? h('div', { class: 'rubric' }, h('div', { class: 'small muted' }, 'Your answer'), h('div', { style: { whiteSpace: 'pre-wrap', fontSize: '13px' } }, String(quiz.answers['q:' + q.id]).slice(0, 4000))) : null,
      row.status === 'unmarked' ? markLaterBlock(quiz, q, row) : null,
      row.status === 'incorrect' ? mistakePrompt(q, { response: row.choice ? `(${row.choice})` : 'see quiz', correctResponse: q.autoCheck ? `(${q.answer})` : 'See model solution', source: 'quiz' }) : null);
    list.append(det);
  }
  if (r.rows.length) v.append(h('h2', { class: 'mt-3', style: { fontSize: '15px' } }, 'Detailed explanations'), list);
  finish();
}
// Self-mark a descriptive answer after submission ("feedback at the end" quizzes).
function markLaterBlock(quiz, q, row) {
  const inp = h('input', { class: 'input', type: 'number', min: 0, max: row.max, step: 0.5, style: { width: '100px' }, 'aria-label': 'Marks awarded' });
  return h('div', { class: 'rubric' }, h('div', { class: 'row' }, h('b', {}, 'Self-mark this answer'), h('span', { class: 'small muted' }, `0–${row.max}, against the model solution above`), inp, btn('Save marks', { cls: 'sm primary', onClick: async () => {
    const m = parseFloat(inp.value); if (isNaN(m) || m < 0 || m > row.max) return toast(`Enter 0–${row.max}`, 'warn');
    quiz.answers['q:' + q.id + ':marks'] = m;
    const qItems = quiz.items.filter(it => it.kind === 'q').map(it => academic.getQuestion(it.id)).filter(Boolean);
    const answers = {}; for (const x of qItems) { const k = 'q:' + x.id; const a = quiz.answers[k]; answers[x.id] = { choice: x.autoCheck ? a ?? null : undefined, text: x.autoCheck ? undefined : a, selfMarks: !x.autoCheck && quiz.answers[k + ':marks'] !== undefined && quiz.answers[k + ':marks'] !== '' ? +quiz.answers[k + ':marks'] : undefined, timeSec: quiz.times[k] || 0, attempted: !!a }; }
    quiz.result = { ...quiz.result, ...scoreQuiz(qItems, answers) }; await user.saveQuiz(quiz);
    await user.recordAttempt({ questionId: q.id, kind: 'quiz', quizId: quiz.id, correct: null, marksAwarded: m, maxMarks: row.max, timeSec: row.timeSec, independent: true });
    toast('Marks saved', 'ok'); renderResult({ params: { id: quiz.id } });
  } })));
}
function metricBox(label, value, foot) { return h('div', { class: 'card tight metric' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), foot ? h('div', { class: 'foot' }, foot) : null); }
