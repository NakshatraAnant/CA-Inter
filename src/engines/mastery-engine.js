// Evidence-based mastery engine. Weights come from the source mastery frameworks (both groups):
// Conceptual understanding 30%, Independent problem-solving 25%, Exam answer writing 20%, Retention 15%, Speed and accuracy 10%.
// Reading progress is tracked separately and NEVER contributes to the mastery score.

export const DIMENSIONS = [
  { id: 'concept', name: 'Conceptual understanding', weight: 30 },
  { id: 'solving', name: 'Independent problem-solving', weight: 25 },
  { id: 'writing', name: 'Exam answer writing', weight: 20 },
  { id: 'retention', name: 'Retention', weight: 15 },
  { id: 'speed', name: 'Speed and accuracy', weight: 10 },
];

// Progression labels quoted from each source.
export const LEVEL_LABELS = {
  G1: ['Not started', 'Introduced', 'Basic understanding', 'Developing', 'Competent', 'Exam ready', 'Mastered'],
  G2: ['Not started', 'Basic familiarity', 'Understands explanations', 'Solves guided examples', 'Solves independently', 'Exam-ready', 'Advanced mastery'],
};

// App-defined evidence rules for each level (documented in the Mastery Tracker). Reading alone can reach
// at most level 1 ("Introduced" / "Basic familiarity"); G2's rule "Reading a chapter never earns Level 3 or above" is respected.
export const LEVEL_RULES = [
  { level: 1, rule: 'Chapter opened and reading started (learning progress only)' },
  { level: 2, rule: 'At least one conceptual-understanding evidence item (checkpoint or closed-book recall)' },
  { level: 3, rule: 'Score ≥ 40 with evidence in at least two dimensions, including problem-solving' },
  { level: 4, rule: 'Score ≥ 55; problem-solving ≥ 60% across ≥ 3 independent (hint-free) attempts' },
  { level: 5, rule: 'Score ≥ 70 with evidence in all five dimensions, including a retention recall' },
  { level: 6, rule: 'Score ≥ 85, every dimension ≥ 70% and a passed Day +7 retention recall' },
];

const RECENT = 12; // most-recent evidence items per dimension that count

// evidence: [{dimension, score (0..1), at, independent?}]
export function dimensionScores(evidence) {
  const out = {};
  for (const d of DIMENSIONS) {
    const items = evidence.filter(e => e.dimension === d.id).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, RECENT);
    if (!items.length) { out[d.id] = { score: null, n: 0 }; continue; }
    // recency-weighted mean: newest weight 1, decaying by 0.85 per older item
    let w = 1, num = 0, den = 0;
    for (const it of items) { num += clamp01(it.score) * w; den += w; w *= 0.85; }
    out[d.id] = { score: num / den, n: items.length, independentN: items.filter(i => i.independent).length };
  }
  return out;
}

export function totalScore(dims) {
  // Missing dimensions contribute 0 — evidence must exist for every dimension to reach 100.
  return Math.round(DIMENSIONS.reduce((a, d) => a + (dims[d.id].score ?? 0) * d.weight, 0));
}

export function masteryLevel({ dims, total, reading, retentionDay7Passed }) {
  const has = (id) => dims[id].n > 0;
  const covered = DIMENSIONS.filter(d => has(d.id)).length;
  let level = 0;
  if (reading?.started) level = 1;
  if (has('concept')) level = Math.max(level, 2);
  if (total >= 40 && covered >= 2 && has('solving')) level = 3;
  if (level >= 3 && total >= 55 && (dims.solving.score ?? 0) >= 0.6 && (dims.solving.independentN || 0) >= 3) level = 4;
  if (level >= 4 && total >= 70 && covered === 5) level = 5;
  if (level >= 5 && total >= 85 && DIMENSIONS.every(d => (dims[d.id].score ?? 0) >= 0.7) && retentionDay7Passed) level = 6;
  return level;
}

export function evaluate({ evidence, reading, retentionDay7Passed, group }) {
  const dims = dimensionScores(evidence);
  const total = totalScore(dims);
  const level = masteryLevel({ dims, total, reading, retentionDay7Passed });
  return { dims, total, level, label: (LEVEL_LABELS[group] || LEVEL_LABELS.G1)[level], evidenceCount: evidence.length };
}

// Speed evidence: within suggested time and correct → 1; slower scales down; incorrect → 0.
export function speedScore({ timeSec, suggestedMin, correctness }) {
  if (!suggestedMin || !timeSec) return null;
  const ratio = (suggestedMin * 60) / timeSec;
  return clamp01(Math.min(1, ratio)) * clamp01(correctness);
}
const clamp01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
