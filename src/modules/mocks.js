// Mock Examination Centre — 12 AI-created full-length papers from the sources, a timed exam simulator,
// rule-aware optional-question choice, estimated self-marking and weakness analysis.
import { mount, finish, onCleanup } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, toast, confirmDialog, notice, pct, fmtDateTime, refreshIcons, $$ } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { renderNodes } from '../components/content.js';
import { flattenMock, newExam, remainingSec, choiceStatus, canChoose, scoreExam, isCounted, optionalOf } from '../engines/exam-engine.js';
import { CATEGORIES } from '../engines/mistake-engine.js';
import { clock, fmtDuration } from '../engines/dates.js';
import { chart, palette } from '../components/charts.js';
import { navigate } from '../app/router.js';

const ruleText = (c) => c ? `Question ${c.compulsory} compulsory; attempt any ${c.attempt} of Questions ${c.from}–${c.to}` : 'All questions compulsory';

export async function renderCentre({ query }) {
  const v = mount({ crumbs: [{ label: 'Mock Examination Centre' }] });
  const exams = await user.exams();
  const mocks = academic.allMocks().filter(m => !query.paper || m.paper === query.paper);
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Full-length examinations'), h('h1', {}, 'Mock Examination Centre'), h('div', { class: 'sub' }, `${academic.allMocks().length} full-length papers from the sources: 3 for Group I (one per paper) and 9 for Group II (three per paper: diagnostic → ICAI level → challenging).`))));
  v.append(notice('warn', 'Every mock is an AI-created practice paper written for the source documents in the ICAI new-scheme pattern. None is an ICAI question paper, RTP or MTP. Marking guides are estimated by the source authors for self-assessment — not ICAI marking schemes.'));
  const inprog = exams.filter(e => e.status === 'in-progress');
  if (inprog.length) v.append(h('div', { class: 'mt-2' }, card('Examination in progress', h('div', { class: 'list' }, inprog.map(e => h('div', { class: 'list-item' }, icon('timer'), h('div', { class: 'grow' }, h('div', { class: 't' }, e.title), h('div', { class: 's' }, remainingSec(e) > 0 ? `${clock(remainingSec(e))} remaining` : 'Time expired — submit to see results')), btn('Resume', { cls: 'sm primary', onClick: () => navigate(`/exam/${e.id}`) })))))));
  for (const g of academic.getCatalog().groups) {
    const gm = mocks.filter(m => m.group === g.id); if (!gm.length) continue;
    v.append(h('h2', { class: 'mt-3', style: { fontSize: '15px', marginBottom: '12px' } }, g.name), h('div', { class: 'grid cols-3' }, gm.map(m => {
      const mine = exams.filter(e => e.mockId === m.id && e.status === 'submitted' && e.result);
      const best = mine.length ? Math.max(...mine.map(e => e.result.total)) : null;
      const p = academic.paperOf(m.paper);
      return h('a', { class: `card link ${g.id === 'G1' ? 'g1' : 'g2'}`, href: `#/mock/${m.id}` },
        h('div', { class: 'row' }, badge(`Paper ${p.no}`, g.id === 'G1' ? 'g1' : 'g2'), m.level ? badge(m.level, /challeng/i.test(m.level) ? 'bad' : /ICAI/i.test(m.level) ? 'warn' : 'ok') : badge('AI-created', 'outline')),
        h('div', { style: { fontWeight: 650, fontSize: '15px', margin: '10px 0 6px' } }, m.title),
        h('div', { class: 'small muted' }, `${m.rules.durationMin || 180} min · ${m.rules.maxMarks || 100} marks · ${m.mcqTotal} MCQs · ${m.sections.reduce((a, s) => a + s.descriptive.length, 0)} descriptive`),
        h('div', { class: 'small muted' }, m.sections.map(s => ruleText(s.choice)).join(' · ')),
        h('div', { class: 'row mt-2' }, mine.length ? badge(`Best ${best}/${m.rules.maxMarks || 100} (est.)`, 'gold') : badge('Not attempted', 'outline'), mine.length ? h('span', { class: 'small muted' }, `${mine.length} attempt${mine.length > 1 ? 's' : ''}`) : null));
    })));
  }
  const done = exams.filter(e => e.status === 'submitted').sort((a, b) => b.submittedAt - a.submittedAt);
  v.append(card('Examination history', done.length ? h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, ['Paper', 'Submitted', 'Objective', 'Descriptive (self)', 'Total (est.)', ''].map(t => h('th', {}, t)))), h('tbody', {}, done.map(e => h('tr', {}, h('td', {}, e.title), h('td', {}, fmtDateTime(e.submittedAt)), h('td', { class: 'num' }, e.result ? `${e.result.mcqMarks}/${e.result.mcqMax}` : '—'), h('td', { class: 'num' }, e.result ? `${e.result.descMarks}/${e.result.descAllowed}${e.markingDone ? '' : ' (marking pending)'}` : '—'), h('td', { class: 'num' }, e.result ? `${e.result.total}/${e.result.max}` : '—'), h('td', {}, h('a', { class: 'btn xs', href: `#/exam/${e.id}/result` }, 'Analysis')))))) : empty('file-clock', 'No examinations sat yet', 'Sit a mock in one 3-hour block, closed-book, as the source recommends.'), { cls: 'mt-3' }));
  finish();
}

