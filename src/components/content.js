// Academic content renderer: converts source nodes into semantic, accessible DOM.
import { h, icon } from '../app/ui.js';

const CALLOUT_ICON = { concept: 'lightbulb', keywords: 'key-round', caution: 'octagon-alert', trap: 'triangle-alert', memory: 'brain', priority: 'star', solution: 'circle-check-big', example: 'notebook-pen', tutor: 'message-square-quote', level: 'layers', box: 'square' };
const CALLOUT_NAME = { concept: 'Concept', keywords: 'ICAI keywords', caution: 'Critical caution', trap: 'Common mistake / exam trap', memory: 'Memory trigger', priority: 'Must study', solution: 'Solution', example: 'Worked example', tutor: 'AI tutor prompt (source)', level: 'Level', box: 'Note' };

export function runs(x) {
  const frag = document.createDocumentFragment();
  for (const r of x || []) {
    const o = typeof r === 'string' ? { t: r } : r;
    const parts = o.t.replace(/\t/g, '    ').split('\n');
    let el;
    const wrapNeeded = o.b || o.i || o.u || o.c || o.v || o.s || o.hl;
    const container = wrapNeeded ? (o.v === 'sup' ? h('sup') : o.v === 'sub' ? h('sub') : o.b ? h('strong') : o.i ? h('em') : h('span')) : frag;
    if (wrapNeeded) {
      const cls = []; if (o.c) cls.push('t-' + o.c); if (o.u) cls.push('u'); if (o.i && o.b) container.style.fontStyle = 'italic'; if (o.s) container.style.textDecoration = 'line-through'; if (o.u) container.style.textDecoration = 'underline';
      if (o.hl) cls.push('t-hl'); if (cls.length) container.className = cls.join(' ');
      if (o.c === 'red' && /verify/i.test(o.t)) container.setAttribute('title', 'Verification flag from the source document');
    }
    parts.forEach((p, i) => { if (i) container.appendChild(h('br')); if (p) container.appendChild(document.createTextNode(p)); });
    if (wrapNeeded) frag.appendChild(container);
    el = container;
  }
  return frag;
}
export const runsText = (x) => (x || []).map(r => typeof r === 'string' ? r : r.t).join('');

// ctx: {questionCard(id) → Element, levelMode:'tabs'|'all', anchorPrefix, sectionId}
export function renderNodes(nodes, ctx = {}) {
  const frag = document.createDocumentFragment();
  let i = 0;
  while (i < nodes.length) {
    const n = nodes[i];
    if (n.k === 'li') { const [el, next] = renderList(nodes, i, ctx); frag.appendChild(el); i = next; continue; }
    if (n.k === 'co' && n.ct === 'level' && ctx.levelMode !== 'flat') {
      let j = i; const group = []; while (j < nodes.length && nodes[j].k === 'co' && nodes[j].ct === 'level') { group.push(nodes[j]); j++; }
      if (group.length > 1) { const el = renderLevels(group, ctx, i); frag.appendChild(el); i = j; continue; }
    }
    const el = renderNode(n, ctx, i);
    if (el) { if (el.nodeType === 1 && ctx.indexNodes) el.dataset.ni = i; frag.appendChild(el); }
    i++;
  }
  return frag;
}

function renderList(nodes, start, ctx) {
  const lk = nodes[start].lk || 'ul'; const base = nodes[start].lv || 0;
  const list = h(lk === 'ol' ? 'ol' : 'ul', { class: lk === 'plain' ? 'plain-list' : null });
  if (ctx.indexNodes) list.dataset.ni = start;
  let i = start; let lastLi = null;
  while (i < nodes.length && nodes[i].k === 'li') {
    const n = nodes[i]; const lv = n.lv || 0;
    if (lv > base && lastLi) { const [sub, next] = renderList(nodes, i, ctx); lastLi.appendChild(sub); i = next; continue; }
    if (lv < base || (n.lk || 'ul') !== lk) break;
    lastLi = h('li', {}, runs(n.x)); list.appendChild(lastLi); i++;
  }
  return [list, i];
}

export function renderNode(n, ctx = {}, idx = 0) {
  switch (n.k) {
    case 'p': return h('p', { class: n.al === 'c' ? 'center' : null }, runs(n.x));
    case 'h': {
      const tag = n.l <= 2 ? 'h2' : n.l === 3 ? 'h3' : n.l === 4 ? 'h4' : 'h5';
      const id = ctx.anchorPrefix ? `${ctx.anchorPrefix}-h${idx}` : null;
      return h(tag, { id, class: tag === 'h2' ? 'ah' : null }, runs(n.x));
    }
    case 'toc': return h('p', { class: 't-muted', style: { marginLeft: ((n.l || 1) - 1) * 16 + 'px', marginBottom: '.2em', fontSize: '.85em' } }, runs(n.x));
    case 'tbl': return renderTable(n, ctx);
    case 'co': return renderCallout(n, ctx);
    case 'q': return ctx.questionCard ? ctx.questionCard(n.id) : h('p', {}, `[Question ${n.id}]`);
    case 'li': return h('ul', {}, h('li', {}, runs(n.x)));
    default: return null;
  }
}

