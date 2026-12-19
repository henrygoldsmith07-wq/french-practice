// Habit Formation Tracker streaks — pure, local-calendar-day accounting.
//
// This used to live inside HabitTracker.jsx and capped EVERY streak at two
// days: `consecutiveDays` only counted today's rows, `currentStreak` was set
// once on the first older day, and the next day hit `break`. Seven real
// practice days showed "2 Days in a row!", while two sessions on one day
// inflated the count to 3. `longestStreak` was just the current run.
//
// One practice day is one day, however many sessions were saved that day.
// Days are stepped with local calendar components (not 86,400,000 ms), so a
// daylight-saving change cannot skip or repeat a day. `now` is injectable to
// make the three-day behaviour testable without waiting on a clock.

import { localDayKey } from './localDay.js';

function previousDay(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  return localDayKey(new Date(y, m - 1, d - 1));
}

/**
 * @param {Array<{date?: string, xpEarned?: number}>} sessions
 * @param {number} now timestamp for "today"
 * @returns {{current: number, longest: number, todayXp: number}}
 */
export function habitStreak(sessions = [], now = Date.now()) {
  const xpByDay = new Map();
  for (const session of sessions || []) {
    if (!session) continue;
    const date = new Date(session.date);
    if (Number.isNaN(date.getTime())) continue;
    const day = localDayKey(date);
    const xp = Number(session.xpEarned);
    xpByDay.set(day, (xpByDay.get(day) || 0) + (Number.isFinite(xp) ? xp : 0));
  }

  const today = localDayKey(now);
  const todayXp = xpByDay.get(today) || 0;

  // Current run: back from today, while each previous calendar day is present.
  // As before, a streak is only "current" when the learner practised today.
  let current = 0;
  if (xpByDay.has(today)) {
    let day = today;
    while (xpByDay.has(day)) {
      current += 1;
      day = previousDay(day);
    }
  }

  // Longest run: the best consecutive run anywhere in the history, not a
  // restatement of the current one.
  const days = [...xpByDay.keys()].sort();
  let longest = 0;
  let run = 0;
  let previous = null;
  for (const day of days) {
    run = previous && previousDay(day) === previous ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }

  return { current, longest, todayXp };
}
