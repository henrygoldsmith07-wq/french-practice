// A backup is a restore, not a merge. Import used to write the keys present in
// the file and leave every other key on the destination untouched, so restoring
// an old device's progress onto a newer one spliced two histories together: a
// stale daily-XP ledger, an old streak, a household member long since removed.
// These cases drive the real export/import functions through a fake storage.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installMemoryStorage, freshModuleTag } from './helpers/memory-storage.js';

const loadStorage = async () => {
  const { importFullStorage } = await import('./helpers/fullStorage.js');
  return importFullStorage(`backup-${freshModuleTag()}`);
};

test('round trip preserves every exported progress key and learner namespace', async () => {
  const source = await loadStorage();
  installMemoryStorage();
  source.addXp(140);
  const member = source.addHouseholdMember('Ada');
  source.switchHouseholdMember(member.id);
  source.addXp(30);
  const backup = source.exportProgress();
  const payload = JSON.parse(JSON.stringify(backup));

  const target = await loadStorage();
  installMemoryStorage();
  const restored = target.importProgress(payload);
  assert.ok(restored > 0);
  assert.equal(target.getXp(), source.getXp(), 'XP matches the backup exactly');
  assert.deepEqual(target.exportProgress().data, payload.data, 'every flat key round trips');
  assert.deepEqual(target.exportProgress().learners, payload.learners, 'household namespaces round trip');
});

test('a restore clears stale progress the backup does not contain', async () => {
  const source = await loadStorage();
  installMemoryStorage();
  source.addXp(500);
  const backup = source.exportProgress();

  const target = await loadStorage();
  const stale = {
    'fp.streak': JSON.stringify({ count: 40, lastDay: '2026-01-01' }),
    'fp.habits': JSON.stringify([{ id: 'old', text: 'stale' }]),
    'fp.writingHistory.v1': JSON.stringify([{ id: 'old', text: 'stale' }]),
  };
  assert.ok(Object.keys(stale).every((key) => !(key in backup.data)), 'the backup genuinely lacks these keys');
  installMemoryStorage(stale);
  target.importProgress(backup);
  for (const key of Object.keys(stale)) {
    assert.equal(localStorage.getItem(key), null, `${key} must not survive a restore that does not contain it`);
  }
  assert.equal(localStorage.getItem('fp.xpDay'), backup.data['fp.xpDay'], 'a key the backup does contain is restored');
  assert.deepEqual(target.exportProgress().data, backup.data, 'the result is the backup, not a merge');
});

test('explicit merge is still available and keeps device state untouched', async () => {
  const source = await loadStorage();
  installMemoryStorage();
  source.addXp(70);
  const backup = source.exportProgress();

  const deviceKey = 'gsk-device-key-that-must-never-travel';
  installMemoryStorage({
    'fp.xpDay': JSON.stringify({ day: '2026-01-01', amount: 99 }),
    'fp.habits': JSON.stringify([{ id: 'old' }]),
    'fp.groqKey': JSON.stringify(deviceKey),
    'fp.quota.v1': JSON.stringify({ day: '2026-01-01', count: 5, limit: 80 }),
    'fp.storageMigrations.v1': JSON.stringify({ done: true }),
  });
  const target = await loadStorage();
  target.importProgress(backup, { replaceStale: false });
  assert.ok(localStorage.getItem('fp.xpDay'), 'merge keeps what is not in the backup');
  assert.equal(target.getApiKey(), deviceKey, 'the device secret is never overwritten');
  assert.deepEqual(JSON.parse(localStorage.getItem('fp.quota.v1')), { day: '2026-01-01', count: 5, limit: 80 });

  // A full restore must also leave those three device-owned values alone.
  target.importProgress(backup);
  assert.equal(target.getApiKey(), deviceKey, 'restore never installs a secret from the backup');
  assert.equal(localStorage.getItem('fp.xpDay'), backup.data['fp.xpDay'], 'the backed-up value replaces the stale one');
  assert.equal(localStorage.getItem('fp.habits'), null, 'a stale key the backup lacks is gone');
  assert.deepEqual(JSON.parse(localStorage.getItem('fp.quota.v1')), { day: '2026-01-01', count: 5, limit: 80 });
  assert.deepEqual(JSON.parse(localStorage.getItem('fp.storageMigrations.v1')), { done: true });
});

test('malformed and secret entries in a backup are rejected without deleting good data', async () => {
  const target = await loadStorage();
  installMemoryStorage({
    'fp.xpLog': JSON.stringify({ '2026-01-01': 30 }),
    'fp.srs': JSON.stringify({ card: { reps: 2 } }),
  });
  const count = target.importProgress({
    app: 'le-studio',
    version: 3,
    data: {
      'fp.xpLog': 'null',        // wrong shape: must not crash readers
      'fp.srs': '[]',            // wrong shape: must not replace good data
      'fp.groqKey': '"injected-secret"',
      'fp.quota.v1': '{"count":999}',
      'fp.notAKey': '"junk"',
    },
    learners: { 'm-1': { 'fp.groqKey': '"injected-again"', 'fp.xp': '42' } },
  });
  assert.equal(count, 1, 'only the one valid entry is restored');
  assert.deepEqual(JSON.parse(localStorage.getItem('fp.xpLog')), { '2026-01-01': 30 });
  assert.deepEqual(JSON.parse(localStorage.getItem('fp.srs')), { card: { reps: 2 } });
  assert.equal(localStorage.getItem('fp.groqKey'), null);
  assert.equal(localStorage.getItem('fp.quota.v1'), null);
  assert.equal(localStorage.getItem('fp.notAKey'), null);
  assert.equal(localStorage.getItem('fp.learner.m-1.fp.groqKey'), null);
  assert.equal(localStorage.getItem('fp.learner.m-1.fp.xp'), '42');
});

test('an empty tampered file cannot erase household routing or its secret', async () => {
  const storage = await loadStorage();
  installMemoryStorage();
  const member = storage.addHouseholdMember('Ada');
  storage.switchHouseholdMember(member.id);
  storage.setApiKey('gsk-device-secret');
  const before = storage.getApiKey();

  storage.importProgress({ app: 'le-studio', version: 3, data: {}, learners: {} });
  assert.equal(storage.getApiKey(), before, 'household routing survives, so the secret is still reachable');
  assert.ok(localStorage.getItem('fp.household.v1'), 'the roster is not silently deleted');
  assert.ok(localStorage.getItem('fp.learnerRegistry.v1'), 'the claim registry is not silently deleted');
});

test('restoring twice is idempotent and an invalid file is still rejected', async () => {
  const source = await loadStorage();
  installMemoryStorage();
  source.addXp(55);
  const backup = source.exportProgress();
  const target = await loadStorage();
  installMemoryStorage();
  const first = target.importProgress(backup);
  const afterFirst = target.exportProgress();
  const second = target.importProgress(backup);
  assert.equal(second, first, 'a second identical restore changes nothing');
  const afterSecond = target.exportProgress();
  assert.deepEqual(afterSecond.data, afterFirst.data, 'stored progress is unchanged');
  assert.deepEqual(afterSecond.learners, afterFirst.learners, 'learner ownership is unchanged');
  assert.throws(() => target.importProgress({ app: 'other', data: {} }), /Le Studio backup/);
});
