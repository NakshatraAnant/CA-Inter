// Quiz engine: deterministic selection, scoring and result analysis.

// Seeded PRNG (mulberry32) so a quiz can be reproduced from its seed.
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function shuffle(arr, seed) { const r = rng(seed); const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function filterQuestions(all, f = {}, ctx = {}) {
  const diffs = f.difficulty?.length ? new Set(f.difficulty.map(d => d.toLowerCase())) : null;
  const types = f.types?.length ? new Set(f.types) : null;
  const chapters = f.chapters?.length ? new Set(f.chapters) : null;
  return all.filter(q => {
    if (f.group && q.group !== f.group) return false;
    if (f.paper && q.paper !== f.paper) return false;
    if (f.subject && q.subject !== f.subject) return false;
    if (chapters && !chapters.has(q.chapterId)) return false;
    if (f.chapter && q.chapterId !== f.chapter) return false;
    if (diffs && !diffs.has((q.difficulty || '').toLowerCase().split(/\s/)[0])) return false;
    if (types && !types.has(q.type)) return false;
    if (f.autoOnly && !q.autoCheck) return false;
    if (f.minMarks != null && (q.marks ?? 0) < f.minMarks) return false;
    if (f.maxMarks != null && (q.marks ?? 0) > f.maxMarks) return false;
    if (f.maxTime != null && (q.time ?? 0) > f.maxTime) return false;
    if (f.provenance && q.provenance !== f.provenance) return false;
    const st = ctx.status?.get(q.id);
    if (f.status === 'unattempted' && st) return false;
    if (f.status === 'attempted' && !st) return false;
    if (f.status === 'correct' && st?.last !== 'correct') return false;
    if (f.status === 'incorrect' && st?.last !== 'incorrect') return false;
    if (f.bookmarked && !ctx.bookmarks?.has('question:' + q.id)) return false;
    if (f.ids && !f.ids.includes(q.id)) return false;
    if (f.text) { const t = f.text.toLowerCase(); if (!(q.id.toLowerCase().includes(t) || q.title.toLowerCase().includes(t))) return false; }
    return true;
  });
}

export function buildQuiz(pool, { count = 10, randomise = true, seed = Date.now() & 0xffffffff, maxMarks } = {}) {
  let list = randomise ? shuffle(pool, seed) : pool.slice();
  if (maxMarks) { const out = []; let m = 0; for (const q of list) { const qm = q.marks ?? 1; if (m + qm <= maxMarks) { out.push(q); m += qm; } if (out.length >= count) break; } list = out; }
  return { questionIds: list.slice(0, count).map(q => q.id), seed };
}

export const quizWeight = (q) => q.marks ?? 1; // source MCQs without stated marks are weighted 1 (shown transparently)

// answers: {qid: {choice?: 'a'|['a','c'], selfMarks?: number, timeSec?: number, flagged?}}
export function scoreQuiz(questions, answers) {
  const rows = questions.map(q => {
    const a = answers[q.id] || {};
    const max = quizWeight(q);
    let status, marks = 0, auto = false;
    if (q.autoCheck) {
      auto = true;
      if (a.choice == null || (Array.isArray(a.choice) && !a.choice.length)) status = 'unanswered';
      else { const ok = sameAnswer(a.choice, q.answer); status = ok ? 'correct' : 'incorrect'; marks = ok ? max : 0; }
    } else {
      if (a.selfMarks == null) status = a.text?.trim() || a.attempted ? 'unmarked' : 'unanswered';
      else { marks = Math.max(0, Math.min(max, +a.selfMarks)); status = marks >= max * 0.5 ? 'correct' : 'incorrect'; }
    }
    return { id: q.id, chapterId: q.chapterId, chapterTitle: q.chapterTitle, difficulty: q.difficulty, type: q.type, max, marks, status, auto, timeSec: a.timeSec || 0, choice: a.choice ?? null, answer: q.answer ?? null };
  });
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const autoRows = rows.filter(r => r.auto);
  const group = (key) => { const m = {}; for (const r of rows) { const k = r[key] || '—'; (m[k] ||= { key: k, n: 0, correct: 0, marks: 0, max: 0 }); m[k].n++; m[k].max += r.max; m[k].marks += r.marks; if (r.status === 'correct') m[k].correct++; } return Object.values(m); };
  return {
    rows, marks: sum(r => r.marks), max: sum(r => r.max),
    correct: rows.filter(r => r.status === 'correct').length, incorrect: rows.filter(r => r.status === 'incorrect').length,
    unanswered: rows.filter(r => r.status === 'unanswered').length, unmarked: rows.filter(r => r.status === 'unmarked').length,
    accuracy: autoRows.filter(r => r.status !== 'unanswered').length ? autoRows.filter(r => r.status === 'correct').length / autoRows.filter(r => r.status !== 'unanswered').length : null,
    timeSec: sum(r => r.timeSec), byChapter: group('chapterTitle'), byDifficulty: group('difficulty'), byType: group('type'),
  };
}
export function sameAnswer(choice, key) {
  const a = [].concat(choice).map(String).sort().join(','); const b = [].concat(key).map(String).sort().join(',');
  return a === b && a.length > 0;
}
