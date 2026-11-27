// Spaced-repetition engine implementing the source framework:
// "recall it closed-book on Day +1, Day +3, Day +7 and Day +14 … If recall fails, the next interval resets to +1."
import { addDays, diffDays } from './dates.js';

export const INTERVALS = [1, 3, 7, 14];
export const PASS_THRESHOLD = 0.7; // app-defined: recall score ≥ 70% counts as a successful recall (mirrors the source's ≥70% exam-mastery bar)

// Create (or return unchanged) the revision record for a topic. Idempotent: never duplicates.
export function schedule(existing, { topicId, topicType = 'chapter', title, chapterId, group, paper, learnedOn }) {
  if (existing) return existing;
  return {
    id: topicId, topicType, title, chapterId: chapterId || topicId, group: group || null, paper: paper || null,
    firstLearned: learnedOn, lastRevised: null, stage: 0, nextDue: addDays(learnedOn, INTERVALS[0]),
    history: [], failCount: 0, passCount: 0, recallScore: null, status: 'scheduled', manual: false,
  };
}

// Record a recall attempt (score 0..1) on date `on`. Returns a new record.
export function recordRecall(rec, score, on) {
  const r = structuredCloneSafe(rec);
  const passed = score >= PASS_THRESHOLD;
  const interval = INTERVALS[r.stage];
  r.history.push({ date: on, score: round(score), passed, stage: r.stage, interval, dueWas: r.nextDue, daysLate: Math.max(0, diffDays(r.nextDue, on)) });
  r.lastRevised = on; r.recallScore = round(score);
  if (passed) {
    r.passCount++;
    if (r.stage >= INTERVALS.length - 1) { r.status = 'completed'; r.nextDue = null; r.stage = INTERVALS.length; }
    else { r.stage++; r.nextDue = addDays(on, INTERVALS[r.stage]); r.status = 'scheduled'; }
  } else {
    r.failCount++; r.stage = 0; r.nextDue = addDays(on, INTERVALS[0]); r.status = 'scheduled'; r.lastFailed = on;
  }
  return r;
}

export function reschedule(rec, newDue) { const r = structuredCloneSafe(rec); r.nextDue = newDue; r.manual = true; if (r.status === 'completed') r.status = 'scheduled'; return r; }

export function bucket(rec, todayKey) {
  if (rec.status === 'completed') return 'completed';
  if (!rec.nextDue) return 'upcoming';
  const d = diffDays(todayKey, rec.nextDue);
  if (d < 0) return 'overdue';
  if (d === 0) return 'due';
  return 'upcoming';
}

// Retention: average recall score at the Day +3 and Day +7 stages (the source's retention evidence).
export function retentionScore(rec) {
  const h = (rec.history || []).filter(x => x.interval === 3 || x.interval === 7);
  if (!h.length) return null;
  return round(h.reduce((a, x) => a + x.score, 0) / h.length);
}
export function isWeakRetention(rec) { const r = retentionScore(rec); return (rec.failCount >= 2) || (r != null && r < 0.6); }

const round = (x) => Math.round(x * 1000) / 1000;
function structuredCloneSafe(o) { return JSON.parse(JSON.stringify(o)); }
