// Streaks are calendar-day counts, so stepping back a fixed 24 hours is wrong
// across a daylight-saving change. In America/New_York, 2026-03-09 00:30 minus
// 24h is 2026-03-07 23:30: the 8th is skipped and a 3-day streak reads as 2.
process.env.TZ = 'America/New_York';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { habitStreak, goalStreak } from '../src/lib/focus.js';

const NOW = new Date(2026, 2, 9, 0, 30); // just after the spring-forward
const DAYS = ['2026-03-06', '2026-03-07', '2026-03-08'];

describe('local-calendar streaks across DST', () => {
  it('counts each consecutive local day in a habit streak', () => {
    const done = Object.fromEntries(DAYS.map((d) => [d, true]));
    assert.equal(habitStreak(done, NOW), 3, 'the 8th must not be skipped');
  });

  it('counts each consecutive local day in the XP-goal streak', () => {
    const xpLog = Object.fromEntries(DAYS.map((d) => [d, 50]));
    assert.equal(goalStreak(xpLog, 50, NOW), 3, 'the 8th must not be skipped');
  });
});
