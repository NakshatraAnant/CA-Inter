// Promise-based IndexedDB access layer. Works in browsers and in tests with any IDB implementation.
import { DB_NAME, DB_VERSION, MIGRATIONS } from './schema.js';

let dbp = null;
let idbFactory = (typeof indexedDB !== 'undefined') ? indexedDB : null;
let dbName = DB_NAME;

export function configure({ factory, name } = {}) { if (factory) idbFactory = factory; if (name) dbName = name; dbp = null; }

export function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!idbFactory) return reject(new Error('IndexedDB is not available in this browser.'));
    const req = idbFactory.open(dbName, DB_VERSION);
    req.onupgradeneeded = (e) => {
      // Every migration is idempotent (creates only what is missing), so all are applied in order on any upgrade.
      // This also self-heals a database created by an interrupted or partial earlier upgrade.
      const db = req.result; const old = e.oldVersion || 0;
      for (let v = 1; v <= DB_VERSION; v++) MIGRATIONS[v]?.(db, req.transaction, old);
    };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); dbp = null; }; resolve(db); };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked — close other CA MASTERY tabs and reload.'));
  });
  return dbp;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Transaction aborted')); });

export async function get(store, key) { const db = await open(); return wrap(db.transaction(store).objectStore(store).get(key)); }
export async function getAll(store, query, count) { const db = await open(); return wrap(db.transaction(store).objectStore(store).getAll(query, count)); }
export async function getAllKeys(store) { const db = await open(); return wrap(db.transaction(store).objectStore(store).getAllKeys()); }
export async function byIndex(store, index, value) { const db = await open(); return wrap(db.transaction(store).objectStore(store).index(index).getAll(value)); }
export async function count(store, query) { const db = await open(); return wrap(db.transaction(store).objectStore(store).count(query)); }
export async function put(store, value) { const db = await open(); const tx = db.transaction(store, 'readwrite'); const r = wrap(tx.objectStore(store).put(value)); await done(tx); return r; }
export async function add(store, value) { const db = await open(); const tx = db.transaction(store, 'readwrite'); const r = wrap(tx.objectStore(store).add(value)); await done(tx); return r; }
export async function del(store, key) { const db = await open(); const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); return done(tx); }
export async function clear(store) { const db = await open(); const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).clear(); return done(tx); }
export async function bulkPut(store, values, { clearFirst = false } = {}) {
  const db = await open(); const tx = db.transaction(store, 'readwrite'); const s = tx.objectStore(store);
  if (clearFirst) s.clear();
  for (const v of values) s.put(v);
  return done(tx);
}
// Atomic multi-store write: ops = [{store, type:'put'|'delete'|'clear', value|key}]
export async function atomic(stores, ops) {
  const db = await open(); const tx = db.transaction(stores, 'readwrite');
  for (const op of ops) { const s = tx.objectStore(op.store); if (op.type === 'put') s.put(op.value); else if (op.type === 'delete') s.delete(op.key); else if (op.type === 'clear') s.clear(); }
  return done(tx);
}
export async function storeNames() { const db = await open(); return [...db.objectStoreNames]; }
export function close() { if (dbp) dbp.then(d => d.close()).catch(() => {}); dbp = null; }
export async function deleteDatabase() { close(); return new Promise((res, rej) => { const r = idbFactory.deleteDatabase(dbName); r.onsuccess = () => res(); r.onerror = () => rej(r.error); r.onblocked = () => res(); }); }
