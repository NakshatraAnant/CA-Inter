// CA MASTERY academic data pipeline.
// Stage 1  parse DOCX → raw block stream (parse-docx.mjs)
// Stage 2  segment into groups / papers / chapters / sections / guides / mock papers
// Stage 3  extract questions, five-level concepts, formulas, glossary, keywords, registers, study plans
// Stage 4  reconcile against the source's own indexes and write data/academic/** + coverage-audit.json
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseDocx, plain } from './parse-docx.mjs';
import { parseXml, kids, kid } from './xml-lite.mjs';
import { makeConverter, nodeText, wordCount, isCallout, calloutType, calloutLabel, runsText } from './lib/convert.mjs';
import { Q_HEAD, parseMeta, captureQuestion, extractOptions, extractAnswer, classify } from './lib/questions.mjs';
import { parsePaper, parseSolutions, parseRules } from './lib/mocks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'academic');

const SOURCES = [
  {
    id: 'G1', dir: 'source/raw/group1', docx: 'source/group1.docx',
    originalName: 'CA_Inter_Jan2027_Group1_Complete_Academic_Mastery_Encyclopedia.docx',
    name: 'Group I', color: 'blue',
    papers: [
      { id: 'P1', no: 1, name: 'Advanced Accounting', short: 'AA', prefixes: ['AA'], subjects: [{ id: 'AA', name: 'Advanced Accounting' }] },
      { id: 'P2', no: 2, name: 'Corporate and Other Laws', short: 'Law', prefixes: ['Law'], subjects: [{ id: 'LAW', name: 'Corporate and Other Laws' }] },
      { id: 'P3', no: 3, name: 'Taxation', short: 'Tax', prefixes: ['IT', 'GST'], subjects: [{ id: 'IT', name: 'Income-tax' }, { id: 'GST', name: 'Goods and Services Tax' }] },
    ],
    textbookParts: [/^PART III\b/, /^PART IV\b/, /^PART V\b/],
    mockPart: /^PART VI\b/,
    mockPaperMap: { '1': 'P1', '2': 'P2', '3': 'P3' },
    challengePrefix: { 'CH-AA': 'P1', 'CH-LAW': 'P2', 'CH-TAX': 'P3' },
  },
  {
    id: 'G2', dir: 'source/raw/group2', docx: 'source/group2.docx',
    originalName: 'CA_Inter_Jan2027_Group2_Complete_Academic_Intelligence_Master_Knowledge_Library.docx',
    name: 'Group II', color: 'purple',
    papers: [
      { id: 'P4', no: 4, name: 'Cost and Management Accounting', short: 'CMA', prefixes: ['CMA'], subjects: [{ id: 'CMA', name: 'Cost and Management Accounting' }] },
      { id: 'P5', no: 5, name: 'Auditing and Ethics', short: 'Audit', prefixes: ['AUD'], subjects: [{ id: 'AUD', name: 'Auditing and Ethics' }] },
      { id: 'P6', no: 6, name: 'Financial Management and Strategic Management', short: 'FM & SM', prefixes: ['FM', 'SM'], subjects: [{ id: 'FM', name: 'Financial Management' }, { id: 'SM', name: 'Strategic Management' }] },
    ],
    textbookParts: [/^PART IV\b/, /^PART V\b/, /^PART VI\b/],
    mockPart: /^PART VII\b/,
    mockPaperMap: { '4': 'P4', '5': 'P5', '6': 'P6' },
    challengePrefix: {},
  },
];

const CH_HEAD = /^(AA|Law|IT|GST|CMA|AUD|FM|SM)\s+(Chapter\s+(\d+)(?:\s*\(Unit\s+(\d+)\))?(\s+essentials)?|Foundation|Additional Practice)(?=\s|$)\s*(?:—\s*(.*))?$/;

function chapterId(m, used) {
  const pre = m[1].toUpperCase();
  let id;
  if (m[2].startsWith('Foundation')) id = `${pre}-FND`;
  else if (m[2].startsWith('Additional')) id = `${pre}-ADD`;
  else { id = `${pre}-${String(m[3]).padStart(2, '0')}`; if (m[4]) id += `-U${m[4]}`; if (m[5]) id += '-ESS'; }
  if (used.has(id)) { let k = 2; const base = /Advanced Practice/i.test(m[6] || '') ? id + '-ADV' : id; id = base; while (used.has(id)) id = `${base}-${k++}`; }
  used.add(id); return id;
}

function loadNumbering(dir) {
  const p = path.join(ROOT, dir, 'word', 'numbering.xml');
  const map = {};
  if (!fs.existsSync(p)) return () => 'bullet';
  const tree = parseXml(fs.readFileSync(p, 'utf8'));
  const numbering = kid(tree, 'w:numbering');
  const abs = {};
  for (const a of kids(numbering, 'w:abstractNum')) {
    const lv = {};
    for (const l of kids(a, 'w:lvl')) { const f = kid(l, 'w:numFmt'); lv[l.a['w:ilvl']] = f ? f.a['w:val'] : 'bullet'; }
    abs[a.a['w:abstractNumId']] = lv;
  }
  for (const n of kids(numbering, 'w:num')) { const an = kid(n, 'w:abstractNumId'); map[n.a['w:numId']] = abs[an?.a['w:val']] || {}; }
  return (id, lvl) => (map[id] || {})[lvl] || 'bullet';
}

function docProps(dir) {
  const app = fs.readFileSync(path.join(ROOT, dir, 'docProps', 'app.xml'), 'utf8');
  const core = fs.readFileSync(path.join(ROOT, dir, 'docProps', 'core.xml'), 'utf8');
  const g = (s, t) => (new RegExp(`<${t}[^>]*>([^<]*)</${t}>`).exec(s) || [])[1];
  return { pages: +g(app, 'Pages'), words: +g(app, 'Words'), paragraphs: +g(app, 'Paragraphs'), title: g(core, 'dc:title'), creator: g(core, 'dc:creator'), created: g(core, 'dcterms:created'), modified: g(core, 'dcterms:modified') };
}

const H = (b) => (b.t === 'p' && /^Heading(\d)$/.test(b.style)) ? +b.style.slice(7) : 0;
const T = (b) => b.t === 'p' ? plain(b).trim() : '';
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// ───────────────────────────── main ─────────────────────────────
const issues = [];       // extraction / reconciliation issues (visible in the audit)
const catalog = { app: 'CA MASTERY', exam: 'CA Intermediate — January 2027', groups: [] };
const allQuestions = []; const allMocks = []; const allConcepts = []; const allFormulas = []; const glossary = []; const keywords = [];
const verification = []; const verifyFlags = []; const studyPlans = []; const searchDocs = []; const frameworks = {};
const chapterFiles = {}; const sourceAudit = [];

