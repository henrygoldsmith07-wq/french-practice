// Focus & habit helpers: Pomodoro phase config, habit-streak maths, and the
// goal-streak calendar (which days met the daily XP goal). Pure/offline.

import { localDayKey } from './localDay.js';

export const POMODORO = {
  work: 25 * 60,
  break: 5 * 60,
  longBreak: 15 * 60,
  cyclesBeforeLongBreak: 4,
};

// Local-time day keys — the canonical identity from localDay.js, shared by
// every module that stamps a calendar day. Hand-rolling a second copy here is
// how the day boundary drifted between modules before (see localDay.js).
const dayStamp = (d) => localDayKey(new Date(d));

// Consecutive-days streak for a single habit, counting back from today (or
// yesterday, so a not-yet-done-today habit doesn't read as broken).
export function habitStreak(doneMap, now = new Date()) {
  if (!doneMap) return 0;
  let streak = 0;
  const start = doneMap[dayStamp(now)] ? 0 : 1; // allow today to be pending
  for (let i = start; i < 400; i++) {
    // Step by LOCAL calendar day, not by 86400000 ms: across a DST change a
    // fixed-millisecond step skips or repeats a day (Mar 9 00:30 minus 24h is
    // Mar 7 23:30 in New York), which broke habit and goal streaks.
    const day = dayStamp(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
    if (doneMap[day]) streak += 1;
    else break;
  }
  return streak;
}

// Did the learner meet the daily XP goal on each day? Returns a month grid of
// { day, met, xp } cells (Monday-first), plus the current goal streak.
export function goalCalendar(xpLog, goal, now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const cellFor = (d) => {
    const stamp = dayStamp(new Date(year, month, d));
    const xp = xpLog[stamp] || 0;
    return { day: d, xp, met: xp >= goal };
  };
  const cells = Array.from({ length: daysInMonth }, (_, i) => cellFor(i + 1));
  return { lead, cells, month, year };
}

// Current run of consecutive goal-met days ending today/yesterday.
export function goalStreak(xpLog, goal, now = new Date()) {
  let streak = 0;
  const todayMet = (xpLog[dayStamp(now)] || 0) >= goal;
  for (let i = todayMet ? 0 : 1; i < 400; i++) {
    // Step by LOCAL calendar day, not by 86400000 ms: across a DST change a
    // fixed-millisecond step skips or repeats a day (Mar 9 00:30 minus 24h is
    // Mar 7 23:30 in New York), which broke habit and goal streaks.
    const day = dayStamp(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
    if ((xpLog[day] || 0) >= goal) streak += 1;
    else break;
  }
  return streak;
}

// mm:ss for a countdown.
export function fmtClock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
