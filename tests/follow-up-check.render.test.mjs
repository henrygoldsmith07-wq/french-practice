// Render test: the authored follow-up check — the grammar/writing TRANSFER and
// DELAYED RETEST segment, i.e. the step the whole repair loop exists for.
//
// Run: node --import ./tests/register-jsx.mjs tests/follow-up-check.render.test.mjs
//
// The component CRASHED on the first option tap and the regression is
// invisible to a unit test of its data helpers, because the fault was in a
// `useMemo` dependency array: `picked` was listed, so the memo returned `null`
// on precisely the render the learner was looking at, and the next line
// dereferenced it. That threw into the ROOT error boundary
// (src/main.jsx), which replaced the entire app with "Oups — something broke",
// so `onDone` never fired, no success was recorded, and the due check
// stayed owed forever.
//
// Contract note: `onDone` is TodaySession's `advance` — it takes no arguments.
// The pass/fail OUTCOME is recorded by the component itself into the
// learner-error store, so that store is what this test asserts on.
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 exposes navigator */ }
globalThis.localStorage = dom.window.localStorage;

// No ErrorBoundary anywhere: a throw must reach us, not be swallowed.
const errors = [];
const origError = console.error;
console.error = (...a) => { errors.push(a.map(String).join(' ')); origError(...a); };

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const FollowUpCheck = (await import('../src/components/FollowUpCheck.jsx')).default;
const storage = await import('../src/lib/storage.js');

const assert = (await import('node:assert/strict'));

const TASK = {
  id: 'fu-1',
  kind: 'authored-transfer',
  skill: 'grammar',
  key: 'passe-compose-negation',
  label: 'passé composé negation',
  targetId: 'w-42',
  type: 'transfer',
  prompt: 'Use it somewhere new',
  why: 'You repaired this earlier. Here are different sentences for the same rule.',
  exercises: [
    { q: 'Which sentence is correct?', options: ['Il a mangé', 'Il a mangé pas', 'Il mangeait'], answer: 0 },
    { q: 'Pick the right form.', options: ['que', 'quoi', 'qui'], answer: 1 },
  ],
};

const advanced = [];
const container = document.getElementById('root');
const root = createRoot(container);

await act(async () => {
  root.render(React.createElement(FollowUpCheck, {
    task: TASK,
    apiKey: '',
    // The real contract: onDone is TodaySession's `advance` and takes no
    // arguments — the pass/fail outcome is recorded inside the component.
    onDone: () => advanced.push(true),
  }));
});

assert.ok(container.innerHTML.includes('Which sentence is correct?'), 'the question renders');

const click = async (label) => {
  const b = [...container.querySelectorAll('button')].find((x) => x.textContent.trim() === label && !x.disabled);
  assert.ok(b, `a "${label}" button should be available`);
  await act(async () => { b.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
};

// THE REGRESSION: this click used to throw "Cannot read properties of null".
await click('Il a mangé');

assert.ok(
  !errors.some((e) => /Cannot read properties of null/.test(e)),
  `selecting an option must not crash, got: ${errors.join(' | ')}`,
);
assert.ok(container.innerHTML.includes('Which sentence is correct?'), 'the question is still on screen after answering');

// The per-item verdict is worded and announced, not colour-and-icon only:
// the Check/X icons are decorative (aria-hidden), so without this a screen-
// reader user could not tell whether the pick was right or what the answer was.
assert.ok(container.innerHTML.includes('Correct.'), 'a correct pick shows the verdict in words');
assert.ok(
  [...container.querySelectorAll('[role="status"]')].some((el) => el.textContent === 'Correct.'),
  'the same verdict is announced through a status region',
);
assert.equal(
  document.activeElement,
  [...container.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Next item'),
  'focus lands on the Next item button after picking (the picked option disables itself)',
);

// Finish the run: the first item is already answered correctly above. The
// outcome must be recorded by the component (not passed to onDone), or the
// due check is never discharged and stays owed.
await click('Next item');
assert.equal(
  document.activeElement?.textContent,
  'Pick the right form.',
  'advancing lands focus on the new question (the Next button unmounts itself)',
);
await click('quoi');                // item 2, correct
await click('See result');
await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

// The outcome reached the learning-evidence ledger: a clean pass on unseen
// items opens (or advances) the evidence cycle for exactly this weakness.
// Successes never create learner-error entries from nothing — they attach to
// the repair cycle — so the ledger is the durable, assertable record.
const rawEvidence = JSON.parse(globalThis.localStorage.getItem('fp.learningEvidence.v1') || '{"cycles":[]}');
const cycle = (rawEvidence.cycles || []).find((c) => c?.target?.key === TASK.key);
assert.ok(
  cycle,
  `a clean pass records evidence for the repaired weakness (cycles: ${JSON.stringify((rawEvidence.cycles || []).map((c) => c?.target?.key))})`,
);

// The session-advance contract: the Done button moves the session on.
await click('Done');
assert.equal(advanced.length, 1, 'the Done button advances the session exactly once');

// --- wrong answer: the verdict names the correct answer, in words ─────────
await act(async () => { root.unmount(); });
globalThis.localStorage.clear();
if (document.activeElement) document.activeElement.blur();
{
  const root2 = createRoot(container);
  await act(async () => {
    root2.render(React.createElement(FollowUpCheck, {
      task: TASK,
      apiKey: '',
      onDone: () => {},
    }));
  });

  const statusRegions = () => [...container.querySelectorAll('[role="status"]')];

  assert.equal(document.activeElement, document.body, 'opening the segment does not steal focus');

  // Item 1's correct option is 'Il a mangé'; pick a wrong one.
  await click('Il mangeait');

  const wrong = 'Not quite — the correct answer is «Il a mangé».';
  assert.ok(
    container.innerHTML.includes(wrong),
    'a wrong pick names the correct answer in words, not only colour and icons',
  );
  assert.ok(
    statusRegions().some((el) => el.textContent === wrong),
    'the same wrong-answer verdict is announced through a status region',
  );
  const nextBtn = [...container.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Next item');
  assert.ok(nextBtn, 'the Next item button renders after a wrong pick');
  assert.equal(document.activeElement, nextBtn, 'focus lands on the Next item button after a wrong pick too');

  // Advancing lands focus on the new question and resets the announcement.
  await click('Next item');
  const question = document.activeElement;
  assert.equal(question.tagName, 'P', 'focus moves to the new question after advancing');
  assert.equal(question.textContent, 'Pick the right form.', 'the focused element is the new item’s question');
  assert.equal(question.getAttribute('tabindex'), '-1', 'the question is programmatically focusable');
  assert.ok(
    statusRegions().every((el) => el.textContent === ''),
    'the per-item announcement resets for the new item',
  );

  await act(async () => { root2.unmount(); });
}

// StrictMode replays effects on mount. Opening the segment must not move
// focus into the first question before the learner acts.
if (document.activeElement) document.activeElement.blur();
{
  const strictRoot = createRoot(container);
  await act(async () => {
    strictRoot.render(React.createElement(React.StrictMode, null,
      React.createElement(FollowUpCheck, {
        task: TASK,
        apiKey: '',
        onDone: () => {},
      }),
    ));
  });
  assert.equal(document.activeElement, document.body, 'StrictMode opening does not steal focus');
  await act(async () => { strictRoot.unmount(); });
}

console.error = origError;
console.log('FollowUpCheck render test: PASS');