export async function renderMock({ params }) {
  const m = academic.getMock(params.id); if (!m) return navigate('/mocks');
  const v = mount({ crumbs: [{ label: 'Mock Examination Centre', href: '/mocks' }, { label: m.code }], title: m.title });
  const p = academic.paperOf(m.paper);
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, `${p.groupName} · Paper ${p.no} · ${m.level || 'AI-created'}`), h('h1', {}, m.title), h('div', { class: 'sub' }, m.officialStatus)),
    h('div', { class: 'actions' }, btn('Start examination', { icon: 'play', cls: 'primary', onClick: async () => {
      if (!await confirmDialog({ title: 'Start the examination?', body: h('div', {}, h('p', {}, `The ${m.rules.durationMin || 180}-minute timer starts now and keeps running even if you close the browser — your answers are saved continuously on this device.`), h('p', {}, 'Write descriptive answers on paper or in the answer boxes. Do not open the solutions until you submit.')), confirm: 'Start now' })) return;
      const e = newExam(m); await user.saveExam(e); navigate(`/exam/${e.id}`);
    } }))));
  const tabs = h('div', { class: 'tabs' }); const body = h('div'); v.append(tabs, body);
  const views = [['overview', 'Instructions & rules'], ['paper', 'Question paper (source)'], ['solutions', 'Model solutions & marking guide'], ['map', 'Time & chapter map']];
  let cur = 'overview'; let solOk = false;
  const draw = async () => {
    tabs.replaceChildren(...views.map(([k, l]) => h('button', { class: cur === k ? 'on' : '', onclick: () => { cur = k; draw(); } }, l)));
    body.replaceChildren();
    if (cur === 'overview') {
      body.append(h('div', { class: 'grid cols-2' }, h('div', { class: 'doc', style: { padding: 0, maxWidth: 'none', fontSize: '15px' } }, renderNodes(m.instructions)),
        card('Examination rules (from the instructions)', h('div', {}, h('dl', { class: 'kv' }, h('dt', {}, 'Duration'), h('dd', {}, `${m.rules.durationMin || '—'} minutes`), h('dt', {}, 'Maximum marks'), h('dd', {}, m.rules.maxMarks || '—'), h('dt', {}, 'Negative marking'), h('dd', {}, m.rules.negativeMarking === false ? 'None' : 'Not stated'),
          ...m.sections.flatMap(s => [h('dt', {}, s.title ? `Section ${s.id}` : 'Paper'), h('dd', {}, `${s.title ? s.title + ' — ' : ''}${s.mcqs.length} MCQs (${s.mcqs.reduce((a, q) => a + q.marks, 0)} marks); ${ruleText(s.choice)}`)])),
          h('p', { class: 'small muted mt-2' }, 'Choice rules are parsed from the source instructions shown on the left. In the simulator you declare which optional questions you attempt; only those (plus compulsory questions) are evaluated.')))));
    } else if (cur === 'paper') body.append(h('div', { class: 'doc', style: { padding: '8px 0', maxWidth: '900px' } }, renderNodes(m.paperNodes)));
    else if (cur === 'solutions') {
      if (!solOk && !await confirmDialog({ title: 'Open model solutions?', body: 'The source advises not to open solutions until you have sat the paper under exam conditions.', confirm: 'Open solutions' })) { cur = 'overview'; return draw(); }
      solOk = true; body.append(notice('warn', m.markingGuideStatus), h('div', { class: 'doc', style: { padding: '8px 0', maxWidth: '900px' } }, renderNodes(m.solutionNodes)));
    } else body.append(m.extras.length ? h('div', { class: 'doc', style: { padding: '8px 0', maxWidth: '900px' } }, renderNodes(m.extras)) : empty('map', 'No time/chapter map in the source for this paper', 'Group I mock papers include difficulty notes within the solutions instead.'));
    finish(body);
  };
  draw(); finish();
}

