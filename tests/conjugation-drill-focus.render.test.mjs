// Render coverage for the ConjugationDrill keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/conjugation-drill-focus.render.test.mjs
//
// Check replaces the focused button with a verdict and Next. Advancing reuses
// the answer input, and Finish returns to the setup screen. Focus and spoken
// feedback must follow those transitions without changing grading or evidence.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node >=21 */ }
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const assert = (await import('node:assert/strict')).default;
const ConjugationDrill = (await import('../src/components/ConjugationDrill.jsx')).default;
const { buildQueue } = await import('../src/lib/conjugationDrill.js');

const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonWith = (text) => [...container.querySelectorAll('button')].find((button) => button.textContent.includes(text));
const answerInput = () => container.querySelector('input[placeholder="type the form"]');
const statusRegion = () => container.querySelector('[role="status"][aria-live="polite"]');

const click = async (target) => {
  assert.ok(target, 'the expected control exists');
  await act(async () => { target.focus(); target.click(); });
  await tick();
};

const typeAnswer = async (value) => {
  const field = answerInput();
  assert.ok(field, 'the answer input renders');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(field, value);
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

localStorage.clear();
const expectedQueue = buildQueue({}, { limit: 12 });
assert.equal(expectedQueue.length, 12, 'the authored drill queue is available');
const xp = [];
const activities = [];

await act(async () => {
  root.render(React.createElement(React.StrictMode, null,
    React.createElement(ConjugationDrill, {
      onXp: (amount) => xp.push(amount),
      onActivity: (activity) => activities.push(activity),
      onBack() {},
    }),
  ));
});
await tick();

try {
  await click(buttonWith('Start 12 forms'));

  for (let index = 0; index < expectedQueue.length; index += 1) {
    const item = expectedQueue[index];
    const field = answerInput();
    assert.ok(field, `question ${index + 1} has an answer input`);
    assert.equal(field.disabled, false, `question ${index + 1} accepts input`);
    if (index > 0) {
      assert.equal(field.value, '', `question ${index + 1} starts with a fresh draft`);
      assert.ok(document.activeElement === field, `focus returns to the input on question ${index + 1}`);
    }

    const typed = index === 0 ? 'zzz wrong answer' : item.answer;
    await typeAnswer(typed);
    await click(buttonWith('Check'));

    const advance = buttonWith(index === expectedQueue.length - 1 ? 'Finish' : 'Next');
    assert.ok(advance, `question ${index + 1} offers its advance control`);
    assert.ok(document.activeElement === advance, `focus moves to the advance control after checking question ${index + 1}`);

    const status = statusRegion();
    assert.ok(status, `question ${index + 1} has a polite status region`);
    assert.match(status.textContent, index === 0 ? /Not this one/ : /Correct/, `question ${index + 1} states its verdict in words`);
    assert.ok(status.textContent.includes(item.answer), `question ${index + 1} announces the expected form`);
    assert.equal(answerInput().value, typed, `question ${index + 1} preserves the submitted draft`);

    await click(advance);
  }

  const startAgain = buttonWith('Start 12 forms');
  assert.ok(startAgain, 'Finish returns to the drill setup');
  assert.ok(document.activeElement === startAgain, 'focus moves to Start after Finish');
  assert.match(statusRegion()?.textContent || '', /Drill complete/, 'the completed drill is announced');
  assert.equal(activities.length, expectedQueue.length, 'each submitted item emits one activity');
  assert.deepEqual(xp, Array(expectedQueue.length - 1).fill(2), 'only correct answers keep the existing XP award');
} finally {
  await act(async () => { root.unmount(); });
}

console.log('PASS conjugation-drill-focus render walk');
