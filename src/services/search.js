// Search facade: academic content via a Web Worker; personal notes and formulas in-thread.
import { notes as allNotes } from './user.js';
import { allFormulas, getGlossary, getQuestion } from './academic.js';
import { getKV, setKV } from '../app/state.js';

let worker = null, seq = 0; const pending = new Map();
function w() {
  if (worker) return worker;
  worker = new Worker(new URL('./search-worker.js', import.meta.url));
  worker.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data); } };
  return worker;
}
export function warm() { w(); }
export function searchContent(query) { return new Promise((res) => { const id = ++seq; pending.set(id, res); w().postMessage({ id, query }); }); }

export async function searchAll(q, { kind } = {}) {
  const term = q.trim().toLowerCase(); const terms = term.split(/\s+/).filter(Boolean);
  const res = { content: [], formulas: [], glossary: [], notes: [], exact: null, ms: 0 };
  if (!term) return res;
  const idm = /^(?:Q\s+)?((?:[A-Z]+-)+\d+[A-Z]?(?:-\d+[A-Z]?)?)$/i.exec(q.trim());
  if (idm) res.exact = getQuestion(idm[1].toUpperCase()) || null;
  const match = (s) => { const l = (s || '').toLowerCase(); return terms.every(t => l.includes(t)); };
  const [content, notes] = await Promise.all([
    (!kind || ['section', 'question', 'guide', 'mock'].includes(kind)) ? searchContent({ q, kind: kind && kind !== 'all' ? kind : undefined }) : Promise.resolve({ results: [], total: 0, ms: 0 }),
    (!kind || kind === 'notes') ? allNotes() : Promise.resolve([]),
  ]);
  res.content = content.results; res.total = content.total; res.ms = content.ms;
  if (!kind || kind === 'formulas') res.formulas = allFormulas().filter(f => match(f.name + ' ' + f.expression + ' ' + f.chapterTitle)).slice(0, 30);
  if (!kind || kind === 'glossary') res.glossary = getGlossary().filter(g => match(g.term + ' ' + g.meaning)).slice(0, 20);
  res.notes = notes.filter(n => match(n.text + ' ' + (n.tags || []).join(' ') + ' ' + (n.target?.label || ''))).slice(0, 20);
  return res;
}
export async function history() { return getKV('searchHistory', []); }
export async function pushHistory(q) { const h = (await history()).filter(x => x !== q); h.unshift(q); await setKV('searchHistory', h.slice(0, 12)); }
export async function clearHistory() { await setKV('searchHistory', []); }
