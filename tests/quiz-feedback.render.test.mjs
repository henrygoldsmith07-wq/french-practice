// Render test for the shared multiple-choice Quiz runner used by Today,
// the AI exercise generator, the mistake bank and post-conversation review.
//
// Run: node --import ./tests/register-jsx.mjs tests/quiz-feedback.render.test.mjs
//
// The verdict must be available in words and through a status region, not only
// through border colours and decorative Check/X icons. Focus must also follow
// the learner's action when the picked button disables and when Next/Finish
// unmounts itself.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 exposes navigator */ }
globalThis.localStorage = dom.window.localStorage;

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const Quiz = (await import('../src/components/Quiz.jsx')).default;
const assert = (await import('node:assert/strict')).default;

const EXERCISES = [
  {
    q: 'Choose the correct sentence.',
    options: ['Il a mangé', 'Il a mangé pas'],
    answer: 0,
    why: 'The past participle follows the auxiliary.',
  },
  {
    q: 'Pick the right word.',
    options: ['qui', 'que'],
    answer: 0,
    why: 'This relative pronoun is the subject of the verb.',
  },
];

const container = document.getElementById('root');
const root = createRoot(container);
const xp = [];
let footerClicks = 0;

await act(async () => {
  root.render(React.createElement(React.StrictMode, null,
    React.createElement(Quiz, {
      exercises: EXERCISES,
      onXp: (n) => xp.push(n),
      footer: React.createElement('button', {
        type: 'button',
        onClick: () => { footerClicks += 1; },
      }, 'Done drilling'),
    }),
  ));
});

const findButton = (label) => {
  const button = [...container.querySelectorAll('button')].find((el) => el.textContent.trim() === label);
  assert.ok(button, `a "${label}" button should render`);
  return button;
};

const click = async (label) => {
  const button = findButton(label);
  assert.ok(!button.disabled, `the "${label}" button should be enabled`);
  await act(async () => {
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
};

const statusRegions = () => [...container.querySelectorAll('[role="status"]')];

assert.ok(container.innerHTML.includes('Choose the correct sentence.'), 'the first question renders');
assert.equal(document.activeElement, document.body, 'opening the quiz does not steal focus');
assert.ok(statusRegions().every((el) => el.textContent === ''), 'no verdict is announced before an answer');

// Correct answer: the visible words, announcement and next-action focus agree.
await click('Il a mangé');
assert.ok(container.innerHTML.includes('Correct.'), 'a correct pick shows the verdict in words');
assert.ok(
  statusRegions().some((el) => el.textContent === 'Correct.'),
  'the correct verdict is announced through a status region',
);
assert.equal(
  document.activeElement,
  findButton('Next question'),
  'focus lands on Next question after the picked option disables itself',
);
assert.ok(container.innerHTML.includes('The past participle follows the auxiliary.'), 'the explanation stays visible');
assert.deepEqual(xp, [3], 'a correct answer awards XP exactly once');

// Advancing resets the announcement and puts focus on the new question.
await click('Next question');
assert.equal(document.activeElement?.textContent, 'Pick the right word.', 'focus lands on the new question');
assert.equal(document.activeElement?.tagName, 'P', 'the focused question is a paragraph');
assert.equal(document.activeElement?.getAttribute('tabindex'), '-1', 'the question is programmatically focusable');
assert.ok(statusRegions().every((el) => el.textContent === ''), 'the announcement resets between questions');

// Wrong answer: name the correct answer in words and keep the same focus path.
await click('que');
const wrong = 'Not quite — the correct answer is «qui».';
assert.ok(container.innerHTML.includes(wrong), 'a wrong pick names the correct answer in words');
assert.ok(statusRegions().some((el) => el.textContent === wrong), 'the wrong-answer verdict is announced');
assert.equal(document.activeElement, findButton('Finish'), 'focus lands on Finish after a wrong pick');
assert.deepEqual(xp, [3], 'a wrong answer awards no XP');

// Finishing unmounts Finish. Focus moves to the result, and the caller's footer
// remains available as the next action.
await click('Finish');
assert.ok(container.innerHTML.includes('1/2'), 'the final score counts only the correct answer');
assert.equal(document.activeElement?.textContent, '1/2', 'focus lands on the final score');
assert.equal(document.activeElement?.getAttribute('tabindex'), '-1', 'the final score is programmatically focusable');
await click('Done drilling');
assert.equal(footerClicks, 1, 'the caller footer still works after the quiz finishes');

await act(async () => { root.unmount(); });

// Empty input already takes the completed-runner path. It must still leave
// the caller's footer available and must not steal focus during StrictMode's
// mount replay.
if (document.activeElement) document.activeElement.blur();
const emptyRoot = createRoot(container);
await act(async () => {
  emptyRoot.render(React.createElement(React.StrictMode, null,
    React.createElement(Quiz, {
      exercises: [],
      onXp: () => {},
      footer: React.createElement('button', { type: 'button' }, 'Done drilling'),
    }),
  ));
});
assert.ok(findButton('Done drilling'), 'an empty quiz keeps the caller footer available');
assert.equal(document.activeElement, document.body, 'opening an empty quiz does not steal focus');
await act(async () => { emptyRoot.unmount(); });

console.log('Quiz feedback render test: PASS');
