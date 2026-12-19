// Streaks, vacation windows and repairs are CALENDAR-day concepts. Stepping by
// a fixed 86400000 ms skips a local day across daylight saving: in
// America/New_York, 2026-03-09 00:30 minus 24h is 2026-03-07 23:30, so
// "yesterday" read as two days ago and a healthy streak was broken or falsely
// frozen, while a one-day vacation skipped a day entirely.
process.env.TZ = 'America/New_York';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStorage } from './helpers/memory-storage.js';

globalThis.localStorage = memoryStorage();
const stamp = `${Date.now()}-streak-dst`;
const storage = await import(`../src/lib/storage.js?${stamp}`);

const setStreak = (value) =>
  globalThis.localStorage.setItem(storage.KEYS.streak, JSON.stringify(value));

// 00:30 local on the Monday after the 2026 US spring-forward (Mar 8).
const AFTER_SPRING = new Date(2026, 2, 9, 0, 30);
// 23:30 local on the Saturday before that spring-forward.
const BEFORE_SPRING = new Date(2026, 2, 7, 23, 30);
// 00:30 local on the Sunday the 2026 US fall-back begins (Nov 1).
const BEFORE_FALL = new Date(2026, 10, 1, 0, 30);

describe('streak dates are local calendar days across DST', () => {
  it('keeps a streak whose last practice was the true previous local day', () => {
    setStreak({ count: 5, lastDay: '2026-03-08' });
    const s = storage.getStreak(AFTER_SPRING);
    assert.equal(s.count, 5, 'a DST-shifted yesterday must not break the streak');
    assert.equal(s.lastDay, '2026-03-08');
  });

  it('projects a frozen day using the true two-days-ago local day', () => {
    setStreak({ count: 5, lastDay: '2026-03-07' });
    globalThis.localStorage.setItem(storage.KEYS.freezes, '1');
    const s = storage.getStreak(AFTER_SPRING);
    assert.equal(s.count, 5, 'the missed day is the true previous day');
    assert.ok(s.frozeYesterday, 'the freeze is projected for that missed day');
  });

  it('sets a one-day vacation to the next local calendar day (spring-forward)', () => {
    // +24h from Mar 7 23:30 EST lands on Mar 9 00:30 EDT, skipping Mar 8.
    assert.equal(storage.setVacationDays(1, BEFORE_SPRING), '2026-03-08');
  });

  it('sets a one-day vacation to the next local calendar day (fall-back)', () => {
    // +24h from Nov 1 00:30 EDT lands back on Nov 1 23:30 EST.
    assert.equal(storage.setVacationDays(1, BEFORE_FALL), '2026-11-02');
  });

  it('restores a repaired streak to the true previous local day', () => {
    setStreak({ lostCount: 4, lostAt: '2026-03-08' });
    const s = storage.repairStreak({ free: true, now: AFTER_SPRING });
    assert.ok(s, 'repair must be available inside the window');
    assert.equal(s.lastDay, '2026-03-08', 'not the DST-shifted 2026-03-07');
  });
});