// ───────── simulator ─────────
export async function renderExam({ params }) {
  const exam = await user.getExam(params.id); if (!exam) return navigate('/mocks');
  if (exam.status === 'submitted') return navigate(`/exam/${exam.id}/result`, { replace: true });
  const m = academic.getMock(exam.mockId);
  const v = mount({ crumbs: [{ label: 'Mock Examination Centre', href: '/mocks' }, { label: m.code, href: `/mock/${m.id}` }, { label: 'Examination' }], cls: 'flush', title: 'Examination' });
  document.body.classList.add('focus-mode'); onCleanup(() => document.body.classList.remove('focus-mode'));
  const items = flattenMock(m);
  let enteredAt = Date.now();
  const timerEl = h('span', { class: 'timer', role: 'timer' });
  const stage = h('div', { class: 'exam-q' });
  const side = h('aside', { class: 'exam-side', 'aria-label': 'Question palette' });
  const sectionTabs = m.sections.length > 1 ? h('div', { class: 'seg' }) : null;
  v.append(h('div', { class: 'exam' }, h('div', { class: 'exam-main' }, h('div', { class: 'exam-top' }, h('b', {}, m.title), sectionTabs, h('span', { class: 'spacer' }), timerEl,
    btn('', { icon: 'maximize', cls: 'sm icon ghost', title: 'Full screen', onClick: () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => toast('Full screen not available', 'warn')); else document.exitFullscreen?.(); } }),
    btn('Submit', { icon: 'send', cls: 'primary sm', onClick: () => submit(false) })), stage), side));
  const save = () => user.saveExam(exam);
  const accTime = () => { const k = items[exam.current].key; exam.timeOn[k] = (exam.timeOn[k] || 0) + Math.round((Date.now() - enteredAt) / 1000); enteredAt = Date.now(); };
  const go = (i) => { if (i < 0 || i >= items.length) return; accTime(); exam.current = i; save(); draw(); };
  function drawSide() {
    side.replaceChildren();
    for (const s of m.sections) {
      side.append(h('div', { class: 'label-sm', style: { margin: '10px 0 6px' } }, s.title ? `Section ${s.id} — ${s.title}` : 'Part I — MCQs'),
        h('div', { class: 'palette-grid' }, items.map((it, i) => ({ it, i })).filter(({ it }) => it.section === s.id && it.kind === 'mcq').map(({ it, i }) => pq(it, i))),
        h('div', { class: 'label-sm', style: { margin: '10px 0 6px' } }, 'Descriptive'),
        h('div', { class: 'palette-grid' }, items.map((it, i) => ({ it, i })).filter(({ it }) => it.section === s.id && it.kind === 'desc').map(({ it, i }) => pq(it, i))));
    }
    const cs = choiceStatus(m, exam);
    side.append(h('div', { class: 'exam-legend' }, h('div', {}, '■ green = answered · ● purple dot = marked for review · faded = optional not chosen'), ...cs.map(c => h('div', {}, `Section ${c.section}: optional chosen ${c.chosen.length}/${c.rule.attempt} (${c.chosen.map(n => 'Q' + n).join(', ') || 'none yet'})`)), h('div', {}, 'Keys: j next · k previous')));
    const answered = items.filter(it => answeredItem(it)).length;
    side.append(h('div', { class: 'mt-2 small' }, `${answered} of ${items.length} answered`));
  }
  const answeredItem = (it) => it.kind === 'mcq' ? !!exam.answers[it.key] : !!((exam.answers[it.key] || '').trim() || exam.review[it.key + ':paper']);
  function pq(it, i) { const optional = it.kind === 'desc' && !it.compulsory && m.sections.find(s => s.id === it.section)?.choice && !exam.attemptChoice[it.n]; return h('button', { class: `pq ${answeredItem(it) ? 'ans' : ''} ${exam.review[it.key] ? 'rev' : ''} ${i === exam.current ? 'cur' : ''} ${optional ? 'skip' : ''}`, onclick: () => go(i), 'aria-label': `${it.kind === 'mcq' ? 'MCQ' : 'Question'} ${it.n}` }, it.kind === 'mcq' ? it.n : `Q${it.n}`); }
  function draw() {
    const it = items[exam.current]; stage.replaceChildren();
    if (sectionTabs) sectionTabs.replaceChildren(...m.sections.map(s => h('button', { class: it.section === s.id ? 'on' : '', onclick: () => go(items.findIndex(x => x.section === s.id)) }, `Section ${s.id}`)));
    const review = btn(exam.review[it.key] ? 'Marked for review' : 'Mark for review', { icon: 'flag', cls: `sm ${exam.review[it.key] ? 'on' : 'ghost'}`, onClick: () => { exam.review[it.key] = !exam.review[it.key]; save(); draw(); } });
    if (it.kind === 'mcq') {
      const q = it.ref; const cs = q.caseId ? m.cases.find(c => c.id === q.caseId) : null;
      if (cs) stage.append(h('details', { class: 'card tight', open: true, style: { marginBottom: '14px' } }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, cs.title), h('div', { class: 'doc-inline mt-1', style: { fontFamily: 'var(--font-read)', fontSize: '15px', lineHeight: 1.6 } }, renderNodes(cs.nodes, { levelMode: 'flat' }))));
      stage.append(h('div', { class: 'row', style: { marginBottom: '10px' } }, badge(`MCQ ${q.n}`, 'gold'), badge(`${q.marks} mark${q.marks > 1 ? 's' : ''}`, 'outline'), it.section && m.sections.length > 1 ? badge(`Section ${it.section}`, 'outline') : null),
        h('div', { style: { fontFamily: 'var(--font-read)', fontSize: '17px', lineHeight: 1.6, marginBottom: '8px' } }, q.stem), q.stemExtra?.length ? h('div', { class: 'doc-inline', style: { fontFamily: 'var(--font-read)' } }, renderNodes(q.stemExtra, { levelMode: 'flat' })) : null,
        h('div', { class: 'options', role: 'radiogroup' }, q.options.map(o => h('button', { class: `opt ${exam.answers[it.key] === o.key ? 'sel' : ''}`, role: 'radio', 'aria-checked': String(exam.answers[it.key] === o.key), onclick: () => { exam.answers[it.key] = exam.answers[it.key] === o.key ? undefined : o.key; if (!exam.answers[it.key]) delete exam.answers[it.key]; save(); draw(); } }, h('span', { class: 'k' }, o.key), h('span', {}, o.text)))));
    } else {
      const d = it.ref; const s = m.sections.find(x => x.id === it.section); const optional = !d.compulsory && s.choice && d.n >= s.choice.from && d.n <= s.choice.to;
      stage.append(h('div', { class: 'row', style: { marginBottom: '10px' } }, badge(`Question ${d.n}`, 'gold'), d.marks ? badge(`${d.marks} marks`, 'outline') : null, d.compulsory ? badge('Compulsory', 'bad') : optional ? badge('Optional', 'outline') : null),
        optional ? h('label', { class: 'check', style: { marginBottom: '10px' } }, h('input', { type: 'checkbox', checked: !!exam.attemptChoice[d.n], onchange: (e) => { if (e.target.checked && !canChoose(m, exam, d.n)) { e.target.checked = false; toast(`The rules allow only ${s.choice.attempt} of Questions ${s.choice.from}–${s.choice.to}. Untick another first.`, 'warn'); return; } exam.attemptChoice[d.n] = e.target.checked; save(); drawSide(); } }), `I am attempting this question (${ruleText(s.choice)})`) : null,
        h('div', { class: 'doc', style: { padding: 0, maxWidth: 'none', fontSize: '16px' } }, renderNodes(d.nodes)),
        h('label', { class: 'label-sm', for: 'ans' }, 'Your answer / working (saved automatically). You may also write on paper.'),
        h('textarea', { id: 'ans', class: 'textarea answer-area', oninput: (e) => { exam.answers[it.key] = e.target.value; saveDeb(); } }, exam.answers[it.key] || ''),
        h('label', { class: 'check mt-1' }, h('input', { type: 'checkbox', checked: !!exam.review[it.key + ':paper'], onchange: (e) => { exam.review[it.key + ':paper'] = e.target.checked; save(); drawSide(); } }), 'Answered on paper'));
    }
    stage.append(h('div', { class: 'row mt-3' }, btn('Previous', { icon: 'chevron-left', cls: 'sm', disabled: exam.current === 0, onClick: () => go(exam.current - 1) }), review, h('span', { class: 'spacer' }), exam.current < items.length - 1 ? btn('Save & next', { icon: 'chevron-right', cls: 'sm primary', onClick: () => go(exam.current + 1) }) : btn('Review & submit', { icon: 'send', cls: 'sm primary', onClick: () => submit(false) })));
    drawSide(); finish(stage); finish(side); window.scrollTo(0, 0);
  }
  let t; const saveDeb = () => { clearTimeout(t); t = setTimeout(() => { save(); drawSide(); refreshIcons(side); }, 500); };
  async function submit(auto) {
    accTime();
    if (!auto) {
      const un = items.filter(it => it.kind === 'mcq' && !exam.answers[it.key]).length; const rev = Object.entries(exam.review).filter(([k, v2]) => v2 && !k.includes(':')).length;
      const cs = choiceStatus(m, exam);
      if (!await confirmDialog({ title: 'Submit the examination?', body: h('div', {}, h('p', {}, `${un} MCQ(s) unanswered (no negative marking — guessing costs nothing).`), rev ? h('p', {}, `${rev} item(s) marked for review.`) : null, ...cs.filter(c => c.remaining > 0).map(c => h('p', {}, `Section ${c.section}: you have chosen ${c.chosen.length} of ${c.rule.attempt} optional questions.`)), h('p', {}, 'After submitting, MCQs are scored from the source key and you self-mark descriptive answers against the estimated marking guide.')), confirm: 'Submit' })) return;
    }
    clearInterval(tick); exam.status = 'submitted'; exam.submittedAt = Date.now(); exam.result = scoreExam(m, exam); await save();
    document.body.classList.remove('focus-mode'); if (document.fullscreenElement) document.exitFullscreen?.();
    navigate(`/exam/${exam.id}/result`);
  }
  const upd = () => { const left = remainingSec(exam); timerEl.textContent = clock(left); timerEl.classList.toggle('low', left < 600); if (left <= 0) { clearInterval(tick); toast('Time is over — the paper has been submitted.', 'warn', 6000); submit(true); } };
  const tick = setInterval(upd, 1000); upd(); onCleanup(() => clearInterval(tick));
  const keyH = (e) => { if (e.detail.key === 'j') go(exam.current + 1); if (e.detail.key === 'k') go(exam.current - 1); };
  document.addEventListener('cam:key', keyH); onCleanup(() => document.removeEventListener('cam:key', keyH));
  onCleanup(() => { if (exam.status === 'in-progress') { accTime(); save(); } });
  draw(); finish();
}

