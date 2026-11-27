// Interactive academic reading engine — three-panel workspace, one section rendered at a time (lazy, small DOM).
import { mount, finish, onCleanup, openPalette } from '../app/bootstrap.js';
import { h, icon, btn, badge, stars, bar, ring, toast, promptDialog, confirmDialog, debounce, highlightText, $, $$, refreshIcons, esc } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { renderNodes, applyHighlights } from '../components/content.js';
import { questionCard } from '../components/question.js';
import { searchContent } from '../services/search.js';
import { getSettings, setSetting, on } from '../app/state.js';
import { navigate, setQuery } from '../app/router.js';
import { fmtKey, today } from '../engines/dates.js';

export async function render({ params, query }) {
  const ch = await academic.getChapter(params.cid);
  const info = academic.chapterInfo(params.cid);
  if (!ch || !info) { const v = mount({ crumbs: [{ label: 'Not found' }] }); v.append(h('div', { class: 'empty' }, h('h3', {}, 'Chapter not found'), h('a', { href: '#/library', class: 'btn' }, 'Open the library'))); return finish(); }
  const paper = ch.paper ? academic.paperOf(ch.paper) : null; const g = academic.groupOf(ch.group);
  const crumbs = [{ label: g.name, href: `/group/${g.id}` }]; if (paper) crumbs.push({ label: `Paper ${paper.no}`, href: `/paper/${paper.id}` }); crumbs.push({ label: ch.title });
  const v = mount({ crumbs, cls: 'flush', title: ch.title });
  user.setStudyContext(ch.paper);
  const secIndex = Math.max(0, ch.sections.findIndex(s => s.id === query.s));
  let cur = secIndex;
  const prog = await user.chapterProgress(ch.id);
  const nb = academic.neighbours(ch.id);
  const settings = getSettings();
  let levelMode = settings['x:levelMode'] || 'tabs';

  // ── left: navigation
  const tocList = h('div', { class: 'toc', role: 'navigation', 'aria-label': 'Chapter contents' });
  const searchIn = h('input', { class: 'input', type: 'search', placeholder: 'Search in this chapter…', 'aria-label': 'Search within chapter' });
  const scopeSel = h('select', { class: 'select', 'aria-label': 'Search scope', style: { marginTop: '6px' } }, h('option', { value: 'chapter' }, 'This chapter'), h('option', { value: 'doc' }, `Whole ${g.name} document`), h('option', { value: 'all' }, 'All six papers'));
  const searchRes = h('div', { class: 'stack', style: { gap: '4px', margin: '6px 0' } });
  const left = h('aside', { class: 'reader-nav' },
    h('div', { class: 'toc-chapter' }, h('div', { class: 'mono small', style: { color: 'var(--gold-2)', marginBottom: '4px' } }, ch.id), ch.title),
    h('div', { class: 'toc-search' }, searchIn, scopeSel), searchRes, tocList,
    h('div', { class: 'divider' }),
    h('div', { class: 'stack', style: { gap: '6px', padding: '0 4px' } },
      nb.prev ? h('a', { class: 'btn sm', href: `#/read/${nb.prev.id}`, title: nb.prev.title }, icon('chevron-left'), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, 'Previous chapter')) : null,
      nb.next ? h('a', { class: 'btn sm', href: `#/read/${nb.next.id}`, title: nb.next.title }, h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, 'Next chapter'), icon('chevron-right')) : null,
      btn('Search all six papers', { icon: 'search', cls: 'sm ghost', onClick: () => openPalette() })));

  // ── centre
  const progressBar = h('div', { class: 'reader-progress' }, h('i'));
  const doc = h('article', { class: 'doc', id: 'reader-doc', 'aria-live': 'polite' });
  const doneBtn = btn('Mark section complete', { icon: 'circle-check', cls: 'sm', onClick: () => toggleDone() });
  const bmBtn = btn('', { icon: 'bookmark', cls: 'sm icon ghost', title: 'Bookmark this section (b)', onClick: () => bookmarkSection() });
  const hlBtn = btn('', { icon: 'highlighter', cls: 'sm icon ghost', title: 'Highlight selected text', onClick: () => highlightSelection() });
  const toolbar = h('div', { class: 'reader-toolbar' },
    btn('', { icon: 'panel-left', cls: 'sm icon ghost', title: 'Contents', onClick: () => wrap.classList.toggle('nav-open') }),
    btn('', { icon: 'chevron-left', cls: 'sm icon', title: 'Previous section ([)', onClick: () => go(cur - 1) }),
    btn('', { icon: 'chevron-right', cls: 'sm icon', title: 'Next section (])', onClick: () => go(cur + 1) }),
    h('span', { class: 'small muted num', id: 'sec-pos' }), h('span', { class: 'spacer' }),
    doneBtn, bmBtn, hlBtn,
    btn('', { icon: 'sticky-note', cls: 'sm icon ghost', title: 'Add a note on this section (n)', onClick: () => addNote() }),
    btn('', { icon: 'a-arrow-down', cls: 'sm icon ghost', title: 'Smaller text', onClick: () => font(-1) }),
    btn('', { icon: 'a-arrow-up', cls: 'sm icon ghost', title: 'Larger text', onClick: () => font(1) }),
    btn('', { icon: 'settings-2', cls: 'sm icon ghost', title: 'Reading settings', onClick: () => readingSettings() }),
    btn('', { icon: 'scan', cls: 'sm icon ghost', title: 'Focus mode (f)', onClick: () => focus() }),
    btn('', { icon: 'panel-right', cls: 'sm icon ghost', title: 'Learning tools', onClick: () => wrap.classList.toggle('tools-open') }));
  const center = h('section', { class: 'reader-center' }, progressBar, toolbar, doc);

  // ── right: learning tools
  const tools = h('aside', { class: 'reader-tools', 'aria-label': 'Learning tools' });
  const wrap = h('div', { class: 'reader' }, left, center, tools);
  v.append(wrap);

  function drawToc() {
    tocList.replaceChildren(...ch.sections.map((s, i) => {
      const p = prog.map.get(s.id);
      const a = h('a', { href: `#/read/${ch.id}?s=${s.id}`, class: i === cur ? 'on' : '', 'aria-current': i === cur ? 'true' : null, onclick: (e) => { e.preventDefault(); go(i); } }, h('span', { class: `dot ${p?.done ? 'done' : p ? 'seen' : ''}` }), h('span', {}, s.title));
      const subs = i === cur ? (info.sections[i]?.subs || []).slice(0, 30) : [];
      return h('div', {}, a, subs.length ? h('div', { class: 'subs' }, subs.map((t) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); const el = $$('#reader-doc h3, #reader-doc h4, #reader-doc h5').find(x => x.textContent.trim() === t); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, t))) : null);
    }));
  }

  async function drawTools() {
    const p = await user.chapterProgress(ch.id);
    const [m, notes, bms] = await Promise.all([info.kind === 'chapter' ? user.masteryOf(ch.id, ch.group) : null, user.notesOfChapter(ch.id), user.bookmarks()]);
    const rev = (await user.revisions()).find(r => r.id === ch.id);
    const qs = academic.questionsOfChapter(ch.id); const fs = academic.formulasOfChapter(ch.id); const cs = academic.conceptsOfChapter(ch.id);
    const meta = ch.meta || {};
    const sec = ch.sections[cur];
    tools.replaceChildren(
      h('div', { class: 'row nowrap' }, ring(p.pct, `${Math.round(p.pct)}%`), h('div', {}, h('b', {}, 'Chapter progress'), h('div', { class: 'small muted' }, `${p.done} of ${p.total} sections complete`))),
      meta.abc || meta.stars ? h('div', { class: 'row mt-2' }, meta.abc ? h('span', { class: `badge abc-${meta.abc}`, title: meta.abcText }, `ABC ${meta.abc}`) : null, stars(meta.stars), meta.severity ? badge(`Severity ${meta.severity}`, 'outline') : null) : null,
      info.kind === 'chapter' ? toolSec('Mastery', m && m.evidenceCount ? h('div', {}, h('div', { class: 'row' }, badge(m.label, 'gold'), h('span', { class: 'small muted' }, `${m.total}/100 evidence score`)), h('a', { class: 'small', href: '#/mastery', style: { color: 'var(--gold-2)' } }, 'See evidence →')) : h('div', { class: 'small muted' }, m?.level ? `${m.label} — reading only. Mastery needs checkpoints, practice and recalls.` : 'No mastery evidence yet.')) : null,
      info.kind === 'chapter' ? toolSec('Revision status', rev ? h('div', { class: 'small' }, rev.status === 'completed' ? 'Day +14 recall passed — cycle complete.' : `Next recall ${fmtKey(rev.nextDue)} (stage ${rev.stage + 1} of 4)${rev.nextDue <= today() ? ' — due now' : ''}`, h('div', {}, h('a', { href: '#/revision', style: { color: 'var(--gold-2)' } }, 'Open planner →'))) : h('div', {}, h('div', { class: 'small muted' }, 'Scheduled automatically when every section is complete, or now:'), btn('Mark chapter as learned', { cls: 'xs mt-1', icon: 'calendar-plus', onClick: async () => { await user.markLearned(ch.id); toast('Day +1 recall scheduled', 'ok'); drawTools(); } }))) : null,
      cs.length ? toolSec(`Five-level concepts (${cs.length})`, h('div', { class: 'stack', style: { gap: '4px' } }, cs.slice(0, 6).map(c => h('a', { class: 'small', href: `#/learn/${ch.id}/${c.id}` }, '▸ ', c.title)), h('a', { class: 'btn xs', href: `#/learn/${ch.id}` }, icon('layers'), 'Interactive learning'))) : null,
      qs.length ? toolSec(`Related questions (${qs.length})`, h('div', { class: 'stack', style: { gap: '4px' } }, qs.filter(q => q.sectionId === sec.id).slice(0, 6).map(q => h('a', { class: 'small', href: `#/question/${q.id}` }, h('span', { class: 'mono' }, q.id), ' ', q.title)), h('div', { class: 'row' }, h('a', { class: 'btn xs', href: `#/questions?chapter=${ch.id}` }, icon('list-checks'), 'All'), h('a', { class: 'btn xs', href: `#/quiz?chapter=${ch.id}&start=1` }, icon('zap'), 'Chapter quiz')))) : null,
      fs.length ? toolSec(`Formulas (${fs.length})`, h('div', { class: 'stack', style: { gap: '6px' } }, fs.slice(0, 5).map(f => h('a', { class: 'small', href: `#/formulas?f=${f.id}` }, h('div', { style: { fontWeight: 600 } }, f.name), h('div', { class: 'mono muted', style: { fontSize: '11.5px' } }, f.expression.slice(0, 80)))), h('a', { class: 'btn xs', href: `#/formulas?chapter=${ch.id}` }, icon('sigma'), 'Formula sheet'))) : null,
      info.kind === 'chapter' ? h('div', { class: 'mt-2' }, btn(bms.some(b => b.id === 'chapter:' + ch.id) ? 'Chapter bookmarked' : 'Bookmark chapter', { icon: 'bookmark-plus', cls: 'xs' + (bms.some(b => b.id === 'chapter:' + ch.id) ? ' on' : ''), onClick: async () => { await user.toggleBookmark({ type: 'chapter', ref: ch.id, label: ch.title, chapterId: ch.id }); drawTools(); } })) : null,
      toolSec('Bookmarks', (() => { const mine = bms.filter(b => b.chapterId === ch.id); return mine.length ? h('div', { class: 'stack', style: { gap: '4px' } }, mine.map(b => h('a', { class: 'small', href: b.type === 'question' ? `#/question/${b.ref}` : `#/read/${ch.id}?s=${b.sectionId || ''}` }, '★ ', b.label))) : h('div', { class: 'small muted' }, 'Press b to bookmark this section.'); })()),
      toolSec(`My notes (${notes.length})`, notes.length ? h('div', { class: 'stack', style: { gap: '6px' } }, notes.slice(-6).reverse().map(n => h('a', { class: 'small', href: `#/notes?id=${n.id}`, style: { display: 'block', padding: '6px 8px', borderRadius: '8px', background: 'var(--surface)' } }, h('div', { class: 'muted', style: { fontSize: '11px' } }, n.target?.label || ''), n.text.slice(0, 140)))) : h('div', { class: 'small muted' }, 'Press n to write a note on this section.')),
      meta.objectives?.length ? toolSec('Learning objectives', h('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: '12.5px' } }, meta.objectives.map(o => h('li', {}, o)))) : null);
    finish(tools);
  }
  function toolSec(t, body) { return h('div', { class: 'mt-3' }, h('div', { class: 'label-sm', style: { textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: '6px' } }, t), body); }

  let hlTerms = query.hl ? [query.hl] : [];
  async function draw(restoreScroll) {
    const s = ch.sections[cur];
    doc.replaceChildren(h('div', { class: 'sec-meta' }, h('span', { class: 'mono', style: { color: 'var(--gold-2)' } }, `${ch.id} · ${cur + 1}/${ch.sections.length}`), info.paperName ? badge(info.paperName, ch.group === 'G2' ? 'g2' : 'g1') : null),
      h('h1', { class: 'sec-title' }, s.title));
    const content = h('div'); doc.appendChild(content);
    content.appendChild(renderNodes(s.nodes, { indexNodes: true, anchorPrefix: s.id, levelMode, questionCard: (id) => { const q = academic.getQuestion(id); return q ? questionCard(q, { kind: 'bank' }) : h('p', {}, `Missing question ${id}`); } }));
    const hls = (await user.highlightsOf(ch.id)).filter(x => x.sectionId === s.id); applyHighlights(content, hls);
    if (hlTerms.length) markTerms(content, hlTerms);
    doc.appendChild(h('div', { class: 'row', style: { marginTop: '48px', paddingTop: '20px', borderTop: '1px solid var(--border)', fontFamily: 'var(--font-ui)' } },
      cur > 0 ? btn(`← ${ch.sections[cur - 1].title.slice(0, 40)}`, { cls: 'ghost sm', onClick: () => go(cur - 1) }) : null, h('span', { class: 'spacer' }),
      cur < ch.sections.length - 1 ? btn('Complete & continue', { icon: 'arrow-right', cls: 'primary', onClick: async () => { await setDone(true); go(cur + 1); } }) : btn(prog.map.get(s.id)?.done ? 'Section complete' : 'Complete chapter', { icon: 'flag', cls: 'primary', onClick: async () => { await setDone(true); toast(nb.next ? 'Chapter finished. Next chapter is linked on the left.' : 'Finished.', 'ok'); } })));
    $('#sec-pos', toolbar).textContent = `${cur + 1} / ${ch.sections.length}`;
    updateDoneBtn(); drawToc(); drawTools();
    user.isBookmarked('section', `${ch.id}#${s.id}`).then(b => bmBtn.classList.toggle('on', b));
    const p = await user.sectionVisit(ch.id, s.id); prog.map.set(s.id, p);
    await user.setLastPosition({ chapterId: ch.id, sectionId: s.id, scroll: restoreScroll || 0 });
    finish(doc);
    if (restoreScroll) requestAnimationFrame(() => window.scrollTo(0, restoreScroll * (document.documentElement.scrollHeight - innerHeight)));
    else if (location.hash.includes('#q-')) { const id = location.hash.split('#q-')[1]; setTimeout(() => document.getElementById('q-' + id)?.scrollIntoView({ block: 'start' }), 60); }
    else window.scrollTo(0, 0);
    if (hlTerms.length) setTimeout(() => doc.querySelector('mark.hl')?.scrollIntoView({ block: 'center' }), 80);
  }
  function markTerms(root, terms) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const nodes = []; let n; while ((n = walker.nextNode())) nodes.push(n);
    const re = new RegExp(terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    for (const tn of nodes) { if (!re.test(tn.nodeValue)) continue; re.lastIndex = 0; const frag = document.createDocumentFragment(); let last = 0; tn.nodeValue.replace(re, (m, i) => { frag.append(tn.nodeValue.slice(last, i), h('mark', { class: 'hl' }, m)); last = i + m.length; }); frag.append(tn.nodeValue.slice(last)); tn.parentNode.replaceChild(frag, tn); }
  }
  function go(i) { if (i < 0 || i >= ch.sections.length) return; cur = i; hlTerms = []; setQuery({ s: ch.sections[i].id }); draw(); }
  function updateDoneBtn() { const d = prog.map.get(ch.sections[cur].id)?.done; doneBtn.classList.toggle('ok', !!d); doneBtn.querySelector('span').textContent = d ? 'Completed' : 'Mark section complete'; }
  async function setDone(d) { const s = ch.sections[cur]; const p = await user.setSectionDone(ch.id, s.id, d); prog.map.set(s.id, p); updateDoneBtn(); drawToc(); drawTools(); }
  async function toggleDone() { const d = !prog.map.get(ch.sections[cur].id)?.done; await setDone(d); toast(d ? 'Section marked complete' : 'Marked as not complete', 'ok'); }
  async function bookmarkSection() { const s = ch.sections[cur]; const on2 = await user.toggleBookmark({ type: 'section', ref: `${ch.id}#${s.id}`, label: `${ch.title} — ${s.title}`, chapterId: ch.id, sectionId: s.id }); bmBtn.classList.toggle('on', on2); toast(on2 ? 'Section bookmarked' : 'Bookmark removed', 'ok'); drawTools(); }
  async function addNote() { const s = ch.sections[cur]; const t = await promptDialog({ title: 'New note', label: `On: ${s.title}`, multiline: true, placeholder: 'Your own words, a doubt, a revision comment… use #tags' }); if (!t?.trim()) return; const tags = [...t.matchAll(/#([\w-]+)/g)].map(m => m[1]); await user.saveNote({ text: t.trim(), tags, target: { type: 'section', id: `${ch.id}#${s.id}`, chapterId: ch.id, sectionId: s.id, label: `${ch.title} — ${s.title}` } }); toast('Note saved', 'ok'); drawTools(); }
  async function highlightSelection() {
    const sel = window.getSelection(); const text = sel?.toString().trim();
    if (!text || !doc.contains(sel.anchorNode)) { toast('Select some text in the section first, then press Highlight.', 'info'); return; }
    if (text.length > 600) { toast('Please highlight a shorter passage (under 600 characters).', 'warn'); return; }
    const el = sel.anchorNode.parentElement?.closest('[data-ni]'); const ni = el ? +el.dataset.ni : -1;
    await user.addHighlight({ chapterId: ch.id, sectionId: ch.sections[cur].id, ni, text: text.split('\n')[0] }); sel.removeAllRanges(); toast('Highlighted', 'ok'); draw(window.scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
  }
  doc.addEventListener('click', async (e) => { const m = e.target.closest('mark.user-hl'); if (!m) return; if (await confirmDialog({ title: 'Remove highlight?', body: `“${m.textContent.slice(0, 120)}”`, confirm: 'Remove' })) { await user.deleteHighlight(+m.dataset.hid); draw(window.scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)); } });
  async function font(d) { const n = Math.max(14, Math.min(26, getSettings().readSize + d)); await setSetting('readSize', n); }
  function focus() { document.body.classList.toggle('focus-mode'); toast(document.body.classList.contains('focus-mode') ? 'Focus mode — press Esc or f to exit' : 'Focus mode off', 'info'); }
  function readingSettings() {
    import('../app/ui.js').then(({ modal }) => modal((close) => {
      const s = getSettings(); const row = (label, input) => h('div', { class: 'field mt-2' }, h('label', {}, label), input);
      const rng = (k, min, max, step) => h('input', { class: 'range', type: 'range', min, max, step, value: s[k], oninput: (e) => setSetting(k, +e.target.value) });
      return h('div', {}, h('h2', {}, 'Reading settings'), row('Font size', rng('readSize', 14, 26, 1)), row('Line height', rng('readLh', 1.4, 2.1, 0.02)), row('Reading width', rng('readWidth', 560, 1100, 20)),
        row('Five-level explanations', h('div', { class: 'seg' }, ['tabs', 'all'].map(m => h('button', { class: levelMode === m ? 'on' : '', onclick: async (e) => { levelMode = m; await setSetting('x:levelMode', m); $$('.seg button', e.currentTarget.parentElement).forEach(b => b.classList.toggle('on', b === e.currentTarget)); draw(); } }, m === 'tabs' ? 'One level at a time' : 'All levels expanded')))),
        row('Theme', h('div', { class: 'seg' }, ['dark', 'light'].map(t => h('button', { class: s.theme === t ? 'on' : '', onclick: async () => { await setSetting('theme', t); } }, t === 'dark' ? 'Night (navy)' : 'Light reading')))),
        h('div', { class: 'foot' }, btn('Done', { cls: 'primary', onClick: () => close() })));
    }, { label: 'Reading settings' }));
  }
  // in-chapter / document search
  const doSearch = debounce(async () => {
    const q = searchIn.value.trim(); searchRes.replaceChildren(); if (q.length < 2) { tocList.hidden = false; return; }
    tocList.hidden = true; const terms = q.toLowerCase().split(/\s+/);
    let hits = [];
    if (scopeSel.value === 'chapter') {
      ch.sections.forEach((s, i) => { const txt = s.nodes.map(n => JSON.stringify(n)).join(' ').replace(/"[a-z]{1,3}":/g, ' ').replace(/[{}\[\]",]/g, ' '); const low = txt.toLowerCase(); if (terms.every(t => low.includes(t)) || s.title.toLowerCase().includes(q.toLowerCase())) { const p = low.indexOf(terms[0]); hits.push({ i, title: s.title, snip: txt.slice(Math.max(0, p - 50), p + 90).replace(/\s+/g, ' ') }); } });
      searchRes.append(h('div', { class: 'small muted' }, `${hits.length} section${hits.length === 1 ? '' : 's'} in this chapter`), ...hits.slice(0, 40).map(x => h('a', { class: 'result', href: '#', onclick: (e) => { e.preventDefault(); cur = x.i; hlTerms = [q]; setQuery({ s: ch.sections[x.i].id }); draw(); } }, h('div', { class: 'rt small' }, highlightText(x.title, terms)), h('div', { class: 'rx', style: { fontSize: '11.5px' } }, highlightText('…' + x.snip + '…', terms)))));
    } else {
      const r = await searchContent({ q, group: scopeSel.value === 'doc' ? ch.group : undefined, limit: 40 });
      searchRes.append(h('div', { class: 'small muted' }, `${r.total} matches`), ...r.results.map(x => { const [cid, sid] = x.id.split('#'); const href = x.k === 'question' ? `#/question/${x.id.slice(2)}` : x.k === 'mock' ? `#/mock/${x.id.split(':')[1]}` : `#/read/${cid}?s=${sid}&hl=${encodeURIComponent(q)}`; return h('a', { class: 'result', href }, h('div', { class: 'rt small' }, highlightText(x.ti, terms)), h('div', { class: 'rs', style: { fontSize: '11px' } }, x.ch), h('div', { class: 'rx', style: { fontSize: '11.5px' } }, highlightText(x.snip, terms))); }));
    }
  }, 220);
  searchIn.addEventListener('input', doSearch); scopeSel.addEventListener('change', doSearch);

  // scroll → progress + saved position
  const onScroll = debounce(() => { const max = document.documentElement.scrollHeight - innerHeight; const pctv = max > 0 ? window.scrollY / max : 0; progressBar.firstChild.style.width = `${Math.round(pctv * 100)}%`; user.setLastPosition({ chapterId: ch.id, sectionId: ch.sections[cur].id, scroll: pctv }); }, 150);
  window.addEventListener('scroll', onScroll, { passive: true }); onCleanup(() => window.removeEventListener('scroll', onScroll));
  const offKey = (e) => { const k = e.detail.key; if (k === '[') go(cur - 1); else if (k === ']') go(cur + 1); else if (k === 'b') bookmarkSection(); else if (k === 'n') { e.detail.preventDefault(); addNote(); } else if (k === 'f') focus(); };
  document.addEventListener('cam:key', offKey); onCleanup(() => document.removeEventListener('cam:key', offKey));
  onCleanup(on('settings', ({ k }) => { if (k === 'theme') location.reload(); }));
  onCleanup(() => document.body.classList.remove('focus-mode'));

  let restore = 0;
  if (query.resume) { const lp = await user.getLastPosition(); if (lp?.chapterId === ch.id && lp.sectionId === ch.sections[cur].id) restore = lp.scroll || 0; }
  await draw(restore);
}
