// Render walk for the post-conversation quiz inside SessionDashboard.
// The async trigger unmounts while loading, so keyboard focus must move to the
// persistent section heading, then to Retry on error or the first question on
// success. Finishing and choosing Done must return focus to the quiz trigger.
//
// Run: node --import ./tests/register-jsx.mjs tests/session-dashboard-quiz.render.test.mjs
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node >= 21 */ }
globalThis.localStorage = dom.window.localStorage;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame = (callback) => setTimeout(() => callback(Date.now()), 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
dom.window.requestAnimationFrame = globalThis.requestAnimationFrame;
dom.window.cancelAnimationFrame = globalThis.cancelAnimationFrame;

// RadarChart draws after the report arrives. A no-op 2D context keeps this
// render walk focused on the quiz rather than on canvas rasterisation.
const canvasContext = {
  setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
  stroke() {}, fill() {}, arc() {}, closePath() {}, fillText() {},
};
dom.window.HTMLCanvasElement.prototype.getContext = () => canvasContext;

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;
const SessionDashboard = (await import('../src/components/SessionDashboard.jsx')).default;
const { mockExercises } = await import('../src/lib/mocks.js');

const container = document.getElementById('root');
const root = createRoot(container);
const originalFetch = globalThis.fetch;
const xp = [];
let releaseFetch = null;

const scenario = { id: 'cafe-test', title: 'At a cafe', opener: 'Bonjour' };
const history = [{
  userText: 'Je voudrais un café.',
  reply: 'Voici votre café.',
  evaluation: {
    scores: { grammar: 90, naturalness: 80, relevance: 95, fluency: 85, overall: 88 },
    native_alternative: 'Je voudrais un café, s’il vous plaît.',
    reply: 'Voici votre café.',
  },
  voicedMs: 1200,
  encounterId: 'turn-1',
  sessionId: 'session-1',
  at: new Date().toISOString(),
}];

function dashboard(mockMode) {
  return React.createElement(SessionDashboard, {
    open: true,
    onClose() {},
    apiKey: 'test-key',
    mockMode,
    scenario,
    history,
    level: 'B1',
    onXp: (n) => xp.push(n),
    onSessionSaved() {},
  });
}

async function renderDashboard(mockMode) {
  await act(async () => {
    root.render(dashboard(mockMode));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const findButton = (text) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.replace(/\s+/g, ' ').trim().includes(text));

const click = async (button) => {
  assert.ok(button, 'the expected button renders');
  await act(async () => {
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
  });
};

try {
  await renderDashboard(true);
  assert.ok(container.innerHTML.includes('Session Report'), 'the session report opens');
  assert.ok(container.innerHTML.includes('B+'), 'the mock report finishes loading');

  const trigger = findButton('Quiz me on this chat');
  assert.ok(trigger, 'the quiz trigger renders after the report');
  trigger.focus();
  assert.ok(document.activeElement === trigger, 'the keyboard learner starts on the quiz trigger');

  // Hold the real request open so the loading render can be inspected. A 400
  // response then takes the non-retryable error path without external network.
  globalThis.fetch = () => new Promise((resolve) => {
    releaseFetch = () => resolve(new Response('bad request', {
      status: 400,
      headers: { 'Content-Type': 'text/plain' },
    }));
  });
  await renderDashboard(false);
  await click(findButton('Quiz me on this chat'));

  const heading = [...container.querySelectorAll('h3')].find((el) => el.textContent === 'Lock it in');
  assert.ok(heading, 'the quiz section heading stays mounted');
  assert.ok(document.activeElement === heading, 'loading keeps focus on the Lock it in heading');
  assert.equal(heading.getAttribute('tabindex'), '-1', 'the persistent heading is programmatically focusable');
  assert.ok(
    [...container.querySelectorAll('[role="status"]')].some((el) => el.textContent.includes('Building your quiz')),
    'the waiting state is announced through a status region',
  );

  await act(async () => {
    releaseFetch?.();
    releaseFetch = null;
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const retry = findButton('Try again');
  assert.ok(retry, 'a failed request offers Retry');
  assert.ok(container.querySelector('[role="alert"]'), 'the failure is announced as an alert');
  assert.ok(document.activeElement === retry, 'the error state moves focus to Try again');

  // Retry in Mock Mode, then complete every real rendered question.
  await renderDashboard(true);
  await click(findButton('Try again'));
  const exercises = mockExercises();
  assert.equal(exercises.length, 3, 'the mock quiz has three questions');
  assert.ok(
    [...container.querySelectorAll('[role="status"]')].some((el) => el.textContent.includes('quiz is ready')),
    'the successful result is announced through a status region',
  );
  assert.equal(document.activeElement?.textContent, exercises[0].q, 'success focuses the first question');
  assert.equal(document.activeElement?.getAttribute('tabindex'), '-1', 'the first question is programmatically focusable');

  const correctAnswers = ['suis allé', 'fasses', 'que'];
  for (let index = 0; index < exercises.length; index += 1) {
    assert.ok(container.innerHTML.includes(exercises[index].q), `question ${index + 1} renders`);
    await click(findButton(correctAnswers[index]));
    assert.ok(container.innerHTML.includes('Correct.'), `answer ${index + 1} keeps its verbal verdict`);
    const next = findButton(index + 1 < exercises.length ? 'Next question' : 'Finish');
    assert.ok(document.activeElement === next, `answer ${index + 1} keeps focus on the next action`);
    await click(next);
  }

  assert.ok(container.innerHTML.includes('3/3'), 'all three correct answers produce the real score');
  assert.deepEqual(xp, [3, 3, 3], 'each correct answer awards XP exactly once');
  assert.equal(document.activeElement?.textContent, '3/3', 'the final score receives focus');
  await click(findButton('Done'));
  const returnedTrigger = findButton('Quiz me on this chat');
  assert.ok(returnedTrigger, 'Done restores the quiz trigger');
  assert.ok(document.activeElement === returnedTrigger, 'Done returns focus to the quiz trigger');

  console.log('SessionDashboard quiz render test: PASS');
} finally {
  if (releaseFetch) {
    releaseFetch();
    releaseFetch = null;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  globalThis.fetch = originalFetch;
  await act(async () => { root.unmount(); });
}
