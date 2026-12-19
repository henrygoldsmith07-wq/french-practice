// Render coverage for the authored grammar Drill, SentenceBuilder and scored Quiz.
//
// Run: node --import ./tests/register-jsx.mjs tests/grammar-exercises-feedback.render.test.mjs
//
// All three surfaces must say the verdict in words, announce it through a status
// region, and keep keyboard focus with the learner when the current action is
// replaced by feedback, the next question or the final result.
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
const { Drill, SentenceBuilder, Quiz: GrammarQuiz } = await import('../src/components/GrammarExercises.jsx');
const assert = (await import('node:assert/strict')).default;

const ITEMS = [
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
const mount = async (Component, props) => {
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null, React.createElement(Component, props)));
  });
  return root;
};
const unmount = async (root) => {
  await act(async () => { root.unmount(); });
  if (document.activeElement) document.activeElement.blur();
};

// Drill: opening is quiet, then each answer has a worded, announced verdict.
{
  const root = await mount(Drill, { items: ITEMS });
  assert.ok(container.textContent.includes(ITEMS[0].q), 'the first drill renders');
  assert.equal(document.activeElement, document.body, 'opening Drill does not steal focus');
  assert.ok(statusRegions().every((el) => el.textContent === ''), 'no verdict is announced before an answer');

  await click('Il a mangé');
  assert.ok(container.textContent.includes('Correct.'), 'a correct drill pick shows the verdict in words');
  assert.ok(statusRegions().some((el) => el.textContent === 'Correct.'), 'the correct drill verdict is announced');
  assert.equal(document.activeElement, findButton('Next drill'), 'focus lands on Next drill after the option disables');
  assert.ok(container.textContent.includes(ITEMS[0].why), 'the drill explanation stays visible');

  await click('Next drill');
  assert.equal(document.activeElement?.textContent, ITEMS[1].q, 'focus lands on the next drill question');
  assert.equal(document.activeElement?.getAttribute('tabindex'), '-1', 'the drill question is programmatically focusable');
  assert.ok(statusRegions().every((el) => el.textContent === ''), 'the drill announcement resets between questions');

  await click('que');
  const wrong = 'Not quite — the correct answer is «qui».';
  assert.ok(container.textContent.includes(wrong), 'a wrong drill pick names the correct answer');
  assert.ok(statusRegions().some((el) => el.textContent === wrong), 'the wrong drill verdict is announced');
  assert.equal(document.activeElement, findButton('Next drill'), 'focus lands on Next drill after a wrong pick');

  await click('Next drill');
  assert.equal(document.activeElement?.textContent, ITEMS[0].q, 'the drill wraps without losing keyboard focus');
  await unmount(root);
}

// Scored Quiz: the same feedback contract applies, and finishing lands on the
// result without changing the score callback or the retake journey.
{
  const finishes = [];
  const root = await mount(GrammarQuiz, { items: ITEMS, onFinish: (score) => finishes.push(score) });
  assert.equal(document.activeElement, document.body, 'opening the scored Quiz does not steal focus');
  assert.ok(statusRegions().every((el) => el.textContent === ''), 'the scored Quiz starts without an announcement');

  await click('Il a mangé');
  assert.ok(container.textContent.includes('Correct.'), 'a correct scored answer shows the verdict in words');
  assert.ok(statusRegions().some((el) => el.textContent === 'Correct.'), 'the correct scored verdict is announced');
  assert.equal(document.activeElement, findButton('Next question'), 'focus lands on Next question');

  await click('Next question');
  assert.equal(document.activeElement?.textContent, ITEMS[1].q, 'focus lands on the next scored question');
  assert.ok(statusRegions().every((el) => el.textContent === ''), 'the scored announcement resets');

  await click('que');
  const wrong = 'Not quite — the correct answer is «qui».';
  assert.ok(container.textContent.includes(wrong), 'a wrong scored answer names the correct answer');
  assert.ok(statusRegions().some((el) => el.textContent === wrong), 'the wrong scored verdict is announced');
  assert.equal(document.activeElement, findButton('See my score'), 'focus lands on See my score');

  await click('See my score');
  assert.deepEqual(finishes, [50], 'finishing reports the same score exactly once');
  assert.ok(container.textContent.includes('50%'), 'the final score renders');
  assert.ok(container.textContent.includes('1/2 correct.'), 'the final score keeps its correct-answer count');
  assert.equal(document.activeElement?.textContent, '50%', 'focus lands on the final score');
  assert.equal(document.activeElement?.getAttribute('tabindex'), '-1', 'the final score is programmatically focusable');

  await click('Retake quiz');
  assert.equal(document.activeElement?.textContent, ITEMS[0].q, 'retaking returns focus to the first question');
  assert.ok(statusRegions().every((el) => el.textContent === ''), 'retaking clears the old announcement');
  await unmount(root);
}

const BUILD_ITEMS = [
  { fr: 'Je parle français', en: 'I speak French' },
  { fr: 'Nous finissons aujourd’hui', en: 'We finish today' },
];

