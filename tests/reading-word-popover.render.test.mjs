// Render coverage for Reading's word popover in both reader types.
//
// Run: node --import ./tests/register-jsx.mjs tests/reading-word-popover.render.test.mjs
//
// The learner taps a glossed word, keeps the current quiz or story place,
// saves the translation, and dismisses the non-modal popover with Escape.
// Save and Close must be phone-sized, and focus must return to the word.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;
localStorage.clear();

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const assert = (await import('node:assert/strict')).default;
const Reading = (await import('../src/components/Reading.jsx')).default;

const container = document.getElementById('root');
const root = createRoot(container);
const originalFetch = globalThis.fetch;
let releaseFetch = null;
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonWith = (text) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.includes(text));
const wordButton = (text) => [...container.querySelectorAll('article button')]
  .find((button) => button.textContent.includes(text));
const closeButton = () => container.querySelector('button[aria-label="Close translation"]');
const click = async (target) => {
  assert.ok(target, 'the expected control exists');
  await act(async () => { target.focus(); target.click(); });
  await tick();
};
const key = async (target, value) => {
  await act(async () => {
    target.dispatchEvent(new dom.window.KeyboardEvent('keydown', {
      key: value, bubbles: true, cancelable: true,
    }));
  });
  await tick();
};
const assertPhoneTargets = (save, close) => {
  assert.ok(save.classList.contains('min-h-11'), 'Save has a 44px minimum height');
  assert.ok(save.classList.contains('min-w-11'), 'Save has a 44px minimum width');
  assert.ok(close.classList.contains('min-h-11'), 'Close has a 44px minimum height');
  assert.ok(close.classList.contains('min-w-11'), 'Close has a 44px minimum width');
};
const translationResponse = (translation) => new Response(JSON.stringify({
  choices: [{ message: { content: JSON.stringify({ translation }) } }],
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

try {
  await act(async () => {
    root.render(React.createElement(Reading, { apiKey: '', mockMode: true, onXp() {}, onActivity() {} }));
  });
  await tick();

  // Graded reader: a glossed word opens a labelled, non-modal popover.
  await click(buttonWith('Un week-end à Lyon'));
  await click(buttonWith('Start the quiz'));
  await click(buttonWith('A typical Lyon restaurant'));
  assert.ok(buttonWith('Next question'), 'the quiz answer is ready before the word lookup');
  const word = wordButton('bouchon');
  await click(word);
  let close = closeButton();
  let save = container.querySelector('button[aria-label="Save to notebook"]');
  assert.ok(close && save, 'the glossed word offers Save and Close');
  assertPhoneTargets(save, close);
  const panel = close.closest('[role="dialog"]');
  assert.ok(panel, 'the popover exposes dialog semantics without making the reader modal');
  assert.equal(panel.getAttribute('aria-modal'), null, 'the reading page remains non-modal');
  assert.match(panel.getAttribute('aria-label') || '', /bouchon/, 'the dialog names the selected word');
  assert.ok(document.activeElement === close, 'opening the popover moves focus inside it');
  assert.ok(buttonWith('Next question'), 'opening the popover preserves the answered quiz');

  // A second tap moves the popover; Escape returns to that latest word.
  const latestWord = wordButton('copieux');
  await click(latestWord);
  assert.match(panel.getAttribute('aria-label') || '', /copieux/, 'the dialog follows the latest word');
  await key(latestWord, 'Escape');
  assert.equal(closeButton(), null, 'Escape closes the translation');
  assert.ok(document.activeElement === latestWord, 'Escape returns focus to the latest tapped word');
  assert.ok(buttonWith('Next question'), 'closing the popover preserves the answered quiz');
  assert.match(container.querySelector('article').textContent, /Samedi matin/, 'the French passage remains visible');

  // Saving keeps the learner in the popover and records the actual gloss.
  await click(word);
  close = closeButton();
  save = container.querySelector('button[aria-label="Save to notebook"]');
  await click(save);
  const saved = container.querySelector('button[aria-label="Saved to notebook"]');
  assert.ok(saved, 'Save exposes its success state');
  assert.ok(document.activeElement === saved, 'saving keeps focus on the Save control');
  const notebook = JSON.parse(localStorage.getItem('fp.notebook') || '[]');
  assert.ok(notebook.some((entry) => entry.fr === 'bouchon' && entry.en === 'traditional Lyonnais restaurant'), 'the authored gloss is saved');
  await click(close);
  assert.equal(closeButton(), null, 'Close dismisses the translation');
  assert.ok(document.activeElement === word, 'Close returns focus to the tapped word');

  // Interactive story: the same keyboard and target behavior survives a choice.
  await click(container.querySelector('button[aria-label="Back to reading"]'));
  await click(buttonWith('La porte bleue'));
  await click(buttonWith('Vous ouvrez la porte.'));
  const storyWord = wordButton('escalier');
  await click(storyWord);
  close = closeButton();
  save = container.querySelector('button[aria-label="Save to notebook"]');
  assert.ok(close && save, 'the story word offers Save and Close');
  assertPhoneTargets(save, close);
  assert.ok(buttonWith('Vous descendez l\'escalier.'), 'the current story choices remain available');
  await key(close, 'Escape');
  assert.equal(closeButton(), null, 'Escape closes the story translation');
  assert.ok(document.activeElement === storyWord, 'story Escape restores the story word focus');
  assert.ok(buttonWith('Vous descendez l\'escalier.'), 'closing the story popover preserves the current node');
  // Async states use a stubbed request; no live AI call is made.
  await act(async () => {
    root.render(React.createElement(Reading, {
      key: 'async-states', apiKey: 'test-key', mockMode: false, onXp() {}, onActivity() {},
    }));
  });
  await tick();
  await click(buttonWith('Un week-end à Lyon'));
  const asyncWord = wordButton('Fourvière');
  assert.ok(asyncWord, 'the unglossed word is available');
  globalThis.fetch = () => new Promise((resolve) => {
    releaseFetch = () => resolve(new Response('bad request', { status: 400 }));
  });
  await click(asyncWord);
  assert.match(container.textContent, /Looking up…/, 'the pending lookup shows its loading state');
  assert.equal(container.querySelector('button[aria-label="Save to notebook"]'), null, 'loading does not offer Save');
  await act(async () => {
    releaseFetch?.();
    releaseFetch = null;
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await tick();
  assert.match(container.querySelector('[role="alert"]')?.textContent || '', /Something went wrong reaching the tutor/, 'the failed lookup shows a readable error');
  assert.equal(container.querySelector('button[aria-label="Save to notebook"]'), null, 'an error is never offered as a vocabulary save');
  assert.ok(!JSON.parse(localStorage.getItem('fp.notebook') || '[]').some((entry) => entry.fr === 'Fourvière'), 'the error is not written to the notebook');
  await key(asyncWord, 'Escape');
  assert.equal(closeButton(), null, 'the error popover remains dismissible');
  assert.ok(document.activeElement === asyncWord, 'error dismissal restores the word focus');

  globalThis.fetch = async () => translationResponse('');
  await click(asyncWord);
  assert.match(container.textContent, /No translation found/, 'an empty result has an honest empty state');
  assert.equal(container.querySelector('button[aria-label="Save to notebook"]'), null, 'an empty result does not offer Save');
  await key(closeButton(), 'Escape');

  globalThis.fetch = async () => translationResponse('Fourvière hill');
  await click(asyncWord);
  assert.match(container.textContent, /Fourvière hill/, 'a successful retry shows the translation');
  assert.ok(container.querySelector('button[aria-label="Save to notebook"]'), 'a successful retry offers Save');
  await key(closeButton(), 'Escape');
} finally {
  globalThis.fetch = originalFetch;
  if (releaseFetch) releaseFetch();
  await act(async () => { root.unmount(); });
}

console.log('PASS reading-word-popover render walk');
