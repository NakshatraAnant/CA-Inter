// Stage 1: Convert WordprocessingML document.xml into a faithful block stream (paragraphs + tables).
// No content is dropped: every w:p and w:tbl in body order becomes a block, with run formatting preserved.
import fs from 'node:fs';
import { parseXml, kids, kid } from './xml-lite.mjs';

export function parseDocx(dir) {
  const xml = fs.readFileSync(`${dir}/word/document.xml`, 'utf8');
  const tree = parseXml(xml);
  const body = kid(kid(tree, 'w:document'), 'w:body');
  const blocks = [];
  walkBody(body, blocks);
  return blocks;
}

function walkBody(el, out) {
  for (const ch of kids(el)) {
    if (ch.n === 'w:p') out.push(para(ch));
    else if (ch.n === 'w:tbl') out.push(table(ch));
    else if (ch.n === 'w:sdt') { const c = kid(ch, 'w:sdtContent'); if (c) walkBody(c, out); }
  }
}

function attr(el, name, key = 'w:val') { const k = el && kid(el, name); return k ? (k.a[key] ?? true) : undefined; }
const on = (k) => k && k.a['w:val'] !== 'false' && k.a['w:val'] !== '0';

function para(p) {
  const pPr = kid(p, 'w:pPr');
  const o = { t: 'p', style: attr(pPr, 'w:pStyle') || 'Normal', runs: [] };
  if (pPr) {
    const np = kid(pPr, 'w:numPr');
    if (np) o.num = { id: attr(np, 'w:numId'), lvl: +(attr(np, 'w:ilvl') || 0) };
    const shd = kid(pPr, 'w:shd'); if (shd && shd.a['w:fill'] && shd.a['w:fill'] !== 'auto') o.shd = shd.a['w:fill'];
    const bdr = kid(pPr, 'w:pBdr'); if (bdr) { const l = kid(bdr, 'w:left'); if (l) o.bdrL = l.a['w:color']; }
    const jc = attr(pPr, 'w:jc'); if (jc && jc !== 'left' && jc !== 'start') o.jc = jc;
    const ind = kid(pPr, 'w:ind'); if (ind && +ind.a['w:left'] > 0) o.ind = +ind.a['w:left'];
  }
  collectRuns(p, o.runs, 0);
  return o;
}

function collectRuns(el, runs, link) {
  for (const ch of kids(el)) {
    if (ch.n === 'w:r') run(ch, runs, link);
    else if (ch.n === 'w:hyperlink') collectRuns(ch, runs, 1);
    else if (['w:smartTag', 'w:ins', 'w:fldSimple', 'w:sdt', 'w:sdtContent'].includes(ch.n)) collectRuns(ch, runs, link);
    else if (ch.n === 'm:oMath' || ch.n === 'm:oMathPara') runs.push({ math: mathText(ch) });
  }
}

function run(r, runs, link) {
  const rPr = kid(r, 'w:rPr');
  const f = {};
  if (rPr) {
    if (on(kid(rPr, 'w:b'))) f.b = 1;
    if (on(kid(rPr, 'w:i'))) f.i = 1;
    const u = kid(rPr, 'w:u'); if (u && u.a['w:val'] !== 'none') f.u = 1;
    const c = attr(rPr, 'w:color'); if (c && c !== 'auto' && c !== '000000') f.color = c;
    const h = attr(rPr, 'w:highlight'); if (h && h !== 'none') f.hl = h;
    const s = kid(rPr, 'w:shd'); if (s && s.a['w:fill'] && s.a['w:fill'] !== 'auto') f.shd = s.a['w:fill'];
    const va = attr(rPr, 'w:vertAlign'); if (va && va !== 'baseline') f.va = va;
    if (on(kid(rPr, 'w:strike'))) f.s = 1;
  }
  if (link) f.link = 1;
  let text = '';
  for (const ch of kids(r)) {
    if (ch.n === 'w:t') text += ch.c.join('');
    else if (ch.n === 'w:tab') text += '\t';
    else if (ch.n === 'w:br' || ch.n === 'w:cr') text += (ch.a['w:type'] === 'page' ? '' : '\n');
    else if (ch.n === 'w:sym') text += String.fromCharCode(parseInt(ch.a['w:char'], 16));
    else if (ch.n === 'w:noBreakHyphen') text += '-';
  }
  if (!text) return;
  const prev = runs[runs.length - 1];
  if (prev && !prev.math && same(prev, f)) prev.text += text; else runs.push({ text, ...f });
}
function same(a, b) { for (const k of ['b', 'i', 'u', 'color', 'hl', 'shd', 'va', 's', 'link']) if ((a[k] || 0) !== (b[k] || 0)) return false; return true; }

function mathText(el) {
  let s = '';
  const walk = (e) => { for (const ch of kids(e)) { if (ch.n === 'm:t') s += ch.c.join(''); else walk(ch); } };
  walk(el); return s;
}

function table(tbl) {
  const rows = [];
  for (const tr of kids(tbl, 'w:tr')) {
    const row = [];
    for (const tc of kids(tr, 'w:tc')) {
      const tcPr = kid(tc, 'w:tcPr');
      const cell = { blocks: [] };
      if (tcPr) {
        const shd = kid(tcPr, 'w:shd'); if (shd && shd.a['w:fill'] && shd.a['w:fill'] !== 'auto') cell.shd = shd.a['w:fill'];
        const gs = attr(tcPr, 'w:gridSpan'); if (gs) cell.span = +gs;
        const vm = kid(tcPr, 'w:vMerge'); if (vm) cell.vm = vm.a['w:val'] || 'cont';
      }
      walkBody(tc, cell.blocks);
      row.push(cell);
    }
    rows.push(row);
  }
  return { t: 'tbl', rows };
}

export function plain(b) {
  if (b.t === 'p') return b.runs.map(r => r.math ?? r.text).join('');
  return b.rows.map(r => r.map(c => c.blocks.map(plain).join(' / ')).join(' | ')).join('\n');
}

if (process.argv[1] && process.argv[1].endsWith('parse-docx.mjs')) {
  const [dir, out] = process.argv.slice(2);
  const blocks = parseDocx(dir);
  fs.writeFileSync(out, JSON.stringify(blocks));
  console.log(out, 'blocks', blocks.length, 'paras', blocks.filter(b => b.t === 'p').length, 'tables', blocks.filter(b => b.t === 'tbl').length);
}
