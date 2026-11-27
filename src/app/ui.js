// Small DOM toolkit: element builder, icons, toasts, dialogs, formatting.
// Native append/prepend/replaceChildren stringify null ("null"); conditional rendering relies on nulls being skipped.
for (const m of ['append', 'prepend', 'replaceChildren']) {
  for (const proto of [Element.prototype, DocumentFragment.prototype]) {
    const orig = proto[m];
    proto[m] = function (...nodes) { return orig.apply(this, nodes.flat(Infinity).filter(n => n != null && n !== false)); };
  }
}
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}
export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Lucide icons (bundled locally). icon('name') returns an <i data-lucide> placeholder that refreshIcons() converts.
export function icon(name, cls = '') { const i = document.createElement('i'); i.setAttribute('data-lucide', name); if (cls) i.className = cls; i.setAttribute('aria-hidden', 'true'); return i; }
export function refreshIcons(root = document) { if (window.lucide) window.lucide.createIcons({ attrs: { 'stroke-width': 1.9 }, nameAttr: 'data-lucide', root }); }

export function btn(label, { icon: ic, cls = '', onClick, title, type = 'button', disabled, attrs = {} } = {}) {
  return h('button', { class: `btn ${cls}`, type, onclick: onClick, title: title || (typeof label === 'string' && !label ? undefined : undefined), 'aria-label': title || undefined, disabled, ...attrs }, ic ? icon(ic) : null, label ? h('span', {}, label) : null);
}
export function badge(text, cls = '') { return h('span', { class: `badge ${cls}` }, text); }
export function stars(n) { return n ? h('span', { class: 'stars', title: `${n}-star priority`, 'aria-label': `${n} stars` }, '★'.repeat(n)) : null; }
export function bar(pct, cls = '') { return h('div', { class: `bar ${cls}`, role: 'progressbar', 'aria-valuenow': Math.round(pct || 0), 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: `${Math.max(0, Math.min(100, pct || 0))}%` } })); }
export function ring(pct, label, color) { return h('div', { class: 'ring', style: `--p:${Math.round(pct || 0)};${color ? `--c:${color}` : ''}`, role: 'img', 'aria-label': label || `${Math.round(pct)}%` }, h('span', {}, label ?? `${Math.round(pct || 0)}%`)); }
export function empty(ic, title, text, action) { return h('div', { class: 'empty' }, icon(ic), h('h3', {}, title), text ? h('p', {}, text) : null, action || null); }
export function notice(kind, text, ic) { return h('div', { class: `notice ${kind}` }, icon(ic || ({ warn: 'triangle-alert', bad: 'octagon-alert', ok: 'circle-check', info: 'info' }[kind] || 'info')), h('div', {}, text)); }
export function card(title, body, { hint, right, cls = '' } = {}) {
  return h('section', { class: `card ${cls}` }, title ? h('div', { class: 'card-head' }, h('h2', {}, title), hint ? h('span', { class: 'hint' }, hint) : null, right ? h('div', { class: 'right' }, right) : null) : null, body);
}
export function metric(label, value, foot, ic, unit) { return h('div', { class: 'card tight metric' }, h('div', { class: 'label' }, ic ? icon(ic) : null, label), h('div', { class: 'value' }, value, unit ? h('small', {}, unit) : null), foot ? h('div', { class: 'foot' }, foot) : null); }
export const pct = (x, d = 0) => x == null || isNaN(x) ? '—' : `${(x * 100).toFixed(d)}%`;
export const fmtNum = (n) => n == null ? '—' : Number(n).toLocaleString('en-IN');
export const fmtDate = (ts, o = { day: 'numeric', month: 'short', year: 'numeric' }) => ts ? new Date(ts).toLocaleDateString(undefined, o) : '—';
export const fmtDateTime = (ts) => ts ? new Date(ts).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

// Toasts
export function toast(msg, kind = 'info', ms = 3200) {
  let host = $('.toasts'); if (!host) { host = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(host); }
  const t = h('div', { class: `toast ${kind}` }, icon({ ok: 'circle-check', bad: 'circle-x', warn: 'triangle-alert', info: 'info' }[kind] || 'info'), h('div', {}, msg));
  host.appendChild(t); refreshIcons(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 320); }, ms);
}

// Modal dialogs with focus trap + Escape
export function modal(build, { cls = '', onClose, label = 'Dialog' } = {}) {
  const prev = document.activeElement;
  const ov = h('div', { class: 'overlay', role: 'presentation' });
  const box = h('div', { class: `dialog ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' });
  ov.appendChild(box);
  const close = (v) => { ov.remove(); document.removeEventListener('keydown', key, true); prev?.focus?.(); onClose?.(v); };
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') { const f = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', box).filter(x => !x.disabled); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  };
  document.addEventListener('keydown', key, true);
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  append(box, [build(close)]);
  document.body.appendChild(ov); refreshIcons(ov);
  setTimeout(() => (box.querySelector('[autofocus]') || box.querySelector('input, textarea, select, button.primary') || box).focus(), 20);
  return { close, el: box };
}
export function confirmDialog({ title, body, confirm = 'Confirm', danger = false, cancel = 'Cancel' }) {
  return new Promise((resolve) => {
    modal((close) => h('div', {}, h('h2', {}, title), h('div', { class: 'body' }, body),
      h('div', { class: 'foot' }, btn(cancel, { cls: 'ghost', onClick: () => close(false) }), btn(confirm, { cls: danger ? 'danger' : 'primary', onClick: () => close(true) }))), { onClose: (v) => resolve(!!v), label: title });
  });
}
export function promptDialog({ title, label, value = '', multiline = false, confirm = 'Save', placeholder = '' }) {
  return new Promise((resolve) => {
    let input;
    modal((close) => h('div', {}, h('h2', {}, title),
      h('div', { class: 'field mt-1' }, h('label', {}, label), input = multiline ? h('textarea', { class: 'textarea', placeholder, autofocus: true }, value) : h('input', { class: 'input', value, placeholder, autofocus: true, onkeydown: (e) => { if (e.key === 'Enter') close(input.value); } })),
      h('div', { class: 'foot' }, btn('Cancel', { cls: 'ghost', onClick: () => close(null) }), btn(confirm, { cls: 'primary', onClick: () => close(input.value) }))), { onClose: (v) => resolve(v ?? null), label: title });
  });
}
export function debounce(fn, ms = 200) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function highlightText(text, terms) {
  const frag = document.createDocumentFragment(); if (!terms?.length) { frag.append(text); return frag; }
  const re = new RegExp(`(${terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  let last = 0; text.replace(re, (m, _g, i) => { frag.append(text.slice(last, i), h('mark', {}, m)); last = i + m.length; return m; }); frag.append(text.slice(last));
  return frag;
}
export function paginate(items, page, size) { const pages = Math.max(1, Math.ceil(items.length / size)); const p = Math.min(Math.max(1, page), pages); return { page: p, pages, slice: items.slice((p - 1) * size, p * size) }; }
export function pager({ page, pages }, go) {
  if (pages <= 1) return null;
  return h('div', { class: 'pager' }, btn('', { icon: 'chevron-left', cls: 'sm icon', title: 'Previous page', disabled: page <= 1, onClick: () => go(page - 1) }), h('span', { class: 'muted small num' }, `Page ${page} of ${pages}`), btn('', { icon: 'chevron-right', cls: 'sm icon', title: 'Next page', disabled: page >= pages, onClick: () => go(page + 1) }));
}
