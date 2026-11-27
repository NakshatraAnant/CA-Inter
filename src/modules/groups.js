// Groups & Subjects explorer — chapter inventories exactly as extracted from the source documents.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, card, bar, badge, stars, empty, fmtNum, debounce } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { questionStatus } from '../engines/analytics-engine.js';
import { today, fmtKey } from '../engines/dates.js';
import { navigate, setQuery } from '../app/router.js';

export async function renderGroups() {
  const v = mount({ crumbs: [{ label: 'Groups & Subjects' }] });
  const cat = academic.getCatalog(); const prog = await user.allProgress();
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'CA Intermediate · January 2027'), h('h1', {}, 'Groups & Subjects'), h('div', { class: 'sub' }, 'Both groups, all six papers. Chapter inventories, ratings and question counts are taken directly from the two source documents.'))));
  v.append(h('div', { class: 'grid cols-2' }, cat.groups.map(g => groupCard(g, prog))));
  finish();
}

function groupCard(g, prog) {
  const cls = g.id === 'G1' ? 'g1' : 'g2';
  let done = 0, total = 0; g.papers.forEach(p => p.chapters.forEach(c => { total += c.sections.length; done += Math.min(c.sections.length, prog.get(c.id)?.done || 0); }));
  return h('a', { class: `card link ${cls}`, href: `#/group/${g.id}` },
    h('div', { class: 'row' }, h('span', { class: `badge ${cls}` }, g.name), h('span', { class: 'small muted' }, `${g.source.pages} pages · ${fmtNum(g.source.words)} words`)),
    h('h2', { style: { fontSize: '18px', margin: '10px 0 4px' } }, g.title.replace(/^CA Intermediate January 2027 — /, '')),
    h('div', { class: 'muted small' }, g.source.file),
    h('div', { class: 'stack mt-2' }, g.papers.map(p => h('div', { class: 'row nowrap' }, h('span', { class: `badge ${cls}` }, `Paper ${p.no}`), h('span', { class: 'grow', style: { flex: 1 } }, p.name), h('span', { class: 'small muted' }, `${p.chapters.length} chapters`)))),
    h('div', { class: 'mt-2' }, bar(total ? done / total * 100 : 0, cls), h('div', { class: 'small muted mt-1' }, `${Math.round(total ? done / total * 100 : 0)}% of sections completed`)));
}

export async function renderGroup({ params }) {
  const g = academic.groupOf(params.gid); if (!g) return navigate('/groups');
  const v = mount({ crumbs: [{ label: 'Groups & Subjects', href: '/groups' }, { label: g.name }] });
  const cls = g.id === 'G1' ? 'g1' : 'g2'; const prog = await user.allProgress();
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, g.name), h('h1', {}, g.title.replace(/^CA Intermediate January 2027 — /, '')), h('div', { class: 'sub' }, `Source: ${g.source.file} · ${g.source.pages} pages`))));
  v.append(h('div', { class: 'grid cols-3' }, g.papers.map(p => {
    const qn = academic.allQuestions().filter(q => q.paper === p.id).length;
    let done = 0, total = 0; p.chapters.forEach(c => { total += c.sections.length; done += Math.min(c.sections.length, prog.get(c.id)?.done || 0); });
    return h('a', { class: `card link ${cls}`, href: `#/paper/${p.id}` }, h('div', { class: 'row' }, h('span', { class: `badge ${cls}` }, `Paper ${p.no}`), p.subjects.length > 1 ? p.subjects.map(s => badge(s.id, 'outline')) : null),
      h('h2', { style: { fontSize: '17px', margin: '10px 0' } }, p.name),
      h('dl', { class: 'kv' }, h('dt', {}, 'Chapters / units'), h('dd', {}, p.chapters.length), h('dt', {}, 'Practice questions'), h('dd', {}, qn), h('dt', {}, 'Mock papers'), h('dd', {}, academic.allMocks().filter(m => m.paper === p.id).length), h('dt', {}, 'Five-level concepts'), h('dd', {}, p.chapters.reduce((a, c) => a + c.concepts.length, 0))),
      h('div', { class: 'mt-2' }, bar(total ? done / total * 100 : 0, cls)));
  })));
  v.append(h('h2', { class: 'mt-4', style: { fontSize: '15px', marginBottom: '12px' } }, 'Foundation, strategy and appendices (from the source)'), h('div', { class: 'grid cols-3' }, g.guides.map(gd => h('a', { class: 'card link tight', href: `#/read/${gd.id}` }, h('div', { class: 'row nowrap' }, icon('map'), h('b', {}, gd.title)), h('div', { class: 'small muted mt-1' }, `${gd.sections.length} sections`)))),
    g.challengeBank ? h('a', { class: 'card link tight mt-2', href: `#/read/${g.challengeBank.id}`, style: { display: 'block' } }, h('div', { class: 'row' }, icon('swords'), h('b', {}, g.challengeBank.title), badge(`${g.challengeBank.questionCount} questions`, 'gold'))) : null);
  finish();
}

