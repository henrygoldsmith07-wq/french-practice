// Render coverage for the NumberDash keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/number-dash-focus.render.test.mjs
//
// Start unmounts its own button; Check disables the input and removes its
// button; Next removes itself on advance; See my score replaces the whole
// card. Focus must follow the learner through each transition, and the
// verdict must be announced in words through a status region, not carried by
// colour and icons alone.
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

const NumberDash = (await import('../src/components/NumberDash.jsx')).default;
const container = document.getElementById('root');
const root = createRoot(container);

const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonIn = (scope, text) => [...scope.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const buttonWith = (text) => buttonIn(container, text);

const typeAnswer = async (scope, value) => {
  await act(async () => {
    const field = scope.querySelector('input');
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(field, value);
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

await act(async () => {
  root.render(React.createElement(NumberDash, { ttsRate: 1, onXp() {}, onActivity() {} }));
});

assert.ok(buttonWith('Start'), 'the start card offers Start');
assert.match(container.textContent, /Ten rounds/, 'the start card explains the drill');

// Start unmounts its own button; focus must land in the fresh input.
await act(async () => { buttonWith('Start').focus(); buttonWith('Start').click(); });
await tick();

const input = container.querySelector('input');
assert.ok(input, 'the answer input renders after Start');
assert.equal(input.disabled, false, 'the answer input is enabled');
assert.ok(document.activeElement === input, 'focus moves to the answer input after Start');

await typeAnswer(container, 'zzz wrong answer');

// Check disables the input and unmounts its own button. The verdict must be
// announced in words and focus must land on Next.
const checkButton = buttonWith('Check');
assert.ok(checkButton, 'a Check control is offered');
await act(async () => { checkButton.focus(); checkButton.click(); });
await tick();

const status = container.querySelector('[role="status"][aria-live="polite"]');
assert.ok(status, 'the verdict is announced through a status region');
assert.match(status.textContent, /Not quite|Correct/, 'the status region states the verdict in words');
assert.match(status.textContent, /Expected:/, 'the status region states the expected digits');

const nextButton = buttonWith('Next');
assert.ok(nextButton, 'a Next control is offered after checking');
assert.ok(document.activeElement === nextButton, 'focus moves to Next after checking');

// The submitted answer stays visible and locked beside the feedback.
const lockedInput = container.querySelector('input');
assert.equal(lockedInput.disabled, true, 'the submitted answer is locked after checking');
assert.equal(lockedInput.value, 'zzz wrong answer', 'the submitted answer is preserved');

// Next unmounts itself; focus returns to the fresh input and the status
// region clears for the new question.
await act(async () => { nextButton.focus(); nextButton.click(); });
await tick();

const freshInput = container.querySelector('input');
assert.ok(freshInput, 'a fresh answer input remounts');
assert.equal(freshInput.disabled, false, 'the fresh answer input is enabled');
assert.equal(freshInput.value, '', 'the fresh answer input is empty');
assert.ok(document.activeElement === freshInput, 'focus returns to the answer input after advancing');
assert.equal(status.textContent, '', 'the status region clears for the next question');

// Play the remaining rounds through to the score screen. See my score
// replaces the whole card; focus must land on the final score.
for (let round = 2; round <= 10; round += 1) {
  await typeAnswer(container, 'zzz wrong answer');
  const check = buttonWith('Check');
  await act(async () => { check.focus(); check.click(); });
  await tick();
  const advance = buttonWith(round >= 10 ? 'See my score' : 'Next');
  assert.ok(advance, `round ${round} offers its advance control`);
  await act(async () => { advance.focus(); advance.click(); });
  await tick();
}

assert.match(container.textContent, /0\/10/, 'the final score renders');
const scoreEl = container.querySelector('[tabindex="-1"]');
assert.ok(scoreEl, 'the final score is programmatically focusable');
assert.ok(document.activeElement === scoreEl, 'focus moves to the final score when the round ends');

await act(async () => { root.unmount(); });

// A correct answer is announced in words too. A constant random selects the
// first generator, whose first item is the number 1.
const realRandom = Math.random;
Math.random = () => 0;
const container2 = document.createElement('div');
document.body.appendChild(container2);
const root2 = createRoot(container2);
try {
  await act(async () => {
    root2.render(React.createElement(NumberDash, { ttsRate: 1, onXp() {}, onActivity() {} }));
  });

  const start2 = buttonIn(container2, 'Start');
  await act(async () => { start2.focus(); start2.click(); });
  await tick();

  await typeAnswer(container2, '1');
  const check2 = buttonIn(container2, 'Check');
  await act(async () => { check2.focus(); check2.click(); });
  await tick();

  const status2 = container2.querySelector('[role="status"][aria-live="polite"]');
  assert.ok(status2, 'the correct verdict is announced through a status region');
  assert.match(status2.textContent, /Correct/, 'the status region states the correct verdict in words');
  assert.match(status2.textContent, /Expected: 1/, 'the status region states the expected digits');
  assert.match(container2.textContent, /Exact !/, 'the visible verdict renders');

  const next2 = buttonIn(container2, 'Next');
  assert.ok(next2, 'a Next control is offered after a correct answer');
  assert.ok(document.activeElement === next2, 'focus moves to Next after a correct answer');
} finally {
  await act(async () => { root2.unmount(); });
  Math.random = realRandom;
}

console.log('PASS number-dash-focus render walk');
