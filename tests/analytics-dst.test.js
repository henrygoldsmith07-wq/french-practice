// Analytics windows and week buckets are LOCAL calendar-day concepts.
// Stepping back a fixed 86400000 ms skips a day after spring-forward: in
// America/New_York, 2026-03-09 00:30 minus 24h is 2026-03-07 23:30, so a
// 7-day report covered 8 days and the weekly-XP buckets started on Sunday.
process.env.TZ = 'America/New_York';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  periodReport, xpInRange, dailyPace, weeklyXp, vocabGrowth,
} from '../src/lib/analytics.js';

// 00:30 local on the Monday after the 2026 US spring-forward (Mar 8).
const AFTER_SPRING = new Date(2026, 2, 9, 0, 30);
// 00:30 local on the Sunday the 2026 US fall-back begins (Nov 1).
const BEFORE_FALL = new Date(2026, 10, 1, 0, 30);

const log = (days) => Object.fromEntries(days.map((d) => [d, 10]));

describe('analytics windows are local calendar days across DST', () => {
  it('a 7-day period report covers exactly the last 7 local days', () => {
    const xpLog = log([
      '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05',
      '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09',
    ]);
    const report = periodReport(7, { xpLog, timeLog: {}, metrics: [], sessions: [] }, AFTER_SPRING);
    assert.equal(report.xp, 70, 'Mar 2 is 8 days back and must not be counted');
    assert.equal(report.activeDays, 7);
  });

  it('xpInRange and dailyPace count the inclusive local-day window', () => {
    const xpLog = log([
      '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05',
      '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09',
    ]);
    assert.equal(xpInRange(xpLog, 6, 0, AFTER_SPRING), 70, 'the last 7 local days');
    assert.equal(xpInRange(xpLog, 13, 7, AFTER_SPRING), 10, 'the 7 days before those end on Mar 2');
    assert.equal(dailyPace(xpLog, 7, AFTER_SPRING), 10);
  });

  it('weeklyXp buckets start on Monday and end on Sunday across spring-forward', () => {
    const xpLog = log(['2026-03-01', '2026-03-02', '2026-03-08', '2026-03-09']);
    const weeks = weeklyXp(xpLog, 2, AFTER_SPRING);
    assert.deepEqual(weeks.map((w) => w.start), ['2026-03-02', '2026-03-09']);
    assert.equal(weeks[0].total, 20, 'Mon 2 Mar + Sun 8 Mar belong to the week starting 2 Mar');
    assert.equal(weeks[1].total, 10, 'Mon 9 Mar belongs to the next week');
  });

  it('weeklyXp keeps Monday anchoring across fall-back', () => {
    const weeks = weeklyXp({}, 2, BEFORE_FALL);
    assert.deepEqual(weeks.map((w) => w.start), ['2026-10-19', '2026-10-26']);
  });

  it('vocabGrowth weeks start on Monday across spring-forward', () => {
    const srs = {
      a: { reps: 2, lastReviewed: new Date(2026, 2, 8, 12, 0).toISOString() },
      b: { reps: 2, lastReviewed: new Date(2026, 2, 9, 12, 0).toISOString() },
    };
    const weeks = vocabGrowth(srs, 2, AFTER_SPRING);
    assert.deepEqual(weeks.map((w) => w.start), ['2026-03-02', '2026-03-09']);
    assert.equal(weeks[0].total, 1, 'the card learned on Sun 8 Mar counts in the week starting 2 Mar');
    assert.equal(weeks[1].total, 2, 'the card learned on Mon 9 Mar joins the next week');
  });
});