const chooseWord = async (word) => {
  const button = [...container.querySelectorAll('button')].find((el) => el.textContent.trim() === word && !el.disabled);
  assert.ok(button, `the "${word}" word tile should be available`);
  button.focus();
  await act(async () => {
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
  assert.equal(
    document.activeElement?.getAttribute('aria-label'),
    `Remove ${word} from your sentence`,
    `focus follows the added "${word}" tile into the sentence`,
  );
  assert.equal(
    document.activeElement?.querySelector('[lang="fr"]')?.textContent.trim(),
    word,
    'the moved word keeps its French language tag',
  );
};

// SentenceBuilder: checking announces the same visible verdict, locks the words
// so a wrong attempt cannot be changed behind the verdict, and moves focus to
// Next. Advancing resets the attempt and focuses the new prompt, including wrap.
{
  const root = await mount(SentenceBuilder, { items: BUILD_ITEMS });
  assert.equal(document.activeElement, document.body, 'opening SentenceBuilder does not steal focus');
  assert.ok(statusRegions().every((el) => el.textContent === ''), 'SentenceBuilder starts without an announcement');
  assert.ok(findButton('Check sentence').disabled, 'an incomplete sentence cannot be checked');

  for (const word of BUILD_ITEMS[0].fr.split(' ')) await chooseWord(word);
  const lastWord = BUILD_ITEMS[0].fr.split(' ').at(-1);
  await click(lastWord);
  assert.equal(
    document.activeElement?.getAttribute('aria-label'),
    `Add ${lastWord} to your sentence`,
    'focus follows a removed word back to the tile tray',
  );
  assert.ok(findButton('Check sentence').disabled, 'removing a word makes the sentence incomplete again');
  await chooseWord(lastWord);
  await click('Check sentence');
  assert.ok(container.textContent.includes('Exactly right.'), 'a correct sentence shows the verdict in words');
  assert.ok(statusRegions().some((el) => el.textContent === 'Exactly right.'), 'the correct sentence verdict is announced');
  assert.equal(document.activeElement, findButton('Next sentence'), 'focus lands on Next sentence after checking');
  const checkedWords = [...container.querySelectorAll('button')].filter((el) => el.textContent.trim() !== 'Next sentence');
  assert.ok(checkedWords.length > 0 && checkedWords.every((el) => el.disabled), 'word tiles lock after checking');

  await click('Next sentence');
  assert.ok(document.activeElement?.textContent.includes(BUILD_ITEMS[1].en), 'focus lands on the next sentence prompt');
  assert.equal(document.activeElement?.getAttribute('tabindex'), '-1', 'the sentence prompt is programmatically focusable');
  assert.ok(statusRegions().every((el) => el.textContent === ''), 'the sentence announcement resets between questions');
  assert.ok(findButton('Check sentence').disabled, 'the next sentence starts empty');

  const reversed = BUILD_ITEMS[1].fr.split(' ').reverse();
  for (const word of reversed) await chooseWord(word);
  await click('Check sentence');
  const wrong = `Not quite — the correct sentence is «${BUILD_ITEMS[1].fr}».`;
  assert.ok(container.textContent.includes(wrong), 'a wrong sentence names the correct answer');
  assert.ok(statusRegions().some((el) => el.textContent === wrong), 'the wrong sentence verdict is announced');
  assert.deepEqual(
    [...container.querySelectorAll('[aria-label="Your sentence"] button')].map((el) => el.textContent.trim()),
    reversed,
    'a wrong attempt preserves the learner’s words',
  );
  assert.equal(document.activeElement, findButton('Next sentence'), 'focus lands on Next sentence after a wrong attempt');

  await click('Next sentence');
  assert.ok(document.activeElement?.textContent.includes(BUILD_ITEMS[0].en), 'wrapping returns focus to the first prompt');
  await unmount(root);
}

// Empty or missing item lists should be quiet empty states rather than a render
// crash or an unexpected focus jump.
for (const [Component, props, copy] of [
  [Drill, { items: [] }, 'No drills available.'],
  [GrammarQuiz, { items: [], onFinish: () => {} }, 'No quiz questions available.'],
  [SentenceBuilder, { items: [] }, 'No sentences available.'],
  [SentenceBuilder, {}, 'No sentences available.'],
]) {
  const root = await mount(Component, props);
  assert.ok(container.textContent.includes(copy), `empty ${Component.name} renders a useful empty state`);
  assert.equal(document.activeElement, document.body, `empty ${Component.name} does not steal focus`);
  await unmount(root);
}

// A high score is still one quiz result. It must not promise mastery or a
// badge that the evidence model has not established.
{
  const finishes = [];
  const root = await mount(GrammarQuiz, { items: ITEMS, onFinish: (score) => finishes.push(score) });
  await click('Il a mangé');
  await click('Next question');
  await click('qui');
  await click('See my score');
  assert.deepEqual(finishes, [100], 'a perfect run keeps its score callback');
  assert.ok(container.textContent.includes('2/2 correct.'), 'the perfect-run count stays visible');
  assert.ok(
    container.textContent.includes('Strong quiz result. This score is saved as practice evidence, not proof of mastery.'),
    'a high score describes practice evidence instead of claiming mastery',
  );
  assert.ok(!container.textContent.includes('Topic mastered'), 'the old mastery claim is gone');
  assert.ok(!container.textContent.includes('reference badges'), 'the result does not invent a badge promise');
  await unmount(root);
}

console.log('Grammar exercises feedback render test: PASS');
