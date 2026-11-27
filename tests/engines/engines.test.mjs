// Deterministic engine tests (revision, mastery, quiz, exam, mistakes, dates, analytics).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dateKey, addDays, diffDays, parseKey } from '../../src/engines/dates.js';
import * as rev from '../../src/engines/revision-engine.js';
import * as mastery from '../../src/engines/mastery-engine.js';
import { filterQuestions, buildQuiz, scoreQuiz, shuffle, sameAnswer } from '../../src/engines/quiz-engine.js';
import { newExam, scoreExam, choiceStatus, canChoose, allowedDescMax, remainingSec } from '../../src/engines/exam-engine.js';
import { newMistake, applyRetest, analyse, RETEST_DAYS } from '../../src/engines/mistake-engine.js';
import { heatClass, questionStatus } from '../../src/engines/analytics-engine.js';

const questions = JSON.parse(fs.readFileSync(new URL('../../data/academic/questions.json', import.meta.url)));
const mocks = JSON.parse(fs.readFileSync(new URL('../../data/academic/mocks.json', import.meta.url)));

test('dates: local keys, month/year rollover, diff', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01'); assert.equal(addDays('2026-12-31', 1), '2027-01-01'); assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(diffDays('2026-11-24', '2026-12-08'), 14); assert.equal(dateKey(parseKey('2026-11-26')), '2026-11-26');
});

test('revision: Day +1, +3, +7, +14 then complete; failure resets to +1; idempotent scheduling', () => {
  let r = rev.schedule(null, { topicId: 'CMA-02', title: 'x', learnedOn: '2026-11-24' });
  assert.equal(r.nextDue, '2026-11-25');
  assert.equal(rev.schedule(r, { topicId: 'CMA-02', learnedOn: '2026-12-01' }), r, 'no duplicate/reschedule on re-open');
  r = rev.recordRecall(r, 0.8, '2026-11-25'); assert.equal(r.stage, 1); assert.equal(r.nextDue, '2026-11-28');
  r = rev.recordRecall(r, 0.9, '2026-11-28'); assert.equal(r.nextDue, '2026-12-05');
  const failed = rev.recordRecall(r, 0.4, '2026-12-05'); assert.equal(failed.stage, 0); assert.equal(failed.nextDue, '2026-12-06'); assert.equal(failed.failCount, 1);
  r = rev.recordRecall(r, 0.7, '2026-12-05'); assert.equal(r.nextDue, '2026-12-19');
  r = rev.recordRecall(r, 1, '2026-12-19'); assert.equal(r.status, 'completed'); assert.equal(r.nextDue, null);
  assert.equal(rev.bucket({ status: 'scheduled', nextDue: '2026-11-25' }, '2026-11-26'), 'overdue');
  assert.equal(rev.bucket({ status: 'scheduled', nextDue: '2026-11-26' }, '2026-11-26'), 'due');
  assert.equal(rev.retentionScore(r), 0.8);
});

test('mastery: reading never earns mastery; weights 30/25/20/15/10; levels need evidence', () => {
  assert.deepEqual(mastery.DIMENSIONS.map(d => d.weight), [30, 25, 20, 15, 10]);
  const readOnly = mastery.evaluate({ evidence: [], reading: { started: true }, group: 'G2' });
  assert.equal(readOnly.total, 0); assert.equal(readOnly.level, 1); assert.equal(readOnly.label, 'Basic familiarity');
  const at = (i) => 1000 + i;
  const full = [...Array(4)].flatMap((_, i) => [{ dimension: 'concept', score: 1, at: at(i) }, { dimension: 'solving', score: 1, at: at(i), independent: true }, { dimension: 'writing', score: 1, at: at(i) }, { dimension: 'retention', score: 1, at: at(i) }, { dimension: 'speed', score: 1, at: at(i) }]);
  const top = mastery.evaluate({ evidence: full, reading: { started: true }, retentionDay7Passed: true, group: 'G1' });
  assert.equal(top.total, 100); assert.equal(top.level, 6); assert.equal(top.label, 'Mastered');
  const noRet = mastery.evaluate({ evidence: full.filter(e => e.dimension !== 'retention'), reading: { started: true }, group: 'G1' });
  assert.equal(noRet.total, 85); assert.ok(noRet.level <= 4, 'cannot be exam-ready without retention evidence');
  assert.equal(mastery.speedScore({ timeSec: 600, suggestedMin: 5, correctness: 1 }), 0.5);
});

