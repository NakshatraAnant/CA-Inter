// Academic data tests: the generated database must faithfully reconcile with both source documents.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocx, plain } from '../../scripts/parse-docx.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const D = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/academic', f), 'utf8'));
const audit = D('coverage-audit.json'); const catalog = D('catalog.json'); const questions = D('questions.json'); const mocks = D('mocks.json');
const chapterIds = fs.readdirSync(path.join(ROOT, 'data/academic/chapters')).map(f => f.replace(/\.json$/, ''));

test('both source documents recognised with expected titles', () => {
  assert.equal(audit.sources.length, 2);
  assert.match(audit.sources[0].title, /Group I .*Mastery Encyclopedia/);
  assert.match(audit.sources[1].title, /Group II/);
  for (const s of audit.sources) { assert.ok(s.pageCount > 400, 'page count from document properties'); assert.equal(s.sha256.length, 64); }
});

test('every paper is imported with chapters', () => {
  const papers = catalog.groups.flatMap(g => g.papers);
  assert.deepEqual(papers.map(p => p.id), ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']);
  for (const p of papers) assert.ok(p.chapters.length >= 10, `${p.id} has ${p.chapters.length} chapters`);
  assert.deepEqual(papers.find(p => p.id === 'P3').subjects.map(s => s.id), ['IT', 'GST']);
  assert.deepEqual(papers.find(p => p.id === 'P6').subjects.map(s => s.id), ['FM', 'SM']);
});

test('every source chapter heading (TOC level 2) is accessible as a chapter or guide section', () => {
  for (const [g, dir] of [['G1', 'source/raw/group1'], ['G2', 'source/raw/group2']]) {
    const blocks = parseDocx(path.join(ROOT, dir));
    const toc2 = blocks.filter(b => b.t === 'p' && b.style === 'TOC2').map(b => plain(b).split('\t')[0].trim());
    const chTitles = new Set(catalog.groups.find(x => x.id === g).papers.flatMap(p => p.chapters.map(c => c.title)));
    const chapterLike = toc2.filter(t => /^(AA|Law|IT|GST|CMA|AUD|FM|SM) (Chapter|Foundation|Additional Practice)/.test(t));
    for (const t of chapterLike) assert.ok(chTitles.has(t), `${g}: chapter "${t}" missing`);
    assert.ok(chapterLike.length > 0);
  }
});

test('all 993 indexed questions reconciled; IDs unique; solutions linked', () => {
  assert.equal(questions.length, 993);
  assert.equal(questions.filter(q => q.group === 'G1').length, 416);
  assert.equal(questions.filter(q => q.group === 'G2').length, 577);
  assert.equal(new Set(questions.map(q => q.id)).size, 993);
  for (const s of audit.sources) { assert.deepEqual(s.questions.missingFromBody, []); assert.deepEqual(s.questions.notInIndex, []); assert.equal(s.questions.metadataDifferences, 0); }
  assert.equal(questions.filter(q => !q.solution).length, 0, 'every question has its source solution');
});

test('MCQ answer keys are consistent with options', () => {
  for (const q of questions.filter(x => x.autoCheck)) {
    const keys = q.options.map(o => o.key);
    for (const a of [].concat(q.answer)) assert.ok(keys.includes(a), `${q.id} answer ${a} not among options`);
    assert.ok(q.options.length >= 3, `${q.id} options`);
  }
  for (const q of questions.filter(x => x.type === 'mcq')) assert.ok(q.autoCheck, `${q.id} is MCQ without key`);
});

test('no AI-created question is labelled as official ICAI', () => {
  for (const q of questions) assert.match(q.source || '', /AI-created/, `${q.id} source label`);
  assert.ok(questions.every(q => q.provenance.startsWith('ai-created')));
});

test('all 12 mock papers imported with keys, solutions and rules', () => {
  assert.equal(mocks.length, 12);
  assert.equal(mocks.filter(m => m.group === 'G1').length, 3);
  assert.equal(mocks.filter(m => m.group === 'G2').length, 9);
  for (const m of mocks) {
    const mcqs = m.sections.flatMap(s => s.mcqs); const desc = m.sections.flatMap(s => s.descriptive);
    assert.ok(mcqs.length >= 15, `${m.id} mcqs`); assert.ok(mcqs.every(q => q.answer && q.options.length === 4), `${m.id} keys/options`);
    assert.ok(desc.every(d => d.solution.length > 0), `${m.id} descriptive solutions`);
    assert.ok(m.rules.choices.length >= 1, `${m.id} choice rules`);
    assert.equal(m.sections.reduce((a, s) => a + s.mcqs.reduce((b, q) => b + q.marks, 0), 0) + m.sections.reduce((a, s) => a + (s.choice ? desc.filter(d => d.n === s.choice.compulsory)[0].marks + s.choice.attempt * desc.find(d => d.n === s.choice.from).marks : 0), 0), 100, `${m.id} marks add to 100`);
  }
  const p6 = mocks.filter(m => m.paper === 'P6');
  assert.ok(p6.every(m => m.sections.map(s => s.id).join() === 'A,B'), 'Paper 6 has separate FM and SM sections');
});

test('no broken references between chapters, questions and mocks', () => {
  const set = new Set(chapterIds);
  for (const q of questions) assert.ok(set.has(q.chapterId), `${q.id} → ${q.chapterId}`);
  for (const id of chapterIds) {
    const ch = D(`chapters/${id}.json`);
    for (const s of ch.sections) for (const n of s.nodes) if (n.k === 'q') assert.ok(questions.find(q => q.id === n.id), `${id} references ${n.id}`);
  }
  for (const m of mocks) for (const c of m.chapterMap) for (const ch of c.chapters) assert.ok(set.has(ch), `${m.id} map → ${ch}`);
});

test('no silent omissions: every source block assigned and coverage audit clean', () => {
  for (const s of audit.sources) assert.equal(s.unassignedBlocks, 0);
  assert.equal(audit.status.errors, 0);
  assert.ok(audit.reconciliation.questionsReconciled && audit.reconciliation.mocksReconciled);
});

test('source warnings preserved (cautions, traps, verify flags, registers)', () => {
  const t = audit.totals; assert.ok(t.inlineVerifyFlags > 100); assert.ok(t.verificationItems >= 10);
  for (const s of audit.sources) { assert.ok(s.warnings.criticalCautions > 10); assert.ok(s.warnings.examTraps > 30); }
});

test('reference data extracted (formulas, glossary, keywords, plans, frameworks)', () => {
  const r = D('references.json');
  assert.ok(D('formulas.json').length > 300); assert.ok(D('glossary.json').length > 30); assert.ok(D('keywords.json').length > 100);
  assert.equal(r.studyPlans.length, 2); assert.ok(r.studyPlans.every(p => p.days.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d.date))));
  for (const g of ['G1', 'G2']) { assert.deepEqual(r.frameworks[g].dimensions.map(d => d.weight), [30, 25, 20, 15, 10]); assert.equal(r.frameworks[g].levels.length, 5); }
});
