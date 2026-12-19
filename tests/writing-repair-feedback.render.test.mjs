// Render coverage for the writing repair loop's attempt feedback.
// Run: node --import ./tests/register-jsx.mjs tests/writing-repair-feedback.render.test.mjs
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;
const WritingRepairLoop = (await import('../src/components/WritingRepairLoop.jsx')).default;

const container = document.getElementById('root');
const correction = {
  original: "J'ai allé au marché.",
  correction: 'Je suis allé au marché.',
  why: 'past tense with être',
  recurrences: 0,
};
const wrongMessage = 'Not quite yet. Compare your answer with the improved version, then try again.';
const correctMessage = 'Correct. This repair is complete.';

const findButton = (label) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.trim().includes(label));
const statusRegions = () => [...container.querySelectorAll('[role="status"]')];
const input = () => container.querySelector('input[lang="fr"]');
const rewrite = () => container.querySelector('textarea[lang="fr"]');

async function mount(props = {}) {
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(
      React.StrictMode,
      null,
      React.createElement(WritingRepairLoop, { corrections: [correction], ...props }),
    ));
  });
  return root;
}

async function unmount(root) {
  await act(async () => { root.unmount(); });
  if (document.activeElement) document.activeElement.blur();
}

async function type(element, value, prototype) {
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
  await act(async () => {
    setter.call(element, value);
    element.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

async function click(label) {
  const button = findButton(label);
  assert.ok(button, `the ${label} button renders`);
  assert.equal(button.disabled, false, `the ${label} button is enabled`);
  await act(async () => {
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
}

// A wrong attempt is explained, announced and associated with the preserved draft.
{
  const recorded = [];
  const repaired = [];
  const root = await mount({
    onRecorded: (value) => recorded.push(value),
    onRepaired: (value) => repaired.push(value),
  });
  assert.ok(input(), 'the repair input renders');
  assert.equal(findButton('Check').disabled, true, 'an empty repair cannot be checked');
  assert.equal(statusRegions().length, 0, 'the initial state is quiet');

  await type(input(), "J'ai allé au marché.", dom.window.HTMLInputElement.prototype);
  await click('Check');
  assert.ok(container.textContent.includes(wrongMessage), 'a wrong repair says what to do next');
  assert.ok(statusRegions().some((region) => region.textContent === wrongMessage), 'the wrong repair is announced politely');
  assert.equal(input().value, "J'ai allé au marché.", 'the wrong draft is preserved');
  assert.equal(input().getAttribute('aria-invalid'), 'true', 'the wrong draft is marked invalid');
  const describedBy = input().getAttribute('aria-describedby');
  assert.ok(describedBy, 'the feedback is associated with the input');
  assert.ok(statusRegions().some((region) => region.id === describedBy), 'the described-by target is the status message');
  assert.equal(recorded.length, 0, 'a wrong repair is not recorded as success');
  assert.equal(repaired.length, 0, 'a wrong repair does not complete the loop');

  await type(input(), 'Je suis allé au marché.', dom.window.HTMLInputElement.prototype);
  assert.ok(!container.textContent.includes(wrongMessage), 'editing clears the stale wrong verdict');
  assert.equal(input().value, 'Je suis allé au marché.', 'editing preserves the new draft');
  await click('Check');
  assert.ok(container.textContent.includes(correctMessage), 'a correct repair shows an explicit result');
  assert.ok(statusRegions().some((region) => region.textContent === correctMessage), 'the correct repair is announced');
  assert.equal(input().getAttribute('aria-invalid'), null, 'the accepted draft is not marked invalid');
  assert.equal(recorded.length, 1, 'the accepted repair is recorded once');
  assert.equal(recorded[0].typed, 'Je suis allé au marché.', 'the accepted draft reaches the existing callback');
  assert.equal(repaired.length, 1, 'the existing completion callback still fires');

  await click('Check');
  assert.equal(recorded.length, 1, 'rechecking does not duplicate the repair record');
  assert.equal(repaired.length, 1, 'rechecking does not duplicate completion');
  await unmount(root);
}

// The rewrite result is also a status message, and empty corrections stay quiet.
{
  const repaired = [];
  const root = await mount({ onRepaired: (...args) => repaired.push(args) });
  await type(input(), 'Je suis allé au marché.', dom.window.HTMLInputElement.prototype);
  await click('Check');
  await type(rewrite(), 'Je suis allé au marché avec mes amis.', dom.window.HTMLTextAreaElement.prototype);
  await click('Save my rewrite');
  assert.ok(statusRegions().some((region) => /1 sentence repaired by you/.test(region.textContent)), 'the rewrite summary is announced');
  assert.equal(repaired.at(-1)[1], 'Je suis allé au marché avec mes amis.', 'the rewrite text is preserved for the existing callback');
  await unmount(root);

  const emptyRoot = await mount({ corrections: [] });
  assert.equal(container.textContent, '', 'no corrections renders no repair UI');
  assert.equal(statusRegions().length, 0, 'the empty state has no announcement');
  await unmount(emptyRoot);
}

console.log('writing-repair-feedback render test: PASS');
