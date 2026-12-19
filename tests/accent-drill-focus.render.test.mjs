// Render coverage for the AccentDrill keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/accent-drill-focus.render.test.mjs
//
// Start unmounts its own button; Check disables the input and removes its
// button; Next word removes itself on advance; See my score replaces the
// whole card. Focus must follow the learner through each transition, and
// the verdict must be announced in words through a status region, not
// carried by colour and icons alone.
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

const AccentDrill = (await import('../src/components/AccentDrill.jsx')).default;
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
  root.render(React.createElement(AccentDrill, { onXp() {}, onActivity() {} }));
});

// The word list is local, so the start card is there immediately.
const startButton = buttonWith('Start');
assert.ok(startButton, 'the start card offers Start');
assert.match(container.textContent, /retype it with every/, 'the start card explains the drill');

// Start unmounts its own button; focus must land in the fresh input.
await act(async () => { startButton.focus(); startButton.click(); });
await tick();

const input = container.querySelector('input');
assert.ok(input, 'the answer input renders after Start');
assert.equal(input.disabled, false, 'the answer input is enabled');
assert.ok(document.activeElement === input, 'focus moves to the answer input after Start');

// The on-screen accent keys keep the typing flow: pressing one inserts the
// character and returns focus to the input.
const accentKey = [...container.querySelectorAll('button')].find((b) => b.textContent === 'é');
assert.ok(accentKey, 'an on-screen accent key is offered');
await act(async () => { accentKey.focus(); accentKey.click(); });
await tick();
assert.equal(container.querySelector('input').value, 'é', 'the accent key inserts its character');
assert.ok(document.activeElement === container.querySelector('input'), 'focus returns to the input after an accent key');

await typeAnswer(container, 'zzz wrong answer');

// Check disables the input and unmounts its own button. The verdict must be
// announced in words and focus must land on the Next word control.
const checkButton = buttonWith('Check');
assert.ok(checkButton, 'a Check control is offered');
await act(async () => { checkButton.focus(); checkButton.click(); });
await tick();

const status = container.querySelector('[role="status"][aria-live="polite"]');
assert.ok(status, 'the verdict is announced through a status region');
assert.match(status.textContent, /Not quite|Correct/, 'the status region states the verdict in words');
assert.match(status.textContent, /Expected:/, 'the status region states the expected word');

const nextButton = buttonWith('Next word');
assert.ok(nextButton, 'a Next word control is offered after checking');
assert.ok(document.activeElement === nextButton, 'focus moves to Next word after checking');

// The submitted answer stays visible and locked beside the feedback.
const lockedInput = container.querySelector('input');
assert.equal(lockedInput.disabled, true, 'the submitted answer is locked after checking');
assert.equal(lockedInput.value, 'zzz wrong answer', 'the submitted answer is preserved');

// Next word unmounts itself; focus returns to the fresh input and the
// status region clears for the new word.
await act(async () => { nextButton.focus(); nextButton.click(); });
await tick();

const freshInput = container.querySelector('input');
assert.ok(freshInput, 'a fresh answer input remounts');
assert.equal(freshInput.disabled, false, 'the fresh answer input is enabled');
assert.equal(freshInput.value, '', 'the fresh answer input is empty');
assert.ok(document.activeElement === freshInput, 'focus returns to the answer input after advancing');
assert.equal(status.textContent, '', 'the status region clears for the next word');

// Play the remaining rounds through to the score screen. See my score
// replaces the whole card; focus must land on the final score.
for (let round = 2; round <= 10; round += 1) {
  await typeAnswer(container, 'zzz wrong answer');
  const check = buttonWith('Check');
  await act(async () => { check.focus(); check.click(); });
  await tick();
  const advance = buttonWith(round >= 10 ? 'See my score' : 'Next word');
  assert.ok(advance, `round ${round} offers its advance control`);
  await act(async () => { advance.focus(); advance.click(); });
  await tick();
}

assert.match(container.textContent, /0\/10/, 'the final score renders');
const scoreEl = container.querySelector('[tabindex="-1"]');
assert.ok(scoreEl, 'the final score is programmatically focusable');
assert.ok(document.activeElement === scoreEl, 'focus moves to the final score when the round ends');

await act(async () => { root.unmount(); });

// A correct answer is announced in words too. The draw is seeded so the
// first word is index 0 ('déjà'); the round is deliberately not advanced
// afterwards, because a constant random would re-draw the same index forever.
const realRandom = Math.random;
Math.random = () => 0;
try {
  const container2 = document.createElement('div');
  document.body.appendChild(container2);
  const root2 = createRoot(container2);
  await act(async () => {
    root2.render(React.createElement(AccentDrill, { onXp() {}, onActivity() {} }));
  });

  const start2 = buttonIn(container2, 'Start');
  await act(async () => { start2.focus(); start2.click(); });
  await tick();

  const stripped = container2.querySelector('p.text-2xl');
  assert.ok(stripped, 'the stripped word renders');
  assert.equal(stripped.textContent, 'deja', 'the seeded first word renders without its accents');

  await typeAnswer(container2, 'déjà');
  const check2 = buttonIn(container2, 'Check');
  await act(async () => { check2.focus(); check2.click(); });
  await tick();

  const status2 = container2.querySelector('[role="status"][aria-live="polite"]');
  assert.ok(status2, 'the correct verdict is announced through a status region');
  assert.match(status2.textContent, /Correct/, 'the status region states the correct verdict in words');
  assert.match(status2.textContent, /Expected: déjà/, 'the status region states the accented word');
  assert.match(container2.textContent, /Parfait !/, 'the visible verdict renders');

  const next2 = buttonIn(container2, 'Next word');
  assert.ok(next2, 'a Next word control is offered after a correct answer');
  assert.ok(document.activeElement === next2, 'focus moves to Next word after a correct answer');

  await act(async () => { root2.unmount(); });
} finally {
  Math.random = realRandom;
}

console.log('PASS accent-drill-focus render walk');