// ───────── result & analysis ─────────
export async function renderExamResult({ params }) {
  const exam = await user.getExam(params.id); if (!exam) return navigate('/mocks');
  const m = academic.getMock(exam.mockId);
  const v = mount({ crumbs: [{ label: 'Mock Examination Centre', href: '/mocks' }, { label: m.code, href: `/mock/${m.id}` }, { label: 'Analysis' }], title: 'Examination analysis' });
  exam.result = scoreExam(m, exam);
  const r = exam.result;
  if (!exam.evidenceRecorded) { // MCQ results feed problem-solving evidence only where the source chapter map links an item to a chapter
    for (const x of r.perQ.filter(y => y.kind === 'mcq' && y.status !== 'no-key')) for (const c of chaptersOf(m, x.key)) await user.addEvidence({ topicId: c, dimension: 'solving', score: x.status === 'correct' ? 1 : 0, independent: true, source: 'mock-mcq', ref: `${m.id}:${x.key}` });
    exam.evidenceRecorded = true; await user.saveExam(exam);
  }
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Examination analysis'), h('h1', {}, m.title), h('div', { class: 'sub' }, `Submitted ${fmtDateTime(exam.submittedAt)} · time used ${fmtDuration(Math.min(exam.durationMin * 60, Math.round((exam.submittedAt - exam.startedAt) / 1000)))}`)),
    h('div', { class: 'actions' }, btn('Model solutions', { icon: 'book-open', onClick: () => navigate(`/mock/${m.id}`) }), btn('Sit again', { icon: 'rotate-ccw', onClick: async () => { const e = newExam(m); await user.saveExam(e); navigate(`/exam/${e.id}`); } }))));
  v.append(notice('warn', 'Total is an ESTIMATE: objective marks come from the source answer key; descriptive marks are your self-assessment against the source’s estimated marking guide (not an ICAI scheme). This is not a prediction of your ICAI result.'));
  const unmarked = r.perQ.filter(x => x.kind === 'desc' && x.status === 'unmarked').length;
  v.append(h('div', { class: 'grid cols-6 mt-2' }, mb('Objective score', `${r.mcqMarks}/${r.mcqMax}`, `${r.mcqCorrect} correct · ${r.mcqWrong} wrong · ${r.mcqBlank} blank`), mb('Descriptive (self-assessed)', `${r.descMarks}/${r.descAllowed}`, unmarked ? `${unmarked} answer(s) still to mark` : 'All counted answers marked'), mb('Total (estimated)', `${r.total}/${r.max}`, pct(r.total / r.max)), mb('Unattempted marks', r.unattemptedMarks, 'Marks left on the table'), mb('Time used', fmtDuration(Object.values(exam.timeOn).reduce((a, b) => a + b, 0)), `of ${exam.durationMin} min`), mb('Pass line reference', '40%', 'Per paper, as stated in the source')));
  const p = palette();
  v.append(h('div', { class: 'grid cols-2 mt-3' },
    card('Section-wise performance', chart('bar', { labels: r.sections.flatMap(s => [`${s.title ? 'Sec ' + s.id + ' ' : ''}MCQ`, `${s.title ? 'Sec ' + s.id + ' ' : ''}Descriptive`]), datasets: [{ label: 'Scored', data: r.sections.flatMap(s => [s.mcq, s.desc]), backgroundColor: p.gold, borderRadius: 6 }, { label: 'Available', data: r.sections.flatMap(s => [s.mcqMax, s.descMax]), backgroundColor: p.border, borderRadius: 6 }] }, {}, { cls: 'sm' })),
    card('Time per question (seconds)', chart('bar', { labels: r.perQ.map(x => x.kind === 'mcq' ? `M${x.n}` : `Q${x.n}`), datasets: [{ label: 'Seconds', data: r.perQ.map(x => x.timeSec), backgroundColor: r.perQ.map(x => x.kind === 'mcq' ? p.g1 : p.g2), borderRadius: 4 }] }, {}, { cls: 'sm', isEmpty: !r.perQ.some(x => x.timeSec) }))));
  // descriptive self-marking
  const markWrap = h('div', { class: 'stack' });
  for (const s of m.sections) for (const d of s.descriptive) {
    const key = `d${d.n}`; const counted = isCounted(m, exam, s.id, d.n); if (!counted) continue;
    const mk = exam.marking[key] || {};
    const inp = h('input', { class: 'input', type: 'number', min: 0, max: d.marks || 100, step: 0.5, value: mk.marks ?? '', style: { width: '100px' }, 'aria-label': `Marks for question ${d.n}` });
    const cat = h('select', { class: 'select', style: { maxWidth: '230px' } }, h('option', { value: '' }, 'Main error type (optional)'), CATEGORIES.map(c => h('option', { value: c.id, selected: mk.category === c.id }, c.name)));
    markWrap.append(h('details', { class: 'card tight' }, h('summary', { style: { cursor: 'pointer' } }, h('span', { class: 'row', style: { display: 'inline-flex' } }, badge(`Q${d.n}`, 'gold'), h('b', {}, d.heading), mk.marks != null ? badge(`${mk.marks}/${d.marks}`, mk.marks >= d.marks * 0.5 ? 'ok' : 'bad') : badge('to mark', 'warn'))),
      h('div', { class: 'grid cols-2 mt-1', style: { alignItems: 'start' } }, h('div', {}, h('div', { class: 'label-sm' }, 'Your answer'), h('div', { class: 'rubric', style: { whiteSpace: 'pre-wrap', fontSize: '13px', maxHeight: '360px', overflow: 'auto' } }, exam.answers[key] || (exam.review[key + ':paper'] ? '(answered on paper)' : '(no answer entered)'))),
        h('div', {}, h('div', { class: 'label-sm' }, 'Model solution & estimated marking guide (source)'), h('div', { class: 'doc-inline', style: { fontFamily: 'var(--font-read)', fontSize: '14px', maxHeight: '420px', overflow: 'auto' } }, renderNodes(d.solution, { levelMode: 'flat' })))),
      h('div', { class: 'row mt-1' }, h('span', { class: 'small muted' }, `Marks you award (0–${d.marks})`), inp, cat, btn('Save', { cls: 'sm primary', onClick: async () => { const val = parseFloat(inp.value); if (isNaN(val) || val < 0 || val > (d.marks || 100)) return toast(`Enter 0–${d.marks}`, 'warn'); exam.marking[key] = { marks: val, category: cat.value || null }; exam.result = scoreExam(m, exam); exam.markingDone = m.sections.every(s2 => s2.descriptive.every(x => !isCounted(m, exam, s2.id, x.n) || exam.marking['d' + x.n]?.marks != null)); await user.saveExam(exam); if (cat.value && val < d.marks * 0.5) await user.logMockMistake({ mock: m, item: { key, kind: 'desc', n: d.n, chapter: chaptersOf(m, key).join(', ') || null }, response: (exam.answers[key] || '').slice(0, 300), correctResponse: 'See model solution', category: cat.value }); toast('Saved', 'ok'); renderExamResult({ params }); } }))));
  }
  v.append(h('h2', { class: 'mt-3', style: { fontSize: '15px', marginBottom: '10px' } }, 'Descriptive self-assessment'), markWrap.children.length ? markWrap : empty('pen-line', 'No descriptive questions counted', 'Choose optional questions during the exam to have them evaluated.'));
  // MCQ review
  const wrong = r.perQ.filter(x => x.kind === 'mcq' && x.status !== 'correct');
  const mcqList = h('div', { class: 'stack' }, wrong.map(x => { const q = m.sections.flatMap(s => s.mcqs).find(y => y.n === x.n); const cat = h('select', { class: 'select', style: { maxWidth: '220px' } }, h('option', { value: '' }, 'Classify error…'), CATEGORIES.map(c => h('option', { value: c.id }, c.name)));
    return h('details', { class: 'card tight' }, h('summary', { style: { cursor: 'pointer' } }, h('span', { class: 'row', style: { display: 'inline-flex' } }, badge(`MCQ ${x.n}`, x.status === 'blank' ? 'outline' : 'bad'), h('span', {}, q.stem.slice(0, 120)), h('span', { class: 'small muted' }, `yours: ${x.answer || '—'} · key: ${x.correct || '—'}`))),
      h('div', { class: 'mt-1' }, q.options.map(o => h('div', { class: 'small', style: { color: o.key === q.answer ? 'var(--ok)' : o.key === x.answer ? 'var(--bad)' : '' } }, `(${o.key}) ${o.text}`))), q.reason ? h('p', { class: 'small mt-1' }, h('b', {}, 'Reason (source): '), q.reason) : null, q.explanation ? h('div', { class: 'doc-inline mt-1', style: { fontFamily: 'var(--font-read)', fontSize: '14px' } }, renderNodes(q.explanation, { levelMode: 'flat' })) : null,
      h('div', { class: 'row mt-1' }, cat, btn('Log mistake', { cls: 'sm', onClick: async (e) => { if (!cat.value) return toast('Choose a category', 'warn'); await user.logMockMistake({ mock: m, item: { key: x.key, kind: 'mcq', n: x.n, chapter: chaptersOf(m, x.key).join(', ') || q.chapterTested }, response: x.answer ? `(${x.answer})` : 'blank', correctResponse: `(${x.correct})`, category: cat.value }); e.currentTarget.disabled = true; toast('Mistake logged', 'ok'); } })));
  }));
  v.append(h('h2', { class: 'mt-3', style: { fontSize: '15px', marginBottom: '10px' } }, `MCQs to review (${wrong.length})`), wrong.length ? mcqList : notice('ok', 'Every MCQ correct.'));
  // mistake classification + weak chapters + recommendations
  const catCount = {}; Object.values(exam.marking).forEach(x => { if (x.category) catCount[x.category] = (catCount[x.category] || 0) + 1; });
  const lost = {}; for (const x of r.perQ) { const l = (x.max || 0) - (x.marks || 0); if (x.status === 'not-chosen' || l <= 0 || (x.kind === 'desc' && x.status === 'unmarked')) continue; for (const c of chaptersOf(m, x.key)) lost[c] = (lost[c] || 0) + l / Math.max(1, chaptersOf(m, x.key).length); }
  const weakCh = Object.entries(lost).sort((a, b) => b[1] - a[1]).slice(0, 8);
  v.append(h('div', { class: 'grid cols-2 mt-3' },
    card('Mistake classification (descriptive)', Object.keys(catCount).length ? chart('doughnut', { labels: Object.keys(catCount).map(k => CATEGORIES.find(c => c.id === k)?.name || k), datasets: [{ data: Object.values(catCount), backgroundColor: [p.bad, p.warn, p.info, p.memory, p.trap, p.muted] }] }, {}, { cls: 'sm' }) : h('p', { class: 'muted small' }, 'Choose an error type while self-marking to see the breakdown.')),
    card('Weak chapters & recommended revision', m.chapterMap.length ? (weakCh.length ? h('div', { class: 'list' }, weakCh.map(([id, l]) => { const info = academic.chapterInfo(id); return h('div', { class: 'list-item' }, icon('book-open'), h('div', { class: 'grow' }, h('div', { class: 't' }, info?.title || id), h('div', { class: 's' }, `≈ ${Math.round(l * 10) / 10} marks lost`)), h('a', { class: 'btn xs', href: `#/read/${id}` }, 'Revise'), h('a', { class: 'btn xs', href: `#/quiz?chapter=${id}&start=1` }, 'Quiz')); })) : h('p', { class: 'muted small' }, 'No marks lost in mapped items yet (mark your descriptive answers to complete the analysis).')) : h('p', { class: 'muted small' }, 'The source does not provide a chapter map for this Group I mock, so chapter-level weakness cannot be derived without inventing one. Use the MCQ review above and the model solutions.'))));
  finish();
}
function chaptersOf(m, key) { return [...new Set(m.chapterMap.filter(c => c.keys.includes(key)).flatMap(c => c.chapters))]; }
function mb(label, value, foot) { return h('div', { class: 'card tight metric' }, h('div', { class: 'label' }, label), h('div', { class: 'value', style: { fontSize: '22px' } }, value), h('div', { class: 'foot' }, foot)); }
