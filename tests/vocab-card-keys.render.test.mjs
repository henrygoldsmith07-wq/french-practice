// Keyboard-first flashcard review, verified through the real component and
// then through the Review tab that a learner actually opens. Keys are
// dispatched as genuine bubbling keydown events, not by calling handlers.
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;
globalThis.localStorage = dom.window.localStorage;

const container = document.getElementById('root');

async function key(target, value, opts = {}) {
  await act(async () => {
    target.dispatchEvent(new dom.window.KeyboardEvent('keydown', {
      key: value, bubbles: true, cancelable: true, ...opts,
    }));
  });
}

// --- the component itself ---------------------------------------------------
const VocabCard = (await import('../src/components/VocabCard.jsx')).default;
const entry = {
  id: 'kb-test-word', fr: 'bonjour', en: 'hello', freq: 1,
  emoji: '👋', example: 'Bonjour tout le monde.', exampleEn: 'Hello everyone.',
};
const rated = [];
const root = createRoot(container);
await act(async () => {
  root.render(React.createElement(VocabCard, {
    entry, cardDue: true, saved: false, disabled: false,
    onRate: (r) => rated.push(r), onToggleSave() {}, apiKey: '', mockMode: true,
  }));
});

const surface = container.querySelector('[role="group"][tabindex="0"]');
assert.ok(surface, 'the review surface is a focusable, labelled group');
assert.match(surface.getAttribute('aria-label'), /Space or Enter/);
assert.match(surface.getAttribute('aria-label'), /1 Again/);

const flip = () => [...container.querySelectorAll('button')].find((b) => /Flip the card/.test(b.getAttribute('aria-label') || ''));
assert.match(flip().getAttribute('aria-label'), /back/, 'the card starts on its front');

await key(surface, ' ');
assert.match(flip().getAttribute('aria-label'), /front/, 'Space reveals the answer');
assert.equal(container.querySelector('[aria-label="How well did you recall it?"]') !== null, true, 'ratings appear after reveal');
assert.match(container.querySelector('[role="status"][aria-live="polite"]').textContent, /Answer revealed/);

// The visible key hint, the tooltip and the ARIA shortcut on each rating
// button must be the DIGIT the learner presses, never the rating name — a
// prior revision passed the rating name through and rendered "again" before
// "Again" with aria-keyshortcuts="again".
const ratingButtons = [...container.querySelectorAll('[aria-label="How well did you recall it?"] button')];
assert.equal(ratingButtons.length, 4, 'four rating buttons');
const expectedHints = { Again: '1', Hard: '2', Good: '3', Easy: '4' };
for (const btn of ratingButtons) {
  const label = btn.textContent.trim();
  const digit = expectedHints[label];
  assert.ok(digit, `unexpected rating label "${label}"`);
  assert.equal(btn.getAttribute('aria-keyshortcuts'), digit, `${label} aria-keyshortcuts is the digit`);
  assert.equal(btn.getAttribute('data-key'), digit, `${label} data-key is the digit (drives the CSS hint)`);
  assert.match(btn.getAttribute('title') || '', new RegExp(`^Press ${digit} `), `${label} tooltip names the digit`);
}

await key(surface, '3');
await key(surface, '1');
assert.deepEqual(rated, ['good', 'again'], '3 (Good) and 1 (Again) rate the card from the focused surface');

await key(surface, 'r');
assert.match(container.querySelector('[role="status"][aria-live="polite"]').textContent, /Replaying the audio/);

await key(surface, '4', { ctrlKey: true });
assert.deepEqual(rated, ['good', 'again'], 'browser modifier combinations are left alone');

await act(async () => {
  [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Take the challenge')).click();
});
const textarea = container.querySelector('textarea[aria-label="Your sentence"]');
assert.ok(textarea, 'the sentence challenge is reachable');
await key(textarea, '2');
assert.deepEqual(rated, ['good', 'again'], 'keys typed into the challenge never rate a card');

await act(async () => { root.unmount(); });

// --- the normal entry point -------------------------------------------------
// A learner opens the Review tab, enters the due queue, and uses the same
// shortcuts without importing VocabCard directly.
localStorage.setItem('fp.srs', JSON.stringify({}));
const Vocabulary = (await import('../src/components/Vocabulary.jsx')).default;
const app = createRoot(container);
await act(async () => {
  app.render(React.createElement(Vocabulary, { apiKey: '', mockMode: true, onActivity() {}, onXp() {} }));
});
await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const dueButton = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Review due words'));
assert.ok(dueButton, 'the Review tab offers the due-word queue');
await act(async () => { dueButton.click(); });
await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const deckSurface = container.querySelector('[role="group"][tabindex="0"]');
assert.ok(deckSurface, 'the deck renders the same keyboard-ready review surface');
await key(deckSurface, ' ');
assert.ok(container.querySelector('[aria-label="How well did you recall it?"]'), 'the keyboard reveals the real card');
await key(deckSurface, '3');
await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const srs = JSON.parse(localStorage.getItem('fp.srs') || '{}');
assert.ok(Object.values(srs).some((card) => card.reps > 0 || card.S != null), 'a keyboard rating is persisted through the real rateCard path');

await act(async () => { app.unmount(); });
