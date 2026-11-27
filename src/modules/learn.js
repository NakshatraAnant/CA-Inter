// Five-level interactive learning engine. Uses only the source's own five-level explanations; checkpoints are
// the chapter's source questions (auto-checked where the source key exists) plus a transparent closed-book recall.
import { mount, finish, onCleanup } from '../app/bootstrap.js';
import { h, icon, btn, badge, toast, empty, notice, refreshIcons } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { renderNodes } from '../components/content.js';
import { questionCard } from '../components/question.js';
import { navigate } from '../app/router.js';
import { getKV, setKV } from '../app/state.js';

const LEVEL_NAMES = ['', 'Ground Minus One', 'Beginner', 'Complete academic', 'Professional technical', 'ICAI exam mastery'];

export async function renderList({ params }) {
  const info = academic.chapterInfo(params.cid); if (!info) return navigate('/library');
  const v = mount({ crumbs: [{ label: 'Learning Library', href: '/library' }, { label: info.title, href: `/read/${info.id}` }, { label: 'Five-level learning' }] });
  const cs = academic.conceptsOfChapter(info.id); const done = (await getKV('learnDone', {})) || {};
  const fw = academic.getReferences().frameworks?.[info.group];
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Five-level learning'), h('h1', {}, info.title), h('div', { class: 'sub' }, `${cs.length} concepts taught through the source's five-level architecture. One concept at a time; checkpoints record understanding evidence.`))));
  if (fw?.levels) v.append(h('div', { class: 'card tight', style: { marginBottom: '16px' } }, h('div', { class: 'card-head' }, h('h3', {}, `${info.groupName} teaching framework`), h('span', { class: 'hint' }, `Source: ${fw.levelSource}`)), h('div', { class: 'table-wrap' }, h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, h('th', {}, 'Level'), h('th', {}, 'What it gives you'), h('th', {}, 'Test of success'))), h('tbody', {}, fw.levels.map(l => h('tr', {}, h('td', {}, h('b', {}, l.level)), h('td', {}, l.gives), h('td', {}, l.test))))))));
  if (!cs.length) { v.append(empty('layers', 'No five-level concepts in this chapter', 'This chapter is taught in standard prose in the source. Use the reader and practice questions.', h('a', { class: 'btn', href: `#/read/${info.id}` }, 'Open reader'))); return finish(); }
  v.append(h('div', { class: 'grid cols-3' }, cs.map((c, i) => h('a', { class: 'card link tight', href: `#/learn/${info.id}/${c.id}` }, h('div', { class: 'row' }, h('span', { class: 'mono small muted' }, `Concept ${i + 1}`), done[c.id] ? badge('Completed', 'ok') : null), h('div', { style: { fontWeight: 600, marginTop: '6px' } }, c.title), h('div', { class: 'small muted mt-1' }, `${c.levels.length} levels`)))));
  finish();
}

