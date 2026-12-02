// CA MASTERY bootstrap: database → academic import → shell → router.
import * as db from '../database/db.js';
import { h, $, $$, icon, refreshIcons, toast, modal, btn, highlightText, debounce, esc } from './ui.js';
import * as router from './router.js';
import { loadSettings, setSetting, getSettings, on } from './state.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import * as search from '../services/search.js';
import { destroyAll } from '../components/charts.js';
import { today } from '../engines/dates.js';
import { MODULES, registerRoutes } from '../modules/index.js';

const cleanups = [];
export function onCleanup(fn) { cleanups.push(fn); }
function runCleanups() { while (cleanups.length) { try { cleanups.pop()(); } catch (e) { console.error(e); } } destroyAll(); }

let viewEl, crumbsEl;
export function mount({ crumbs = [], cls = '', title } = {}) {
  runCleanups();
  viewEl.className = `view ${cls}`; viewEl.replaceChildren();
  crumbsEl.replaceChildren(...crumbs.flatMap((c, i) => [i ? h('span', { class: 'sep' }, '/') : null, c.href ? h('a', { href: '#' + c.href }, c.label) : h('b', {}, c.label)]));
  document.title = `${title || crumbs[crumbs.length - 1]?.label || 'CA MASTERY'} · CA MASTERY`;
  const path = router.currentRoute()?.path || '';
  $$('.nav a, .bottom-nav a').forEach(a => a.classList.toggle('active', MODULES.find(m => m.href === a.getAttribute('href').slice(1))?.match?.test(path) || false));
  document.body.classList.remove('nav-open');
  window.scrollTo(0, 0);
  return viewEl;
}
export const view = () => viewEl;
export function finish(root = viewEl) { refreshIcons(root); }

