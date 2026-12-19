// Seasonal events are date-windowed: the profile shows the current event and
// the reward grant pays its collectible at the goal. SEASONS is written with
// 1-based months (11 = November) while Date#getMonth() is 0-based, so comparing
// them directly shifted every event a month early: on 26 November the app
// showed winter instead of autumn, and spring never appeared before March.
//
// These cases pin the declared boundaries, including winter spanning New Year.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeEvent } from '../src/lib/game.js';

const eventOn = (year, month1, day) => activeEvent(new Date(year, month1 - 1, day));

test('seasonal events use the declared 1-based month boundaries', () => {
  // February: winter holds to the 19th, spring starts on the 20th.
  assert.equal(eventOn(2026, 2, 19).key, 'hiver');
  assert.equal(eventOn(2026, 2, 20).key, 'printemps');
  assert.equal(eventOn(2026, 2, 25).key, 'printemps');
  assert.equal(eventOn(2026, 3, 1).key, 'printemps');

  // Spring -> summer -> autumn boundaries.
  assert.equal(eventOn(2026, 5, 20).key, 'printemps');
  assert.equal(eventOn(2026, 5, 21).key, 'ete');
  assert.equal(eventOn(2026, 8, 21).key, 'ete');
  assert.equal(eventOn(2026, 8, 22).key, 'automne');

  // Autumn -> winter boundary, the case visible on 26 November 2026.
  assert.equal(eventOn(2026, 11, 20).key, 'automne');
  assert.equal(eventOn(2026, 11, 21).key, 'hiver');
  assert.equal(eventOn(2026, 11, 26).key, 'hiver');
});

test('winter ids are keyed to the year the season started', () => {
  assert.equal(eventOn(2026, 1, 15).id, 'hiver-2025');
  assert.equal(eventOn(2026, 2, 19).id, 'hiver-2025');
  assert.equal(eventOn(2026, 2, 20).id, 'printemps-2026');
  assert.equal(eventOn(2026, 11, 21).id, 'hiver-2026');
  assert.equal(eventOn(2026, 12, 15).id, 'hiver-2026');
});