export async function renderPaper({ params, query }) {
  const p = academic.paperOf(params.pid); if (!p) return navigate('/groups');
  const g = academic.groupOf(p.group); const cls = g.id === 'G1' ? 'g1' : 'g2';
  const v = mount({ crumbs: [{ label: 'Groups & Subjects', href: '/groups' }, { label: g.name, href: `/group/${g.id}` }, { label: `Paper ${p.no}` }], title: p.name });
  const [prog, attempts, revs, bms, mast] = await Promise.all([user.allProgress(), user.attempts(), user.revisions(), user.bookmarkSet(), user.masteryAll()]);
  const qst = questionStatus(attempts); const revMap = new Map(revs.map(r => [r.id, r]));
  const rows = p.chapters.map(c => {
    const qs = academic.questionsOfChapter(c.id); const att = qs.filter(q => qst.has(q.id)); const wrong = qs.filter(q => qst.get(q.id)?.last === 'incorrect').length;
    const pr = prog.get(c.id); const pct = c.sections.length ? Math.min(100, (pr?.done || 0) / c.sections.length * 100) : 0;
    return { c, qs: qs.length, attempted: att.length, wrong, pct, rev: revMap.get(c.id), bm: bms.has(`chapter:${c.id}`), m: mast.get(c.id) };
  });
  const state = { q: query.q || '', sort: query.sort || 'order', abc: query.abc || '', stars: query.stars || '', status: query.status || '', subject: query.subject || '' };
  const head = h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, `${g.name} · Paper ${p.no}`), h('h1', {}, p.name), h('div', { class: 'sub' }, `${p.chapters.length} chapters/units · ${rows.reduce((a, r) => a + r.qs, 0)} practice questions · subjects: ${p.subjects.map(s => s.name).join(', ')}`)),
    h('div', { class: 'actions' }, btn('Paper quiz', { icon: 'zap', onClick: () => navigate(`/quiz?paper=${p.id}`) }), btn('Mock papers', { icon: 'file-clock', onClick: () => navigate(`/mocks?paper=${p.id}`) }), btn('Questions', { icon: 'list-checks', cls: 'primary', onClick: () => navigate(`/questions?paper=${p.id}`) })));
  v.append(head);
  if (p.intro?.length) v.append(h('details', { class: 'card tight', style: { marginBottom: '16px' } }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, `About this part — ${p.part || p.name}`), h('div', { class: 'doc', style: { padding: '12px 0 0', maxWidth: 'none' } }, (await import('../components/content.js')).renderNodes(p.intro.slice(1)))));
  const input = h('input', { class: 'input', placeholder: 'Search chapters…', value: state.q, 'aria-label': 'Search chapters' });
  const sel = (key, label, opts) => h('div', { class: 'field' }, h('label', {}, label), h('select', { class: 'select', onchange: (e) => { state[key] = e.target.value; draw(); } }, opts.map(([v2, l]) => h('option', { value: v2, selected: state[key] === v2 }, l))));
  v.append(h('div', { class: 'card tight', style: { marginBottom: '16px' } }, h('div', { class: 'filters' },
    h('div', { class: 'field', style: { flex: '2 1 240px' } }, h('label', {}, 'Search'), input),
    p.subjects.length > 1 ? sel('subject', 'Subject', [['', 'All'], ...p.subjects.map(s => [s.id, s.name])]) : null,
    sel('abc', 'ABC category', [['', 'All'], ['A', 'A'], ['B', 'B'], ['C', 'C']]), sel('stars', 'Priority', [['', 'All'], ['3', '★★★'], ['2', '★★'], ['1', '★']]),
    sel('status', 'Show', [['', 'All chapters'], ['notstarted', 'Not started'], ['inprogress', 'In progress'], ['complete', 'Completed'], ['weak', 'Weak (wrong answers)'], ['bookmarked', 'Bookmarked']]),
    sel('sort', 'Sort', [['order', 'Source order'], ['priority', 'Priority (stars, ABC)'], ['completion', 'Completion'], ['mastery', 'Mastery'], ['questions', 'Question count']]))));
  const list = h('div', { class: 'stack' }); v.append(list);
  input.addEventListener('input', debounce(() => { state.q = input.value; draw(); }, 150));
  function draw() {
    setQuery(state);
    let r = rows.filter(x => (!state.q || x.c.title.toLowerCase().includes(state.q.toLowerCase())) && (!state.abc || x.c.meta.abc === state.abc) && (!state.stars || String(x.c.meta.stars) === state.stars) && (!state.subject || x.c.subject === state.subject));
    if (state.status === 'notstarted') r = r.filter(x => !prog.get(x.c.id)); if (state.status === 'inprogress') r = r.filter(x => prog.get(x.c.id) && x.pct < 100); if (state.status === 'complete') r = r.filter(x => x.pct >= 100); if (state.status === 'weak') r = r.filter(x => x.wrong > 0); if (state.status === 'bookmarked') r = r.filter(x => x.bm);
    const abcRank = { A: 3, B: 2, C: 1 };
    if (state.sort === 'priority') r.sort((a, b) => (b.c.meta.stars || 0) - (a.c.meta.stars || 0) || (abcRank[b.c.meta.abc] || 0) - (abcRank[a.c.meta.abc] || 0));
    if (state.sort === 'completion') r.sort((a, b) => b.pct - a.pct); if (state.sort === 'mastery') r.sort((a, b) => (b.m?.total || 0) - (a.m?.total || 0)); if (state.sort === 'questions') r.sort((a, b) => b.qs - a.qs);
    list.replaceChildren(...(r.length ? r.map(x => chapterRow(x, cls)) : [empty('search-x', 'No chapters match', 'Clear a filter to see more chapters.')]));
    finish(list);
  }
  draw(); finish();
}

