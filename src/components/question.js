// Interactive question card used by the reader, question bank, practice sets and revision.
// MCQs are auto-checked only against the source answer key; everything else uses transparent self-assessment.
import { h, icon, btn, badge, toast, refreshIcons, promptDialog } from '../app/ui.js';
import { renderNodes } from './content.js';
import * as user from '../services/user.js';
import { CATEGORIES } from '../engines/mistake-engine.js';
import { navigate } from '../app/router.js';
import { getKeywords } from '../services/academic.js';

export const TYPE_LABEL = { mcq: 'MCQ', numerical: 'Numerical', descriptive: 'Descriptive', short: 'Short answer', case: 'Case-based' };
export function provenanceBadge(q) {
  const t = q.provenance === 'ai-created-master' ? 'AI-created · master challenge' : q.provenance?.startsWith('ai-created') ? 'AI-created practice' : (q.source || 'Unlabelled');
  return h('span', { class: 'prov', title: `Source label: ${q.source || 'none'} — not an ICAI question` }, icon('sparkles'), t);
}
export function questionMeta(q) {
  return [badge(TYPE_LABEL[q.type] || q.type, 'outline'), q.marks != null ? badge(`${q.marks} mark${q.marks === 1 ? '' : 's'}`) : badge('marks not stated', 'outline'),
    q.difficulty ? badge(q.difficulty, /difficult|hard/i.test(q.difficulty) ? 'bad' : /moderate/i.test(q.difficulty) ? 'warn' : 'ok') : null, q.time ? badge(`${q.time} min`, 'outline') : null];
}

