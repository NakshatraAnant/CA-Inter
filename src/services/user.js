// User-data repositories and cross-module learning logic (attempts → evidence → mistakes → revision).
// Everything here is the student's own data; academic content is never modified.
import * as db from '../database/db.js';
import { emit } from '../app/state.js';
import { today, addDays, dateKey } from '../engines/dates.js';
import * as rev from '../engines/revision-engine.js';
import * as mastery from '../engines/mastery-engine.js';
import { newMistake, applyRetest } from '../engines/mistake-engine.js';
import { getQuestion, chapterInfo, getCatalog } from './academic.js';

// ───────── reading progress ─────────
export async function sectionVisit(chapterId, sectionId) {
  const id = `${chapterId}#${sectionId}`; const p = (await db.get('progress', id)) || { id, chapterId, sectionId, done: false, visits: 0, firstAt: Date.now() };
  p.visits++; p.lastAt = Date.now(); await db.put('progress', p); return p;
}
export async function setSectionDone(chapterId, sectionId, done) {
  const id = `${chapterId}#${sectionId}`; const p = (await db.get('progress', id)) || { id, chapterId, sectionId, visits: 1, firstAt: Date.now() };
  p.done = done; p.doneAt = done ? Date.now() : null; p.lastAt = Date.now(); await db.put('progress', p); emit('progress', { chapterId });
  // When every section of a chapter is complete, the chapter is "learned" → schedule Day +1 recall (idempotent).
  const info = chapterInfo(chapterId);
  if (done && info?.kind === 'chapter') { const prog = await chapterProgress(chapterId); if (prog.done >= prog.total) await markLearned(chapterId); }
  return p;
}
export async function chapterProgress(chapterId) {
  const rows = await db.byIndex('progress', 'chapterId', chapterId);
  const info = chapterInfo(chapterId); const total = info?.sections?.length || 0;
  const map = new Map(rows.map(r => [r.sectionId, r]));
  const done = rows.filter(r => r.done).length;
  return { map, done, seen: rows.length, total, pct: total ? (done / total) * 100 : 0 };
}
export async function allProgress() {
  const rows = await db.getAll('progress'); const by = new Map();
  const t = today();
  for (const r of rows) { const x = by.get(r.chapterId) || { done: 0, seen: 0, lastAt: 0, doneToday: 0 }; x.seen++; if (r.done) x.done++; if (r.done && r.doneAt && dateKey(r.doneAt) === t) x.doneToday++; x.lastAt = Math.max(x.lastAt, r.lastAt || 0); by.set(r.chapterId, x); }
  return by;
}
export async function setLastPosition(pos) { await db.put('settings', { key: 'x:lastPosition', value: { ...pos, at: Date.now() } }); }
export async function getLastPosition() { return (await db.get('settings', 'x:lastPosition'))?.value || null; }

// ───────── attempts + evidence ─────────
// a: {questionId, kind:'bank'|'quiz'|'mock'|'checkpoint'|'recall'|'retest', choice, correct (true/false/null), marksAwarded, maxMarks,
//     timeSec, independent (solution not seen before answering), rubric {presentation, keywords, structure, conclusion}, quizId, examId}
export async function recordAttempt(a) {
  const q = a.questionId ? getQuestion(a.questionId) : null;
  const rec = { ...a, at: Date.now(), date: today(), chapterId: a.chapterId || q?.chapterId || null, paper: q?.paper || a.paper || null, group: q?.group || a.group || null, type: q?.type || a.type || null, difficulty: q?.difficulty || null, suggestedMin: q?.time ?? null };
  const id = await db.add('attempts', rec); rec.id = id;
  const topic = rec.chapterId;
  const ev = [];
  const ratio = rec.maxMarks ? (rec.marksAwarded || 0) / rec.maxMarks : (rec.correct === true ? 1 : rec.correct === false ? 0 : null);
  if (topic && ratio != null) {
    if (a.kind === 'checkpoint' || a.kind === 'recall') ev.push({ dimension: 'concept', score: ratio });
    else ev.push({ dimension: 'solving', score: ratio, independent: !!a.independent });
    if (a.rubric) {
      const keys = Object.keys(a.rubric);
      if (keys.length) {
        const rub = keys.filter(k => a.rubric[k]).length / keys.length;
        // keyword coverage (ICAI keywords the student actually used) is averaged in when the chapter has a source keyword list
        ev.push({ dimension: 'writing', score: a.keywordCoverage != null ? (rub + a.keywordCoverage) / 2 : rub });
      }
    }
    const sp = mastery.speedScore({ timeSec: rec.timeSec, suggestedMin: rec.suggestedMin, correctness: ratio });
    if (sp != null && a.kind !== 'recall') ev.push({ dimension: 'speed', score: sp });
  }
  for (const e of ev) await db.add('mastery', { topicId: topic, ...e, at: rec.at, source: a.kind, attemptId: id, questionId: rec.questionId || null });
  // an open mistake on this question is retested by any new attempt
  if (rec.questionId && ratio != null) {
    const open = (await db.byIndex('mistakes', 'questionId', rec.questionId)).filter(m => m.status === 'open');
    for (const m of open) if (m.attemptId !== id) await db.put('mistakes', applyRetest(m, { correct: ratio >= 0.5, on: today(), attemptId: id }));
  }
  emit('attempt', rec);
  return rec;
}
export const attempts = () => db.getAll('attempts');
export const attemptsOf = (qid) => db.byIndex('attempts', 'questionId', qid);