for (const src of SOURCES) {
  const blocks = parseDocx(path.join(ROOT, src.dir));
  const props = docProps(src.dir);
  const numFmt = loadNumbering(src.dir);
  const convert = makeConverter(numFmt);
  const assigned = new Uint8Array(blocks.length);   // every block must end up somewhere
  const mark = (a, b) => { for (let i = a; i < b; i++) assigned[i] = 1; };
  const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, src.docx))).digest('hex');

  const group = { id: src.id, name: src.name, color: src.color, title: props.title, source: { file: src.originalName, sha256: sha, pages: props.pages, words: props.words, creator: props.creator, created: props.created, modified: props.modified }, papers: src.papers.map(p => ({ ...p, group: src.id, chapters: [], intro: [] })), guides: [], mocks: [] };
  catalog.groups.push(group);
  const paperOfPrefix = {}; group.papers.forEach(p => p.prefixes.forEach(x => paperOfPrefix[x.toUpperCase()] = p));
  const subjectOfPrefix = (pre) => pre.toUpperCase();

  // ── 1. Locate H1 parts
  const parts = [];
  blocks.forEach((b, i) => { if (b.style === 'Heading1') parts.push({ i, title: T(b) }); });
  parts.forEach((p, k) => p.end = k + 1 < parts.length ? parts[k + 1].i : blocks.length);
  const front = { i: 0, end: parts[0].i, title: 'Title page' };

  // ── 2. Guides (non-textbook, non-mock parts) and front matter
  const usedIds = new Set();
  const guideChapters = [];
  function buildGuide(id, title, a, b, splitLevel) {
    const sections = []; let cur = null;
    const push = (sid, stitle, i) => { cur = { id: sid, title: stitle, nodes: [], startBlock: i }; sections.push(cur); };
    for (let i = a; i < b; i++) {
      const bl = blocks[i]; const lv = H(bl);
      if (i === a && lv === 1) { push('intro', 'Introduction', i); continue; }
      if (lv && lv <= splitLevel) { push(`s${sections.length}`, T(bl), i); continue; }
      if (!cur) push('intro', 'Introduction', i);
      const n = convert(bl); if (n) cur.nodes.push(n);
    }
    mark(a, b);
    return { id, title, sections: sections.filter(s => s.nodes.length || s.id !== 'intro') };
  }
  guideChapters.push({ ...buildGuide(`${src.id}-FRONT`, 'Title page and contents', front.i, front.end, 1), kind: 'front' });

  const isTextbook = (t) => src.textbookParts.some(re => re.test(t));
  for (const p of parts) {
    if (isTextbook(p.title) || src.mockPart.test(p.title)) continue;
    const gid = `${src.id}-${slug(p.title.split('—')[0]) || 'part'}`;
    if (/^Contents$/i.test(p.title)) { guideChapters.push({ ...buildGuide(`${src.id}-TOC`, 'Contents (source table of contents)', p.i, p.end, 1), kind: 'toc' }); continue; }
    guideChapters.push({ ...buildGuide(gid, p.title, p.i, p.end, 2), kind: 'guide' });
  }

  // ── 3. Textbook parts → chapters → sections
  const tbParts = parts.filter(p => isTextbook(p.title));
  const chapterList = [];
  for (const p of tbParts) {
    let ch = null; const intro = [];
    for (let i = p.i + 1; i < p.end; i++) {
      const b = blocks[i]; const lv = H(b); const t = T(b);
      const m = lv === 2 ? CH_HEAD.exec(t) : null;
      if (m) { ch = { m, title: t, start: i, end: p.end, part: p.title }; if (chapterList.length && chapterList[chapterList.length - 1].end > i) chapterList[chapterList.length - 1].end = i; chapterList.push(ch); continue; }
      if (!ch) { const n = convert(b); if (n) intro.push(n); assigned[i] = 1; }
    }
    assigned[p.i] = 1;
    const firstPaper = chapterList.length ? null : null;
    // attach part intro to the paper of the first chapter in this part
    const firstCh = chapterList.find(c => c.start > p.i && c.start < p.end);
    if (firstCh) { const pp = paperOfPrefix[firstCh.m[1].toUpperCase()]; pp.intro.push({ k: 'h', l: 1, x: [p.title] }, ...intro); pp.part = p.title; }
  }
  // fix chapter ends to next chapter start
  chapterList.forEach((c, k) => { const nx = chapterList[k + 1]; if (nx && nx.start < c.end) c.end = nx.start; });

  const indexRows = new Map();
  for (const c of chapterList) {
    const pre = c.m[1].toUpperCase();
    const paper = paperOfPrefix[pre];
    const id = chapterId(c.m, usedIds);
    const chapter = buildChapter({ id, title: c.title, start: c.start, end: c.end, paper, subject: subjectOfPrefix(pre), group: src.id, splitLevel: src.id === 'G1' ? 3 : 2, src, blocks, convert, mark });
    paper.chapters.push(chapterMetaOf(chapter));
    chapterFiles[id] = chapter;
  }

  // ── 4. Mock part: mocks + (Group I) Master-Level Challenge Bank
  const mp = parts.find(p => src.mockPart.test(p.title));
  if (mp) {
    const h2 = []; for (let i = mp.i + 1; i < mp.end; i++) if (H(blocks[i]) === 2) h2.push(i);
    const introNodes = []; for (let i = mp.i + 1; i < (h2[0] ?? mp.end); i++) { const n = convert(blocks[i]); if (n) introNodes.push(n); }
    mark(mp.i, h2[0] ?? mp.end);
    group.mockIntro = introNodes;
    const regions = h2.map((i, k) => ({ i, end: k + 1 < h2.length ? h2[k + 1] : mp.end, title: T(blocks[i]) }));
    const mocks = new Map();
    for (const r of regions) {
      let m;
      if (/^Master-Level Challenge Bank/i.test(r.title)) {
        const chapter = buildChapter({ id: `${src.id}-CHB`, title: r.title, start: r.i, end: r.end, paper: null, subject: 'MIXED', group: src.id, splitLevel: 3, src, blocks, convert, mark, challenge: true });
        chapterFiles[chapter.id] = chapter;
        group.challengeBank = chapterMetaOf(chapter);
        continue;
      }
      if ((m = /^Mock Paper\s+(\d(?:-\d)?)\s+—\s+(.*)$/.exec(r.title))) {
        const code = m[1]; const isSol = /Model (Solutions|Answers)/i.test(m[2]);
        const mk = mocks.get(code) || { code, paperRaw: [], solRaw: [], extraRaw: [] , headings: [] };
        mocks.set(code, mk);
        (isSol ? mk.solRaw : mk.paperRaw).push(...blocks.slice(r.i + 1, r.end));
        mk.headings.push(r.title);
        if (!isSol) mk.title = m[2];
        mark(r.i, r.end);
        // Group II: "Time guidance" / "Chapter map" H2 sections that follow the solutions belong to the same mock
        mk.lastWasSol = isSol;
        continue;
      }
      if ((m = /^Mock\s+(\d-\d)\s+—/.exec(r.title))) { const mk = mocks.get(m[1]); mk.extraRaw.push(blocks[r.i], ...blocks.slice(r.i + 1, r.end)); mark(r.i, r.end); continue; }
      // Group II P5: sub-H2 sections inside a mock (Part I/II, Time guidance, Chapter map) — attach to the latest mock
      const last = [...mocks.values()].pop();
      if (last) {
        if (/^(Time guidance|Chapter map)/i.test(r.title)) last.extraRaw.push(blocks[r.i], ...blocks.slice(r.i + 1, r.end));
        else (last.lastWasSol ? last.solRaw : last.paperRaw).push(blocks[r.i], ...blocks.slice(r.i + 1, r.end));
        mark(r.i, r.end); continue;
      }
      issues.push({ severity: 'warning', source: src.id, area: 'mocks', message: `Unclassified H2 in mock part: ${r.title}` });
    }
    for (const mk of mocks.values()) {
      const mock = buildMock(mk, src, convert);
      allMocks.push(mock);
      group.mocks.push({ id: mock.id, code: mock.code, title: mock.title, paper: mock.paper, level: mock.level, maxMarks: mock.rules.maxMarks, durationMin: mock.rules.durationMin, mcqCount: mock.sections.reduce((a, s) => a + s.mcqs.length, 0), descCount: mock.sections.reduce((a, s) => a + s.descriptive.length, 0) });
    }
  }

  for (const g of guideChapters) collectFormulas(g.sections, { id: g.id, title: g.title, gid: src.id, paper: src.id === 'G1' ? 'P1' : null, subject: src.id === 'G1' ? 'AA' : 'MIXED', category: src.id === 'G1' ? 'Advanced Accounting' : 'Other' });
  group.guides = guideChapters.map(g => { chapterFiles[g.id] = { ...g, group: src.id, paper: null, kindOf: 'guide', concepts: [], questionIds: [] }; for (const s of g.sections) { searchDocs.push({ id: `${g.id}#${s.id}`, k: 'guide', g: src.id, ti: s.title, ch: g.title, tx: s.nodes.map(nodeText).join('\n') }); } return { id: g.id, title: g.title, kind: g.kind, sections: g.sections.map(s => ({ id: s.id, title: s.title })) }; });

  // ── 5. Appendix-driven reference data (glossary, keyword bank, registers, index, plans)
  const index = findIndexTable(blocks);
  const idxRows = index ? index.rows.slice(1).map(r => r.map(c => c.blocks.map(x => plain(x)).join(' ').trim())) : [];
  if (!index) issues.push({ severity: 'error', source: src.id, area: 'questions', message: 'Question index table not found' });
  extractReferences({ src, blocks, glossary, keywords, verification, verifyFlags, studyPlans, frameworks });

  // ── 6. Reconcile questions with the source index
  const qs = allQuestions.filter(q => q.group === src.id);
  const byId = new Map(qs.map(q => [q.id, q]));
  const idxIds = idxRows.map(r => r[0]);
  const missing = idxIds.filter(id => !byId.has(id));
  const extra = qs.filter(q => !idxIds.includes(q.id)).map(q => q.id);
  const metaMismatch = [];
  for (const r of idxRows) {
    const q = byId.get(r[0]); if (!q) continue;
    const { title, meta } = parseMeta(r[1]);
    q.indexLocation = r[2];
    const diff = [];
    if (title !== q.title) diff.push(`title: index "${title}" vs heading "${q.title}"`);
    if (meta && (meta.marks ?? null) !== (q.marks ?? null)) diff.push(`marks ${meta.marks} vs ${q.marks}`);
    if (meta && (meta.time ?? null) !== (q.time ?? null)) diff.push(`time ${meta.time} vs ${q.time}`);
    if (meta && (meta.difficulty || '') !== (q.difficulty || '')) diff.push(`difficulty ${meta.difficulty} vs ${q.difficulty}`);
    if (diff.length) metaMismatch.push({ id: q.id, diff });
  }
  missing.forEach(id => issues.push({ severity: 'error', source: src.id, area: 'questions', message: `Indexed question ${id} not found in body` }));
  extra.forEach(id => issues.push({ severity: 'warning', source: src.id, area: 'questions', message: `Question ${id} in body but not in index` }));
  metaMismatch.forEach(m => issues.push({ severity: 'info', source: src.id, area: 'questions', message: `Index/heading metadata differ for ${m.id}: ${m.diff.join('; ')}`, id: m.id }));

  // ── 7. Omission check: every source block accounted for
  const unassigned = []; for (let i = 0; i < blocks.length; i++) if (!assigned[i] && (blocks[i].t === 'tbl' || T(blocks[i]))) unassigned.push(i);
  unassigned.slice(0, 50).forEach(i => issues.push({ severity: 'error', source: src.id, area: 'coverage', message: `Block ${i} not assigned: ${plain(blocks[i]).slice(0, 80)}` }));

  // per-source audit
  const chs = Object.values(chapterFiles).filter(c => c.group === src.id && c.kindOf === 'chapter');
  const nodesOf = (c) => c.sections.flatMap(s => s.nodes);
  const walk = (ns, f) => ns.forEach(n => { f(n); if (n.k === 'co') walk(n.body, f); if (n.k === 'tbl') n.rows.forEach(r => r.forEach(c => walk(c.x, f))); });
  const cnt = { tables: 0, callouts: {}, worked: 0, headings: 0 };
  const allNodes = Object.values(chapterFiles).filter(c => c.group === src.id).flatMap(nodesOf);
  walk(allNodes, n => { if (n.k === 'tbl') cnt.tables++; if (n.k === 'co') cnt.callouts[n.ct] = (cnt.callouts[n.ct] || 0) + 1; if (n.k === 'h' && /worked example/i.test(runsText(n.x))) cnt.worked++; if (n.k === 'h') cnt.headings++; });
  const mockNodes = allMocks.filter(m => m.group === src.id);
  sourceAudit.push({
    group: src.id, documentName: src.originalName, title: props.title, sha256: sha, pageCount: props.pages, wordCount: props.words, paragraphsReported: props.paragraphs,
    rawBlocks: blocks.length, rawParagraphs: blocks.filter(b => b.t === 'p').length, rawTables: blocks.filter(b => b.t === 'tbl').length,
    papers: group.papers.map(p => ({ id: p.id, name: p.name, chapters: p.chapters.length, questions: qs.filter(q => q.paper === p.id).length })),
    chapters: chs.length, guides: group.guides.length,
    sections: Object.values(chapterFiles).filter(c => c.group === src.id).reduce((a, c) => a + c.sections.length, 0),
    dataTables: cnt.tables, callouts: cnt.callouts,
    workedExamples: { calloutBoxes: cnt.callouts.example || 0, headedWorkedExamples: cnt.worked },
    fiveLevelConcepts: allConcepts.filter(c => c.group === src.id).length,
    questions: { indexRows: idxRows.length, extracted: qs.length, matchedToIndex: idxIds.length - missing.length, missingFromBody: missing, notInIndex: extra, metadataDifferences: metaMismatch.length, withSolution: qs.filter(q => q.solution).length, withoutSolution: qs.filter(q => !q.solution).map(q => q.id), mcq: qs.filter(q => q.type === 'mcq').length, mcqWithAnswerKey: qs.filter(q => q.answer).length, mcqWithoutKey: qs.filter(q => q.type === 'mcq' && !q.answer).map(q => q.id) },
    mocks: { found: mockNodes.length, list: mockNodes.map(m => ({ id: m.id, title: m.title, mcqs: m.sections.reduce((a, s) => a + s.mcqs.length, 0), mcqKeys: Object.keys(m.answerKey).length, descriptive: m.sections.reduce((a, s) => a + s.descriptive.length, 0), descriptiveWithSolution: m.sections.reduce((a, s) => a + s.descriptive.filter(d => d.solution.length).length, 0), rulesParsed: m.rules.choices.length })) },
    formulas: allFormulas.filter(f => f.group === src.id).length,
    glossary: glossary.filter(f => f.group === src.id).length,
    keywordSets: keywords.filter(f => f.group === src.id).length,
    verificationRegister: verification.filter(f => f.group === src.id).length,
    inlineVerifyFlags: verifyFlags.filter(f => f.group === src.id).length,
    warnings: { criticalCautions: cnt.callouts.caution || 0, examTraps: cnt.callouts.trap || 0, verifyFlags: verifyFlags.filter(f => f.group === src.id).length },
    unassignedBlocks: unassigned.length,
  });

  // ───── helpers bound to this source ─────
  function buildChapter({ id, title, start, end, paper, subject, group: gid, splitLevel, src, blocks, convert, mark, challenge }) {
    const sections = []; let cur = null;
    const conceptCounter = { n: 0 };
    const newSec = (t, i, lvl) => { cur = { id: `s${sections.length}`, title: t, nodes: [], startBlock: i, lvl }; sections.push(cur); };
    const questionIds = [];
    for (let i = start + 1; i < end; i++) {
      const b = blocks[i]; const lv = H(b); const t = T(b);
      if (lv && lv <= splitLevel && !CH_HEAD.test(t)) { newSec(t, i, lv); continue; }
      if (!cur) newSec('Overview', i, 0);
      const qm = lv && Q_HEAD.exec(t);
      if (qm) {
        const cap = captureQuestion(blocks, i);
        const q = buildQuestion({ id: qm[1], headText: qm[2], headBlock: b, cap, chapterId: id, chapterTitle: title, sectionId: cur.id, sectionTitle: cur.title, paper, subject, gid, convert, challenge });
        allQuestions.push(q); questionIds.push(q.id);
        cur.nodes.push({ k: 'q', id: q.id });
        i = cap.end - 1; continue;
      }
      const n = convert(b); if (n) cur.nodes.push(n);
    }
    mark(start, end);
    // chapter metadata from the rating table (first table in Overview)
    const ov = sections[0];
    const meta = { ratings: {} };
    const rt = ov && ov.nodes.find(n => n.k === 'tbl' && /^Rating$/i.test(cellPlain(n.rows[0][0])));
    if (rt) for (const r of rt.rows.slice(1)) meta.ratings[cellPlain(r[0])] = cellPlain(r[1]);
    const rget = (re) => { const k = Object.keys(meta.ratings).find(x => re.test(x)); return k ? meta.ratings[k] : null; };
    meta.abc = (/^([ABC])\b/.exec(rget(/^ABC/i) || '') || [])[1] || null;
    meta.abcText = rget(/^ABC/i);
    meta.stars = ((rget(/^Stars/i) || '').match(/★/g) || []).length || null;
    meta.starsText = rget(/^Stars/i);
    meta.severity = (/^(Critical|Very high|High|Moderate|Medium|Low)/i.exec(rget(/^Severity/i) || '') || [])[1] || null;
    meta.severityText = rget(/^Severity/i);
    meta.icaiModule = rget(/ICAI module/i);
    meta.marksHistory = rget(/^Marks/i);
    // learning objectives & prerequisites
    const lo = sections.find(s => /^Learning objectives$/i.test(s.title));
    meta.objectives = lo ? lo.nodes.filter(n => n.k === 'li').map(n => runsText(n.x)) : [];
    if (!lo) { // Group I: objectives are an H3 inside Overview
      const idx = ov ? ov.nodes.findIndex(n => n.k === 'h' && /^Learning objectives$/i.test(runsText(n.x))) : -1;
      if (idx >= 0) for (let k = idx + 1; k < ov.nodes.length && ov.nodes[k].k === 'li'; k++) meta.objectives.push(runsText(ov.nodes[k].x));
    }
    const pre = sections.find(s => /^Prerequisites?\b/i.test(s.title));
    meta.prerequisites = pre ? pre.nodes.map(nodeText).join(' ').trim() : null;
    if (!meta.prerequisites) {
      for (const s of sections) { const k = s.nodes.findIndex(n => (n.k === 'h' && /^Prerequisites?$/i.test(runsText(n.x)))); if (k >= 0 && s.nodes[k + 1]) { meta.prerequisites = nodeText(s.nodes[k + 1]); break; } const p = s.nodes.find(n => n.k === 'p' && /^Prerequisites?:/i.test(runsText(n.x))); if (p) { meta.prerequisites = runsText(p.x).replace(/^Prerequisites?:\s*/i, ''); break; } }
    }
    // five-level concepts
    const concepts = [];
    for (const s of sections) {
      let lastHead = s.title;
      for (let k = 0; k < s.nodes.length; k++) {
        const n = s.nodes[k];
        if (n.k === 'h') lastHead = runsText(n.x);
        if (n.k === 'co' && n.ct === 'level' && n.lvl === 1) {
          const levels = [];
          let j = k;
          while (j < s.nodes.length && s.nodes[j].k === 'co' && s.nodes[j].ct === 'level') { levels.push({ lvl: s.nodes[j].lvl, title: s.nodes[j].ti, idx: j }); j++; }
          const cid = `${id}-C${String(++conceptCounter.n).padStart(2, '0')}`;
          const c = { id: cid, chapterId: id, group: gid, paper: paper?.id || null, sectionId: s.id, title: lastHead, levels: levels.map(l => ({ lvl: l.lvl, title: l.title, nodeIndex: l.idx })) };
          if (levels.length !== 5 || levels.some((l, x) => l.lvl !== x + 1)) issues.push({ severity: 'info', source: gid, area: 'concepts', message: `Concept ${cid} has level sequence ${levels.map(l => l.lvl).join(',')}` });
          concepts.push(c); allConcepts.push(c);
          k = j - 1;
        }
      }
    }
    // inline verify flags (red "Verify in ICAI module")
    for (const s of sections) walkNodes(s.nodes, (n) => { if (n.x) for (const r of n.x) if (typeof r === 'object' && r.c === 'red' && /verify/i.test(r.t)) verifyFlags.push({ group: gid, chapterId: id, sectionId: s.id, sectionTitle: s.title, context: runsText(n.x).slice(0, 240) }); });
    collectFormulas(sections, { id, title, gid, paper: paper?.id || null, subject });
    // search documents
    for (const s of sections) searchDocs.push({ id: `${id}#${s.id}`, k: 'section', g: gid, p: paper?.id || null, ti: s.title, ch: title, tx: s.nodes.map(n => n.k === 'q' ? '' : nodeText(n)).join('\n') });
    const words = sections.reduce((a, s) => a + wordCount(s.nodes.map(nodeText).join(' ')), 0);
    const worked = sections.reduce((a, s) => { let c = 0; walkNodes(s.nodes, n => { if ((n.k === 'co' && n.ct === 'example') || (n.k === 'h' && /worked example/i.test(runsText(n.x)))) c++; }); return a + c; }, 0);
    return { id, title, kindOf: 'chapter', group: gid, paper: paper?.id || null, subject, part: null, meta, sections, concepts: concepts.map(c => c.id), questionIds, words, worked, challenge: !!challenge };
  }

  function buildQuestion({ id, headText, headBlock, cap, chapterId, chapterTitle, sectionId, sectionTitle, paper, subject, gid, convert, challenge }) {
    const { title, meta } = parseMeta(headText);
    const bodyParas = cap.bodyRaw;
    let body = bodyParas.map(convert).filter(Boolean);
    const solution = cap.solRaw.map(convert).filter(Boolean);
    const textParas = bodyParas.filter(b => b.t === 'p');
    let options = null, answer = null, stem = null;
    const ex = textParas.length ? extractOptions(textParas) : null;
    if (ex && ex.options.length >= 3) {
      options = ex.options;
      const solText = solution.map(nodeText).join(' ').replace(/^(Solution|CONCEPT|SOLUTION)\s*/i, '');
      const solBody = solution.length && solution[0].k === 'co' ? solution[0].body.map(nodeText).join(' ') : solText;
      const keys = options.map(o => o.key);
      answer = (meta?.marks ?? 0) > 2 ? extractAnswer(solBody, keys, true) : (extractAnswer(solBody, keys) || boldAnswer(solution, keys));
      // stem nodes = body nodes minus option paragraphs
      const optSet = new Set(ex.inline ? [textParas[ex.stemIdx]] : textParas.slice(ex.stemIdx));
      body = bodyParas.map(b => optSet.has(b) ? (ex.inline && b === textParas[ex.stemIdx] && ex.inlineStem ? { k: 'p', x: [ex.inlineStem] } : null) : convert(b)).filter(Boolean);
      if (!answer && (meta?.marks ?? 0) > 2) { options = null; body = bodyParas.map(convert).filter(Boolean); } // (a)(b)(c) are sub-parts of a descriptive question, not MCQ options
      else if (!answer) issues.push({ severity: 'warning', source: gid, area: 'questions', message: `MCQ ${id}: answer key not machine-readable; self-assessment used`, id });
    }
    let p = paper; let subj = subject;
    if (challenge) { const pre = id.split('-').slice(0, 2).join('-'); const pid = src.challengePrefix[pre]; p = group.papers.find(x => x.id === pid) || null; subj = pid === 'P3' ? 'TAX' : (pid === 'P1' ? 'AA' : 'LAW'); }
    const text = body.map(nodeText).join(' ');
    const q = {
      id, group: gid, paper: p?.id || null, subject: subj, chapterId, chapterTitle, sectionId, sectionTitle, title,
      source: meta?.source || null, provenance: provenanceOf(meta?.source), marks: meta?.marks ?? null, difficulty: meta?.difficulty ?? null, time: meta?.time ?? null,
      metaOther: meta?.other || null, heading: plain(headBlock), body, options, answer: answer ? (answer.length === 1 ? answer[0] : answer) : null,
      multi: answer && answer.length > 1 ? true : undefined, solution: solution.length ? solution : null,
      type: classify({ options: options && answer ? options : (options || null), marks: meta?.marks, text, title }),
      autoCheck: !!(options && answer), challenge: !!challenge,
    };
    if (!q.solution) issues.push({ severity: 'warning', source: gid, area: 'questions', message: `Question ${id} has no solution box in source`, id });
    searchDocs.push({ id: `q:${id}`, k: 'question', g: gid, p: q.paper, ti: `${id} — ${title}`, ch: chapterTitle, tx: text + ' ' + (options || []).map(o => o.text).join(' ') });
    return q;
  }

  function buildMock(mk, src, convert) {
    const pnum = mk.code.split('-')[0];
    const paperId = src.mockPaperMap[pnum];
    const id = `MOCK-${src.id}-${mk.code}`;
    const instrBlock = mk.paperRaw.find(b => isCallout(b) && /instruction|not an ICAI paper/i.test(calloutLabel(b)));
    const instrText = instrBlock ? instrBlock.rows[0][0].blocks.map(x => plain(x)).join('\n') : '';
    const rules = parseRules(instrText, pnum);
    const paperParsed = parsePaper(mk.paperRaw, convert);
    const sol = parseSolutions(mk.solRaw, convert);
    const level = (/\(AI-created(?:,\s*([^)]*))?\)/.exec(mk.title || '') || [])[1] || null;
    const sections = paperParsed.sections.map(s => ({
      id: s.id, title: s.title, intro: s.intro.filter(Boolean),
      mcqs: s.mcqs.map(q => ({ n: q.n, stem: q.stem, stemExtra: q.stemExtra.filter(Boolean), options: q.options, marks: q.marks, caseId: q.caseId, answer: sol.key[q.n] || null, reason: sol.reasons[q.n] || null, explanation: sol.expl[q.n] || null, chapterTested: sol.chapterOfMcq[q.n] || null })),
      descriptive: s.descriptive.map(d => ({ n: d.n, heading: d.heading, marks: d.marks, compulsory: d.compulsory || rules.choices.some(c => c.compulsory === d.n), nodes: d.nodes.filter(Boolean), solution: (sol.descSol[d.n] || []).flatMap(x => [{ k: 'h', l: 4, x: [x.heading] }, ...x.nodes.filter(Boolean)]) })),
    }));
    // attach choice rules to sections by the question numbers they cover
    for (const s of sections) {
      const nums = s.descriptive.map(d => d.n);
      s.choice = rules.choices.find(c => nums.includes(c.compulsory)) || null;
      if (s.choice && s.choice.to == null) s.choice.to = Math.max(...nums);
    }
    const mcqTotal = sections.reduce((a, s) => a + s.mcqs.length, 0);
    sections.forEach(s => s.mcqs.forEach(q => { if (!q.answer) issues.push({ severity: 'warning', source: src.id, area: 'mocks', message: `${id} MCQ ${q.n}: no answer key found` }); if (q.options.length < 2) issues.push({ severity: 'warning', source: src.id, area: 'mocks', message: `${id} MCQ ${q.n}: options not parsed` }); }));
    sections.forEach(s => s.descriptive.forEach(d => { if (!d.solution.length) issues.push({ severity: 'warning', source: src.id, area: 'mocks', message: `${id} Question ${d.n}: no model solution matched` }); }));
    sol.conflicts.forEach(c => issues.push({ severity: 'error', source: src.id, area: 'mocks', message: `${id} MCQ ${c.mcq}: answer-key conflict ${c.a} vs ${c.b}` }));
    if (!rules.choices.length) issues.push({ severity: 'warning', source: src.id, area: 'mocks', message: `${id}: question-choice rules not machine-parsed; instruction text shown verbatim` });
    const all = (arr) => arr.map(convert).filter(Boolean);
    const extras = all(mk.extraRaw);
    // Chapter map (source tables "Item | Chapter(s) tested" / "Part | Marks | Chapter | Topic tested", and the P5 MCQ key's "Chapter tested")
    const chapterMap = [];
    const toKeys = (item) => {
      const t = item.replace(/\s+/g, ' ').trim(); let m;
      if ((m = /^MCQs?\s+([\d\s,–-]+)/i.exec(t))) { const out = []; for (const part of m[1].split(',')) { const r = /(\d+)\s*(?:[–-]\s*(\d+))?/.exec(part); if (!r) continue; const a = +r[1], b = r[2] ? +r[2] : a; for (let i = a; i <= b; i++) out.push(`m${i}`); } return out; }
      if ((m = /^(?:Q|Question)\s*(\d+)/i.exec(t))) return [`d${m[1]}`];
      return [];
    };
    const defPre = { '4': 'CMA', '5': 'AUD' }[pnum];
    const toChapters = (s0) => { const s = defPre ? s0.replace(/(^|[^A-Za-z])Ch\s*(\d{1,2})\b/g, (x, p1, d) => `${p1}${defPre} ${d}`) : s0; const out = new Set(); const re = /\b(CMA|AUD|FM|SM|AA|Law|IT|GST)\s*(?:Ch(?:apter)?\.?\s*)?(\d{1,2})\b/gi; let m; while ((m = re.exec(s))) out.add(`${m[1].toUpperCase()}-${String(m[2]).padStart(2, '0')}`); return [...out].filter(id => chapterFiles[id]); };
    for (const n of extras) {
      if (n.k !== 'tbl') continue;
      const head = n.rows[0].map(cellPlain); const ii = head.findIndex(x => /^(Item|Part)$/i.test(x)); const ci = head.findIndex(x => /^Chapter/i.test(x));
      if (ii < 0 || ci < 0) continue;
      for (const r of n.rows.slice(1)) { const cells = r.map(cellPlain); const keys = toKeys(cells[ii]); const chs = toChapters(cells[ci]); if (keys.length) chapterMap.push({ item: cells[ii], keys, chapters: chs, text: cells[ci] }); }
    }
    for (const s of sections) for (const q of s.mcqs) if (q.chapterTested) { const chs = toChapters(q.chapterTested); if (chs.length && !chapterMap.some(c => c.keys.includes(`m${q.n}`))) chapterMap.push({ item: `MCQ ${q.n}`, keys: [`m${q.n}`], chapters: chs, text: q.chapterTested }); }
    for (const s of sections) for (const q of s.mcqs) searchDocs.push({ id: `mock:${id}:${q.n}`, k: 'mock', g: src.id, p: paperId, ti: `${mk.code} MCQ ${q.n}`, ch: mk.title, tx: q.stem });
    return {
      id, code: mk.code, group: src.id, paper: paperId, title: `Mock Paper ${mk.code} — ${mk.title}`, level, headings: mk.headings,
      provenance: 'ai-created-mock', officialStatus: 'AI-created practice paper — not an ICAI paper, RTP or MTP',
      instructions: instrBlock ? [convert(instrBlock)] : [], rules, sections, cases: paperParsed.cases.map(c => ({ id: c.id, title: c.title, nodes: c.nodes.filter(Boolean) })),
      answerKey: sol.key, mcqTotal,
      paperNodes: all(mk.paperRaw), solutionNodes: all(mk.solRaw), extras, chapterMap,
      markingGuideStatus: 'Estimated marking guide written for self-assessment — not an ICAI marking scheme',
    };
  }
}

