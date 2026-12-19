// Render coverage for the NotebookRetype keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/notebook-retype-focus.render.test.mjs
//
// A wrong answer keeps the learner's draft. A correct answer clears the draft
// and advances the queue, so focus must move to the fresh input. The final
// delayed pass retires the entry and must leave a focused, announced result.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const assert = (await import('node:assert/strict')).default;
const notebook = await import('../src/lib/errorNotebook.js');
const { NotebookRetype } = await import('../src/components/NotebookRetype.jsx');

const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const input = () => container.querySelector('input[aria-label="Retype the corrected sentence"]');
const buttonWith = (text) => [...container.querySelectorAll('button')].find((button) => button.textContent.includes(text));
const statusRegion = () => container.querySelector('[role="status"][aria-live="polite"]');

const typeAnswer = async (value) => {
  const field = input();
  assert.ok(field, 'the retype input renders');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(field, value);
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

const check = async () => {
  const button = buttonWith('Check');
  assert.ok(button, 'the Check control renders');
  await act(async () => { button.focus(); button.click(); });
  await tick();
};

localStorage.clear();
const now = Date.now();

// Seed the delayed entry first, then the fresh entry so the fresh correction
// is presented first. The delayed entry has a real rehearsal timestamp older
// than the 24-hour gate, so its next correct answer must retire it.
const delayedList = notebook.addErrorNotebook({
  original: 'Il avoir faim.',
  corrected: 'Il a faim.',
  why: 'Conjugate avoir.',
  ruleId: 'present-avoir',
});
const delayed = delayedList.find((entry) => entry.original === 'Il avoir faim.');
assert.ok(delayed, 'the delayed notebook entry is seeded');
notebook.markCorrectedByLearner(delayed.id, delayed.corrected, now - notebook.REHEARSE_GAP_MS - 1000);
notebook.addErrorNotebook({
  original: 'Je aller au parc.',
  corrected: 'Je vais au parc.',
  why: 'Conjugate aller.',
  ruleId: 'present-aller',
});

const xpCalls = [];
let cleared = 0;
await act(async () => {
  root.render(React.createElement(React.StrictMode, null,
    React.createElement(NotebookRetype, {
      onXp: (amount) => xpCalls.push(amount),
      onCleared: () => { cleared += 1; },
    }),
  ));
});
await tick();

try {
  assert.ok(input(), 'the first correction input renders');
  assert.match(container.textContent, /Je aller au parc\./, 'the fresh correction is presented first');

  // A miss keeps the submitted words available for editing and states the
  // verdict in text rather than relying on the red border.
  await typeAnswer('Je aller au parc.');
  await check();
  assert.equal(input().value, 'Je aller au parc.', 'a wrong answer preserves the learner draft');
  assert.match(container.querySelector('[role="status"]')?.textContent || '', /Not quite/, 'the wrong verdict is text');

  // The first correct answer is exposure only. It advances to the second
  // correction and must not leave focus on the now-disabled Check button.
  await typeAnswer('Je vais au parc.');
  await check();
  const freshInput = input();
  assert.ok(freshInput, 'the next correction input renders after the queue advances');
  assert.match(container.textContent, /Il avoir faim\./, 'the second correction is presented');
  assert.equal(freshInput.value, '', 'the fresh correction starts with an empty draft');
  assert.ok(document.activeElement === freshInput, 'focus moves to the fresh input after the queue advances');
  assert.match(statusRegion()?.textContent || '', /Rehearsed/, 'the rehearsed result is announced politely');
  assert.deepEqual(xpCalls, [2], 'the first pass keeps its existing XP award');

  // The second entry is beyond the delayed-proof gate. Its correct answer
  // retires the entry and leaves a visible, focused completion result.
  await typeAnswer('Il a faim.');
  await check();
  const complete = container.querySelector('[tabindex="-1"]');
  assert.ok(complete, 'the final result is programmatically focusable');
  assert.match(complete.textContent, /retired/i, 'the final result says the correction retired');
  assert.ok(document.activeElement === complete, 'focus moves to the final result');
  assert.match(statusRegion()?.textContent || '', /retired/i, 'the retired result is announced politely');
  assert.deepEqual(xpCalls, [2, 5], 'the delayed pass keeps its existing XP award');
  assert.equal(cleared, 1, 'the cleared callback remains one-shot');
  assert.equal(notebook.getErrorNotebook().find((entry) => entry.id === delayed.id).correctedByLearner, true, 'the delayed entry is really retired');
} finally {
  await act(async () => { root.unmount(); });
  container.remove();
}

console.log('PASS notebook-retype-focus render walk');