// ───────── mistakes ─────────
export async function logMistake({ questionId, response, correctResponse, category, attemptId, source, concept = '', correctiveAction = '' }) {
  const q = getQuestion(questionId) || { id: questionId, title: questionId, chapterId: null };
  const m = newMistake({ question: q, response, correctResponse, category, on: today(), attemptId, source });
  m.concept = concept; m.correctiveAction = correctiveAction;
  const id = await db.add('mistakes', m); emit('mistake', { id }); return id;
}
export async function logMockMistake({ mock, item, response, correctResponse, category }) {
  const m = { questionId: `${mock.id}:${item.key}`, chapterId: null, chapterTitle: item.chapter || mock.title, group: mock.group, paper: mock.paper, snapshot: { title: `${mock.code} ${item.kind === 'mcq' ? 'MCQ' : 'Question'} ${item.n}`, heading: mock.title }, at: today(), response, correctResponse, category, concept: '', correctiveAction: '', retestDate: addDays(today(), 3), retests: [], status: 'open', source: 'mock', mockId: mock.id };
  return db.add('mistakes', m);
}
export const mistakes = () => db.getAll('mistakes');
export const updateMistake = (m) => db.put('mistakes', m).then(r => (emit('mistake', {}), r));

// ───────── bookmarks / notes / highlights ─────────
export async function toggleBookmark({ type, ref, label, chapterId, sectionId }) {
  const id = `${type}:${ref}`; const ex = await db.get('bookmarks', id);
  if (ex) { await db.del('bookmarks', id); emit('bookmarks'); return false; }
  await db.put('bookmarks', { id, type, ref, label, chapterId: chapterId || null, sectionId: sectionId || null, at: Date.now() }); emit('bookmarks'); return true;
}
export const isBookmarked = async (type, ref) => !!(await db.get('bookmarks', `${type}:${ref}`));
export const bookmarks = () => db.getAll('bookmarks');
export async function bookmarkSet() { return new Set((await db.getAllKeys('bookmarks'))); }

export async function saveNote(note) {
  const n = { ...note, updatedAt: Date.now(), createdAt: note.createdAt || Date.now(), tags: (note.tags || []).filter(Boolean) };
  if (n.id == null) delete n.id;
  const id = await db.put('notes', n); emit('notes'); return id;
}
export const deleteNote = (id) => db.del('notes', id).then(() => emit('notes'));
export const notes = () => db.getAll('notes');
export const notesOfChapter = (chId) => db.byIndex('notes', 'chapterId', chId);

export const addHighlight = (hl) => db.add('highlights', { ...hl, at: Date.now() });
export const highlightsOf = (chId) => db.byIndex('highlights', 'chapterId', chId);
export const deleteHighlight = (id) => db.del('highlights', id);

// ───────── revision ─────────
export async function markLearned(chapterId, on = today()) {
  const info = chapterInfo(chapterId); const ex = await db.get('revisions', chapterId);
  const r = rev.schedule(ex, { topicId: chapterId, title: info?.title || chapterId, group: info?.group, paper: info?.paper, learnedOn: on });
  if (!ex) { await db.put('revisions', r); emit('revision'); }
  return r;
}
export async function recordRecall(topicId, score, on = today()) {
  const r = await db.get('revisions', topicId); if (!r) throw new Error('No revision schedule for ' + topicId);
  const prevStageInterval = rev.INTERVALS[r.stage];
  const n = rev.recordRecall(r, score, on); await db.put('revisions', n);
  // Retention evidence comes from the Day +3 and Day +7 recalls (source mastery framework)
  if (prevStageInterval === 3 || prevStageInterval === 7) await db.add('mastery', { topicId, dimension: 'retention', score, at: Date.now(), source: `recall-day${prevStageInterval}`, day7Passed: prevStageInterval === 7 && score >= rev.PASS_THRESHOLD });
  else await db.add('mastery', { topicId, dimension: 'concept', score, at: Date.now(), source: `recall-day${prevStageInterval || 'done'}` });
  emit('revision'); return n;
}
export async function rescheduleRevision(topicId, date) { const r = await db.get('revisions', topicId); const n = rev.reschedule(r, date); await db.put('revisions', n); emit('revision'); return n; }
export async function removeRevision(topicId) { await db.del('revisions', topicId); emit('revision'); }
export const revisions = () => db.getAll('revisions');

