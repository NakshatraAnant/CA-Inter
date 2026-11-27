// Full-length mock examination engine. Question-choice rules come from each mock's own instructions
// (parsed at build time and shown verbatim); nothing is invented here. The student declares which
// optional questions they attempt; only compulsory + declared optional questions are evaluated.

export function flattenMock(mock) {
  const items = [];
  for (const s of mock.sections) {
    for (const q of s.mcqs) items.push({ key: `m${q.n}`, kind: 'mcq', section: s.id, n: q.n, marks: q.marks, ref: q });
    for (const d of s.descriptive) items.push({ key: `d${d.n}`, kind: 'desc', section: s.id, n: d.n, marks: d.marks || 0, ref: d, compulsory: !!d.compulsory });
  }
  return items;
}

export function newExam(mock, now = Date.now()) {
  const dur = mock.rules.durationMin || 180;
  return {
    id: `EX-${mock.id}-${now}`, mockId: mock.id, paper: mock.paper, group: mock.group, title: mock.title,
    startedAt: now, durationMin: dur, endsAt: now + dur * 60000,
    status: 'in-progress', current: 0, answers: {}, review: {}, attemptChoice: {}, timeOn: {}, submittedAt: null, marking: {},
  };
}

export function remainingSec(exam, now = Date.now()) { return Math.max(0, Math.round((exam.endsAt - now) / 1000)); }

export function optionalOf(section) { const c = section.choice; if (!c) return []; return section.descriptive.filter(d => !d.compulsory && d.n >= c.from && d.n <= c.to); }

export function choiceStatus(mock, exam) {
  return mock.sections.filter(s => s.choice).map(s => {
    const optional = optionalOf(s).map(d => d.n);
    const chosen = optional.filter(n => exam.attemptChoice[n]);
    return { section: s.id, rule: s.choice, optional, chosen, ok: chosen.length <= s.choice.attempt, remaining: s.choice.attempt - chosen.length };
  });
}
export function canChoose(mock, exam, n) {
  const s = mock.sections.find(x => x.descriptive.some(d => d.n === n)); if (!s?.choice) return true;
  if (exam.attemptChoice[n]) return true;
  return optionalOf(s).filter(d => exam.attemptChoice[d.n]).length < s.choice.attempt;
}
export function isCounted(mock, exam, sectionId, n) {
  const s = mock.sections.find(x => x.id === sectionId); const d = s?.descriptive.find(x => x.n === n);
  if (!d) return false;
  if (d.compulsory || !s.choice || n < s.choice.from || n > s.choice.to) return true;
  return !!exam.attemptChoice[n];
}

// Maximum descriptive marks the rules allow in a section (compulsory + N optional).
export function allowedDescMax(section) {
  const opt = optionalOf(section); const comp = section.descriptive.filter(d => !opt.includes(d));
  const n = section.choice ? section.choice.attempt : opt.length;
  return comp.reduce((a, d) => a + (d.marks || 0), 0) + opt.map(d => d.marks || 0).sort((a, b) => b - a).slice(0, n).reduce((a, b) => a + b, 0);
}

// Score after self-marking. marking: {d<n>: {marks, category?}}; MCQs scored from the source answer key.
export function scoreExam(mock, exam) {
  const perQ = []; const sections = [];
  let mcqMarks = 0, mcqMax = 0, mcqCorrect = 0, mcqWrong = 0, mcqBlank = 0, descMarks = 0, descAllowed = 0, unattemptedMarks = 0;
  for (const s of mock.sections) {
    const so = { id: s.id, title: s.title, mcq: 0, mcqMax: 0, desc: 0, descMax: allowedDescMax(s) };
    for (const q of s.mcqs) {
      const key = `m${q.n}`; const a = exam.answers[key];
      so.mcqMax += q.marks; mcqMax += q.marks;
      let st = 'blank', m = 0;
      if (a) { if (q.answer && a === q.answer) { st = 'correct'; m = q.marks; mcqCorrect++; } else if (q.answer) { st = 'wrong'; mcqWrong++; } else st = 'no-key'; }
      else { mcqBlank++; unattemptedMarks += q.marks; }
      so.mcq += m; mcqMarks += m;
      perQ.push({ key, kind: 'mcq', n: q.n, section: s.id, marks: m, max: q.marks, status: st, timeSec: exam.timeOn[key] || 0, chapter: q.chapterTested || null, answer: a || null, correct: q.answer || null });
    }
    let countedMax = 0;
    for (const d of s.descriptive) {
      const key = `d${d.n}`; const counted = isCounted(mock, exam, s.id, d.n); const mk = exam.marking[key];
      const attempted = counted && !!((exam.answers[key] || '').trim() || exam.attemptChoice[d.n] || exam.review[key + ':paper']);
      const m = counted && mk?.marks != null ? Math.min(d.marks || 0, Math.max(0, +mk.marks)) : 0;
      if (counted) { countedMax += d.marks || 0; if (!attempted) unattemptedMarks += d.marks || 0; }
      so.desc += m; descMarks += m;
      perQ.push({ key, kind: 'desc', n: d.n, section: s.id, marks: m, max: d.marks, status: !counted ? 'not-chosen' : (mk?.marks == null ? (attempted ? 'unmarked' : 'blank') : 'marked'), timeSec: exam.timeOn[key] || 0, category: mk?.category || null, counted });
    }
    unattemptedMarks += Math.max(0, so.descMax - countedMax); // allowed optional questions not chosen at all
    descAllowed += so.descMax;
    sections.push(so);
  }
  return { mcqMarks, mcqMax, mcqCorrect, mcqWrong, mcqBlank, descMarks, descAllowed, unattemptedMarks, total: mcqMarks + descMarks, max: mock.rules.maxMarks || (mcqMax + descAllowed), sections, perQ, estimated: true };
}
