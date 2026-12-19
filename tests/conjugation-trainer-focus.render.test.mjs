// Render coverage for the ConjugationTrainer keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/conjugation-trainer-focus.render.test.mjs
//
// The drill mounts straight into a prompt. Check unmounts the input and its
// button and mounts the verdict panel; Next remounts a fresh input. Focus must
// follow the learner through each transition, and the verdict must be announced
// in words through a status region, not carried by colour and icons alone.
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

const ConjugationTrainer = (await import('../src/components/ConjugationTrainer.jsx')).default;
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

// The prompt card exposes its expected form as data-answer; the walk reads it
// instead of hard-coding a verb so the pool can grow without breaking this test.
const expectedAnswer = () => container.querySelector('[data-testid="conj-prompt"]').getAttribute('data-answer');

await act(async () => {
  root.render(React.createElement(ConjugationTrainer, { onXp() {} }));
});
await tick();

// The drill mounts straight into a prompt; focus starts in the answer box.
const input = container.querySelector('input');
assert.ok(input, 'the answer input renders on mount');
assert.ok(document.activeElement === input, 'focus starts in the answer input');

const firstAnswer = expectedAnswer();
assert.ok(firstAnswer, 'the prompt exposes its expected answer for the walk');

// A wrong answer: Check unmounts the input and mounts the verdict panel.
await typeAnswer(container, 'zzz wrong answer');
const checkButton = buttonWith('Check');
assert.ok(checkButton, 'a Check control is offered');
await act(async () => { checkButton.focus(); checkButton.click(); });
await tick();

// The verdict is announced in words and focus lands on Next.
const status = container.querySelector('[role="status"][aria-live="polite"]');
assert.ok(status, 'the verdict is announced through a status region');
assert.match(status.textContent, /Not quite/, 'the status region states the verdict in words');
assert.ok(status.textContent.includes(`Expected: ${firstAnswer}`), 'the status region states the expected form');

const nextButton = buttonWith('Next');
assert.ok(nextButton, 'a Next control is offered after checking');
assert.ok(document.activeElement === nextButton, 'focus moves to Next after checking');

// The submitted answer stays visible beside the feedback.
assert.match(container.textContent, /You typed/, 'the submitted answer section is shown');
assert.match(container.textContent, /zzz wrong answer/, 'the submitted answer is preserved');

// Next remounts a fresh input; focus returns to it and the status clears.
await act(async () => { nextButton.focus(); nextButton.click(); });
await tick();

const freshInput = container.querySelector('input');
assert.ok(freshInput, 'a fresh answer input remounts');
assert.equal(freshInput.value, '', 'the fresh answer input is empty');
assert.ok(document.activeElement === freshInput, 'focus returns to the answer input after advancing');
assert.equal(status.textContent, '', 'the status region clears for the next question');

// A correct answer is announced in words too.
const secondAnswer = expectedAnswer();
await typeAnswer(container, secondAnswer);
const check2 = buttonWith('Check');
await act(async () => { check2.focus(); check2.click(); });
await tick();

assert.match(status.textContent, /Correct/, 'the correct verdict is announced in words');
assert.ok(status.textContent.includes(`Expected: ${secondAnswer}`), 'the status region states the expected form');
assert.match(container.textContent, /Parfait/, 'the visible verdict renders');
const next2 = buttonWith('Next');
assert.ok(next2, 'a Next control is offered after a correct answer');
assert.ok(document.activeElement === next2, 'focus moves to Next after a correct answer');

await act(async () => { root.unmount(); });

console.log('PASS conjugation-trainer-focus render walk');
