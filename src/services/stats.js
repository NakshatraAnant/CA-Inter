// Aggregate statistics computed from persisted user records + the academic catalogue (shared by Dashboard and Analytics).
import * as user from './user.js';
import * as academic from './academic.js';
import { today, addDays } from '../engines/dates.js';
import { questionStatus, accuracyOf, chapterPerformance } from '../engines/analytics-engine.js';
import { bucket, retentionScore, isWeakRetention } from '../engines/revision-engine.js';

export async function collect() {
  const [attempts, progress, revisions, mistakes, sessions, exams, quizzes, mastery] = await Promise.all([
    user.attempts(), user.allProgress(), user.revisions(), user.mistakes(), user.sessions(), user.exams(), user.quizzes(), user.masteryAll(),
  ]);
  const t = today();
  const cat = academic.getCatalog();
  const papers = [];
  const groups = cat.groups.map(g => {
    let gDone = 0, gTotal = 0, gCh = 0, gChDone = 0;
    for (const p of g.papers) {
      let done = 0, total = 0, chDone = 0;
      for (const c of p.chapters) { const pr = progress.get(c.id); const tot = c.sections.length; total += tot; done += Math.min(tot, pr?.done || 0); if (pr && pr.done >= tot) chDone++; }
      const pa = attempts.filter(a => a.paper === p.id);
      papers.push({ id: p.id, no: p.no, name: p.name, group: g.id, done, total, pct: total ? done / total * 100 : 0, chapters: p.chapters.length, chDone, attempts: pa.length, accuracy: accuracyOf(pa), scorePct: scorePct(pa) });
      gDone += done; gTotal += total; gCh += p.chapters.length; gChDone += chDone;
    }
    return { id: g.id, name: g.name, done: gDone, total: gTotal, pct: gTotal ? gDone / gTotal * 100 : 0, chapters: gCh, chDone: gChDone };
  });
  const all = groups.reduce((a, g) => ({ done: a.done + g.done, total: a.total + g.total }), { done: 0, total: 0 });
  const qs = questionStatus(attempts);
  const objective = attempts.filter(a => a.correct != null);
  const descriptive = attempts.filter(a => a.correct == null && a.maxMarks > 0);
  const descPct = descriptive.length ? descriptive.reduce((x, a) => x + a.marksAwarded / a.maxMarks, 0) / descriptive.length : null;
  const studySec = sessions.reduce((a, s) => a + s.seconds, 0);
  const todaySec = sessions.find(s => s.date === t)?.seconds || 0;
  const revB = revisions.map(r => ({ ...r, bucket: bucket(r, t), retention: retentionScore(r) }));
  const revDoneHist = revisions.flatMap(r => r.history || []);
  const submittedExams = exams.filter(e => e.status === 'submitted' && e.result);
  const chPerf = chapterPerformance(attempts);
  const masteryDist = {}; for (const [, m] of mastery) masteryDist[m.level] = (masteryDist[m.level] || 0) + 1;
  // weaknesses — only chapters with real evidence (≥ 2 scored attempts)
  const weakChapters = Object.entries(chPerf).filter(([, v]) => v.n >= 2 && v.pct != null).map(([id, v]) => ({ id, title: academic.chapterInfo(id)?.title || id, ...v })).sort((a, b) => a.pct - b.pct).slice(0, 6);
  const weakPapers = papers.filter(p => p.attempts >= 3 && p.scorePct != null).sort((a, b) => a.scorePct - b.scorePct).slice(0, 3);
  const frequentWrong = [...qs.entries()].filter(([, s]) => s.wrongN >= 2).sort((a, b) => b[1].wrongN - a[1].wrongN).slice(0, 8).map(([id, s]) => ({ id, ...s, q: academic.getQuestion(id) })).filter(x => x.q);
  const todayAttempts = attempts.filter(a => a.date === t);
  return {
    t, groups, papers, all: { ...all, pct: all.total ? all.done / all.total * 100 : 0 }, attempts, progress, revisions: revB, mistakes, sessions, exams, quizzes, mastery, masteryDist,
    qStatus: qs, attemptedQuestions: qs.size, objectiveAccuracy: accuracyOf(objective), objectiveN: objective.length, descriptiveN: descriptive.length, descPct,
    studySec, todaySec, revDue: revB.filter(r => r.bucket === 'due' || r.bucket === 'overdue'), revOverdue: revB.filter(r => r.bucket === 'overdue'), revCompleted: revB.filter(r => r.bucket === 'completed'),
    revHistory: revDoneHist, revPassRate: revDoneHist.length ? revDoneHist.filter(h => h.passed).length / revDoneHist.length : null,
    weakRetention: revB.filter(isWeakRetention), exams: submittedExams, allExams: exams, chPerf, weakChapters, weakPapers, frequentWrong,
    openMistakes: mistakes.filter(m => m.status === 'open'), retestDue: mistakes.filter(m => m.status === 'open' && m.retestDate <= t),
    todayAttempts, todayChaptersDone: [...progress.values()].length, isNew: attempts.length === 0 && progress.size === 0 && revisions.length === 0,
  };
}
function scorePct(list) { const s = list.filter(a => a.maxMarks > 0); if (!s.length) return null; return s.reduce((x, a) => x + (a.marksAwarded || 0), 0) / s.reduce((x, a) => x + a.maxMarks, 0) * 100; }

// Planned study items for a date from the source day-by-day plans.
export function plannedFor(dateKey, which = 'both') {
  const plans = academic.getReferences()?.studyPlans || [];
  return plans.filter(p => which === 'both' || p.group === which).map(p => ({ plan: p, day: p.days.find(d => d.date === dateKey) || null, next: p.days.find(d => d.date && d.date > dateKey) || null, first: p.days[0], last: p.days[p.days.length - 1] }));
}
