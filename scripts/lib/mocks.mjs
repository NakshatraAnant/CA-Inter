// Mock-paper parser. Works on the raw block streams of one mock: question paper, solutions and extras.
import { plain } from '../parse-docx.mjs';
import { isCallout, calloutType, calloutLabel } from './convert.mjs';

const H = (b) => (b.t === 'p' && /^Heading(\d)$/.exec(b.style)) ? +b.style.slice(7) : 0;
const T = (b) => b.t === 'p' ? plain(b).trim() : '';
const isEmpty = (b) => b.t === 'p' && !plain(b).trim();
const OPT = /^\(([a-e])\)\s*(.*)$/s;

export function parseRules(instrText, paperCode) {
  // Derive the question-choice rules from the instruction text itself; returns {sections, sourceText, derived}
  const t = instrText.replace(/\s+/g, ' ');
  const rules = { sourceText: instrText, durationMin: /3 hours/i.test(t) ? 180 : null, maxMarks: (/Maximum marks:\s*(\d+)/i.exec(t) || [])[1] ? +(/Maximum marks:\s*(\d+)/i.exec(t)[1]) : null, negativeMarking: /no negative marking/i.test(t) ? false : null, choices: [] };
  const re = /Question\s+(\d+)(?:\s*\(\d+ marks\))?\s+is\s+compulsory[.;]?\s*(?:Answer|Attempt)\s+any\s+(\w+)\s+(?:of|out of)\s+(?:the\s+)?(?:remaining\s+(?:five\s+)?questions)?\s*(?:\(?Questions?\s+(\d+)\s*(?:to|,)\s*(?:\d+\s*(?:,|and)\s*)?(\d+)\)?)?/gi;
  let m;
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, FOUR: 4, TWO: 2 };
  while ((m = re.exec(t))) {
    const comp = +m[1];
    const n = words[m[2]] ?? (+m[2] || null);
    let from = m[3] ? +m[3] : comp + 1, to = m[4] ? +m[4] : null;
    rules.choices.push({ compulsory: comp, attempt: n, from, to });
  }
  return rules;
}

function splitInlineOptions(t) {
  const ia = t.search(/(^|\s)\(a\)\s/);
  if (ia < 0) return null;
  const parts = t.slice(ia).trim().split(/\s*\(([a-e])\)\s+/).slice(1);
  const o = [];
  for (let y = 0; y < parts.length; y += 2) o.push({ key: parts[y], text: (parts[y + 1] || '').trim() });
  if (o.length < 2 || !o.every((x, i) => x.key === 'abcde'[i])) return null;
  return { before: t.slice(0, ia).trim(), options: o };
}

// Parse MCQs and descriptive questions from the question-paper block stream.
export function parsePaper(blocks, convert) {
  const sections = []; let sec = null; let part = null; let mcq = null; let desc = null; let caseCtx = null;
  const cases = [];
  const ensureSec = (id, title) => { sec = { id, title, mcqs: [], descriptive: [], intro: [] }; sections.push(sec); };
  const flush = () => { mcq = null; desc = null; };
  for (const b of blocks) {
    if (isEmpty(b)) continue;
    const lvl = H(b); const txt = T(b);
    if (lvl) {
      let m;
      if ((m = /^Section\s+([AB])\s+—\s+(.*)$/.exec(txt))) { flush(); ensureSec(m[1], m[2]); part = null; caseCtx = null; continue; }
      if (/^Part\s+I\b(?!I)/i.test(txt) || /Multiple Choice/i.test(txt)) { flush(); if (!sec) ensureSec('A', null); part = 'mcq'; caseCtx = null; sec.mcqHeading = txt; continue; }
      if (/^Part\s+II\b/i.test(txt) || /Descriptive/i.test(txt)) { flush(); if (!sec) ensureSec('A', null); part = 'desc'; sec.descHeading = txt; continue; }
      if (part === 'mcq' && /Case Scenario/i.test(txt)) { flush(); caseCtx = { id: 'case' + (cases.length + 1), title: txt, nodes: [] }; cases.push(caseCtx); continue; }
      if (part === 'mcq' && /Independent/i.test(txt)) { flush(); caseCtx = null; continue; }
      if (part === 'desc' && (m = /^Question\s+(\d+)\b(.*)$/.exec(txt))) {
        const marks = /\((\d+)\s*marks?\)/i.exec(txt);
        desc = { n: +m[1], heading: txt, marks: marks ? +marks[1] : null, compulsory: /compulsory/i.test(txt), nodes: [] };
        sec.descriptive.push(desc); mcq = null; continue;
      }
      if (desc) { desc.nodes.push(convert(b)); continue; }
      if (sec) sec.intro.push(convert(b));
      continue;
    }
    if (part === 'mcq') {
      const m = /^(\d{1,2})\.\s+(.*)$/s.exec(txt);
      if (m && b.t === 'p' && !b.num) {
        let stem = m[2];
        const mk = /\((\d+)\s*marks?\)\s*$/i.exec(stem);
        const inl = splitInlineOptions(stem);
        mcq = { n: +m[1], stem: inl ? inl.before : stem, options: inl ? inl.options : [], marks: mk ? +mk[1] : null, caseId: caseCtx?.id || null, stemExtra: [] };
        if (mk && !inl) mcq.stem = stem.slice(0, mk.index).trim();
        sec.mcqs.push(mcq); continue;
      }
      if (mcq) {
        const om = OPT.exec(txt);
        if (b.t === 'p' && om && (mcq.options.length === 0 ? om[1] === 'a' : om[1] === 'abcde'[mcq.options.length])) {
          const inl = splitInlineOptions(txt);
          if (inl && inl.options.length > 1) mcq.options.push(...inl.options);
          else mcq.options.push({ key: om[1], text: om[2].trim() });
          continue;
        }
        if (mcq.options.length === 0) { mcq.stemExtra.push(convert(b)); continue; }
      }
      if (caseCtx && (!mcq || mcq.caseId !== caseCtx.id || mcq.options.length === 0)) { caseCtx.nodes.push(convert(b)); continue; }
      if (caseCtx && mcq && mcq.options.length) { caseCtx.nodes.push(convert(b)); continue; }
      (sec ? sec.intro : []).push(convert(b));
      continue;
    }
    if (part === 'desc' && desc) { desc.nodes.push(convert(b)); continue; }
    if (sec) sec.intro.push(convert(b));
  }
  for (const s of sections) for (const q of s.mcqs) { if (q.marks == null) q.marks = 2; }
  return { sections, cases };
}