// opts: {kind:'bank'|'quiz'|'checkpoint'|'retest', onDone(result), compact, startOpen, showLinks}
export function questionCard(q, opts = {}) {
  const kind = opts.kind || 'bank';
  const card = h('article', { class: 'qcard', id: `q-${q.id}`, 'aria-label': `Question ${q.id}` });
  let started = 0, solutionSeen = false, answered = false, choice = null;
  const startClock = () => { if (!started) started = Date.now(); user.noteActivity(); };
  const elapsed = () => started ? Math.round((Date.now() - started) / 1000) : 0;

  const bmBtn = btn('', { icon: 'bookmark', cls: 'xs icon ghost', title: 'Bookmark question (B)', onClick: async () => { const on = await user.toggleBookmark({ type: 'question', ref: q.id, label: `${q.id} — ${q.title}`, chapterId: q.chapterId }); bmBtn.classList.toggle('on', on); toast(on ? 'Question bookmarked' : 'Bookmark removed', 'ok'); } });
  user.isBookmarked('question', q.id).then(on => bmBtn.classList.toggle('on', on));
  const noteBtn = btn('', { icon: 'sticky-note', cls: 'xs icon ghost', title: 'Add a personal note', onClick: async () => { const t = await promptDialog({ title: `Note on ${q.id}`, label: 'Your note (stored only on this device)', multiline: true }); if (t?.trim()) { await user.saveNote({ text: t.trim(), tags: ['question'], target: { type: 'question', id: q.id, chapterId: q.chapterId, sectionId: q.sectionId, label: `${q.id} — ${q.title}` } }); toast('Note saved', 'ok'); } } });

  card.appendChild(h('header', { class: 'qcard-head' },
    h('span', { class: 'qcard-id' }, q.id), h('span', { class: 'qcard-title' }, q.title), h('span', { class: 'spacer' }),
    ...questionMeta(q), provenanceBadge(q), bmBtn, noteBtn,
    opts.showLinks ? btn('', { icon: 'book-open', cls: 'xs icon ghost', title: 'Open source chapter', onClick: () => navigate(`/read/${q.chapterId}?s=${q.sectionId}#q-${q.id}`) }) : null));

  const body = h('div', { class: 'qcard-body' }, h('div', { class: 'doc-inline' }, renderNodes(q.body, { levelMode: 'flat' })));
  card.appendChild(body);
  const area = h('div', { class: 'qcard-body', style: { paddingTop: 0 } }); card.appendChild(area);
  const foot = h('div', { class: 'qcard-foot' }); card.appendChild(foot);
  const solBox = h('div', { class: 'solution-wrap', hidden: true }, h('div', { class: 'doc-inline' }, q.solution ? renderNodes(q.solution, { levelMode: 'flat' }) : h('p', {}, 'The source provides no solution for this question.')));

  const revealSolution = () => { solutionSeen = true; solBox.hidden = false; refreshIcons(solBox); };

  if (q.autoCheck) {
    const opts2 = h('div', { class: 'options', role: 'radiogroup', 'aria-label': 'Options' });
    const buttons = q.options.map(o => {
      const b = h('button', { class: 'opt', type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => { if (answered) return; startClock(); choice = o.key; buttons.forEach(x => { x.classList.toggle('sel', x === b); x.setAttribute('aria-checked', String(x === b)); }); checkBtn.disabled = false; } }, h('span', { class: 'k' }, o.key), h('span', {}, o.text));
      return b;
    });
    opts2.append(...buttons); area.appendChild(opts2);
    const resultSlot = h('div'); area.appendChild(resultSlot); area.appendChild(solBox);
    const checkBtn = btn('Check answer', { icon: 'check', cls: 'primary sm', disabled: true, onClick: async () => {
      if (answered || !choice) return; answered = true;
      const correct = [].concat(q.answer).includes(choice) && [].concat(q.answer).length === 1 ? choice === [].concat(q.answer)[0] : false;
      buttons.forEach((b, i) => { const k = q.options[i].key; b.disabled = true; if ([].concat(q.answer).includes(k)) b.classList.add('correct'); else if (k === choice) b.classList.add('wrong'); });
      const rec = await user.recordAttempt({ questionId: q.id, kind, choice, correct, marksAwarded: correct ? (q.marks ?? 1) : 0, maxMarks: q.marks ?? 1, timeSec: elapsed(), independent: !solutionSeen && !opts.retry });
      resultSlot.replaceChildren(h('div', { class: `result-line ${correct ? 'ok' : 'bad'}` }, icon(correct ? 'circle-check' : 'circle-x'), correct ? 'Correct' : `Incorrect — the source answer key is (${[].concat(q.answer).join(', ')})`, h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, `${elapsed()}s`)));
      revealSolution(); checkBtn.remove(); showBtn.remove(); foot.prepend(retryBtn());
      if (!correct) resultSlot.appendChild(mistakePrompt(q, { response: `(${choice})`, correctResponse: `(${[].concat(q.answer).join(', ')})`, attemptId: rec.id, source: kind }));
      refreshIcons(card); opts.onDone?.({ correct, rec });
    } });
    const showBtn = btn('Show solution', { icon: 'eye', cls: 'ghost sm', onClick: () => { revealSolution(); showBtn.remove(); } });
    foot.append(checkBtn, showBtn, h('span', { class: 'small muted' }, 'Auto-checked against the source answer key'));
  } else {
    const ta = h('textarea', { class: 'textarea answer-area', placeholder: 'Write your answer or working here (optional — saved with your attempt). Attempt it on paper first, then reveal the model solution.', onfocus: startClock, oninput: startClock, 'aria-label': 'Your answer' });
    area.append(ta, solBox);
    const assess = h('div', { class: 'rubric', hidden: true });
    area.appendChild(assess);
    const max = q.marks ?? 1;
    const marksIn = h('input', { class: 'input', type: 'number', min: 0, max, step: 0.5, value: '', style: { width: '110px' }, 'aria-label': 'Marks awarded' });
    const rub = { presentation: 'Presentation / ICAI format followed', keywords: 'ICAI keywords used', structure: 'Working notes or provision–analysis–conclusion structure', conclusion: 'Clear final answer / conclusion' };
    const checks = Object.fromEntries(Object.keys(rub).map(k => [k, h('input', { type: 'checkbox' })]));
    // Missing-keyword identification: the chapter's own "ICAI KEYWORDS" boxes from the source.
    const kwSeen = new Set();
    const kwTerms = getKeywords().filter(k => k.kind === 'callout' && k.chapterTitle === q.chapterTitle).flatMap(k => k.terms).filter(t => t.length < 90 && !kwSeen.has(t.toLowerCase()) && kwSeen.add(t.toLowerCase())).slice(0, 24);
    const kwChecks = kwTerms.map(t => ({ t, el: h('input', { type: 'checkbox' }) }));
    const autoTick = () => { const ans = ta.value.toLowerCase(); for (const k of kwChecks) if (ans && ans.includes(k.t.toLowerCase().replace(/[“”"]/g, '').slice(0, 40))) k.el.checked = true; };
    assess.append(
      h('div', { class: 'row' }, h('b', {}, 'Self-assessment'), h('span', { class: 'small muted' }, 'Compare your answer with the model solution and the marking notes in it. This is an honest self-check, not an automatic grade.')),
      h('div', { class: 'row' }, h('label', { class: 'label-sm' }, `Marks you would award (out of ${max}${q.marks == null ? ', marks not stated in source' : ''})`), marksIn),
      h('div', { class: 'row' }, ...Object.entries(rub).map(([k, t]) => h('label', { class: 'check' }, checks[k], t))),
      kwChecks.length ? h('div', { class: 'stack', style: { gap: '6px' } }, h('div', { class: 'small muted' }, `Tick the ICAI keywords (from this chapter’s source keyword boxes) your answer actually used — words found in your typed answer are pre-ticked:`), h('div', { class: 'row', style: { gap: '6px 14px' } }, kwChecks.map(k => h('label', { class: 'check', style: { fontSize: '12.5px' } }, k.el, k.t)))) : null,
      h('div', { class: 'row' }, btn('Save self-assessment', { icon: 'save', cls: 'primary sm', onClick: async () => {
        const m = parseFloat(marksIn.value); if (isNaN(m) || m < 0 || m > max) { toast(`Enter marks between 0 and ${max}`, 'warn'); marksIn.focus(); return; }
        const rubric = Object.fromEntries(Object.entries(checks).map(([k, c]) => [k, c.checked]));
        const used = kwChecks.filter(k => k.el.checked).map(k => k.t); const missing = kwChecks.filter(k => !k.el.checked).map(k => k.t);
        const rec = await user.recordAttempt({ questionId: q.id, kind, response: ta.value.slice(0, 20000), correct: null, marksAwarded: m, maxMarks: max, timeSec: elapsed(), independent: !preSeen && !opts.retry, rubric, keywordCoverage: kwChecks.length ? used.length / kwChecks.length : null, keywordsUsed: used, keywordsMissing: missing });
        assess.replaceChildren(h('div', { class: `result-line ${m >= max * 0.5 ? 'ok' : 'bad'}` }, icon(m >= max * 0.5 ? 'circle-check' : 'circle-alert'), `Saved: ${m} / ${max} (self-assessed)`, h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, `${elapsed()}s`)),
          kwChecks.length ? h('div', { class: 'small' }, h('b', {}, `Keyword coverage ${used.length}/${kwChecks.length}. `), missing.length ? h('span', {}, 'Missing: ', missing.map(t => h('span', { class: 'kw-chip', style: { marginRight: '4px', display: 'inline-block', marginBottom: '4px' } }, t))) : 'All chapter keywords used.') : null, h('div', {}, retryBtn()));
        if (m < max * 0.5) assess.appendChild(mistakePrompt(q, { response: ta.value.slice(0, 500) || '(answer on paper)', correctResponse: 'See model solution', attemptId: rec.id, source: kind }));
        refreshIcons(assess); opts.onDone?.({ marks: m, rec });
      } })));
    let preSeen = false;
    const reveal = btn('Reveal model solution & self-assess', { icon: 'eye', cls: 'primary sm', onClick: () => { preSeen = !started; autoTick(); revealSolution(); assess.hidden = false; reveal.remove(); peek.remove(); refreshIcons(assess); marksIn.focus(); } });
    const peek = btn('I need a hint — show solution', { icon: 'life-buoy', cls: 'ghost sm', onClick: () => { preSeen = true; revealSolution(); assess.hidden = false; reveal.remove(); peek.remove(); refreshIcons(assess); } });
    foot.append(reveal, peek, h('span', { class: 'small muted' }, 'Self-assessed against the source model solution'));
  }
  if (opts.startOpen) revealSolution();
  // Retry: a fresh card; later attempts are recorded as not hint-free because the solution has been seen.
  function retryBtn() { return btn('Try again', { icon: 'rotate-ccw', cls: 'sm ghost', title: 'Attempt this question again (recorded as a new attempt)', onClick: () => { const fresh = questionCard(q, { ...opts, retry: true, startOpen: false }); card.replaceWith(fresh); refreshIcons(fresh); fresh.querySelector('.opt, textarea')?.focus(); } }); }
  return card;
}

export function mistakePrompt(q, { response, correctResponse, attemptId, source }) {
  const sel = h('select', { class: 'select', style: { maxWidth: '240px' }, 'aria-label': 'Error category' }, h('option', { value: '' }, 'Classify the error…'), CATEGORIES.map(c => h('option', { value: c.id }, `${c.name} — ${c.hint}`)));
  const box = h('div', { class: 'rubric' }, h('div', { class: 'row' }, icon('notebook-tabs'), h('b', {}, 'Log this in Mistake Intelligence?'), h('span', { class: 'small muted' }, 'Retest is scheduled 3 days later, as the source recommends.')),
    h('div', { class: 'row' }, sel, btn('Log mistake', { icon: 'plus', cls: 'sm', onClick: async () => {
      if (!sel.value) { toast('Choose an error category first', 'warn'); sel.focus(); return; }
      await user.logMistake({ questionId: q.id, response, correctResponse, category: sel.value, attemptId, source });
      box.replaceChildren(h('div', { class: 'result-line info' }, icon('check'), 'Mistake logged — retest scheduled in 3 days.')); refreshIcons(box);
    } })));
  return box;
}
