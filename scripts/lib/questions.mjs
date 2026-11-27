// Question extraction from chapter block streams. Preserves source ID, title, metadata, body and solution.
import { plain } from '../parse-docx.mjs';
import { isCallout, calloutType } from './convert.mjs';

export const Q_HEAD = /^Q\s+((?:[A-Z]+-)+\d+[A-Z]?(?:-\d+[A-Z]?)?)\s+—\s+(.*)$/;

// "(AI-created | 2 marks | Easy | 3 min)" — source label always first, time last.
export function parseMeta(s) {
  const m = /\(([^()]*\|[^()]*)\)\s*$/.exec(s);
  if (!m) return { title: s.trim(), meta: null };
  const parts = m[1].split('|').map(x => x.trim());
  const meta = { source: parts[0] };
  for (const p of parts.slice(1)) {
    let r;
    if ((r = /^(\d+(?:\.\d+)?)\s*marks?\b\s*(.*)$/i.exec(p))) { meta.marks = +r[1]; if (r[2]) meta.tag = r[2]; }
    else if ((r = /^(\d+)\s*min/i.exec(p))) meta.time = +r[1];
    else if (/^(easy|moderate|difficult|hard|medium|challenging)/i.test(p)) meta.difficulty = p;
    else (meta.other ||= []).push(p);
  }
  return { title: s.slice(0, m.index).trim(), meta };
}

const STOP_CALLOUTS = new Set(['level', 'priority', 'keywords', 'memory', 'caution', 'trap', 'concept', 'example', 'tutor', 'box']);
const isHeading = (b) => b.t === 'p' && /^Heading\d$/.test(b.style);
const isEmpty = (b) => b.t === 'p' && !plain(b).trim();

// Given raw blocks and index i at a question heading, returns {end, bodyRaw, solRaw}
export function captureQuestion(blocks, i) {
  const body = [], sol = [];
  let j = i + 1, inSol = false;
  for (; j < blocks.length; j++) {
    const b = blocks[j];
    if (isHeading(b)) break;
    if (isEmpty(b)) continue;
    if (isCallout(b)) {
      const t = calloutType(b);
      if (t === 'solution') { inSol = true; sol.push(b); continue; }
      if (inSol && STOP_CALLOUTS.has(t)) break;
      if (!inSol && (t === 'level' || t === 'priority' || t === 'keywords' || t === 'memory')) break;
    }
    if (!inSol && b.t === 'p' && /^Solution\b/i.test(plain(b).trim()) && b.runs[0] && b.runs[0].b) { inSol = true; sol.push(b); continue; }
    (inSol ? sol : body).push(b);
  }
  // trim trailing empties consumed
  return { end: j, bodyRaw: body, solRaw: sol };
}

// Options: list paragraphs "(a) ..." or inline "(a) .. (b) .. (c) .. (d) .."
const OPT_LINE = /^\(([a-e])\)\s*(.*)$/s;
export function extractOptions(paras) {
  const texts = paras.map(p => plain(p));
  const opts = []; let stemEnd = texts.length;
  // list-style options at the end
  let k = texts.length - 1;
  while (k >= 0 && OPT_LINE.test(texts[k].trim())) k--;
  if (texts.length - 1 - k >= 2) {
    for (let x = k + 1; x < texts.length; x++) { const m = OPT_LINE.exec(texts[x].trim()); opts.push({ key: m[1], text: m[2].trim() }); }
    stemEnd = k + 1;
    if (isSeq(opts)) return { stemIdx: stemEnd, options: opts, inline: false };
  }
  // inline options inside the last paragraph that contains "(a)" ... "(b)"
  for (let x = texts.length - 1; x >= 0; x--) {
    const t = texts[x];
    const ia = t.search(/(^|\s|:)\(a\)\s/);
    if (ia < 0) continue;
    const seg = t.slice(ia);
    const parts = seg.split(/\s*\(([a-e])\)\s+/).slice(1);
    const o = [];
    for (let y = 0; y < parts.length; y += 2) o.push({ key: parts[y], text: (parts[y + 1] || '').trim().replace(/[;,]\s*$/, '') });
    if (o.length >= 2 && isSeq(o)) return { stemIdx: x, inlineStem: t.slice(0, ia).trim(), options: o, inline: true };
  }
  return null;
}
const isSeq = (o) => o.every((x, i) => x.key === 'abcde'[i]);

// Answer key from solution text: "Answer: (c)", "Answer (c)", "(c) ..." at start, "Correct answer (b)".
export function extractAnswer(solText, optionKeys, strict = false) {
  const t = solText.replace(/\s+/g, ' ').trim();
  let m = /(?<!(?:Weak|Strong|Average|Improved|Model|Poor)\s)(?:Correct\s+)?Answer\s*(?:is)?\s*[:\-–—]?\s*\(([a-e])\)(?:\s*(?:and|&|,)\s*\(([a-e])\))?/i.exec(t);
  if (!m && !strict) m = /^(?:Solution\s*[:\-–—]?\s*)?\(([a-e])\)(?![a-z])/i.exec(t);
  if (!m) return null;
  const keys = [m[1], m[2]].filter(Boolean).map(s => s.toLowerCase());
  if (!keys.every(k => optionKeys.includes(k))) return null;
  return keys;
}

export function classify({ options, marks, text, title }) {
  if (options) return 'mcq';
  const s = (title + ' ' + text);
  if (/\bcase\b|integrated/i.test(title)) return 'case';
  const numeric = /₹|\d[\d,]*\s*(units|hours|%|kg|lakh|crore)|compute|calculate|prepare|ascertain|determine|find the/i.test(s);
  if (numeric && /compute|calculate|prepare|ascertain|determine|find|value|work out|journal|statement|account/i.test(s)) return 'numerical';
  if ((marks || 0) <= 3) return 'short';
  return 'descriptive';
}
