// Academic content service: one-time import of the generated academic database into IndexedDB
// (versioned by dataVersion) and cached read access. Source content is read-only.
import * as db from '../database/db.js';

const BASE = './data/academic/';
let catalog = null, questions = null, qMap = null, concepts = null, cMap = null, mocks = null, formulas = null, glossary = null, keywords = null, references = null, audit = null;
const chapterCache = new Map();
const chapterIndex = new Map(); // id → {chapter meta, paper, group, order}

async function fetchJSON(f) { const r = await fetch(BASE + f, { cache: 'no-cache' }); if (!r.ok) throw new Error(`Failed to load ${f} (${r.status})`); return r.json(); }

export async function ensureImported(onProgress = () => { }) {
  const manifest = await fetchJSON('manifest.json').catch(() => null);
  const meta = await db.get('meta', 'dataVersion');
  if (meta && (!manifest || meta.value === manifest.dataVersion)) return { imported: false, version: meta.value };
  if (!manifest) throw new Error('Academic data manifest not reachable and no local copy exists. Start the local server once while online.');
  const files = manifest.files; let done = 0;
  const step = (label) => onProgress({ done: ++done, total: files.length + 1, label });
  const chapterFiles = files.filter(f => f.startsWith('chapters/'));
  // chapters in batches
  for (let i = 0; i < chapterFiles.length; i += 12) {
    const batch = await Promise.all(chapterFiles.slice(i, i + 12).map(fetchJSON));
    await db.bulkPut('chapters', batch, { clearFirst: i === 0 });
    for (let k = 0; k < batch.length; k++) step('Chapters');
  }
  const load = async (file, store, map = (x) => x) => { const data = await fetchJSON(file); await db.bulkPut(store, map(data), { clearFirst: true }); step(file); return data; };
  await load('questions.json', 'questions');
  await load('mocks.json', 'mocks');
  await load('concepts.json', 'concepts');
  await load('formulas.json', 'formulas');
  await load('glossary.json', 'glossary');
  await load('keywords.json', 'keywords');
  await load('references.json', 'references', (r) => Object.entries(r).map(([key, value]) => ({ key, value })));
  const cat = await fetchJSON('catalog.json'); step('catalog');
  const aud = await fetchJSON('coverage-audit.json'); step('audit');
  await fetchJSON('search.json').catch(() => null); step('search index'); // warms the offline cache
  await db.bulkPut('meta', [{ key: 'catalog', value: cat }, { key: 'audit', value: aud }]);
  await db.put('meta', { key: 'dataVersion', value: manifest.dataVersion, importedAt: Date.now() }); // written last: marks a complete import
  return { imported: true, version: manifest.dataVersion };
}

export async function init() {
  catalog = (await db.get('meta', 'catalog')).value;
  audit = (await db.get('meta', 'audit'))?.value || null;
  questions = await db.getAll('questions'); qMap = new Map(questions.map(q => [q.id, q]));
  concepts = await db.getAll('concepts'); cMap = new Map(concepts.map(c => [c.id, c]));
  mocks = await db.getAll('mocks');
  mocks.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  formulas = await db.getAll('formulas'); glossary = await db.getAll('glossary'); keywords = await db.getAll('keywords');
  references = Object.fromEntries((await db.getAll('references')).map(r => [r.key, r.value]));
  let order = 0;
  for (const g of catalog.groups) {
    for (const p of g.papers) for (const c of p.chapters) chapterIndex.set(c.id, { ...c, paperName: p.name, groupName: g.name, order: order++, kind: 'chapter' });
    if (g.challengeBank) chapterIndex.set(g.challengeBank.id, { ...g.challengeBank, paperName: 'Mixed', groupName: g.name, order: order++, kind: 'chapter' });
    for (const gd of g.guides) chapterIndex.set(gd.id, { ...gd, group: g.id, paper: null, paperName: 'Guides', groupName: g.name, order: order++, kind: 'guide' });
  }
}

export const getCatalog = () => catalog;
export const getAudit = () => audit;
export const allQuestions = () => questions;
export const getQuestion = (id) => qMap.get(id);
export const allConcepts = () => concepts;
export const getConcept = (id) => cMap.get(id);
export const allMocks = () => mocks;
export const getMock = (id) => mocks.find(m => m.id === id);
export const allFormulas = () => formulas;
export const getGlossary = () => glossary;
export const getKeywords = () => keywords;
export const getReferences = () => references;
export const chapterInfo = (id) => chapterIndex.get(id);
export const allChapterInfo = () => [...chapterIndex.values()];
export const groupOf = (id) => catalog.groups.find(g => g.id === id);
export const paperOf = (id) => { for (const g of catalog.groups) for (const p of g.papers) if (p.id === id) return { ...p, group: g.id, groupName: g.name }; return null; };
export const allPapers = () => catalog.groups.flatMap(g => g.papers.map(p => ({ ...p, group: g.id, groupName: g.name })));
export const chaptersOfPaper = (pid) => paperOf(pid)?.chapters || [];
export const studyChapters = () => [...chapterIndex.values()].filter(c => c.kind === 'chapter' && c.paper);

export async function getChapter(id) {
  if (chapterCache.has(id)) return chapterCache.get(id);
  const ch = await db.get('chapters', id);
  if (!ch) return null;
  chapterCache.set(id, ch);
  if (chapterCache.size > 12) chapterCache.delete(chapterCache.keys().next().value); // bounded memory
  return ch;
}

export function neighbours(id) {
  const info = chapterIndex.get(id); if (!info) return {};
  const list = [...chapterIndex.values()].filter(c => c.kind === info.kind && c.group === info.group && (info.kind === 'guide' || c.paper === info.paper)).sort((a, b) => a.order - b.order);
  const i = list.findIndex(c => c.id === id);
  return { prev: list[i - 1] || null, next: list[i + 1] || null };
}
export const questionsOfChapter = (chId) => questions.filter(q => q.chapterId === chId);
export const formulasOfChapter = (chId) => formulas.filter(f => f.chapterId === chId);
export const conceptsOfChapter = (chId) => concepts.filter(c => c.chapterId === chId);
export const subjectName = (sid) => ({ AA: 'Advanced Accounting', LAW: 'Corporate and Other Laws', IT: 'Income-tax', GST: 'GST', TAX: 'Taxation', CMA: 'Cost and Management Accounting', AUD: 'Auditing and Ethics', FM: 'Financial Management', SM: 'Strategic Management', MIXED: 'Mixed' }[sid] || sid);
export const groupColor = (gid) => gid === 'G2' ? 'g2' : 'g1';
