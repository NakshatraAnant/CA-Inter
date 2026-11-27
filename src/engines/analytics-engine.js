// Analytics aggregation over persisted records only. No synthetic data.
export const DEFAULT_THRESHOLDS = { strong: 70, developing: 40 }; // configurable in Settings; not exam predictions

export function heatClass(score, n, t = DEFAULT_THRESHOLDS) {
  if (!n || score == null) return 'h-none';
  if (score >= t.strong) return 'h-strong';
  if (score >= t.developing) return 'h-dev';
  return 'h-weak';
}

// Per-question status map from attempts: {last:'correct'|'incorrect'|'self', n, correctN}
export function questionStatus(attempts) {
  const m = new Map();
  const sorted = attempts.slice().sort((a, b) => a.at - b.at);
  for (const a of sorted) {
    if (!a.questionId) continue;
    const s = m.get(a.questionId) || { n: 0, correctN: 0, wrongN: 0, last: null, lastAt: 0 };
    s.n++; if (a.correct === true) s.correctN++; if (a.correct === false) s.wrongN++;
    s.last = a.correct === true ? 'correct' : a.correct === false ? 'incorrect' : 'self'; s.lastAt = a.at;
    m.set(a.questionId, s);
  }
  return m;
}

export function accuracyOf(attempts) { const g = attempts.filter(a => a.correct != null); return g.length ? g.filter(a => a.correct).length / g.length : null; }

export function groupBy(arr, keyFn) { const m = {}; for (const x of arr) { const k = keyFn(x); (m[k] ||= []).push(x); } return m; }

export function dailySeries(records, dateFn, valFn, days, todayKey, addDays) {
  const keys = []; for (let i = days - 1; i >= 0; i--) keys.push(addDays(todayKey, -i));
  const m = Object.fromEntries(keys.map(k => [k, 0]));
  for (const r of records) { const k = dateFn(r); if (k in m) m[k] += valFn(r); }
  return { labels: keys, values: keys.map(k => m[k]) };
}

export function chapterPerformance(attempts) {
  const by = groupBy(attempts.filter(a => a.chapterId), a => a.chapterId);
  const out = {};
  for (const [ch, list] of Object.entries(by)) {
    const scored = list.filter(a => a.maxMarks > 0);
    const pct = scored.length ? (scored.reduce((x, a) => x + (a.marksAwarded || 0), 0) / scored.reduce((x, a) => x + a.maxMarks, 0)) * 100 : null;
    out[ch] = { n: list.length, pct, accuracy: accuracyOf(list) };
  }
  return out;
}
