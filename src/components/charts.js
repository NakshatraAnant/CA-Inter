// Chart.js wrappers (bundled locally) themed from CSS tokens. Every chart is built from persisted data only.
import { h, empty } from '../app/ui.js';
const live = new Set();
export function destroyAll() { for (const c of live) c.destroy(); live.clear(); }
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
export const palette = () => ({ gold: css('--gold'), g1: css('--g1'), g2: css('--g2'), ok: css('--ok'), warn: css('--warn'), bad: css('--bad'), info: css('--info'), muted: css('--muted'), border: css('--border'), text: css('--text-2'), memory: css('--c-memory'), trap: css('--c-trap') });

export function chart(type, data, options = {}, { cls = '', emptyText, isEmpty } = {}) {
  const box = h('div', { class: `chart-box ${cls}` });
  const nothing = isEmpty ?? (!data.datasets?.length || data.datasets.every(d => !d.data?.length || d.data.every(v => !v)));
  if (nothing) { box.style.height = 'auto'; box.appendChild(empty('chart-no-axes-combined', 'Not enough data yet', emptyText || 'This chart fills in from your recorded activity.')); return box; }
  const canvas = h('canvas', { role: 'img', 'aria-label': options.ariaLabel || 'Chart' }); box.appendChild(canvas);
  const p = palette();
  requestAnimationFrame(() => {
    if (!window.Chart || !canvas.isConnected) return;
    const C = window.Chart; C.defaults.color = p.text; C.defaults.font.family = 'Inter, system-ui, sans-serif'; C.defaults.borderColor = p.border;
    const scales = (type === 'doughnut' || type === 'radar' || type === 'polarArea') ? undefined : { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true } }, y: { beginAtZero: true, grid: { color: p.border } }, ...(options.scales || {}) };
    const c = new C(canvas, { type, data, options: { responsive: true, maintainAspectRatio: false, animation: { duration: 350 }, plugins: { legend: { display: type === 'doughnut' || (data.datasets.length > 1), position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } }, tooltip: { padding: 10, cornerRadius: 8 } }, ...options, scales: type === 'radar' ? { r: { beginAtZero: true, max: 100, grid: { color: p.border }, angleLines: { color: p.border }, pointLabels: { color: p.text }, ticks: { display: false } } } : scales } });
    live.add(c);
  });
  return box;
}
