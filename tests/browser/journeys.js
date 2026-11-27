// In-browser user-journey tests for CA MASTERY. They drive the REAL running app (hash navigation + DOM clicks)
// and assert on the rendered UI and on IndexedDB. Run from the browser console on http://localhost:4173/ :
//   const j = await import('/tests/browser/journeys.js'); await j.runAll();
// Journey E (close/reopen browser) needs a real reload: run j.journeyE_before(), reload the tab, then j.journeyE_after().
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const $ = (s, r = document) => r.querySelector(s); const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const btnText = (t, root = document) => $$('button, a', root).find(b => b.textContent.trim().includes(t));
async function go(hash, wait = 1300) { location.hash = hash; await sleep(wait); }
async function until(fn, ms = 6000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(120); } throw new Error('Timed out waiting: ' + fn.toString().slice(0, 80)); }
function idb() { return new Promise(r => { const q = indexedDB.open('ca-mastery'); q.onsuccess = () => r(q.result); }); }
async function all(store) { const d = await idb(); return new Promise(r => { const q = d.transaction(store).objectStore(store).getAll(); q.onsuccess = () => r(q.result); }); }
function assert(c, msg) { if (!c) throw new Error('Assertion failed: ' + msg); }

export async function journeyA() { // Dashboard → Group I → Advanced Accounting → Chapter → Read → Practice → Quiz → Results
  const steps = [];
  await go('#/dashboard'); assert($('.page-head h1'), 'dashboard renders'); steps.push('dashboard');
  await go('#/group/G1'); assert(document.body.innerText.includes('Advanced Accounting'), 'group I lists paper 1'); steps.push('group I');
  $$('a.card').find(a => a.getAttribute('href') === '#/paper/P1').click(); await sleep(1300); assert(location.hash.startsWith('#/paper/P1'), 'opened paper'); steps.push('paper 1');
  $$('a').find(a => a.getAttribute('href') === '#/read/AA-04-U2').click(); await sleep(1500); assert($('#reader-doc .sec-title'), 'reader open'); steps.push('chapter AS 3');
  const before = (await all('progress')).filter(p => p.chapterId === 'AA-04-U2' && p.done).length;
  if (!btnText('Mark section complete')) { btnText('Completed').click(); await sleep(500); } // re-run safe: un-complete first
  const mid = (await all('progress')).filter(p => p.chapterId === 'AA-04-U2' && p.done).length;
  btnText('Mark section complete').click(); await sleep(500);
  const after = (await all('progress')).filter(p => p.chapterId === 'AA-04-U2' && p.done).length; assert(after === mid + 1, 'section marked complete'); steps.push('read + complete');
  const { questionsOfChapter } = await import('/src/services/academic.js');
  const firstQ = questionsOfChapter('AA-04-U2')[0];
  $$('.toc a').find(a => a.getAttribute('href') === `#/read/AA-04-U2?s=${firstQ.sectionId}`).click(); await sleep(900); // section holding the chapter's practice questions
  const card = $('.qcard'); assert(card, 'practice question card'); steps.push('practice ' + card.id);
  await go('#/quiz?chapter=AA-04-U2&start=1', 1800); assert(/#\/quiz\/QZ/.test(location.hash), 'chapter quiz started'); steps.push('quiz');
  for (let i = 0; i < 20; i++) { const opt = $('.options .opt'); if (opt) opt.click(); else { const ta = $('textarea'); if (ta) { ta.value = 'answer'; ta.dispatchEvent(new Event('input')); } } await sleep(150); const nx = btnText('Save & next'); if (!nx) break; nx.click(); await sleep(200); }
  btnText('Submit quiz').click(); await sleep(300); $$('.dialog button').find(b => b.textContent.trim() === 'Submit').click();
  await until(() => /result$/.test(location.hash)); await sleep(800);
  assert(document.body.innerText.includes('Marks obtained') && document.body.innerText.includes('Detailed explanations'), 'results page'); steps.push('results');
  return steps;
}

export async function journeyB() { // Dashboard → Group II → CMA → Chapter → Read → Solve → Record mistake → Schedule revision
  const steps = [];
  await go('#/dashboard'); await go('#/group/G2'); await go('#/paper/P4'); steps.push('CMA paper');
  await go('#/read/CMA-03?s=s0', 1500); assert($('#reader-doc'), 'reader CMA-03'); steps.push('read');
  const { questionsOfChapter } = await import('/src/services/academic.js');
  const sec = questionsOfChapter('CMA-03').find(x => x.autoCheck).sectionId;
  $$('.toc a').find(a => a.getAttribute('href') === `#/read/CMA-03?s=${sec}`).click(); await sleep(1000);
  const mcqCard = $$('.qcard').find(c => c.querySelector('.options')); assert(mcqCard, 'an MCQ to solve');
  const qid = mcqCard.id.slice(2);
  const { getQuestion } = await import('/src/services/academic.js'); const qq = getQuestion(qid);
  const wrong = qq.options.find(o => o.key !== qq.answer).key;
  mcqCard.querySelectorAll('.opt')[qq.options.findIndex(o => o.key === wrong)].click(); btnText('Check answer', mcqCard).click(); await sleep(600);
  assert(mcqCard.querySelector('.result-line.bad'), 'incorrect answer detected from source key'); steps.push('solved ' + qid + ' (deliberately wrong)');
  const sel = mcqCard.querySelector('.rubric select'); sel.value = 'application'; btnText('Log mistake', mcqCard).click(); await sleep(600);
  const mis = (await all('mistakes')).filter(m => m.questionId === qid); assert(mis.length >= 1 && mis[mis.length - 1].category === 'application', 'mistake recorded'); steps.push('mistake recorded');
  btnText('Mark chapter as learned').click(); await sleep(700);
  const rev = (await all('revisions')).find(r => r.id === 'CMA-03'); assert(rev && rev.stage === 0 && rev.nextDue, 'revision scheduled Day +1'); steps.push('revision scheduled for ' + rev.nextDue);
  await go('#/revision?tab=upcoming'); assert(document.body.innerText.includes('CMA Chapter 3'), 'visible in planner'); steps.push('planner');
  return steps;
}

export async function journeyC() { // Mock Centre → Select paper → Attempt → Submit → Review → Analyse weaknesses
  const steps = [];
  await go('#/mocks'); $$('a.card').find(a => a.getAttribute('href') === '#/mock/MOCK-G2-4-1').click(); await sleep(1200); steps.push('mock 4-1');
  btnText('Start examination').click(); await sleep(300); $$('.dialog button').find(b => b.textContent.includes('Start now')).click(); await until(() => /#\/exam\//.test(location.hash)); await sleep(1200);
  for (let i = 0; i < 15; i++) { $$('.options .opt')[i % 4].click(); await sleep(120); btnText('Save & next').click(); await sleep(150); }
  const ta = $('#ans'); ta.value = 'Cost sheet prepared with prime cost, works cost…'; ta.dispatchEvent(new Event('input')); await sleep(700); steps.push('answered 15 MCQs + Q1');
  btnText('Submit').click(); await sleep(300); $$('.dialog button').find(b => b.textContent.trim() === 'Submit').click(); await until(() => /result$/.test(location.hash)); await sleep(1500);
  assert(document.body.innerText.includes('Objective score') && document.body.innerText.includes('Weak chapters'), 'analysis rendered'); steps.push('submitted + analysis');
  const d = $$('details').find(x => x.innerText.includes('Question 1')); d.open = true; d.querySelector('input[type=number]').value = '7'; btnText('Save', d).click(); await sleep(1800);
  const ex = (await all('exams')).filter(e => e.mockId === 'MOCK-G2-4-1').pop(); assert(ex.marking.d1.marks === 7 && ex.result.total >= 7, 'self-marking saved'); steps.push(`estimated total ${ex.result.total}/${ex.result.max}`);
  assert(/≈ .* marks lost|No marks lost/.test(document.body.innerText), 'weak chapter analysis present'); steps.push('weakness analysis');
  return steps;
}

export async function journeyD() { // Formula Library → Search formula → Open related chapter → Attempt related question
  const steps = [];
  await go('#/formulas'); const inp = $('input[aria-label="Search formulas"]'); inp.value = 'EOQ'; inp.dispatchEvent(new Event('input')); await sleep(600);
  const fc = $$('.card.tight').find(c => /EOQ|Economic Order Quantity/i.test(c.innerText)); assert(fc, 'EOQ formula found'); steps.push('found: ' + fc.querySelector('[style*="font-weight: 650"]')?.textContent);
  const link = fc.querySelector('a[href^="#/read/"]'); const chId = link.getAttribute('href').split('/')[2].split('?')[0];
  link.click(); await sleep(1500); assert(location.hash.startsWith(`#/read/${chId}`), 'opened the formula’s source chapter'); steps.push('chapter ' + location.hash);
  const { getQuestion, questionsOfChapter } = await import('/src/services/academic.js');
  const q = questionsOfChapter(chId).find(x => x.autoCheck); assert(q, 'related auto-checkable question exists');
  await go(`#/questions?chapter=${chId}`); const row = $$('.card.tight').find(c => c.innerText.includes(q.id)); row.click(); await sleep(600);
  const card = $('#q-' + q.id);
  card.querySelectorAll('.opt')[q.options.findIndex(o => o.key === q.answer)].click(); btnText('Check answer', card).click(); await sleep(600);
  assert(card.querySelector('.result-line.ok'), 'correct answer accepted'); steps.push(`attempted ${q.id} correctly`);
  return steps;
}

export function journeyE_before() { location.hash = '#/read/FM-07?s=s3'; return 'Now scroll a little, wait 2 s, then reload the tab and run journeyE_after()'; }
export async function journeyE_after() {
  await sleep(1500); await go('#/dashboard', 1500);
  const b = btnText('Resume learning'); assert(b, 'resume action present'); b.click(); await sleep(1600);
  assert(/#\/read\/FM-07\?s=s3/.test(location.hash), 'resumed exact chapter/section: ' + location.hash);
  const att = await all('attempts'); assert(att.length > 0, 'progress retained across reload');
  return [`resumed ${location.hash}`, `${att.length} attempts retained`];
}

export async function journeyF() { // Export backup → Clear test database → Restore → Confirm progress and notes restored
  const backup = await import('/src/services/backup.js'); const user = await import('/src/services/user.js');
  await user.saveNote({ text: 'Journey F note — AS 3 interest paid is financing', tags: ['journeyF'], target: { type: 'chapter', id: 'AA-04-U2', chapterId: 'AA-04-U2', label: 'AS 3' } });
  const counts = {}; for (const s of ['progress', 'attempts', 'notes', 'mistakes', 'revisions', 'exams', 'quizzes', 'mastery']) counts[s] = (await all(s)).length;
  const b = await backup.createBackup('full', 'journey'); const file = JSON.stringify(b); // what the download contains
  assert(backup.validate(JSON.parse(file)).ok, 'backup valid');
  await backup.clearUserData(); for (const s of Object.keys(counts)) assert((await all(s)).length === 0, `${s} cleared`);
  await backup.restore(JSON.parse(file), 'merge');
  const after = {}; for (const s of Object.keys(counts)) after[s] = (await all(s)).length;
  for (const s of Object.keys(counts)) assert(after[s] === counts[s], `${s}: ${after[s]} restored vs ${counts[s]}`);
  assert((await all('notes')).some(n => n.tags.includes('journeyF')), 'note restored');
  const integ = await backup.integrityCheck({ questionIds: new Set((await import('/src/services/academic.js')).allQuestions().map(q => q.id)), chapterIds: new Set((await import('/src/services/academic.js')).allChapterInfo().map(c => c.id)), mockIds: new Set((await import('/src/services/academic.js')).allMocks().map(m => m.id)) });
  assert(integ.ok, 'integrity after restore: ' + integ.problems.join('; '));
  return [JSON.stringify(counts), 'all restored, integrity OK'];
}

export async function runAll() {
  const out = {};
  for (const [n, f] of [['A', journeyA], ['B', journeyB], ['C', journeyC], ['D', journeyD], ['F', journeyF]]) {
    try { out[n] = { pass: true, steps: await f() }; } catch (e) { out[n] = { pass: false, error: e.message }; }
  }
  return out;
}