function chapterRow({ c, qs, attempted, wrong, pct, rev, bm, m }, cls) {
  const meta = c.meta;
  const due = rev?.nextDue ? (rev.nextDue <= today() ? h('span', { class: 'badge gold' }, `Revision due ${fmtKey(rev.nextDue, { day: 'numeric', month: 'short' })}`) : h('span', { class: 'badge outline' }, `Next revision ${fmtKey(rev.nextDue, { day: 'numeric', month: 'short' })}`)) : rev?.status === 'completed' ? badge('Revision cycle complete', 'ok') : null;
  return h('div', { class: `card tight ${cls}` },
    h('div', { class: 'row', style: { alignItems: 'flex-start' } },
      h('div', { style: { flex: '1 1 360px', minWidth: 0 } },
        h('div', { class: 'row' }, h('span', { class: 'mono small', style: { color: 'var(--gold-2)' } }, c.id), meta.abc ? h('span', { class: `badge abc-${meta.abc}`, title: meta.abcText || '' }, `ABC: ${meta.abc}`) : null, stars(meta.stars), meta.severity ? h('span', { class: 'badge outline', title: meta.severityText || '' }, `Severity: ${meta.severity}`) : null, bm ? icon('bookmark-check') : null, due),
        h('a', { href: `#/read/${c.id}`, style: { display: 'block', fontWeight: 650, fontSize: '15px', margin: '6px 0 4px' } }, c.title),
        meta.icaiModule ? h('div', { class: 'small muted' }, `ICAI module: ${meta.icaiModule}`) : null,
        meta.prerequisites ? h('div', { class: 'small muted clamp-2', title: meta.prerequisites }, `Prerequisites: ${meta.prerequisites}`) : null,
        meta.marksHistory ? h('div', { class: 'small muted clamp-2', title: meta.marksHistory }, `Marks history (source, secondary tagging): ${meta.marksHistory}`) : null),
      h('div', { style: { flex: '0 1 300px', minWidth: '220px' } },
        h('dl', { class: 'kv' }, h('dt', {}, 'Sections'), h('dd', {}, c.sections.length), h('dt', {}, 'Worked examples'), h('dd', {}, c.worked), h('dt', {}, 'Practice questions'), h('dd', {}, `${qs}${attempted ? ` · ${attempted} attempted` : ''}${wrong ? ` · ${wrong} wrong` : ''}`), h('dt', {}, 'Mastery'), h('dd', {}, m && m.level ? `${m.label} (${m.total}/100)` : 'No evidence yet')),
        h('div', { class: 'mt-1' }, bar(pct, pct >= 100 ? 'ok' : cls), h('div', { class: 'row mt-1' }, h('span', { class: 'small muted' }, `${Math.round(pct)}% read`), h('span', { class: 'spacer' }),
          h('a', { class: 'btn xs', href: `#/read/${c.id}` }, icon('book-open'), 'Read'), c.concepts.length ? h('a', { class: 'btn xs', href: `#/learn/${c.id}` }, icon('layers'), 'Learn') : null, qs ? h('a', { class: 'btn xs', href: `#/questions?chapter=${c.id}` }, icon('list-checks'), 'Practise') : null)))));
}
