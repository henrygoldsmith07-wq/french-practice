// Render coverage for the DelayedReview keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/delayed-review-focus.render.test.mjs
//
// Self-marking replaces its buttons with the correction and Next. Advancing
// replaces Next with a fresh prompt, and the final Next replaces the prompt
// with the completion message. Focus must follow each transition, and the
// revealed correction must be announced in words through a status region.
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
const notebook = await import('../src/lib/errorNotebook.js');
const { DelayedReview } = await import('../src/components/TodaySegments.jsx');

const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonWith = (text) => [...container.querySelectorAll('button')].find((button) => button.textContent.includes(text));
const paragraphWith = (text) => [...container.querySelectorAll('p')].find((paragraph) => paragraph.textContent.includes(text));
const statusRegion = () => container.querySelector('[role="status"][aria-live="polite"]');

// Two real notebook corrections complete the delayed-retype lifecycle. The
// later timestamp sorts first, so the walk covers both self-mark choices and
// a real advance between two different prompts.
const now = Date.now();
function seedCorrection({ original, corrected, why, ruleId }, completedAt) {
  const list = notebook.addErrorNotebook({ original, corrected, why, ruleId });
  const entry = list.find((item) => item.original === original);
  assert.ok(entry, `seeded notebook entry: ${original}`);
  notebook.markCorrectedByLearner(entry.id, entry.corrected, completedAt - notebook.REHEARSE_GAP_MS - 1000);
  notebook.markCorrectedByLearner(entry.id, entry.corrected, completedAt);
}

localStorage.clear();
seedCorrection({
  original: 'Je aller au parc.',
  corrected: 'Je vais au parc.',
  why: 'Conjugate aller.',
  ruleId: 'present-aller',
}, now - 1000);
seedCorrection({
  original: 'Il avoir faim.',
  corrected: 'Il a faim.',
  why: 'Conjugate avoir.',
  ruleId: 'present-avoir',
}, now);

let xp = 0;
let completed = 0;
await act(async () => {
  root.render(React.createElement(React.StrictMode, null,
    React.createElement(DelayedReview, {
      count: 2,
      onXp: (amount) => { xp += amount; },
      onDone: () => { completed += 1; },
    }),
  ));
});
await tick();

try {
  assert.ok(paragraphWith('Prompt 1/2'), 'the first prompt renders');
  assert.ok(paragraphWith('«Il avoir faim.»'), 'the first original is shown before the correction');
  assert.ok(!container.textContent.includes('Il a faim.'), 'the first correction stays hidden before the self-mark');

  const remembered = buttonWith('I said it right');
  assert.ok(remembered, 'the first self-mark control renders');
  await act(async () => { remembered.focus(); remembered.click(); });
  await tick();

  const firstNext = buttonWith('Next');
  assert.ok(firstNext, 'Next replaces the self-mark controls after reveal');
  assert.ok(document.activeElement === firstNext, 'focus moves to Next after the self-mark buttons unmount');
  const firstStatus = statusRegion();
  assert.ok(firstStatus, 'the revealed correction has a polite status region');
  assert.match(firstStatus.textContent, /Correction revealed/, 'the status names the change in words');
  assert.ok(firstStatus.textContent.includes('Il a faim.'), 'the status includes the revealed correction');
  assert.equal(xp, 2, 'the first self-mark keeps its existing XP value');

  await act(async () => { firstNext.focus(); firstNext.click(); });
  await tick();

  const secondPrompt = paragraphWith('«Je aller au parc.»');
  assert.ok(secondPrompt, 'the fresh prompt renders after Next');
  assert.ok(document.activeElement === secondPrompt, 'focus moves to the fresh prompt after Next unmounts');
  assert.equal(statusRegion().textContent, '', 'the announcement clears for the fresh prompt');
  assert.ok(!container.textContent.includes('Je vais au parc.'), 'the second correction stays hidden before its self-mark');

  const neededHelp = buttonWith('Needed help');
  assert.ok(neededHelp, 'the second self-mark choice renders');
  await act(async () => { neededHelp.focus(); neededHelp.click(); });
  await tick();

  const secondNext = buttonWith('Next');
  assert.ok(secondNext, 'Next renders after the second reveal');
  assert.ok(document.activeElement === secondNext, 'focus moves to Next after the second reveal');
  assert.ok(statusRegion().textContent.includes('Je vais au parc.'), 'the second correction is announced');
  assert.equal(xp, 3, 'the second self-mark keeps its existing XP value');

  await act(async () => { secondNext.focus(); secondNext.click(); });
  await tick();

  const complete = paragraphWith('Review complete.');
  assert.ok(complete, 'the completion message renders after the final Next');
  assert.ok(document.activeElement === complete, 'focus moves to the completion message after the final Next');

  for (let waited = 0; waited < 2000 && completed === 0; waited += 25) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });
  }
  assert.equal(completed, 1, 'the existing completion callback still fires exactly once');
} finally {
  await act(async () => { root.unmount(); });
  container.remove();
}

console.log('PASS delayed-review-focus render walk');
