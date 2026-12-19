// Card Info is an honest view of the FSRS card, not a second model: it must
// read the stored review history and schedule without inventing or mutating.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardInfo, dateLabel, intervalLabel, ratingLabel } from '../src/lib/cardInfo.js';

const DAY = 86400000;
const NOW = Date.parse('2026-11-29T12:00:00.000Z');

const card = (overrides = {}) => ({
  S: 5, D: 4, interval: 5,
  due: new Date(NOW + 2 * DAY).toISOString(),
  lastReviewed: new Date(NOW - 3 * DAY).toISOString(),
  reps: 3, lapses: 1, lastRating: 'good',
  history: [
    { at: '2026-11-20T10:00:00.000Z', rating: 'again', retr: 0.42 },
    { at: '2026-11-26T10:00:00.000Z', rating: 'good', retr: 0.88 },
  ],
  ...overrides,
});

test('a new or never-reviewed card has no info to show', () => {
  assert.equal(cardInfo(null, NOW), null);
  assert.equal(cardInfo(undefined, NOW), null);
  assert.equal(cardInfo({ S: 1, history: [] }, NOW), null);
  assert.equal(cardInfo({ lastReviewed: null, history: [] }, NOW), null);
});

test('the view reports the real schedule, recall and misses', () => {
  const info = cardInfo(card(), NOW);
  assert.equal(info.due, 'In 2 days');
  assert.equal(info.interval, '5 days');
  assert.equal(info.reviews, 3);
  assert.equal(info.misses, 1);
  assert.equal(info.answersLogged, 2);
  assert.match(String(info.recallPercent), /^\d{1,3}$/);
});

test('review history is newest first and uses Anki button names', () => {
  const info = cardInfo(card(), NOW);
  assert.deepEqual(info.recent, [
    { key: '2026-11-26T10:00:00.000Z:good:0', rating: 'Good', date: '26 Nov 2026' },
    { key: '2026-11-20T10:00:00.000Z:again:1', rating: 'Again', date: '20 Nov 2026' },
  ]);
});

test('only the last five answers are shown', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({
    at: `2026-11-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
    rating: 'good',
  }));
  const info = cardInfo(card({ history: many }), NOW);
  assert.equal(info.answersLogged, 12, 'the stored count stays honest');
  assert.equal(info.recent.length, 5, 'the panel stays short');
  assert.equal(info.recent[0].date, '12 Nov 2026');
  assert.equal(info.recent[4].date, '8 Nov 2026');
});

test('numeric Anki ratings and unknown ratings degrade safely', () => {
  assert.equal(ratingLabel(1), 'Again');
  assert.equal(ratingLabel(2), 'Hard');
  assert.equal(ratingLabel(3), 'Good');
  assert.equal(ratingLabel(4), 'Easy');
  assert.equal(ratingLabel('easy'), 'Easy');
  assert.equal(ratingLabel(0), 'Answered');
  assert.equal(ratingLabel(undefined), 'Answered');
  const info = cardInfo(card({
    history: [null, { at: 'not-a-date', rating: 9 }, { at: '2026-11-28T10:00:00.000Z', rating: 'hard' }],
  }), NOW);
  assert.deepEqual(info.recent.map((r) => r.rating), ['Hard', 'Answered', 'Answered']);
  assert.equal(info.recent[1].date, 'Date unknown');
});

test('interval labels stay in plain language', () => {
  assert.equal(intervalLabel(0), 'Again today');
  assert.equal(intervalLabel(-1), 'Again today');
  assert.equal(intervalLabel(NaN), 'Again today');
  assert.equal(intervalLabel(1), '1 day');
  assert.equal(intervalLabel(9), '9 days');
  assert.equal(intervalLabel(30), '1 month');
  assert.equal(intervalLabel(90), '3 months');
  assert.equal(dateLabel(''), 'Date unknown');
});

test('a past-due or undated card reads Due now', () => {
  assert.equal(cardInfo(card({ due: new Date(NOW - DAY).toISOString() }), NOW).due, 'Due now');
  assert.equal(cardInfo(card({ due: null }), NOW).due, 'Due now');
  assert.equal(cardInfo(card({ due: new Date(NOW + DAY / 2).toISOString() }), NOW).due, 'Tomorrow');
});

test('reading card info never mutates the stored card', () => {
  const stored = card();
  const before = JSON.stringify(stored);
  cardInfo(stored, NOW);
  assert.equal(JSON.stringify(stored), before);
});