// ───────── mastery ─────────
export async function masteryOf(topicId, group) {
  const ev = await db.byIndex('mastery', 'topicId', topicId);
  const prog = await chapterProgress(topicId);
  const day7 = ev.some(e => e.day7Passed);
  return { ...mastery.evaluate({ evidence: ev, reading: { started: prog.seen > 0 }, retentionDay7Passed: day7, group: group || chapterInfo(topicId)?.group }), evidence: ev, reading: prog };
}
export async function masteryAll() {
  const ev = await db.getAll('mastery'); const prog = await allProgress();
  const by = new Map(); for (const e of ev) { if (!e.topicId) continue; (by.get(e.topicId) || by.set(e.topicId, []).get(e.topicId)).push(e); }
  const out = new Map();
  for (const g of getCatalog().groups) for (const p of g.papers) for (const c of p.chapters) {
    const list = by.get(c.id) || [];
    out.set(c.id, mastery.evaluate({ evidence: list, reading: { started: (prog.get(c.id)?.seen || 0) > 0 }, retentionDay7Passed: list.some(e => e.day7Passed), group: g.id }));
  }
  return out;
}
export const addEvidence = (e) => db.add('mastery', { ...e, at: Date.now() }).then(r => (emit('attempt', e), r));

// ───────── study time (active-time heartbeat) ─────────
let lastInput = Date.now(); let ctxPaper = null; let hb = null; let manualPaused = false;
export function noteActivity() { lastInput = Date.now(); }
export function setStudyContext(paper) { ctxPaper = paper || null; }
export function setTimerPaused(p) { manualPaused = p; emit('timer', { paused: p }); }
export const isTimerPaused = () => manualPaused;
export function startHeartbeat() {
  if (hb) return; const TICK = 15;
  hb = setInterval(async () => {
    if (manualPaused || document.visibilityState !== 'visible' || Date.now() - lastInput > 120000) return;
    const id = today(); const s = (await db.get('sessions', id)) || { id, date: id, seconds: 0, byPaper: {} };
    s.seconds += TICK; if (ctxPaper) s.byPaper[ctxPaper] = (s.byPaper[ctxPaper] || 0) + TICK; await db.put('sessions', s); emit('tick', s);
  }, TICK * 1000);
}
export const sessions = () => db.getAll('sessions');

// Focus sessions (explicit, timed study blocks). Persisted so a reload does not lose a running session.
export async function getFocus() { return (await db.get('settings', 'x:focusActive'))?.value || null; }
export async function startFocus(minutes, label) { const f = { start: Date.now(), minutes, label: label || null, paper: ctxPaper }; await db.put('settings', { key: 'x:focusActive', value: f }); emit('timer', {}); return f; }
export async function endFocus(completed) {
  const f = await getFocus(); if (!f) return null;
  const log = (await db.get('settings', 'x:focusLog'))?.value || [];
  const actual = Math.min(f.minutes, Math.round((Date.now() - f.start) / 60000));
  const rec = { ...f, end: Date.now(), actualMin: actual, completed: !!completed, date: dateKey(f.start) };
  log.push(rec); await db.put('settings', { key: 'x:focusLog', value: log.slice(-500) }); await db.del('settings', 'x:focusActive'); emit('timer', {}); return rec;
}
export async function focusLog() { return (await db.get('settings', 'x:focusLog'))?.value || []; }
export const sessionOn = (d) => db.get('sessions', d);

// ───────── quizzes / exams persistence ─────────
export const saveQuiz = (q) => db.put('quizzes', q);
export const getQuiz = (id) => db.get('quizzes', id);
export const quizzes = () => db.getAll('quizzes');
export const saveExam = (e) => db.put('exams', e);
export const getExam = (id) => db.get('exams', id);
export const exams = () => db.getAll('exams');
