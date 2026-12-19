// Keyboard control for the flashcard review surface.
//
// The mapping follows the Anki review flow (https://docs.ankiweb.net/studying.html:
// Space shows the answer; 1/2/3/4 are Again/Hard/Good/Easy; Space and Enter
// select Good once the answer is shown; R replays the card's audio). It is
// deliberately scoped the way WCAG 2.1.4 and Primer's shortcut pattern require:
// single-character keys act only while the review surface itself has focus,
// never while the learner is typing, and every key has a visible button as
// the always-available alternative.

export const RATING_BY_KEY = Object.freeze({
  '1': 'again',
  '2': 'hard',
  '3': 'good',
  '4': 'easy',
});

// Reverse of RATING_BY_KEY, derived so the digit and the rating name can
// never drift apart. Buttons use this for aria-keyshortcuts, the visible key
// hint and the tooltip — the digit is what the learner presses, never the
// rating name.
export const KEY_BY_RATING = Object.freeze(
  Object.fromEntries(Object.entries(RATING_BY_KEY).map(([key, rating]) => [rating, key])),
);

export const REVIEW_KEY_HINT =
  'Space or Enter to reveal, then 1 Again, 2 Hard, 3 Good, 4 Easy. R replays the audio.';

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export function isTypingTarget(target) {
  if (!target || target.nodeType !== 1) return false;
  if (EDITABLE_TAGS.has(target.tagName)) return true;
  return target.isContentEditable === true;
}

/**
 * Map a review-surface keydown to an action, or null when the key must be
 * left to the browser / another control.
 *
 * @param {object} event a KeyboardEvent-like object ({ key, ctrlKey, ... })
 * @param {object} opts
 * @param {boolean} opts.revealed whether the answer side is showing
 * @param {boolean} opts.disabled whether grading is temporarily blocked
 * @param {boolean} opts.surfaceFocused true only when the event target is the
 *   focusable review surface, not one of its buttons or the challenge field
 * @returns {{type:'reveal'}|{type:'rate',rating:string}|{type:'replay'}|null}
 */
export function reviewActionFor(event, { revealed = false, disabled = false, surfaceFocused = false } = {}) {
  if (disabled || !event) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isTypingTarget(event.target)) return null;

  const key = event.key;
  if (typeof key !== 'string') return null;

  // Digits and R are safe anywhere inside the surface: they have no native
  // activation behaviour on a focused button or link, so they cannot shadow
  // another control.
  const rating = RATING_BY_KEY[key];
  if (rating) return revealed ? { type: 'rate', rating } : null;
  if (key === 'r' || key === 'R') return { type: 'replay' };

  // Space/Enter are reserved for the surface itself. On a child button they
  // must keep activating that button (Save, Listen, the challenge, ...).
  if (key === ' ' || key === 'Spacebar' || key === 'Enter') {
    if (!surfaceFocused) return null;
    return revealed ? { type: 'rate', rating: 'good' } : { type: 'reveal' };
  }

  return null;
}
