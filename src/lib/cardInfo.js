// Anki-style card information, in plain English.
//
// Anki's manual defines Card Info as the interval ("the delay from one review
// to the next"), the ease, and "the review history for the card ... Rating
// denotes the button (1 = Again, 4 = Easy)". Le Studio already records that
// history — fsrs.js keeps the last 40 answers on each card — but has never
// shown it to the learner. This module reads only real card state and never
// fills a gap with an invented value.
//
// Difficulty (D) is deliberately NOT presented as Anki's "ease": they are
// different quantities, and calling one the other would be a false claim.

import { fsrsRetention } from './fsrs.js';

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RATINGS = {
  again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy',
  1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy',
};
const MAX_RECENT = 5;

/** Anki's 1..4 buttons, written the way a learner sees them. */
export function ratingLabel(rating) {
  return RATINGS[rating] || 'Answered';
}

/** The scheduled delay, in words a learner can use. */
export function intervalLabel(days) {
  if (!Number.isFinite(days) || days <= 0) return 'Again today';
  if (days === 1) return '1 day';
  if (days < 30) return `${days} days`;
  const months = Math.max(1, Math.round(days / 30));
  return months === 1 ? '1 month' : `${months} months`;
}

/** Fixed UTC formatting so the same answer reads the same on every device. */
export function dateLabel(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return 'Date unknown';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function dueLabel(due, now) {
  const dueMs = due ? new Date(due).getTime() : NaN;
  if (Number.isNaN(dueMs) || dueMs <= now) return 'Due now';
  const days = Math.max(1, Math.ceil((dueMs - now) / DAY));
  return days === 1 ? 'Tomorrow' : `In ${days} days`;
}

/**
 * Build the card-info view from one FSRS card.
 * Returns null when there is nothing to report (new or never-reviewed card).
 *
 * @param {object} card the FSRS card from the SRS map
 * @param {number} now injectable clock, so the view can be verified offline
 */
export function cardInfo(card, now = Date.now()) {
  if (!card || !card.lastReviewed) return null;
  const history = Array.isArray(card.history) ? card.history : [];
  const recent = history.slice(-MAX_RECENT).reverse().map((item, i) => ({
    key: `${item?.at || 'unknown'}:${item?.rating || '?'}:${i}`,
    rating: ratingLabel(item?.rating),
    date: dateLabel(item?.at),
  }));
  const recall = fsrsRetention(card, now);
  return {
    due: dueLabel(card.due, now),
    interval: intervalLabel(card.interval),
    recallPercent: recall == null ? null : Math.round(recall * 100),
    reviews: Number(card.reps) || 0,
    misses: Number(card.lapses) || 0,
    answersLogged: history.length,
    recent,
  };
}