// Fallback: a bold run such as "Nil (c)" or an arrow "→ (b)" inside the solution box names the key.
function boldAnswer(sol, keys) {
  const found = new Set();
  walkNodes(sol, (n) => { if (!n.x) return; for (const r of n.x) { const t = typeof r === 'string' ? r : r.t; const bold = typeof r === 'object' && r.b; let m; const re = bold ? /\(([a-e])\)/g : /→\s*\(([a-e])\)/g; while ((m = re.exec(t))) found.add(m[1]); } });
  const arr = [...found].filter(k => keys.includes(k));
  return arr.length === 1 ? arr : null;
}
// Formulas: rows of any table whose header row has a "Formula" column. Text is kept verbatim.
function collectFormulas(sections, { id, title, gid, paper, subject, category }) {
  for (const s of sections) {
    walkNodes(s.nodes, (n) => {
      if (n.k !== 'tbl' || n.rows.length < 2) return;
      const head = n.rows[0].map(cellPlain);
      const fi = head.findIndex(h => /\bformula(e|s)?\b/i.test(h));
      if (fi < 0) return;
      n.rows.slice(1).forEach((r) => {
        const cells = r.map(cellPlain);
        if (!cells[fi] || cells.every(c => !c)) return;
        let name = fi === 0 ? (cells[fi].split(/\s=\s/)[0] || '').trim() : cells[0];
        if (!name || name.length > 90) name = cells[fi].slice(0, 60);
        allFormulas.push({ id: `${id}-F${allFormulas.filter(f => f.chapterId === id).length + 1}`, group: gid, paper, subject, chapterId: id, chapterTitle: title, sectionId: s.id, sectionTitle: s.title, name, expression: cells[fi], columns: head, cells, formulaCol: fi, category: category || formulaCategory(subject, title) });
      });
    }, true);
  }
}
function provenanceOf(s) {
  if (!s) return 'unlabelled';
  if (/AI-created/i.test(s)) return /master/i.test(s) ? 'ai-created-master' : 'ai-created';
  if (/ICAI/i.test(s)) return 'official-reference';
  return 'source-labelled';
}
function formulaCategory(subject, title) {
  if (subject === 'AA') return /\bAS\s*\d/.test(title) ? 'Accounting Standards' : 'Advanced Accounting';
  return { CMA: 'Cost and Management Accounting', FM: 'Financial Management', IT: 'Income Tax', GST: 'GST', LAW: 'Corporate Laws', AUD: 'Standards on Auditing', SM: 'Strategic Management', TAX: 'Income Tax' }[subject] || 'Other';
}
function cellPlain(c) { return c ? c.x.map(nodeText).join(' ').trim() : ''; }
function walkNodes(ns, f, noDescendTables) { for (const n of ns) { f(n); if (n.k === 'co') walkNodes(n.body, f, noDescendTables); if (n.k === 'tbl' && !noDescendTables) n.rows.forEach(r => r.forEach(c => walkNodes(c.x, f))); } }
function chapterMetaOf(c) {
  return { id: c.id, title: c.title, paper: c.paper, subject: c.subject, group: c.group, meta: c.meta, sections: c.sections.map(s => ({ id: s.id, title: s.title, lvl: s.lvl, subs: s.nodes.filter(n => n.k === 'h').map(n => runsText(n.x)).filter(t => !/^Q\s/.test(t)).slice(0, 40) })), concepts: c.concepts, questionCount: c.questionIds.length, words: c.words, worked: c.worked };
}
function findIndexTable(blocks) {
  return blocks.find(b => b.t === 'tbl' && b.rows.length > 50 && /^ID$/.test(plain(b.rows[0][0].blocks[0] || { t: 'p', runs: [] }).trim()) && /Location/i.test(b.rows[0].map(c => c.blocks.map(plain).join('')).join('|')));
}

