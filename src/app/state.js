// Settings (persisted in IndexedDB 'settings' store, mirrored to localStorage for instant theme on boot) + event bus.
import * as db from '../database/db.js';

export const DEFAULT_SETTINGS = {
  theme: 'dark', readSize: 18, readLh: 1.72, readWidth: 760, focusMode: false,
  dailyGoals: { minutes: 600, chapters: 2, questions: 30, revisions: 3 },
  heatThresholds: { strong: 70, developing: 40 },
  studyPlan: 'both', // 'G1' | 'G2' | 'both' — which source day-by-day plan the dashboard shows
  feedbackDefault: 'immediate',
  onboarded: false,
};
let settings = { ...DEFAULT_SETTINGS };
const listeners = new Map();
export function on(ev, fn) { (listeners.get(ev) || listeners.set(ev, new Set()).get(ev)).add(fn); return () => listeners.get(ev).delete(fn); }
export function emit(ev, data) { listeners.get(ev)?.forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }

export async function loadSettings() {
  const rows = await db.getAll('settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in DEFAULT_SETTINGS || r.key.startsWith('x:')) s[r.key] = r.value;
  settings = s; applyReaderVars(); return settings;
}
export const getSettings = () => settings;
export const setting = (k) => settings[k];
export async function setSetting(k, v) {
  settings[k] = v; await db.put('settings', { key: k, value: v });
  if (k === 'theme') { try { localStorage.setItem('cam-theme', v); } catch { } document.documentElement.dataset.theme = v; }
  if (k.startsWith('read')) applyReaderVars();
  emit('settings', { k, v });
}
export async function getKV(key, def = null) { const r = await db.get('settings', 'x:' + key); return r ? r.value : def; }
export async function setKV(key, value) { return db.put('settings', { key: 'x:' + key, value }); }
export function applyReaderVars() {
  const r = document.documentElement.style;
  r.setProperty('--read-size', settings.readSize + 'px'); r.setProperty('--read-lh', settings.readLh); r.setProperty('--read-width', settings.readWidth + 'px');
  document.documentElement.dataset.theme = settings.theme;
}
