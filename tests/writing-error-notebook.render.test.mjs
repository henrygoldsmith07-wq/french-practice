// Render coverage for the Writing screen's error notebook.
// Run: node --import ./tests/register-jsx.mjs tests/writing-error-notebook.render.test.mjs
//
// The learner keeps a wrong draft, hears the result, and can tell exposure
// from a delayed proof. The Check action is phone-sized and named per row.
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
const Writing = (await import('../src/components/Writing.jsx')).default;
const notebook = await import('../src/lib/errorNotebook.js');

const container = document.getElementById('root');
let root = null;
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonWith = (text) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.includes(text));
const notebookInput = () => container.querySelector('input[placeholder="Retype the correction…"]');
const inputFor = (original) => container.querySelector(`input[aria-label="Retype the correction for ${original}"]`);
const checkFor = (original) => inputFor(original)?.parentElement.querySelector('button');
const statusFor = (input) => {
  const id = input.getAttribute('aria-describedby');
  return id ? document.getElementById(id) : null;
};

async function type(input, value) {
  assert.ok(input, 'the notebook input renders');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await tick();
}

async function click(target) {
  assert.ok(target, 'the expected control renders');
  await act(async () => { target.focus(); target.click(); });
  await tick();
}

async function mountWriting() {
  root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null,
      React.createElement(Writing, { onXp() {}, onActivity() {} })));
  });
  await tick();
  const typing = buttonWith('Typing drill');
  assert.ok(typing, 'the Writing screen offers the typing drill');
  await click(typing);
}

async function unmount() {
  if (root) await act(async () => { root.unmount(); });
  root = null;
}

localStorage.clear();
const now = Date.now();
const freshOriginal = 'Je aller au parc.';
const freshCorrected = 'Je vais au parc.';
const delayedOriginal = 'Il avoir faim.';
const delayedCorrected = 'Il a faim.';
const freshList = notebook.addErrorNotebook({
  original: freshOriginal,
  corrected: freshCorrected,
  why: 'Conjugate aller.',
  ruleId: 'present-aller',
});
const fresh = freshList.find((entry) => entry.original === freshOriginal);
const delayedList = notebook.addErrorNotebook({
  original: delayedOriginal,
  corrected: delayedCorrected,
  why: 'Conjugate avoir.',
  ruleId: 'present-avoir',
});
const delayed = delayedList.find((entry) => entry.original === delayedOriginal);
assert.ok(fresh && delayed, 'the notebook fixtures are seeded');
notebook.markCorrectedByLearner(delayed.id, delayedCorrected, now - notebook.REHEARSE_GAP_MS - 1000);

try {
  await mountWriting();
  const firstInput = notebookInput();
  const firstCheck = firstInput?.parentElement.querySelector('button');
  assert.ok(firstCheck, 'the notebook Check control renders');
  assert.ok(firstCheck.classList.contains('min-h-11'), 'Check has a 44px minimum height');
  assert.equal(firstInput.getAttribute('aria-label'), `Retype the correction for ${delayedOriginal}`, 'the input names its correction');
  assert.equal(firstCheck.getAttribute('aria-label'), `Check the correction for ${delayedOriginal}`, 'Check names its correction');
  assert.equal(firstCheck.disabled, true, 'an empty notebook draft cannot be checked');

  // A wrong answer keeps the draft and exposes an associated, announced result.
  const freshInput = inputFor(freshOriginal);
  await type(freshInput, freshOriginal);
  assert.equal(checkFor(freshOriginal).disabled, false, 'a non-empty draft can be checked');
  await click(checkFor(freshOriginal));
  assert.equal(inputFor(freshOriginal).value, freshOriginal, 'a wrong answer preserves the draft');
  assert.equal(inputFor(freshOriginal).getAttribute('aria-invalid'), 'true', 'a wrong answer is marked invalid');
  const wrongStatus = statusFor(inputFor(freshOriginal));
  assert.ok(wrongStatus, 'the wrong result is associated with its input');
  assert.equal(wrongStatus.getAttribute('role'), 'status', 'the wrong result is announced politely');
  assert.match(wrongStatus.textContent, /Not quite/, 'the wrong result explains what to do');
  assert.equal(notebook.getErrorNotebook().find((entry) => entry.id === fresh.id).rehearsedAt ?? null, null, 'a wrong answer does not start the delayed clock');

  // The first correct answer is exposure, not a retired correction.
  await type(inputFor(freshOriginal), freshCorrected);
  assert.equal(inputFor(freshOriginal).getAttribute('aria-invalid'), null, 'editing clears the stale invalid state');
  await click(checkFor(freshOriginal));
  const rehearsedStatus = statusFor(inputFor(freshOriginal));
  assert.ok(rehearsedStatus, 'the rehearsed result is associated with its input');
  assert.match(rehearsedStatus.textContent, /Rehearsed/, 'the first pass says it was rehearsal');
  assert.match(rehearsedStatus.textContent, /returns tomorrow/, 'the first pass explains the delayed check');
  assert.equal(inputFor(freshOriginal).value, freshCorrected, 'a successful draft is not discarded');
  const rehearsed = notebook.getErrorNotebook().find((entry) => entry.id === fresh.id);
  assert.ok(rehearsed.rehearsedAt, 'the first pass records its rehearsal time');
  assert.equal(rehearsed.correctedByLearner, false, 'the first pass does not claim delayed proof');

  // A storage failure during delayed retirement is an alert, not a success.
  await type(inputFor(delayedOriginal), delayedCorrected);
  const originalSetItem = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = function () { throw new dom.window.DOMException('full', 'QuotaExceededError'); };
  try {
    await click(checkFor(delayedOriginal));
  } finally {
    dom.window.Storage.prototype.setItem = originalSetItem;
  }
  const errorStatus = statusFor(inputFor(delayedOriginal));
  assert.ok(errorStatus, 'a failed write has an associated message');
  assert.equal(errorStatus.getAttribute('role'), 'alert', 'a failed write uses an alert');
  assert.match(errorStatus.textContent, /Could not save this check/, 'a failed write says what happened');
  assert.equal(inputFor(delayedOriginal).value, delayedCorrected, 'a failed write preserves the draft');
  assert.equal(notebook.getErrorNotebook().find((entry) => entry.id === delayed.id).correctedByLearner, false, 'a failed write is not presented as retired');

  // Retrying the preserved draft can complete the delayed proof honestly.
  await click(checkFor(delayedOriginal));
  const retiredStatus = statusFor(inputFor(delayedOriginal));
  assert.ok(retiredStatus, 'the retired result is associated with its input');
  assert.equal(retiredStatus.getAttribute('role'), 'status', 'the retired result is announced politely');
  assert.match(retiredStatus.textContent, /delayed check is complete/, 'the delayed pass has its own success message');
  assert.equal(notebook.getErrorNotebook().find((entry) => entry.id === delayed.id).correctedByLearner, true, 'the delayed pass really retires the entry');
  await unmount();

  // The existing empty state remains quiet and usable.
  localStorage.clear();
  await mountWriting();
  assert.equal(notebookInput(), null, 'an empty notebook has no retype input');
  assert.match(container.textContent, /Error notebook empty/, 'the empty notebook explains what appears here');
} finally {
  await unmount();
  container.remove();
}

console.log('PASS writing-error-notebook render walk');