function extractReferences({ src, blocks, glossary, keywords, verification, verifyFlags, studyPlans, frameworks }) {
  const tblHead = (b) => b.rows[0].map(c => c.blocks.map(x => plain(x)).join(' ').trim());
  const rowsOf = (b) => b.rows.slice(1).map(r => r.map(c => c.blocks.map(x => plain(x)).join(' ').trim()));
  let h2 = '';
  const sectionOf = [];
  blocks.forEach((b, i) => { if (H(b) === 2) h2 = T(b); sectionOf[i] = h2; });
  blocks.forEach((b, i) => {
    const sec = sectionOf[i];
    if (b.t !== 'tbl') return;
    const head = tblHead(b);
    if (/^Appendix A/i.test(sec) && /^Term$/i.test(head[0])) rowsOf(b).forEach(r => glossary.push({ id: `${src.id}-GL-${glossary.length + 1}`, group: src.id, term: r[0], meaning: r[1], source: sec }));
    if (/keyword bank/i.test(sec) && /Chapter/i.test(head[0])) rowsOf(b).forEach(r => keywords.push({ id: `${src.id}-KWB-${keywords.length + 1}`, group: src.id, scope: r[0], terms: splitTerms(r[1]), source: sec, kind: 'bank' }));
    if (/Verification register|uncertainty register/i.test(sec)) rowsOf(b).forEach(r => verification.push({ id: `${src.id}-VR-${verification.length + 1}`, group: src.id, area: r[0], item: r.slice(1).join(' — '), columns: head, cells: r, source: sec }));
    if (/Day-by-day plan|Plan A/i.test(sec) && /^Date$/i.test(head[0])) {
      const plan = { id: `${src.id}-PLAN`, group: src.id, title: sec, columns: head, days: [] };
      for (const r of rowsOf(b)) { const d = parsePlanDate(r[0]); plan.days.push({ label: r[0], date: d, cells: r }); }
      studyPlans.push(plan);
    }
    if (/Mastery measurement|Personal mastery system/i.test(sec) && /^Dimension$/i.test(head[0])) frameworks[src.id] = { ...(frameworks[src.id] || {}), dimensions: rowsOf(b).map(r => ({ name: r[0], weight: parseFloat(r[1]), evidence: r[2] })), dimensionSource: sec };
    if (/Five-level|Ground Minus One teaching/i.test(sec) && /^Level$/i.test(head[0])) frameworks[src.id] = { ...(frameworks[src.id] || {}), levels: rowsOf(b).map(r => ({ level: r[0], gives: r[1], test: r[2] })), levelSource: sec };
  });
  // mastery progression labels and spaced-repetition text (quoted verbatim)
  blocks.forEach((b, i) => {
    const t = T(b);
    if (/^(These are internal learning metrics|Mastery levels:)/.test(t)) frameworks[src.id] = { ...(frameworks[src.id] || {}), masteryLevelsText: t };
    if (/Day \+1, (Day )?\+3, (Day )?\+7 and (Day )?\+14/.test(t)) frameworks[src.id] = { ...(frameworks[src.id] || {}), revisionText: t };
    if (/^Error types:/.test(t)) frameworks[src.id] = { ...(frameworks[src.id] || {}), errorTypesText: t };
  });
  // keyword callouts inside chapters
  let curCh = null;
  blocks.forEach((b) => {
    if (H(b) === 2 && CH_HEAD.test(T(b))) curCh = T(b);
    if (isCallout(b) && calloutType(b) === 'keywords') {
      const lab = calloutLabel(b);
      const body = b.rows[0][0].blocks.slice(1).map(x => plain(x)).join(' ');
      keywords.push({ id: `${src.id}-KW-${keywords.length + 1}`, group: src.id, scope: lab.replace(/^ICAI KEYWORDS?\s*—\s*/i, ''), chapterTitle: curCh, terms: splitTerms(body), source: 'ICAI KEYWORDS callout', kind: 'callout' });
    }
  });
}
function splitTerms(s) { return (s || '').split(/\s*[•;]\s*/).map(x => x.trim()).filter(Boolean); }
function parsePlanDate(label) {
  const m = /(\d{1,2})\s+(Nov|Dec|Jan)/i.exec(label || ''); if (!m) return null;
  const mon = { nov: 11, dec: 12, jan: 1 }[m[2].toLowerCase()]; const y = mon === 1 ? 2027 : 2026;
  return `${y}-${String(mon).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
}

// ───────────────────────── write outputs ─────────────────────────
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'chapters'), { recursive: true });
const write = (rel, obj) => { const p = path.join(OUT, rel); fs.writeFileSync(p, JSON.stringify(obj)); return fs.statSync(p).size; };
const files = {};
for (const [id, ch] of Object.entries(chapterFiles)) files[`chapters/${id}.json`] = write(`chapters/${id}.json`, ch);

// Five-level concept → candidate checkpoint questions (same chapter, auto-checkable first) — chapter-level mapping only.
for (const c of allConcepts) c.checkpointPool = allQuestions.filter(q => q.chapterId === c.chapterId).sort((a, b) => (b.autoCheck - a.autoCheck)).map(q => q.id);

const uniq = (arr) => new Set(arr).size === arr.length;
const reconciliation = {
  expected: { questions: { G1: 416, G2: 577, total: 993 }, mocks: { G1: 3, G2: 9, total: 12 } },
  actual: { questions: { G1: allQuestions.filter(q => q.group === 'G1').length, G2: allQuestions.filter(q => q.group === 'G2').length, total: allQuestions.length }, mocks: { G1: allMocks.filter(m => m.group === 'G1').length, G2: allMocks.filter(m => m.group === 'G2').length, total: allMocks.length } },
  questionIdsUnique: uniq(allQuestions.map(q => q.id)), mockIdsUnique: uniq(allMocks.map(m => m.id)), chapterIdsUnique: uniq(Object.keys(chapterFiles)),
};
reconciliation.questionsReconciled = reconciliation.actual.questions.total === reconciliation.expected.questions.total && sourceAudit.every(s => s.questions.missingFromBody.length === 0);
reconciliation.mocksReconciled = reconciliation.actual.mocks.total === reconciliation.expected.mocks.total;

// broken references
const qIds = new Set(allQuestions.map(q => q.id));
for (const ch of Object.values(chapterFiles)) for (const s of ch.sections) for (const n of s.nodes) if (n.k === 'q' && !qIds.has(n.id)) issues.push({ severity: 'error', area: 'references', message: `Broken question ref ${n.id} in ${ch.id}` });
for (const q of allQuestions) if (!chapterFiles[q.chapterId]) issues.push({ severity: 'error', area: 'references', message: `Question ${q.id} points to missing chapter ${q.chapterId}` });

files['questions.json'] = write('questions.json', allQuestions);
files['mocks.json'] = write('mocks.json', allMocks);
files['concepts.json'] = write('concepts.json', allConcepts);
files['formulas.json'] = write('formulas.json', allFormulas);
files['glossary.json'] = write('glossary.json', glossary);
files['keywords.json'] = write('keywords.json', keywords);
files['references.json'] = write('references.json', { verification, verifyFlags, studyPlans, frameworks });
files['search.json'] = write('search.json', searchDocs);
catalog.generatedAt = new Date().toISOString();
const dataVersion = crypto.createHash('sha256').update(sourceAudit.map(s => s.sha256).join('|') + fs.readFileSync(fileURLToPath(import.meta.url), 'utf8')).digest('hex').slice(0, 16);
catalog.dataVersion = dataVersion;
files['catalog.json'] = write('catalog.json', catalog);

const sev = (s) => issues.filter(i => i.severity === s).length;
const audit = {
  generatedAt: catalog.generatedAt, dataVersion, pipeline: ['scripts/parse-docx.mjs', 'scripts/build-data.mjs', 'scripts/lib/*.mjs'],
  sources: sourceAudit, reconciliation,
  totals: {
    chapters: Object.values(chapterFiles).filter(c => c.kindOf === 'chapter').length, guides: Object.values(chapterFiles).filter(c => c.kindOf === 'guide').length,
    sections: Object.values(chapterFiles).reduce((a, c) => a + c.sections.length, 0), questions: allQuestions.length, mcqs: allQuestions.filter(q => q.type === 'mcq').length,
    autoCheckable: allQuestions.filter(q => q.autoCheck).length, selfAssessed: allQuestions.filter(q => !q.autoCheck).length, solutions: allQuestions.filter(q => q.solution).length,
    mockPapers: allMocks.length, mockMcqs: allMocks.reduce((a, m) => a + m.mcqTotal, 0), mockDescriptive: allMocks.reduce((a, m) => a + m.sections.reduce((b, s) => b + s.descriptive.length, 0), 0),
    concepts: allConcepts.length, formulas: allFormulas.length, glossary: glossary.length, keywordSets: keywords.length, verificationItems: verification.length, inlineVerifyFlags: verifyFlags.length, studyPlans: studyPlans.length, searchDocuments: searchDocs.length,
  },
  status: { converted: sev('error') === 0 ? 'complete' : 'with-errors', errors: sev('error'), warnings: sev('warning'), info: sev('info') },
  manualVerification: {
    note: 'Items the source itself marks for verification against ICAI modules, plus extraction items needing a human check.',
    sourceRegisterItems: verification.length, inlineVerifyFlags: verifyFlags.length,
    extractionItems: issues.filter(i => i.severity !== 'info').length,
  },
  limitations: [
    'The source documents contain no OMML equations; all formulas are Unicode text and are rendered verbatim (KaTeX would require rewriting the source notation, which is not done).',
    'Question type (numerical/descriptive/short/case) for non-MCQ items is derived from the question text and is marked as derived; MCQ status is derived from the presence of (a)–(d) options.',
    'Five-level concept checkpoints use chapter-level mapping (questions in the same chapter); the source does not map individual questions to individual concepts.',
    'All practice questions and mock papers are AI-created per the source; none is an ICAI question. Marking guides are estimated, not ICAI schemes.',
  ],
  issues, files,
};
fs.writeFileSync(path.join(OUT, 'coverage-audit.json'), JSON.stringify(audit, null, 2));
// precache manifest for the service worker
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ dataVersion, files: Object.keys(files) }));
console.log(JSON.stringify({ totals: audit.totals, reconciliation, status: audit.status }, null, 2));
