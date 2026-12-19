// Render coverage for keyboard focus and status messages in the held-out check.
// Run: node --import ./tests/register-jsx.mjs tests/held-out-check-focus.render.test.mjs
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
const HeldOutCheck = (await import('../src/components/HeldOutCheck.jsx')).default;

const container = document.getElementById('root');
const check = {
  id: 'chk-focus',
  scheduledSkill: 'grammar',
  items: [
    {
      assessmentId: 'grammar-1', sourceItemId: 'held-grammar-1', skill: 'grammar', cefr: 'A1',
      content: { prompt: 'Write the correct form of être for je.' },
      accept: ['suis'],
    },
    {
      assessmentId: 'vocab-1', sourceItemId: 'held-vocab-1', skill: 'vocabulary', cefr: 'A1',
      content: { prompt: 'House' },
      options: [{ id: 'house', text: 'maison' }, { id: 'cat', text: 'chat' }],
      correctOptionId: 'house',
    },
  ],
};

const findButton = (label) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.trim().includes(label) || button.getAttribute('aria-label')?.includes(label));
const statusRegions = () => [...container.querySelectorAll('[role="status"]')];
const itemGroup = () => container.querySelector('[role="group"][aria-label^="Check item"]');
const answerInput = () => container.querySelector('input[aria-label="Your answer in French"]');

async function mount(props = {}) {
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(
      React.StrictMode,
      null,
      React.createElement(HeldOutCheck, {
        check,
        onDone() {},
        apiKey: '',
        mockMode: true,
        level: 'A1',
        ...props,
      }),
    ));
  });
  return root;
}

async function unmount(root) {
  await act(async () => { root.unmount(); });
  if (document.activeElement) document.activeElement.blur();
}

async function type(element, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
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

// A submitted answer disables its old control. Focus must move to the new
// continuation, then to the fresh item, without exposing the hidden verdict.
{
  const completions = [];
  const root = await mount({ onDone: (value) => completions.push(value) });
  assert.ok(answerInput(), 'the typed assessment input renders');
  assert.equal(statusRegions().some((region) => region.textContent.trim()), false, 'the initial state is quiet');
  assert.equal(findButton('Submit answer').disabled, true, 'an empty answer cannot be submitted');

  await type(answerInput(), 'mauvaise');
  await click('Submit answer');
  const next = findButton('Record & next');
  assert.ok(next, 'the continuation renders after the answer');
  assert.ok(document.activeElement === next, 'focus moves to Record & next after submitting');
  assert.ok(statusRegions().some((region) => region.textContent.includes('Response recorded')), 'the recorded response is announced politely');
  assert.ok(!container.textContent.includes('Not quite'), 'the hidden wrong verdict is not revealed');

  await click('Record & next');
  const freshItem = itemGroup();
  assert.ok(freshItem, 'the fresh assessment item has a focus destination');
  assert.ok(document.activeElement === freshItem, 'focus moves to the fresh item after advancing');
  assert.ok(container.textContent.includes('House'), 'the second item renders');
  assert.equal(statusRegions().some((region) => region.textContent.trim()), false, 'the previous result announcement clears');

  await click('maison');
  const finish = findButton('Finish check');
  assert.ok(finish, 'the final continuation renders');
  assert.ok(document.activeElement === finish, 'focus moves to Finish check after the final answer');
  assert.ok(statusRegions().some((region) => region.textContent.includes('Response recorded')), 'the final recorded response is announced');

  await click('Finish check');
  assert.equal(completions.length, 1, 'the existing completion callback fires once');
  assert.equal(completions[0].perItem.length, 2, 'both item evidence records are preserved');
  assert.equal(completions[0].perItem[0].correct, false, 'the typed wrong answer keeps its existing evidence');
  assert.equal(completions[0].perItem[1].correct, true, 'the chosen answer keeps its existing evidence');
  assert.ok(completions[0].perItem.every((item) => item.status === 'scored'), 'the evidence statuses are unchanged');
  await unmount(root);
}

// Empty material stays honest and does not steal focus or announce a result.
{
  const root = await mount({ check: { id: 'empty', items: [] } });
  assert.ok(container.textContent.includes('No held-out material available today.'), 'the empty state remains visible');
  assert.equal(statusRegions().some((region) => region.textContent.trim()), false, 'the empty state has no result announcement');
  assert.equal(itemGroup(), null, 'the empty state has no item focus target');
  await unmount(root);
}

console.log('held-out-check-focus render test: PASS');
