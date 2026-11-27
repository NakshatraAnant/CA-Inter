// Local full-text search worker over all six papers, guides, questions and mock MCQs.
let docs = null, low = null, lowTi = null;
const ready = fetch('../../data/academic/search.json').then(r => r.json()).then(d => {
  docs = d; low = d.map(x => (x.tx || '').toLowerCase()); lowTi = d.map(x => ((x.ti || '') + ' ' + (x.ch || '')).toLowerCase());
});
const ID_RE = /^(?:Q\s+)?((?:[A-Z]+-)+\d+[A-Z]?(?:-\d+[A-Z]?)?)$/i;

function search({ q, kind, group, paper, limit = 60 }) {
  const raw = q.trim(); if (!raw) return { results: [], total: 0 };
  const idm = ID_RE.exec(raw);
  const terms = raw.toLowerCase().split(/\s+/).filter(t => t.length > 1 || /\d/.test(t)).slice(0, 8);
  if (!terms.length) return { results: [], total: 0 };
  const phrase = raw.toLowerCase();
  const out = [];
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i];
    if (kind && d.k !== kind) continue; if (group && d.g !== group) continue; if (paper && d.p !== paper) continue;
    const t = low[i], ti = lowTi[i];
    let score = 0, all = true;
    for (const term of terms) {
      const inTi = ti.includes(term); const inTx = t.indexOf(term);
      if (!inTi && inTx < 0) { all = false; break; }
      if (inTi) score += 12;
      if (inTx >= 0) { let c = 0, p = inTx; while (p >= 0 && c < 20) { c++; p = t.indexOf(term, p + term.length); } score += Math.min(c, 20); }
    }
    if (!all) continue;
    if (terms.length > 1 && (t.includes(phrase) || ti.includes(phrase))) score += 25;
    if (idm && d.k === 'question' && d.id === 'q:' + idm[1].toUpperCase()) score += 10000;
    if (d.k === 'section') score += 2;
    out.push([score, i]);
  }
  out.sort((a, b) => b[0] - a[0]);
  const results = out.slice(0, limit).map(([score, i]) => { const d = docs[i]; return { id: d.id, k: d.k, g: d.g, p: d.p, ti: d.ti, ch: d.ch, score, snip: snippet(d.tx || '', low[i], terms) }; });
  return { results, total: out.length };
}
function snippet(tx, t, terms) {
  let pos = -1; for (const term of terms) { const p = t.indexOf(term); if (p >= 0 && (pos < 0 || p < pos)) pos = p; }
  if (pos < 0) return tx.slice(0, 180);
  const s = Math.max(0, pos - 80); const e = Math.min(tx.length, pos + 160);
  return (s > 0 ? '… ' : '') + tx.slice(s, e).replace(/\s+/g, ' ') + (e < tx.length ? ' …' : '');
}
self.onmessage = async (e) => { await ready; const { id, query } = e.data; const t0 = performance.now(); const r = search(query); self.postMessage({ id, ...r, ms: Math.round(performance.now() - t0) }); };
