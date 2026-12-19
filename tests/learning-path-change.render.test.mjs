// Render coverage for the LearningPath Change action.
//
// Run: node --import ./tests/register-jsx.mjs tests/learning-path-change.render.test.mjs
//
// The existing path and its progress stay untouched when the learner opens
// setup. The action keeps its visible label, has a phone-sized target, and
// names the goal and placement option for screen-reader users.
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
const LearningPath = (await import('../src/components/LearningPath.jsx')).default;

const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const exactButton = (label) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.trim() === label);
const click = async (target) => {
  assert.ok(target, 'the expected control exists');
  await act(async () => { target.focus(); target.click(); });
  await tick();
};

const path = {
  goal: 'travel',
  cefr: 'A1',
  unitIndex: 0,
  lessonIndex: 0,
  progress: {},
  completed: {},
  checkpoints: [],
  momentum: 0,
};

let openCalls = 0;
let startCalls = 0;
const renderPath = async (value) => {
  await act(async () => {
    root.render(React.createElement(LearningPath, {
      path: value,
      dueCount: 0,
      onStartLesson() { startCalls += 1; },
      onOpenSetup() { openCalls += 1; },
    }));
  });
  await tick();
};

try {
  // The existing no-path empty state still offers the same setup route.
  await renderPath(null);
  const start = [...container.querySelectorAll('button')]
    .find((button) => button.textContent.includes('Start your learning path'));
  assert.ok(start, 'the no-path state offers setup');
  await click(start);
  assert.equal(openCalls, 1, 'the empty state opens setup');
  assert.equal(startCalls, 0, 'opening setup does not start a lesson');

  await renderPath(path);
  const change = exactButton('Change');
  assert.ok(change, 'the existing path offers Change');
  assert.ok(change.classList.contains('min-h-11'), 'Change has a 44px minimum height');
  assert.ok(change.classList.contains('min-w-11'), 'Change has a 44px minimum width');
  assert.equal(change.getAttribute('type'), 'button', 'Change is an explicit non-submit button');
  assert.equal(
    change.getAttribute('aria-label'),
    'Change Travel path or retake placement',
    'Change names the goal and the setup choices',
  );
  assert.equal(change.textContent.trim(), 'Change', 'the visible label stays unchanged');

  const before = JSON.stringify(path);
  await click(change);
  assert.equal(openCalls, 2, 'Change opens the existing setup flow');
  assert.equal(startCalls, 0, 'Change does not start a lesson');
  assert.equal(JSON.stringify(path), before, 'opening setup preserves path progress');
  assert.ok(exactButton('Re-take placement test') || container.textContent.includes('Re-take placement test'), 'the existing placement route remains available');
} finally {
  await act(async () => { root.unmount(); });
  container.remove();
}

console.log('PASS learning-path-change render walk');
