// Habit Formation Tracker streaks used to be capped at two days: the component
// only counted today's sessions and stopped at the first older day. Seven real
// practice days showed "2 Days in a row!", two sessions on one day inflated it
// to 3, and the "longest" line just repeated the current run. These cases pin
// the real behaviour through the pure module the panel now calls.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { habitStreak } from '../src/lib/habitStreak.js';

const DAY = 86400000;
const TODAY = Date.parse('2026-11-26T12:00:00Z');
const at = (daysBack, hour = 12) => {
  const d = new Date(TODAY - daysBack * DAY);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const sessionsFor = (days, perDay = 1) => {
  const out = [];
  for (const day of days) {
    for (let i = 0; i < perDay; i += 1) out.push({ date: at(day, 12 + i), xpEarned: 30 });
  }
  return out;
};

test('consecutive practice days are counted all the way back', () => {
  for (const n of [1, 2, 3, 4, 7]) {
    const days = Array.from({ length: n }, (_, i) => i);
    const result = habitStreak(sessionsFor(days), TODAY);
    assert.equal(result.current, n, `${n} consecutive days must read as ${n}`);
    assert.equal(result.longest, n);
  }
});

test('several sessions on one day count as one practice day', () => {
  const result = habitStreak(sessionsFor([0, 1, 2], 3), TODAY);
  assert.equal(result.current, 3, 'three sessions a day must not inflate the streak');
  assert.equal(result.longest, 3);
  assert.equal(result.todayXp, 90, "today's XP still sums every session");
});

test('a gap breaks the current run but the longest run survives it', () => {
  // Practised 4 days in a row, skipped a day, then practised 2 days in a row.
  const result = habitStreak(sessionsFor([0, 1, 5, 6, 7, 8]), TODAY);
  assert.equal(result.current, 2);
  assert.equal(result.longest, 4, 'the best historical run is reported, not the current one');
});

test('no practice today means no current streak, and bad rows are ignored', () => {
  assert.deepEqual(habitStreak([], TODAY), { current: 0, longest: 0, todayXp: 0 });
  const yesterday = habitStreak(sessionsFor([1, 2, 3]), TODAY);
  assert.equal(yesterday.current, 0);
  assert.equal(yesterday.longest, 3);
  const malformed = habitStreak([
    ...sessionsFor([0]),
    { date: 'not-a-date', xpEarned: 50 },
    { date: at(1), xpEarned: 'oops' },
    null,
  ], TODAY);
  assert.equal(malformed.current, 2, 'a malformed xp value must not corrupt the day count');
  assert.equal(malformed.todayXp, 30);
});

test('day stepping is safe across a daylight-saving change', () => {
  // Spring forward in New York: 8 Mar 00:30 EST -> 9 Mar 00:30 EDT is not 24h.
  process.env.TZ = 'America/New_York';
  const now = Date.parse('2026-03-09T12:00:00-04:00');
  const march9 = new Date(now);
  const march8 = new Date('2026-03-08T12:00:00-05:00');
  const march7 = new Date('2026-03-07T12:00:00-05:00');
  const result = habitStreak([
    { date: march9.toISOString(), xpEarned: 30 },
    { date: march8.toISOString(), xpEarned: 30 },
    { date: march7.toISOString(), xpEarned: 30 },
  ], now);
  assert.equal(result.current, 3, 'a 23-hour local day must still count as the next day');
});
