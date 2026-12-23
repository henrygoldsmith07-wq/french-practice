// The sentence-challenge retry loop, verified through the real component.
// After an unsuccessful check the learner gets an explicit "Try again" button
// that keeps their sentence and moves focus back to the field; after a
// successful check no retry is offered (the loop is complete, and re-checking
// would spend AI quota for nothing). The unsuccessful path is driven through
// the real quota guard (exhausted via its public syncFromHeaders API), so no
// network call is ever made: the test asserts the quota is really exhausted
// before submitting, and fails loudly instead of fetching if seeding failed.
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;
globalThis.localStorage = dom.window.localStorage;

const container = document.getElementById('root');

const VocabCard = (await import('../src/components/VocabCard.jsx')).default;
const quota = await import('../src/lib/quota.js');

const entry = {
  id: 'retry-test-word', fr: 'bonjour', en: 'hello', freq: 1,
  emoji: '👋', example: 'Bonjour tout le monde.', exampleEn: 'Hello everyone.',
};

const findButton = (text) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent.trim().includes(text));

async function typeSentence(textarea, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => {
    setter.call(textarea, value);
    textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

async function settle() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

// The check awaits a dynamic import of lib/groq before the mock result renders.
// Two fixed ticks are enough on a warm machine but not on a cold CI runner
// (verify failed at line 68 on run 51273276515), so wait for the condition.
async function waitFor(predicate, message, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await settle();
    if (predicate()) return;
  }
  assert.ok(predicate(), message);
}

async function renderCard(mockMode) {
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(VocabCard, {
      entry, cardDue: false, saved: false, disabled: false,
      onRate() {}, onToggleSave() {}, apiKey: '', mockMode,
    }));
  });
  await act(async () => { findButton('Take the challenge').click(); });
  const textarea = container.querySelector('textarea[aria-label="Your sentence"]');
  assert.ok(textarea, 'the challenge opens with a sentence field');
  return { root, textarea };
}

// --- success path: mock mode returns correct, no retry offered --------------
{
  const { root, textarea } = await renderCard(true);
  await typeSentence(textarea, 'Bonjour tout le monde !');
  await act(async () => { findButton('Check my sentence').click(); });
  await waitFor(
    () => [...container.querySelectorAll('div')].some((d) => /natural use of the expression/.test(d.textContent)),
    'the success feedback is shown',
  );
  assert.equal(findButton('Try again'), undefined, 'no retry button after a correct result');
  assert.equal(findButton('Check my sentence'), undefined, 'the check button is replaced by the result');
  await act(async () => { root.unmount(); });
}

// --- unsuccessful path: quota exhausted, retry keeps text and focus ---------
{
  // Exhaust the daily allowance through the quota module's own public API so
  // the real assertQuota guard throws before any fetch is attempted.
  quota.syncFromHeaders({
    get: (name) => ({ 'x-ratelimit-limit': '1', 'x-ratelimit-remaining': '0' })[name] ?? null,
  });
  assert.equal(quota.canCall(1), false, 'quota seeding worked — the guard will throw, no network call happens');

  const { root, textarea } = await renderCard(false);
  await typeSentence(textarea, 'Bonjour tout le monde !');
  await act(async () => { findButton('Check my sentence').click(); });
  await waitFor(() => findButton('Try again'), 'an unsuccessful result offers an explicit Try again button');

  const retry = findButton('Try again');
  assert.ok(retry, 'an unsuccessful result offers an explicit Try again button');
  assert.equal(findButton('Check my sentence'), undefined, 'the check button stays hidden while the result shows');

  await act(async () => { retry.click(); });
  await waitFor(() => findButton('Check my sentence'), 'the check button returns for the next attempt');

  assert.equal(findButton('Try again'), undefined, 'the retry button leaves with the result');
  assert.ok(findButton('Check my sentence'), 'the check button returns for the next attempt');
  assert.equal(textarea.value, 'Bonjour tout le monde !', 'the learner’s sentence is preserved, not wiped');
  assert.equal(dom.window.document.activeElement, textarea, 'focus moves to the sentence field');
  await act(async () => { root.unmount(); });
}

console.log('vocab-card-retry render test: all assertions passed');