const NUM = /^[(\-−]?\s*₹?\s*[\d,]+(\.\d+)?\s*\)?\s*%?\s*(Dr|Cr|A|F)?$/;
export function renderTable(n, ctx) {
  // compute rowspans from vertical merges
  const grid = []; const cellsByPos = new Map();
  n.rows.forEach((r, ri) => { let col = 0; r.forEach((c, ci) => { const span = c.sp || 1; cellsByPos.set(`${ri}:${col}`, c); c._col = col; col += span; }); });
  n.rows.forEach((r, ri) => r.forEach(c => { if (c.vm) { let k = ri - 1; while (k >= 0) { const above = cellsByPos.get(`${k}:${c._col}`); if (above && !above.vm) { above._rs = (above._rs || 1) + 1; break; } k--; } } }));
  const table = h('table', { class: 'atable' });
  const hasHead = n.hdr && n.rows.length > 1;
  const mkRow = (r, head) => h('tr', {}, r.filter(c => !c.vm).map(c => {
    const txt = c.x.map(x => runsText(x.x || [])).join(' ').trim();
    return h(head ? 'th' : 'td', { colspan: c.sp > 1 ? c.sp : null, rowspan: c._rs > 1 ? c._rs : null, class: !head && NUM.test(txt) ? 'num-cell' : null, scope: head ? 'col' : null }, renderNodes(c.x, { ...ctx, indexNodes: false, levelMode: 'flat' }));
  }));
  if (hasHead) table.appendChild(h('thead', {}, mkRow(n.rows[0], true)));
  table.appendChild(h('tbody', {}, (hasHead ? n.rows.slice(1) : n.rows).map(r => mkRow(r, false))));
  return h('div', { class: 'atable-wrap', tabindex: '0', role: 'region', 'aria-label': 'Table' }, table);
}

export function renderCallout(n, ctx = {}) {
  const type = n.ct || 'box';
  const head = h('div', { class: 'callout-head' },
    type === 'level' ? h('span', { class: 'lvl-num' }, n.lvl) : icon(CALLOUT_ICON[type] || 'square'),
    h('span', { class: 'callout-lab' }, n.lab || CALLOUT_NAME[type]), n.ti ? h('span', { class: 'callout-ti' }, n.ti) : null);
  let body;
  if (type === 'keywords' && n.body.length === 1 && /•/.test(runsText(n.body[0].x))) {
    body = h('div', { class: 'kw-chips' }, runsText(n.body[0].x).split(/\s*•\s*/).filter(Boolean).map(t => h('span', { class: 'kw-chip' }, t)));
  } else body = h('div', { class: 'callout-body' }, renderNodes(n.body, { ...ctx, indexNodes: false }));
  const extra = type === 'tutor' ? h('p', { class: 't-muted', style: { fontFamily: 'var(--font-ui)', fontSize: '12px', marginTop: '8px' } }, 'Preserved verbatim from the source. CA MASTERY has no built-in AI tutor; use the app’s checkpoints, self-assessment and model answers instead.') : null;
  return h('aside', { class: `callout ${type}`, role: 'note', 'aria-label': CALLOUT_NAME[type] }, head, body, extra);
}

const LEVEL_NAMES = ['', 'Ground Minus One', 'Beginner', 'Complete academic', 'Professional technical', 'ICAI exam mastery'];
function renderLevels(group, ctx, idx) {
  const wrap = h('div', { class: 'levels' }); if (ctx.indexNodes) wrap.dataset.ni = idx;
  const body = h('div', { class: 'levels-body' });
  let all = ctx.levelMode === 'all';
  const tabs = h('div', { class: 'levels-tabs', role: 'tablist', 'aria-label': 'Five-level explanation' });
  const show = (k) => {
    body.replaceChildren();
    const list = all ? group : [group[k]];
    for (const g of list) body.append(h('div', { class: 'lv-title' }, `Level ${g.lvl} — ${g.ti || LEVEL_NAMES[g.lvl] || ''}`), renderNodes(g.body, { ...ctx, indexNodes: false }));
    [...tabs.children].forEach((b, i) => { b.classList.toggle('on', !all && i === k); b.setAttribute('aria-selected', String(!all && i === k)); });
    allBtn.classList.toggle('on', all);
  };
  group.forEach((g, k) => tabs.appendChild(h('button', { type: 'button', role: 'tab', title: g.ti, onclick: () => { all = false; show(k); } }, `L${g.lvl} ${(g.ti || LEVEL_NAMES[g.lvl]).split(' ')[0]}`)));
  const allBtn = h('button', { type: 'button', onclick: () => { all = !all; show(0); } }, 'All levels');
  wrap.append(h('div', { class: 'levels-head' }, h('span', { class: 't' }, 'FIVE-LEVEL EXPLANATION'), tabs, h('div', { class: 'levels-tabs', style: { marginLeft: 'auto' } }, allBtn)), body);
  show(0);
  return wrap;
}

// Apply stored user highlights to a rendered container (matching on node index + text).
export function applyHighlights(root, list) {
  for (const hl of list) {
    const host = root.querySelector(`[data-ni="${hl.ni}"]`) || root;
    wrapText(host, hl.text, hl.id);
  }
}
function wrapText(host, text, id) {
  if (!text || text.length < 2) return;
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let node; while ((node = walker.nextNode())) {
    const i = node.nodeValue.indexOf(text);
    if (i >= 0 && !node.parentElement.closest('mark.user-hl')) {
      const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + text.length);
      const m = document.createElement('mark'); m.className = 'user-hl'; m.dataset.hid = id; m.title = 'Your highlight (click to remove)';
      try { r.surroundContents(m); } catch { }
      return;
    }
  }
}
