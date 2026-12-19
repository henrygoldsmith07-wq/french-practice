// The spaced-practice engine had no user-facing entry point. This renders the
// actual Phrase Drills "Spaced review" screen over a due card, answers it in
// the UI, and checks both the learner-facing feedback and the saved schedule.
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
const { allSituationPhrases } = await import('../src/lib/drills.js');

const phrase = allSituationPhrases()[0];
assert.ok(phrase, 'the authored phrase pool is available');
const past = new Date(Date.now() - 2 * 86400000).toISOString();
const due = new Date(Date.now() - 1000).toISOString();

globalThis.localStorage = dom.window.localStorage;
localStorage.setItem('fp.srs', JSON.stringify({
  [phrase.id]: { S: 2, D: 5, due, lastReviewed: past, reps: 1, lapses: 0, history: [] },
}));

const SpacedPhraseRun = (await import('../src/components/SpacedPhraseRun.jsx')).default;
const container = document.getElementById('root');
const root = createRoot(container);
await act(async () => {
  root.render(React.createElement(SpacedPhraseRun, { poolMode: phrase.situationId, starred: [], onXp() {}, onBack() {} }));
});
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

assert.match(container.textContent, /Spaced review/);
assert.match(container.textContent, /Say it in French/);
assert.ok(container.textContent.includes(phrase.en), 'the due phrase is the first prompt');

const input = container.querySelector('#spaced-answer');
assert.ok(input, 'the answer field is labelled and reachable');
assert.equal(input.getAttribute('aria-label'), null); // it uses a real <label for>
const label = container.querySelector('label[for="spaced-answer"]');
assert.ok(label && label.textContent.includes('Your answer'), 'a visible label is associated with the input');

await act(async () => {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, 'definitely wrong');
  input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
});
const checkButton = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Check');
assert.ok(checkButton, 'a Check control is offered');
await act(async () => { checkButton.focus(); checkButton.click(); });
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

const status = container.querySelector('[role="status"][aria-live="polite"]');
assert.ok(status, 'feedback is announced politely');
assert.match(status.textContent, /Not quite/);
assert.match(status.textContent, /comes back today/);
assert.ok(status.textContent.includes(phrase.fr), 'the expected French line is shown');

const saved = JSON.parse(localStorage.getItem('fp.srs'))[phrase.id];
assert.equal(saved.lapses, 1, 'the miss is recorded in the real SRS key');
assert.ok(new Date(saved.due).getTime() > Date.now() - 60000, 'the card was rescheduled, not left stale');

// Focus follows the existing check, advance and finish transitions. The
// answer stays visible after checking, and a new answer starts empty.
const answerField = () => container.querySelector('#spaced-answer');
const nextAction = () => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Next' || button.textContent === 'See results');
const assertResultFocus = () => {
  assert.equal(document.activeElement?.getAttribute('tabindex'), '-1', 'the final result is programmatically focusable');
  assert.match(document.activeElement?.textContent || '', /^\d+\/\d+$/, 'focus lands on the final score');
};

const firstNext = nextAction();
assert.ok(firstNext, 'the checked answer offers its existing next action');
assert.equal(answerField().value, 'definitely wrong', 'checking preserves the learner’s answer');
assert.ok(answerField().disabled, 'the submitted answer stays visible but locked');
assert.equal(document.activeElement, firstNext, 'focus lands on Next or See results after checking');
await act(async () => { firstNext.focus(); firstNext.click(); });
if (answerField()) {
  assert.equal(document.activeElement, answerField(), 'focus returns to the next answer field');
  assert.equal(answerField().value, '', 'the next answer starts empty');
} else {
  assertResultFocus();
}

let advances = 0;
while (answerField() && advances < 20) {
  const field = answerField();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(field, 'definitely wrong');
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  const check = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Check');
  assert.ok(check, 'each remaining answer offers Check');
  await act(async () => { check.focus(); check.click(); });
  const action = nextAction();
  assert.ok(action, 'each checked answer offers its next action');
  assert.equal(document.activeElement, action, 'focus follows every checked answer');
  await act(async () => { action.focus(); action.click(); });
  advances += 1;
  if (answerField()) {
    assert.equal(document.activeElement, answerField(), 'focus follows every advance');
    assert.equal(answerField().value, '', 'each new answer preserves the empty-start contract');
  }
}
assert.equal(answerField(), null, 'the focused walk reaches the final result');
assertResultFocus();

await act(async () => { root.unmount(); });

// The hub is the real entry point: a learner must be able to reach the new
// mode from Phrase Drills, not only by importing the component in a test.
const PhraseDrills = (await import('../src/components/PhraseDrills.jsx')).default;
const hub = createRoot(container);
await act(async () => {
  hub.render(React.createElement(PhraseDrills, { initialPool: phrase.situationId, onXp() {}, onBack() {} }));
});
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const modeButton = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Spaced review'));
assert.ok(modeButton, 'Phrase Drills offers a Spaced review mode');
await act(async () => { modeButton.click(); });
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
assert.match(container.textContent, /Only phrases due today|Nothing is due right now|Say it in French/);
await act(async () => { hub.unmount(); });