export async function renderConcept({ params }) {
  const c = academic.getConcept(params.conceptId); const info = academic.chapterInfo(params.cid);
  if (!c || !info) return navigate(`/learn/${params.cid}`);
  const ch = await academic.getChapter(c.chapterId); const sec = ch.sections.find(s => s.id === c.sectionId);
  const levels = c.levels.map(l => ({ ...l, node: sec.nodes[l.nodeIndex] })).filter(l => l.node);
  const v = mount({ crumbs: [{ label: info.title, href: `/read/${info.id}?s=${c.sectionId}` }, { label: 'Five-level learning', href: `/learn/${info.id}` }, { label: c.title }] });
  user.setStudyContext(info.paper);
  const all = academic.conceptsOfChapter(info.id); const idx = all.findIndex(x => x.id === c.id);
  const fw = academic.getReferences().frameworks?.[info.group];
  let step = 0; const seen = new Set([0]);
  const stepper = h('div', { class: 'stepper' });
  const panel = h('div', { class: 'card learn-panel' });
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, `Concept ${idx + 1} of ${all.length} · ${info.paperName}`), h('h1', {}, c.title), h('div', { class: 'sub' }, `From section “${sec.title}”.`)),
    h('div', { class: 'actions' }, idx > 0 ? btn('Previous concept', { icon: 'chevron-left', onClick: () => navigate(`/learn/${info.id}/${all[idx - 1].id}`) }) : null, idx < all.length - 1 ? btn('Next concept', { icon: 'chevron-right', onClick: () => navigate(`/learn/${info.id}/${all[idx + 1].id}`) }) : null)));
  if (info.meta?.objectives?.length) v.append(h('details', { class: 'card tight', style: { marginBottom: '16px' }, open: idx === 0 }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Learning objectives (chapter)'), h('ul', { class: 'mt-1' }, info.meta.objectives.map(o => h('li', {}, o)))));
  v.append(h('div', { class: 'learn' }, h('div', {}, stepper), panel));
  const steps = [...levels.map(l => ({ kind: 'level', l })), { kind: 'checkpoint' }, { kind: 'recall' }];
  function drawStepper() {
    stepper.replaceChildren(...steps.map((s, i) => h('button', { class: `step ${i === step ? 'on' : ''} ${seen.has(i) && i !== step ? 'done' : ''}`, onclick: () => { step = i; seen.add(i); draw(); } }, h('span', { class: 'n' }, s.kind === 'level' ? s.l.lvl : s.kind === 'checkpoint' ? '✓' : '↺'), s.kind === 'level' ? `Level ${s.l.lvl} — ${LEVEL_NAMES[s.l.lvl] || s.l.title}` : s.kind === 'checkpoint' ? 'Checkpoint questions' : 'Closed-book recall')));
  }
  function draw() {
    drawStepper(); panel.replaceChildren();
    const s = steps[step];
    if (s.kind === 'level') {
      const f = fw?.levels?.[s.l.lvl - 1];
      panel.append(h('div', { class: 'row', style: { fontFamily: 'var(--font-ui)', marginBottom: '10px' } }, badge(`Level ${s.l.lvl}`, 'gold'), h('b', {}, s.l.title || LEVEL_NAMES[s.l.lvl]), f ? h('span', { class: 'small muted' }, `Test of success: ${f.test}`) : null));
      panel.append(renderNodes(s.l.node.body, { levelMode: "flat" }));
      panel.append(h('div', { class: 'row', style: { marginTop: '20px', fontFamily: 'var(--font-ui)' } }, step > 0 ? btn('Back', { cls: 'ghost', onClick: () => { step--; draw(); } }) : null, h('span', { class: 'spacer' }), btn(step < levels.length - 1 ? `Continue to Level ${steps[step + 1].l.lvl}` : 'Go to checkpoint', { icon: 'arrow-right', cls: 'primary', onClick: () => { step++; seen.add(step); draw(); } })));
    } else if (s.kind === 'checkpoint') {
      const pool = c.checkpointPool.map(id => academic.getQuestion(id)).filter(Boolean);
      const auto = pool.filter(q => q.autoCheck); const sectionFirst = auto.filter(q => q.sectionId === c.sectionId).concat(auto.filter(q => q.sectionId !== c.sectionId));
      panel.append(h('div', { style: { fontFamily: 'var(--font-ui)' } }, notice('info', 'Checkpoint questions come from this chapter’s source question bank (the source maps questions to chapters, not to individual concepts). MCQs are checked against the source answer key; your result is recorded as conceptual-understanding evidence.')));
      const list = sectionFirst.length ? sectionFirst.slice(0, 3) : pool.slice(0, 2);
      if (!list.length) panel.append(empty('circle-help', 'No source questions for this chapter', 'Use the closed-book recall step instead.'));
      for (const q of list) panel.append(questionCard(q, { kind: 'checkpoint' }));
      panel.append(h('div', { class: 'row', style: { fontFamily: 'var(--font-ui)' } }, h('span', { class: 'spacer' }), btn('Continue to closed-book recall', { icon: 'arrow-right', cls: 'primary', onClick: () => { step++; seen.add(step); draw(); } })));
    } else {
      const ta = h('textarea', { class: 'textarea', placeholder: 'Without looking: explain this concept in your own words — what it is, why it exists, the key rule, one exception and the ICAI keywords you would use.', 'aria-label': 'Your explanation' });
      const scale = [[0, 'Could not recall'], [0.25, 'Fragments only'], [0.5, 'Main idea, missing rules'], [0.75, 'Rules + keywords, small gaps'], [1, 'Complete, with exceptions & keywords']];
      let chosen = null;
      const pick = h('div', { class: 'seg' }, scale.map(([val, lab]) => h('button', { type: 'button', onclick: (e) => { chosen = val; [...pick.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, lab)));
      const compare = h('div', { hidden: true, class: 'mt-2' }, levels.filter(l => l.lvl >= 3).map(l => h('div', {}, h('div', { class: 'lv-title', style: { fontFamily: 'var(--font-ui)', fontWeight: 650, color: 'var(--c-level)', marginTop: '12px' } }, `Level ${l.lvl} — ${l.title}`), renderNodes(l.node.body, { levelMode: 'flat' }))));
      panel.append(h('div', { style: { fontFamily: 'var(--font-ui)' } }, h('h3', { style: { marginBottom: '8px' } }, 'Closed-book recall'), h('p', { class: 'muted small' }, 'JavaScript cannot fairly grade free-text academic answers, so this is an honest self-assessment: write first, then compare with the source explanation and rate yourself.'), ta,
        h('div', { class: 'row mt-2' }, btn('Compare with the source', { icon: 'eye', onClick: (e) => { compare.hidden = false; e.currentTarget.remove(); refreshIcons(panel); } })), compare,
        h('div', { class: 'mt-2' }, h('div', { class: 'label-sm', style: { marginBottom: '6px' } }, 'How complete was your recall?'), pick),
        h('div', { class: 'row mt-2' }, h('span', { class: 'spacer' }), btn('Record recall & finish concept', { icon: 'check', cls: 'primary', onClick: async () => {
          if (chosen == null) { toast('Choose how complete your recall was', 'warn'); return; }
          await user.addEvidence({ topicId: c.chapterId, dimension: 'concept', score: chosen, source: 'concept-recall', conceptId: c.id, response: ta.value.slice(0, 5000) });
          const d = (await getKV('learnDone', {})) || {}; d[c.id] = Date.now(); await setKV('learnDone', d);
          toast('Recall recorded as conceptual-understanding evidence', 'ok');
          if (idx < all.length - 1) navigate(`/learn/${info.id}/${all[idx + 1].id}`); else navigate(`/learn/${info.id}`);
        } }))));
    }
    finish(panel); window.scrollTo({ top: 0 });
  }
  draw(); finish();
}
