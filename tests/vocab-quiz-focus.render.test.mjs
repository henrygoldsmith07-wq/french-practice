// Render coverage for the VocabQuiz keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/vocab-quiz-focus.render.test.mjs
//
// The quiz rotates choice, typed production and listening prompts. Check
// disables the answer and mounts Next; advancing can reuse or replace the
// answer control, and See results replaces the whole question. Focus must
// follow those transitions without changing grading, XP or deck order.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;
// Keep the listening prompt in its typed form so the walk covers an input
// that stays mounted while the question changes.
Object.defineProperty(dom.window, 'speechSynthesis', {
  configurable: true,
  value: { getVoices: () => [], cancel() {}, speak() {} },
});

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const assert = (await import('node:assert/strict')).default;

const VocabQuiz = (await import('../src/components/VocabQuiz.jsx')).default;
const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonWith = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const optionWith = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const answerInput = () => container.querySelector('input[aria-label="Your answer"]');
const status = () => container.querySelector('[role="status"][aria-live="polite"]');

const click = async (target) => {
  assert.ok(target, 'the expected control exists');
  await act(async () => { target.focus(); target.click(); });
  await tick();
};

const typeAnswer = async (value) => {
  const field = answerInput();
  assert.ok(field, 'the typed answer input renders');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(field, value);
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

const deck = [
  { id: 'quiz-bonjour', fr: 'bonjour', en: 'hello', example: 'Bonjour tout le monde.' },
  { id: 'quiz-merci', fr: 'merci', en: 'thank you' },
  { id: 'quiz-au-revoir', fr: 'au revoir', en: 'goodbye' },
];
const library = [
  ...deck,
  { id: 'quiz-oui', fr: 'oui', en: 'yes' },
  { id: 'quiz-non', fr: 'non', en: 'no' },
  { id: 'quiz-please', fr: "s'il vous plaît", en: 'please' },
];
const xp = [];
const activities = [];
let rates = 0;

await act(async () => {
  root.render(React.createElement(React.StrictMode, null,
    React.createElement(VocabQuiz, {
      deck,
      library,
      title: 'Test deck',
      onRate: () => { rates += 1; },
      onXp: (amount) => xp.push(amount),
      onActivity: (activity) => activities.push(activity),
      onBack() {},
    }),
  ));
});
await tick();

// Choice answer: the existing verdict is announced and Next receives focus.
await click(optionWith('hello'));
assert.match(status()?.textContent || '', /Correct/, 'the choice verdict is announced in words');
let next = buttonWith('Next');
assert.ok(next, 'Next follows the choice verdict');
assert.ok(document.activeElement === next, 'focus moves to Next after the choice verdict');

// The next prompt is typed production. Its fresh input receives focus.
await click(next);
let input = answerInput();
assert.ok(input, 'the production prompt has an input');
assert.equal(input.value, '', 'the production input starts empty');
assert.ok(document.activeElement === input, 'focus moves to the production input');

// A wrong typed answer stays visible and locked beside its verdict.
await typeAnswer('zzz wrong answer');
await click(buttonWith('Check'));
assert.match(status()?.textContent || '', /The answer is/, 'the wrong verdict is announced in words');
assert.equal(answerInput().disabled, true, 'the submitted answer is locked');
assert.equal(answerInput().value, 'zzz wrong answer', 'the submitted answer is preserved');
next = buttonWith('Next');
await click(next);

// Listening is also typed. The input is reused by React here, so autoFocus
// alone cannot restore focus when Next unmounts.
input = answerInput();
assert.ok(input, 'the listening prompt has an input');
assert.equal(input.disabled, false, 'the fresh listening input is enabled');
assert.equal(input.value, '', 'the fresh listening input is empty');
assert.ok(document.activeElement === input, 'focus returns to the reused input after advancing');

// Finish with a correct listening answer and a focusable, announced result.
await typeAnswer('au revoir');
await click(buttonWith('Check'));
assert.match(status()?.textContent || '', /Correct/, 'the listening verdict is announced in words');
await click(buttonWith('See results'));
assert.match(container.textContent, /67%/, 'the final score renders');
assert.match(container.textContent, /2\/3 correct/, 'the final score keeps the real tally');
const score = container.querySelector('[tabindex="-1"]');
assert.ok(score, 'the final score is programmatically focusable');
assert.ok(document.activeElement === score, 'focus moves to the final score');
assert.match(status()?.textContent || '', /Quiz complete: 2 out of 3 correct/, 'the final result is announced');
assert.deepEqual(xp, [5, 5], 'only correct answers award the existing XP');
assert.equal(rates, 3, 'each question is rated once');
assert.equal(activities.length, 3, 'each question emits one activity');

// Replay starts a fresh choice question and puts focus on its first option.
await click(buttonWith('Again'));
const firstOption = container.querySelector('.grid.gap-2 button');
assert.ok(firstOption, 'replay renders choice options');
assert.ok(document.activeElement === firstOption, 'focus moves to the first choice on replay');
assert.equal(answerInput(), null, 'replay starts with the choice prompt');

await act(async () => { root.unmount(); });

// The empty deck remains a usable state with its existing Back action.
const emptyRoot = createRoot(container);
let backCalls = 0;
await act(async () => {
  emptyRoot.render(React.createElement(VocabQuiz, {
    deck: [], library: [], title: 'Empty deck', onBack: () => { backCalls += 1; },
  }));
});
await tick();
assert.match(container.textContent, /Nothing to quiz right now/, 'the empty state explains that there is nothing to quiz');
await click(buttonWith('Back'));
assert.equal(backCalls, 1, 'the empty-state Back action still works');
await act(async () => { emptyRoot.unmount(); });

console.log('PASS vocab-quiz-focus render walk');