test('quiz: filters, deterministic seeded build, scoring from source keys', () => {
  const mcq = filterQuestions(questions, { paper: 'P4', autoOnly: true });
  assert.ok(mcq.length > 50 && mcq.every(q => q.paper === 'P4' && q.autoCheck));
  const a = buildQuiz(mcq, { count: 10, seed: 42 }), b = buildQuiz(mcq, { count: 10, seed: 42 });
  assert.deepEqual(a.questionIds, b.questionIds);
  const qs = a.questionIds.map(id => questions.find(q => q.id === id));
  const answers = Object.fromEntries(qs.map((q, i) => [q.id, { choice: i < 6 ? q.answer : (q.answer === 'a' ? 'b' : 'a'), timeSec: 30 }]));
  delete answers[qs[9].id];
  const r = scoreQuiz(qs, answers);
  assert.equal(r.correct, 6); assert.equal(r.incorrect, 3); assert.equal(r.unanswered, 1);
  assert.equal(r.accuracy, 6 / 9); assert.equal(r.marks, qs.slice(0, 6).reduce((x, q) => x + (q.marks ?? 1), 0));
  assert.ok(sameAnswer('c', 'c') && !sameAnswer('c', 'b') && !sameAnswer(null, 'a'));
  const desc = questions.find(q => !q.autoCheck && q.marks === 4);
  const r2 = scoreQuiz([desc], { [desc.id]: { text: 'x', selfMarks: 3 } }); assert.equal(r2.marks, 3); assert.equal(r2.accuracy, null);
  const status = questionStatus([{ questionId: 'X', correct: false, at: 1 }, { questionId: 'X', correct: true, at: 2 }]);
  assert.equal(status.get('X').last, 'correct'); assert.equal(status.get('X').wrongN, 1);
  assert.equal(shuffle([1, 2, 3, 4, 5], 7).length, 5);
});

test('exam: choice rules enforced, MCQ scoring, estimated total, timer', () => {
  const m = mocks.find(x => x.id === 'MOCK-G2-6-1');
  const e = newExam(m, 0);
  assert.equal(remainingSec(e, 0), 180 * 60); assert.equal(remainingSec(e, 181 * 60000), 0);
  e.attemptChoice[2] = true; e.attemptChoice[3] = true;
  assert.equal(canChoose(m, e, 4), false, 'third optional blocked');
  assert.ok(choiceStatus(m, e).find(c => c.section === 'A').ok);
  const s = m.sections[0];
  for (const q of s.mcqs) e.answers[`m${q.n}`] = q.answer;
  e.marking.d1 = { marks: 10 }; e.marking.d2 = { marks: 5 }; e.marking.d4 = { marks: 9 };
  const r = scoreExam(m, e);
  assert.equal(r.mcqMarks, 15); assert.equal(r.descMarks, 15, 'unchosen Q4 not counted'); assert.equal(r.total, 30); assert.equal(r.max, 100);
  assert.equal(allowedDescMax(s), 35);
  const g1 = mocks.find(x => x.id === 'MOCK-G1-1'); const e2 = newExam(g1, 0);
  assert.equal(scoreExam(g1, e2).unattemptedMarks, 100, 'blank paper leaves all 100 marks');
});

test('mistakes: retest +3 days, resolution keeps history, analysis', () => {
  const q = questions[0];
  const m = newMistake({ question: q, response: '(a)', correctResponse: '(b)', category: 'concept', on: '2026-11-26' });
  assert.equal(m.retestDate, addDays('2026-11-26', RETEST_DAYS));
  const f = applyRetest(m, { correct: false, on: '2026-11-29' }); assert.equal(f.status, 'open'); assert.equal(f.retestDate, '2026-12-02');
  const ok = applyRetest(f, { correct: true, on: '2026-12-02' }); assert.equal(ok.status, 'resolved'); assert.equal(ok.retests.length, 2);
  const an = analyse([m, ok]); assert.equal(an.byCat.concept, 2); assert.equal(an.repeated[0].n, 2);
});

test('analytics heat classes honour configurable thresholds', () => {
  assert.equal(heatClass(null, 0), 'h-none'); assert.equal(heatClass(75, 3), 'h-strong'); assert.equal(heatClass(50, 3), 'h-dev'); assert.equal(heatClass(20, 3), 'h-weak');
  assert.equal(heatClass(65, 3, { strong: 60, developing: 30 }), 'h-strong');
});
