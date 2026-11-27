// Block → render-node conversion. Preserves text, run emphasis, semantic colours, tables and callouts.
import { plain } from '../parse-docx.mjs';

// Source colour → semantic class (colour language defined in "How to read this document").
const COLOR_CLASS = {
  '1B7F3B': 'kw', '2E7D32': 'kw',          // green: ICAI keyword / term / correct
  'C00000': 'red',                          // red: critical caution / verify flag
  '1F4E9A': 'blue', '2E74B5': 'blue',       // blue: conceptual explanation labels
  '7030A0': 'purple',                       // purple: memory trigger
  'C55A11': 'orange',                       // orange: exam trap
  'B8860B': 'gold',                         // gold: priority
  '8EA9DB': 'lvl', '595959': 'muted', '1F3864': 'navy',
};

export function runs(b) {
  const out = [];
  for (const r of b.runs) {
    const t = r.math ?? r.text;
    if (!t) continue;
    const c = r.color && r.color !== 'FFFFFF' ? (COLOR_CLASS[r.color] || null) : null;
    const o = {};
    if (r.b) o.b = 1; if (r.i) o.i = 1; if (r.u && !r.link) o.u = 1; if (r.s) o.s = 1;
    if (c) o.c = c;
    if (r.va === 'superscript') o.v = 'sup'; else if (r.va === 'subscript') o.v = 'sub';
    if (r.hl) o.hl = r.hl;
    if (r.link) o.l = 1;
    if (r.math != null) o.m = 1;
    out.push(Object.keys(o).length ? { t, ...o } : t);
  }
  return out;
}
export const runsText = (rs) => rs.map(r => typeof r === 'string' ? r : r.t).join('');

export const CALLOUT_TYPES = [
  [/^LEVEL\s*(\d)/i, 'level'],
  [/^CONCEPT\s+—\s+Solution\b/i, 'solution'],
  [/^SOLUTION\b/i, 'solution'],
  [/^CONCEPT\b/i, 'concept'],
  [/^COMMON MISTAKE|^EXAM TRAP/i, 'trap'],
  [/^ICAI KEYWORDS?/i, 'keywords'],
  [/^MEMORY TRIGGER/i, 'memory'],
  [/^CRITICAL CAUTION/i, 'caution'],
  [/^WORKED EXAMPLE/i, 'example'],
  [/^★★★\s*MUST STUDY/i, 'priority'],
  [/^AI TUTOR PROMPT/i, 'tutor'],
];

export function isCallout(b) { return b.t === 'tbl' && b.rows.length === 1 && b.rows[0].length === 1; }
export function calloutLabel(b) { const f = b.rows[0][0].blocks.find(x => x.t === 'p'); return f ? plain(f).trim() : ''; }
export function calloutType(b) {
  const label = calloutLabel(b);
  for (const [re, t] of CALLOUT_TYPES) if (re.test(label)) return t;
  return 'box';
}

export function makeConverter(numFmt) {
  const listKind = (num) => { if (!num) return null; const f = numFmt(num.id, num.lvl); return f === 'decimal' ? 'ol' : f === 'none' ? 'plain' : 'ul'; };

  function node(b) {
    if (b.t === 'p') {
      const x = runs(b);
      const text = runsText(x);
      if (!text.trim()) return null;
      const m = /^Heading(\d)$/.exec(b.style);
      if (m) return { k: 'h', l: +m[1], x };
      if (b.num) return { k: 'li', lk: listKind(b.num), lv: b.num.lvl, x };
      if (/^TOC/.test(b.style)) return { k: 'toc', l: +b.style.slice(3), x };
      const o = { k: 'p', x };
      if (b.jc === 'center') o.al = 'c';
      if (b.ind) o.in = 1;
      return o;
    }
    if (isCallout(b)) {
      const cell = b.rows[0][0];
      const paras = cell.blocks;
      const type = calloutType(b);
      const label = calloutLabel(b);
      const body = paras.slice(1).map(node).filter(Boolean);
      const [head, ...rest] = label.split(' — ');
      const o = { k: 'co', ct: type, lab: head.trim(), ti: rest.join(' — ').trim(), body, fill: cell.shd || null };
      if (type === 'level') o.lvl = +(/(\d)/.exec(head)[1]);
      return o;
    }
    // Data table
    const rows = b.rows.map((r, ri) => r.map(c => {
      const cell = { x: c.blocks.map(node).filter(Boolean) };
      if (c.span > 1) cell.sp = c.span;
      if (c.vm === 'cont') cell.vm = 1;
      if (c.shd && c.shd !== 'FFFFFF') cell.s = c.shd;
      return cell;
    }));
    const hdr = b.rows[0]?.every(c => c.shd === '1F3864') ? 1 : 0;
    return { k: 'tbl', hdr, rows };
  }
  return node;
}

// Plain text of a converted node (for search, word counts, audits)
export function nodeText(n) {
  if (!n) return '';
  if (n.k === 'co') return [n.lab, n.ti, ...n.body.map(nodeText)].join(' ');
  if (n.k === 'tbl') return n.rows.map(r => r.map(c => c.x.map(nodeText).join(' ')).join(' | ')).join('\n');
  if (n.x) return runsText(n.x);
  return '';
}
export const wordCount = (s) => (s.match(/\S+/g) || []).length;
