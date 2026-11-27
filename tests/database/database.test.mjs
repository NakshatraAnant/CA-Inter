// IndexedDB schema, migrations and backup/restore round-trip (using fake-indexeddb in Node).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexedDB as fakeIDB } from 'fake-indexeddb';
import * as db from '../../src/database/db.js';
import { USER_STORES, ACADEMIC_STORES, DB_VERSION } from '../../src/database/schema.js';
import * as backup from '../../src/services/backup.js';

db.configure({ factory: fakeIDB, name: 'ca-mastery-test' });

test('schema v' + DB_VERSION + ' creates all academic and user stores with indexes', async () => {
  const names = await db.storeNames();
  for (const s of [...ACADEMIC_STORES, ...USER_STORES]) assert.ok(names.includes(s), `store ${s}`);
  await db.put('questions', { id: 'AA-01-01', chapterId: 'AA-01', paper: 'P1', group: 'G1', type: 'mcq' });
  assert.equal((await db.byIndex('questions', 'chapterId', 'AA-01')).length, 1);
});

test('migration from v1 → v2 adds stores without losing data', async () => {
  const name = 'ca-mastery-migrate';
  await new Promise((res, rej) => { const r = fakeIDB.open(name, 1); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('settings', { keyPath: 'key' }); }; r.onsuccess = () => { const d = r.result; const tx = d.transaction('settings', 'readwrite'); tx.objectStore('settings').put({ key: 'theme', value: 'light' }); tx.oncomplete = () => { d.close(); res(); }; }; r.onerror = () => rej(r.error); });
  db.configure({ factory: fakeIDB, name });
  const names = await db.storeNames();
  assert.ok(names.includes('highlights') && names.includes('sessions') && names.includes('attempts'));
  assert.equal((await db.get('settings', 'theme')).value, 'light');
  db.close(); db.configure({ factory: fakeIDB, name: 'ca-mastery-test' });
});

test('backup → clear → restore round-trip preserves progress, notes and relationships', async () => {
  await db.put('progress', { id: 'AA-01#s1', chapterId: 'AA-01', sectionId: 's1', done: true });
  const attemptId = await db.add('attempts', { questionId: 'AA-01-01', correct: false, at: 1 });
  await db.add('mistakes', { questionId: 'AA-01-01', attemptId, category: 'concept', status: 'open', at: '2026-11-26', chapterId: 'AA-01' });
  await db.add('notes', { text: 'Section 133 — Central Government notifies', tags: ['law'], target: { type: 'section', chapterId: 'AA-01', sectionId: 's1' }, updatedAt: 1 });
  await db.put('revisions', { id: 'AA-01', chapterId: 'AA-01', stage: 1, nextDue: '2026-11-28', history: [{ score: 0.8 }] });
  const full = await backup.createBackup('full', 'v');
  assert.equal(backup.validate(full).ok, true);
  assert.equal(full.counts.attempts, 1);
  const json = JSON.parse(JSON.stringify(full));
  await backup.clearUserData();
  assert.equal(await db.count('attempts'), 0);
  const pv = await backup.preview(json); assert.equal(pv.find(p => p.store === 'notes').add, 1);
  await backup.restore(json, 'merge');
  const mis = await db.getAll('mistakes'); const att = await db.getAll('attempts');
  assert.equal(mis.length, 1); assert.equal(mis[0].attemptId, att[0].id, 'mistake → attempt relationship kept');
  assert.equal((await db.getAll('notes'))[0].target.sectionId, 's1');
  assert.equal((await db.get('revisions', 'AA-01')).nextDue, '2026-11-28');
  // re-importing the same backup creates no duplicates
  await backup.restore(json, 'merge');
  assert.equal(await db.count('attempts'), 1); assert.equal(await db.count('notes'), 1);
});

test('backup validation rejects tampering, academic stores and future schemas', async () => {
  const b = await backup.createBackup('notes');
  const tampered = JSON.parse(JSON.stringify(b)); tampered.stores.notes.push({ text: 'x' });
  assert.equal(backup.validate(tampered).ok, false);
  const academic = { ...b, stores: { questions: [] }, checksum: backup.checksum(JSON.stringify({ questions: [] })) };
  assert.match(backup.validate(academic).errors.join(), /academic content cannot be imported/);
  assert.equal(backup.validate({ ...b, schemaVersion: 99 }).ok, false);
  assert.equal(backup.validate({ hello: 1 }).ok, false);
});

test('merge never silently overwrites existing progress on key conflicts', async () => {
  await db.put('progress', { id: 'X#s1', chapterId: 'X', sectionId: 's1', done: true });
  const b = { format: backup.FORMAT, backupVersion: 1, schemaVersion: DB_VERSION, kind: 'progress', createdAt: new Date().toISOString(), stores: { progress: [{ id: 'X#s1', chapterId: 'X', sectionId: 's1', done: false }] } };
  b.checksum = backup.checksum(JSON.stringify(b.stores));
  const rep = await backup.restore(b, 'merge');
  assert.equal(rep[0].skipped, 1); assert.equal((await db.get('progress', 'X#s1')).done, true);
  await backup.restore(b, 'prefer-backup'); assert.equal((await db.get('progress', 'X#s1')).done, false);
});