// Parse answer keys, MCQ explanations and descriptive solutions from the solution stream.
export function parseSolutions(blocks, convert) {
  const key = {}; const reasons = {}; const expl = {}; const descSol = {}; const general = []; const chapterOfMcq = {};
  let cur = null; let curLvl = 9; let mcqCur = null;
  const conflicts = [];
  const setKey = (n, v, src) => { if (!v) return; if (key[n] && key[n] !== v) conflicts.push({ mcq: n, a: key[n], b: v, src }); else key[n] = v; };
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (isEmpty(b)) continue;
    const lvl = H(b); const txt = T(b);
    if (lvl) {
      let m;
      if ((m = /^(?:Solution to\s+)?Question\s+(\d+)\b/i.exec(txt)) && !/^Question \d+\(/.test(txt)) {
        cur = { n: +m[1], heading: txt, nodes: [] }; (descSol[cur.n] ||= []).push(cur); curLvl = lvl; mcqCur = null; continue;
      }
      if (cur && lvl > curLvl) { cur.nodes.push(convert(b)); continue; }
      cur = null; mcqCur = null; general.push(convert(b)); continue;
    }
    if (b.t === 'tbl' && !isCallout(b)) {
      const head = b.rows[0].map(c => plain({ t: 'p', runs: c.blocks.flatMap(x => x.runs || []) }).trim());
      if (/^(Q|MCQ)$/i.test(head[0]) && !cur) {
        if (b.rows.length === 2 && head.length > 2) { // column form
          const ans = b.rows[1].map(c => cellText(c));
          for (let c = 1; c < head.length; c++) setKey(+head[c], letter(ans[c]), 'key-table');
        } else {
          const iAns = head.findIndex(h => /^(Ans|Answer)/i.test(h));
          const iRea = head.findIndex(h => /Reason|Explanation/i.test(h));
          const iCh = head.findIndex(h => /Chapter/i.test(h));
          for (const r of b.rows.slice(1)) {
            const n = +cellText(r[0]); if (!n) continue;
            setKey(n, letter(cellText(r[iAns])), 'key-table');
            if (iRea > 0) reasons[n] = cellText(r[iRea]);
            if (iCh > 0) chapterOfMcq[n] = cellText(r[iCh]);
          }
        }
        general.push(convert(b));
        continue;
      }
    }
    if (isCallout(b) && calloutType(b) === 'solution') {
      const lab = calloutLabel(b);
      const m = /MCQ\s+(\d+)\s+—\s+(?:Correct\s+)?Answer\s*\(?([a-e])\)?/i.exec(lab);
      if (m) { setKey(+m[1], m[2].toLowerCase(), 'explanation'); expl[+m[1]] = [convert(b)]; mcqCur = null; continue; }
      const q = /Question\s+(\d+)\s*(\([a-z]\))?/i.exec(lab);
      if (q && !cur) { const n = +q[1]; cur = { n, heading: lab, nodes: [] }; (descSol[n] ||= []).push(cur); curLvl = 2; }
      if (cur) { cur.nodes.push(convert(b)); continue; }
    }
    if (b.t === 'p') {
      const m = /^MCQ\s+(\d+)\s+—\s+(?:Correct\s+)?answer\s*\(?([a-e])\)?/i.exec(txt);
      if (m && !cur) { setKey(+m[1], m[2].toLowerCase(), 'explanation'); mcqCur = +m[1]; expl[mcqCur] = [convert(b)]; continue; }
      if (mcqCur && b.num) { expl[mcqCur].push(convert(b)); continue; }
      mcqCur = null;
    }
    if (cur) cur.nodes.push(convert(b)); else general.push(convert(b));
  }
  return { key, reasons, expl, descSol, general, chapterOfMcq, conflicts };
}
function cellText(c) { return c ? c.blocks.map(x => plain(x)).join(' ').trim() : ''; }
function letter(s) { const m = /^\(?([a-e])\)?$/i.exec((s || '').trim()); return m ? m[1].toLowerCase() : null; }
