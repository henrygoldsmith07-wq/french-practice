// Render coverage for the TranslateDrill keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/translate-drill-focus.render.test.mjs
//
// Check disables the answer and removes its button; Next removes itself on
// advance; See my score replaces the whole card. Focus must follow the
// learner through each transition, and the verdict must be announced in
// words through a status region, not carried by colour and icons alone.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const assert = (await import('node:assert/strict')).default;

const TranslateDrill = (await import('../src/components/TranslateDrill.jsx')).default;
const container = document.getElementById('root');
const root = createRoot(container);

const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonWith = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(text));

await act(async () => {
  root.render(React.createElement(TranslateDrill, { onXp() {} }));
});

// The sentence library loads asynchronously; wait for the start card.
let startButton = null;
for (let i = 0; i < 100 && !startButton; i += 1) {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
  startButton = buttonWith('Start');
}
assert.ok(startButton, 'the start card appears once the sentence library loads');
assert.match(container.textContent, /alternating directions/, 'the start card explains the drill');

// Start unmounts its own button; focus must land in the fresh answer field.
await act(async () => { startButton.focus(); startButton.click(); });
await tick();

const textarea = container.querySelector('textarea');
assert.ok(textarea, 'the answer field renders after Start');
assert.equal(textarea.disabled, false, 'the answer field is enabled');
assert.ok(document.activeElement === textarea, 'focus moves to the answer field after Start');

const typeAnswer = async (value) => {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(container.querySelector('textarea'), value);
    container.querySelector('textarea').dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

await typeAnswer('zzz wrong answer');

// Check disables the answer and unmounts its own button. The verdict must be
// announced in words and focus must land on the Next control.
const checkButton = buttonWith('Check');
assert.ok(checkButton, 'a Check control is offered');
await act(async () => { checkButton.focus(); checkButton.click(); });
await tick();

const status = container.querySelector('[role="status"][aria-live="polite"]');
assert.ok(status, 'the verdict is announced through a status region');
assert.match(status.textContent, /Not quite|Correct/, 'the status region states the verdict in words');
assert.match(status.textContent, /Expected:/, 'the status region states the expected sentence');

const nextButton = buttonWith('Next');
assert.ok(nextButton, 'a Next control is offered after checking');
assert.ok(document.activeElement === nextButton, 'focus moves to Next after checking');

// The submitted answer stays visible and locked beside the feedback.
const lockedTextarea = container.querySelector('textarea');
assert.equal(lockedTextarea.disabled, true, 'the submitted answer is locked after checking');
assert.equal(lockedTextarea.value, 'zzz wrong answer', 'the submitted answer is preserved');

// Next unmounts itself; focus returns to the fresh answer field and the
// status region clears for the new sentence.
await act(async () => { nextButton.focus(); nextButton.click(); });
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)); });

const freshTextarea = container.querySelector('textarea');
assert.ok(freshTextarea, 'a fresh answer field remounts');
assert.equal(freshTextarea.disabled, false, 'the fresh answer field is enabled');
assert.equal(freshTextarea.value, '', 'the fresh answer field is empty');
assert.ok(document.activeElement === freshTextarea, 'focus returns to the answer field after advancing');
assert.equal(status.textContent, '', 'the status region clears for the next sentence');

// Play the remaining rounds through to the score screen. See my score
// replaces the whole card; focus must land on the final score.
for (let round = 2; round <= 8; round += 1) {
  await typeAnswer('zzz wrong answer');
  const check = buttonWith('Check');
  await act(async () => { check.focus(); check.click(); });
  await tick();
  const advance = buttonWith(round >= 8 ? 'See my score' : 'Next');
  assert.ok(advance, `round ${round} offers its advance control`);
  await act(async () => { advance.focus(); advance.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)); });
}

assert.match(container.textContent, /0\/8/, 'the final score renders');
const scoreEl = container.querySelector('[tabindex="-1"]');
assert.ok(scoreEl, 'the final score is programmatically focusable');
assert.ok(document.activeElement === scoreEl, 'focus moves to the final score when the round ends');

await act(async () => { root.unmount(); });
console.log('PASS translate-drill-focus render walk');
