// The flashcard keyboard flow is a pure mapping: Anki's review keys, scoped
// the way WCAG 2.1.4 requires. Keep it independently testable so a future UI
// change cannot silently turn a shortcut into a global key handler.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RATING_BY_KEY, KEY_BY_RATING, REVIEW_KEY_HINT, isTypingTarget, reviewActionFor,
} from '../src/lib/reviewKeys.js';

const surface = { nodeType: 1, tagName: 'DIV', isContentEditable: false };
const button = { nodeType: 1, tagName: 'BUTTON', isContentEditable: false };

function ev(key, opts = {}) {
  return {
    key,
    target: surface,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...opts,
  };
}

test('rating keys follow the documented Anki mapping', () => {
  assert.deepEqual({ ...RATING_BY_KEY }, { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' });
  for (const [key, rating] of Object.entries(RATING_BY_KEY)) {
    assert.deepEqual(reviewActionFor(ev(key, { target: button }), { revealed: true }), { type: 'rate', rating });
  }
});

test('KEY_BY_RATING is the exact reverse of RATING_BY_KEY', () => {
  assert.deepEqual({ ...KEY_BY_RATING }, { again: '1', hard: '2', good: '3', easy: '4' });
  for (const [key, rating] of Object.entries(RATING_BY_KEY)) {
    assert.equal(KEY_BY_RATING[rating], key, `${rating} maps back to ${key}`);
  }
});

test('digits do nothing before the answer is revealed', () => {
  for (const key of Object.keys(RATING_BY_KEY)) {
    assert.equal(reviewActionFor(ev(key), { revealed: false }), null);
  }
});

test('Space and Enter reveal, then select Good once revealed', () => {
  for (const key of [' ', 'Spacebar', 'Enter']) {
    assert.deepEqual(reviewActionFor(ev(key), { revealed: false, surfaceFocused: true }), { type: 'reveal' });
    assert.deepEqual(reviewActionFor(ev(key), { revealed: true, surfaceFocused: true }), { type: 'rate', rating: 'good' });
  }
});

test('Space and Enter on a child button are left to that button', () => {
  assert.equal(reviewActionFor(ev(' ', { target: button }), { revealed: false }), null);
  assert.equal(reviewActionFor(ev('Enter', { target: button }), { revealed: true }), null);
});

test('R replays audio from either side of the card', () => {
  assert.deepEqual(reviewActionFor(ev('r')), { type: 'replay' });
  assert.deepEqual(reviewActionFor(ev('R', { revealed: true, target: button })), { type: 'replay' });
});

test('modifier combinations stay with the browser', () => {
  for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
    assert.equal(reviewActionFor(ev('3', { revealed: true, [mod]: true })), null);
    assert.equal(reviewActionFor(ev('r', { [mod]: true })), null);
  }
});

test('keys typed into a field never become review actions', () => {
  const inputs = [
    { nodeType: 1, tagName: 'INPUT' },
    { nodeType: 1, tagName: 'TEXTAREA' },
    { nodeType: 1, tagName: 'SELECT' },
    { nodeType: 1, tagName: 'DIV', isContentEditable: true },
  ];
  for (const target of inputs) {
    assert.equal(isTypingTarget(target), true);
    for (const key of [' ', 'Enter', '1', '3', 'r']) {
      assert.equal(reviewActionFor(ev(key, { target }), { revealed: true, surfaceFocused: true }), null, `ignored ${key} while typing`);
    }
  }
  assert.equal(isTypingTarget(null), false);
  assert.equal(isTypingTarget(surface), false);
});

test('a disabled surface accepts no rating and no reveal', () => {
  assert.equal(reviewActionFor(ev(' '), { disabled: true, surfaceFocused: true }), null);
  assert.equal(reviewActionFor(ev('2'), { disabled: true, revealed: true }), null);
  assert.equal(reviewActionFor(ev(null), { revealed: true }), null);
  assert.equal(reviewActionFor(ev('q'), { revealed: true }), null);
});

test('the shortcut hint is exposed for the accessible label', () => {
  assert.match(REVIEW_KEY_HINT, /Space or Enter/);
  assert.match(REVIEW_KEY_HINT, /1 Again/);
  assert.match(REVIEW_KEY_HINT, /R replays/);
});