function shell() {
  const nav = h('nav', { class: 'nav', 'aria-label': 'Primary' });
  let lastSection = null;
  for (const m of MODULES) {
    if (m.section !== lastSection) { nav.appendChild(h('div', { class: 'nav-label' }, m.section)); lastSection = m.section; }
    nav.appendChild(h('a', { href: '#' + m.href, title: m.label }, icon(m.icon), h('span', {}, m.label), m.badge ? h('span', { class: 'badge', 'data-badge': m.id, hidden: true }) : null));
  }
  const timerBtn = h('button', { class: 'btn ghost sm', id: 'timer-btn', title: 'Study timer — active time today and focus sessions', onclick: () => timerDialog() }, icon('timer'), h('span', { id: 'timer-label' }, '0m today'));
  const app = h('div', { class: 'app' },
    h('aside', { class: 'sidebar', 'aria-label': 'Sidebar' },
      h('a', { class: 'brand', href: '#/dashboard' }, h('div', { class: 'brand-mark' }, 'CA'), h('div', {}, h('div', { class: 'brand-name' }, 'CA MASTERY'), h('div', { class: 'brand-sub' }, 'Intermediate · January 2027'))),
      nav,
      h('div', { class: 'sidebar-foot' }, h('div', { class: 'row' }, h('span', { class: 'badge g1' }, 'Group I'), h('span', { class: 'badge g2' }, 'Group II'), h('span', { class: 'badge outline', id: 'net-status' }, navigator.onLine ? 'Online' : 'Offline')), h('div', {}, 'Local-first · your data stays on this device'), h('a', { href: '#/audit', class: 'muted' }, 'Academic coverage audit →'))),
    h('div', { class: 'scrim', onclick: () => document.body.classList.remove('nav-open') }),
    h('div', { class: 'main' },
      h('header', { class: 'topbar' },
        btn('', { icon: 'menu', cls: 'ghost icon menu-btn', title: 'Open navigation', onClick: () => document.body.classList.toggle('nav-open') }),
        crumbsEl = h('div', { class: 'crumbs' }),
        h('div', { class: 'topbar-actions' },
          h('button', { class: 'search-trigger', onclick: () => openPalette(), 'aria-label': 'Search everything (Ctrl+K)' }, icon('search'), h('span', {}, 'Search papers, IDs, formulas, notes…'), h('kbd', {}, 'Ctrl K')),
          timerBtn,
          btn('', { icon: 'keyboard', cls: 'ghost icon', title: 'Keyboard shortcuts (?)', onClick: shortcutsHelp }),
          btn('', { icon: getSettings().theme === 'light' ? 'moon' : 'sun', cls: 'ghost icon', title: 'Toggle light / dark reading theme', attrs: { id: 'theme-btn' }, onClick: async () => { await setSetting('theme', getSettings().theme === 'light' ? 'dark' : 'light'); location.reload(); } }))),
      h('main', { id: 'main', tabindex: '-1' }, viewEl = h('div', { class: 'view' }))),
    h('nav', { class: 'bottom-nav', 'aria-label': 'Quick navigation' }, MODULES.filter(m => m.mobile).map(m => h('a', { href: '#' + m.href }, icon(m.icon), h('span', {}, m.short || m.label)))));
  document.body.replaceChildren(h('a', { class: 'skip-link', href: '#main' }, 'Skip to content'), app);
  refreshIcons(document.body);
  const updTimer = async () => {
    const f = await user.getFocus();
    if (f) { const left = f.start + f.minutes * 60000 - Date.now(); if (left <= 0) { await user.endFocus(true); toast(`Focus session complete — ${f.minutes} minutes. Take a short break.`, 'ok', 7000); return; } const m = Math.floor(left / 60000), s2 = Math.floor((left % 60000) / 1000); $('#timer-label').textContent = `Focus ${m}:${String(s2).padStart(2, '0')}`; timerBtn.classList.add('on'); return; }
    const s = await user.sessionOn(today()); const min = Math.round((s?.seconds || 0) / 60); $('#timer-label').textContent = (user.isTimerPaused() ? 'Paused · ' : '') + (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m today` : `${min}m today`); timerBtn.classList.toggle('on', !user.isTimerPaused());
  };
  on('tick', updTimer); on('timer', updTimer); updTimer(); setInterval(async () => { if (await user.getFocus()) updTimer(); }, 1000);
  window.addEventListener('online', () => { $('#net-status').textContent = 'Online'; }); window.addEventListener('offline', () => { $('#net-status').textContent = 'Offline'; toast('You are offline — CA MASTERY keeps working from local data.', 'info'); });
  updateBadges(); on('revision', updateBadges); on('mistake', updateBadges);
}
async function updateBadges() {
  const t = today(); const revs = await user.revisions(); const due = revs.filter(r => r.status !== 'completed' && r.nextDue && r.nextDue <= t).length;
  const mis = (await user.mistakes()).filter(m => m.status === 'open').length;
  const set = (id, n) => { const b = $(`[data-badge="${id}"]`); if (b) { b.hidden = !n; b.textContent = n; b.className = `badge ${id === 'revision' ? 'gold' : 'bad'}`; } };
  set('revision', due); set('mistakes', mis);
}

// ───────── Global search palette ─────────
export async function openPalette(initial = '') {
  if ($('.palette')) return;
  let sel = 0, items = [], kind = '';
  const input = h('input', { type: 'search', placeholder: 'Search all six papers, question IDs (e.g. AA-13-02), formulas, glossary, notes…', value: initial, 'aria-label': 'Search', autocomplete: 'off' });
  const results = h('div', { class: 'palette-results', role: 'listbox' });
  const tabs = h('div', { class: 'palette-tabs' }, [['', 'All'], ['section', 'Chapters'], ['question', 'Questions'], ['formulas', 'Formulas'], ['glossary', 'Glossary'], ['notes', 'My notes'], ['guide', 'Guides & plans'], ['mock', 'Mock MCQs']].map(([k, l]) => h('button', { class: `chip ${k === kind ? 'on' : ''}`, type: 'button', onclick: (e) => { kind = k; $$('.palette-tabs .chip').forEach(c => c.classList.remove('on')); e.currentTarget.classList.add('on'); run(); } }, l)));
  const status = h('span', {});
  const { close } = modal((close) => h('div', {}, ), { cls: 'palette-host', label: 'Search' });
  const host = $('.palette-host'); host.className = 'palette'; host.removeAttribute('tabindex');
  host.replaceChildren(h('div', { class: 'palette-input' }, icon('search'), input, h('kbd', {}, 'Esc')), tabs, results, h('div', { class: 'palette-foot' }, h('span', {}, '↑↓ move'), h('span', {}, '↵ open'), status));
  refreshIcons(host);
  const go = (it) => { if (!it) return; search.pushHistory(input.value.trim()); close(); router.navigate(it.href); };
  const render = (terms) => {
    results.replaceChildren(); items.forEach((it, i) => {
      const el = h('a', { class: `result ${i === sel ? 'sel' : ''}`, href: '#' + it.href, role: 'option', onclick: (e) => { e.preventDefault(); go(it); } },
        h('div', { class: 'rt' }, icon(it.icon), highlightText(it.title, terms), it.badge ? h('span', { class: `badge ${it.badgeCls || ''}` }, it.badge) : null), it.sub ? h('div', { class: 'rs' }, it.sub) : null, it.snip ? h('div', { class: 'rx' }, highlightText(it.snip, terms)) : null);
      results.appendChild(el);
    });
    if (!items.length && input.value.trim()) results.appendChild(h('div', { class: 'empty' }, h('h3', {}, 'No results'), h('p', {}, 'Try fewer words, a question ID like CMA-02-01, or another tab.')));
    refreshIcons(results);
  };
  const run = debounce(async () => {
    const q = input.value.trim(); const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!q) { const hist = await search.history(); items = hist.map(x => ({ title: x, icon: 'history', href: '/search?q=' + encodeURIComponent(x), sub: 'Recent search' })); sel = 0; render([]); status.textContent = hist.length ? 'Recent searches' : ''; return; }
    const r = await search.searchAll(q, { kind: kind || undefined });
    items = [];
    if (r.exact) items.push({ title: `${r.exact.id} — ${r.exact.title}`, icon: 'hash', href: `/question/${r.exact.id}`, sub: `Exact question ID · ${r.exact.chapterTitle}`, badge: 'ID match', badgeCls: 'gold' });
    for (const c of r.content.slice(0, 40)) {
      if (r.exact && c.id === 'q:' + r.exact.id) continue;
      if (c.k === 'question') items.push({ title: c.ti, icon: 'circle-help', href: `/question/${c.id.slice(2)}`, sub: c.ch, snip: c.snip, badge: c.g === 'G1' ? 'Group I' : 'Group II', badgeCls: c.g === 'G1' ? 'g1' : 'g2' });
      else if (c.k === 'mock') { const [, mid, n] = c.id.split(':'); items.push({ title: c.ti, icon: 'file-clock', href: `/mock/${mid}`, sub: c.ch, snip: c.snip }); }
      else { const [ch, s] = c.id.split('#'); items.push({ title: c.ti, icon: c.k === 'guide' ? 'map' : 'book-open', href: `/read/${ch}?s=${s}&hl=${encodeURIComponent(q)}`, sub: c.ch, snip: c.snip, badge: c.g === 'G1' ? 'Group I' : 'Group II', badgeCls: c.g === 'G1' ? 'g1' : 'g2' }); }
    }
    for (const f of r.formulas.slice(0, 10)) items.push({ title: f.name, icon: 'sigma', href: `/formulas?f=${encodeURIComponent(f.id)}`, sub: `Formula · ${f.chapterTitle}`, snip: f.expression });
    for (const g of r.glossary.slice(0, 8)) items.push({ title: g.term, icon: 'book-a', href: `/formulas?tab=glossary&q=${encodeURIComponent(g.term)}`, sub: 'Glossary', snip: g.meaning });
    for (const n of r.notes.slice(0, 8)) items.push({ title: n.target?.label || 'Personal note', icon: 'sticky-note', href: `/notes?id=${n.id}`, sub: 'My note', snip: n.text.slice(0, 160) });
    sel = 0; render(terms); status.textContent = `${r.total ?? 0} content matches · ${r.ms} ms · searched locally`;
  }, 120);
  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); render(input.value.toLowerCase().split(/\s+/)); results.children[sel]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(input.value.toLowerCase().split(/\s+/)); results.children[sel]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[sel]) go(items[sel]); else if (input.value.trim()) { close(); router.navigate('/search?q=' + encodeURIComponent(input.value.trim())); } }
  });
  setTimeout(() => input.focus(), 30); run();
}

async function timerDialog() {
  const [s, f, log] = await Promise.all([user.sessionOn(today()), user.getFocus(), user.focusLog()]);
  const todays = log.filter(x => x.date === today());
  modal((close) => h('div', {}, h('h2', {}, 'Study timer'),
    h('p', { class: 'small muted' }, `Active study time today: ${Math.round((s?.seconds || 0) / 60)} min. It counts only while this tab is visible and you interacted in the last 2 minutes.`),
    h('div', { class: 'row mt-1' }, btn(user.isTimerPaused() ? 'Resume tracking' : 'Pause tracking', { icon: user.isTimerPaused() ? 'play' : 'pause', cls: 'sm', onClick: () => { user.setTimerPaused(!user.isTimerPaused()); close(); } })),
    h('div', { class: 'divider' }),
    h('b', {}, 'Focus session'),
    f ? h('div', { class: 'stack mt-1' }, h('p', { class: 'small' }, `Running: ${f.minutes}-minute session started ${new Date(f.start).toLocaleTimeString()}.`), h('div', { class: 'row' }, btn('End session now', { icon: 'square', cls: 'sm danger', onClick: async () => { const r = await user.endFocus(false); toast(`Session ended after ${r.actualMin} min`, 'info'); close(); } })))
      : h('div', { class: 'row mt-1' }, [25, 50, 90].map(m => btn(`${m} min`, { icon: 'play', cls: 'sm', onClick: async () => { await user.startFocus(m); toast(`${m}-minute focus session started`, 'ok'); close(); } }))),
    h('p', { class: 'small muted mt-1' }, `Today: ${todays.filter(x => x.completed).length} completed, ${todays.filter(x => !x.completed).length} ended early · total ${todays.reduce((a, x) => a + x.actualMin, 0)} focused minutes.`),
    h('div', { class: 'foot' }, btn('Close', { cls: 'primary', onClick: () => close() }))), { label: 'Study timer' });
}

export function shortcutsHelp() {
  const rows = [['Ctrl K  or  /', 'Search everything'], ['g then d / l / q / m / r / a', 'Go to Dashboard / Library / Questions / Mocks / Revision / Analytics'], ['f', 'Focus mode (reader)'], ['[  ]', 'Previous / next section (reader)'], ['b', 'Bookmark current section (reader)'], ['n', 'New note on current section (reader)'], ['j  k', 'Next / previous question (quiz & exam)'], ['Esc', 'Close dialogs, leave focus mode'], ['?', 'This help']];
  modal((close) => h('div', {}, h('h2', {}, 'Keyboard shortcuts'), h('table', { class: 'dtable' }, h('tbody', {}, rows.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v))))), h('div', { class: 'foot' }, btn('Close', { cls: 'primary', onClick: () => close() }))), { label: 'Keyboard shortcuts' });
}

function shortcuts() {
  let gPending = 0;
  document.addEventListener('keydown', (e) => {
    user.noteActivity();
    const tag = (e.target.tagName || '').toLowerCase(); const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || $('.overlay')) return;
    if (e.key === '/') { e.preventDefault(); openPalette(); return; }
    if (e.key === '?') { shortcutsHelp(); return; }
    if (e.key === 'Escape' && document.body.classList.contains('focus-mode')) { document.body.classList.remove('focus-mode'); return; }
    if (e.key === 'g') { gPending = Date.now(); return; }
    if (gPending && Date.now() - gPending < 1200) {
      const map = { d: '/dashboard', l: '/library', q: '/questions', m: '/mocks', r: '/revision', a: '/analytics', s: '/settings', n: '/notes', f: '/formulas' };
      gPending = 0; if (map[e.key]) { router.navigate(map[e.key]); return; }
    }
    document.dispatchEvent(new CustomEvent('cam:key', { detail: e }));
  });
  ['pointerdown', 'scroll', 'input'].forEach(ev => document.addEventListener(ev, () => user.noteActivity(), { passive: true }));
}

async function firstRunImport() {
  const overlay = h('div', { class: 'overlay', style: { background: 'var(--bg)' } }, h('div', { class: 'dialog', style: { textAlign: 'center' } },
    h('div', { class: 'brand-mark', style: { margin: '0 auto 14px', width: '46px', height: '46px', fontSize: '17px' } }, 'CA'), h('h2', {}, 'Preparing CA MASTERY'),
    h('p', { class: 'body', id: 'imp-label' }, 'Importing the Group I and Group II academic libraries into this device’s local database…'),
    h('div', { class: 'bar mt-2' }, h('i', { id: 'imp-bar', style: { width: '2%' } })), h('p', { class: 'small muted mt-1', id: 'imp-count' }, '')));
  document.body.appendChild(overlay);
  try {
    const r = await academic.ensureImported(({ done, total, label }) => { $('#imp-bar').style.width = `${Math.round(done / total * 100)}%`; $('#imp-count').textContent = `${done} / ${total} · ${label}`; });
    return r;
  } finally { overlay.remove(); }
}

async function boot() {
  try {
    await db.open();
    await loadSettings();
    const imp = await firstRunImport();
    await academic.init();
    shell(); shortcuts(); registerRoutes(router);
    router.fallback(() => { const v = mount({ crumbs: [{ label: 'Not found' }] }); v.append(h('div', { class: 'empty' }, icon('compass'), h('h3', {}, 'Page not found'), h('a', { class: 'btn', href: '#/dashboard' }, 'Go to dashboard'))); finish(); });
    user.startHeartbeat();
    search.warm();
    await router.start();
    if (imp.imported) toast('Academic library imported to local storage. Everything now works offline.', 'ok', 5000);
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      fetch('./precache.json', { cache: 'no-store' }).then(r => r.json()).catch(() => ({ version: 'dev' })).then(pc => navigator.serviceWorker.register('./service-worker.js?v=' + pc.version)).then(reg => { reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('A new version is ready — reload to update.', 'info', 6000); }); }); }).catch(err => console.warn('Service worker registration failed', err));
    }
  } catch (err) {
    console.error(err);
    document.body.replaceChildren(h('div', { class: 'view' }, h('div', { class: 'notice bad' }, h('div', {}, h('b', {}, 'CA MASTERY could not start. '), esc(err.message || String(err)), h('p', { class: 'mt-1' }, 'Make sure the app is opened through the local server (npm start) and that browser storage is not disabled for localhost.')))));
  }
}
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Something went wrong: ' + (e.reason?.message || e.reason), 'bad', 6000); });
boot();
