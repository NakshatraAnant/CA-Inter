// Mistake intelligence: error taxonomy from the source mistake-log format
// ("Error types: Concept (did not know), Application (knew but misapplied), Reading (missed a fact), Arithmetic, Presentation, Time.")
import { addDays } from './dates.js';

export const CATEGORIES = [
  { id: 'concept', name: 'Concept', hint: 'Did not know the rule or idea' },
  { id: 'application', name: 'Application', hint: 'Knew it but misapplied it' },
  { id: 'reading', name: 'Reading', hint: 'Missed a fact in the question' },
  { id: 'arithmetic', name: 'Arithmetic', hint: 'Calculation slip' },
  { id: 'presentation', name: 'Presentation', hint: 'Format, keywords or working notes' },
  { id: 'time', name: 'Time management', hint: 'Ran out of time / over-ran' },
];
export const RETEST_DAYS = 3; // source: "redo the questions you lost marks on 3 days later"

export function newMistake({ question, response, correctResponse, category, on, attemptId, source }) {
  return {
    questionId: question.id, chapterId: question.chapterId, chapterTitle: question.chapterTitle, group: question.group, paper: question.paper,
    snapshot: { title: question.title, heading: question.heading }, at: on, response: response ?? null, correctResponse: correctResponse ?? null,
    category: category || null, concept: '', correctiveAction: '', retestDate: addDays(on, RETEST_DAYS), retests: [], status: 'open', attemptId: attemptId ?? null, source: source || 'bank',
  };
}

// A later correct retest resolves the mistake but history is retained.
export function applyRetest(m, { correct, on, attemptId }) {
  const r = JSON.parse(JSON.stringify(m));
  r.retests.push({ date: on, correct: !!correct, attemptId: attemptId ?? null });
  r.retestResult = correct ? 'passed' : 'failed';
  if (correct) { r.status = 'resolved'; r.resolvedAt = on; } else { r.retestDate = addDays(on, RETEST_DAYS); r.status = 'open'; }
  return r;
}

export function analyse(mistakes) {
  const byCat = {}, byChapter = {}, byQ = {};
  for (const m of mistakes) {
    byCat[m.category || 'uncategorised'] = (byCat[m.category || 'uncategorised'] || 0) + 1;
    (byChapter[m.chapterId] ||= { chapterId: m.chapterId, title: m.chapterTitle, n: 0, open: 0 }); byChapter[m.chapterId].n++; if (m.status === 'open') byChapter[m.chapterId].open++;
    (byQ[m.questionId] ||= { questionId: m.questionId, title: m.snapshot?.title, n: 0 }); byQ[m.questionId].n++;
  }
  return { byCat, byChapter: Object.values(byChapter).sort((a, b) => b.n - a.n), repeated: Object.values(byQ).filter(x => x.n > 1).sort((a, b) => b.n - a.n) };
}
