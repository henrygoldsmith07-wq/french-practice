// Render coverage for the PathSetup dialog and its Close action.
//
// Run: node --import ./tests/register-jsx.mjs tests/path-setup-dialog.render.test.mjs
//
// The dialog has a stable accessible name, Close has a phone-sized target,
// focus stays inside the modal, and closing still resets an unfinished setup
// without creating a path.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame = (callback) => setTimeout(() => callback(Date.now()), 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
dom.window.requestAnimationFrame = globalThis.requestAnimationFrame;
dom.window.cancelAnimationFrame = globalThis.cancelAnimationFrame;

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const assert = (await import('node:assert/strict')).default;
const PathSetup = (await import('../src/components/PathSetup.jsx')).default;

const trigger = document.createElement('button');
trigger.textContent = 'Open path setup';
document.body.appendChild(trigger);
trigger.focus();

const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
let closeCalls = 0;
let createdCalls = 0;

const renderSetup = async (open) => {
  await act(async () => {
    root.render(React.createElement(PathSetup, {
      open,
      onClose() { closeCalls += 1; },
      onCreated() { createdCalls += 1; },
    }));
  });
  await tick();
};
const dialog = () => container.querySelector('[role="dialog"][aria-modal="true"]');
const closeButton = () => container.querySelector('button[aria-label="Close learning path setup"]');
const heading = () => dialog()?.querySelector('h2')?.textContent;
const click = async (target) => {
  assert.ok(target, 'the expected control exists');
  await act(async () => { target.focus(); target.click(); });
  await tick();
};

try {
  await renderSetup(true);
  assert.ok(dialog(), 'the setup dialog renders');
  assert.equal(dialog().getAttribute('aria-label'), 'Learning path setup', 'the dialog has a stable accessible name');
  assert.equal(heading(), 'Your learning path', 'the goal step renders first');

  const close = closeButton();
  assert.ok(close, 'Close names the setup dialog it dismisses');
  assert.equal(close.getAttribute('type'), 'button', 'Close is an explicit non-submit button');
  assert.ok(close.classList.contains('min-h-11'), 'Close has a 44px minimum height');
  assert.ok(close.classList.contains('min-w-11'), 'Close has a 44px minimum width');
  assert.ok(dialog().contains(document.activeElement), 'focus moves inside the dialog');

  const focusables = [...dialog().querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  assert.ok(focusables.length > 1, 'the goal step has real controls');
  focusables[focusables.length - 1].focus();
  await act(async () => {
    window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  });
  assert.equal(document.activeElement, focusables[0], 'Tab from the last control wraps to the first');

  const travel = [...dialog().querySelectorAll('button')]
    .find((button) => button.textContent.includes('Travel') && button.textContent.includes('Order, book, haggle'));
  await click(travel);
  assert.equal(heading(), 'Placement test', 'choosing a goal opens the existing placement step');
  assert.equal(dialog().getAttribute('aria-label'), 'Learning path setup', 'the dialog name stays stable across steps');
  assert.ok(closeButton(), 'Close remains available during placement');

  const firstAnswer = dialog().querySelector('[role="radio"]');
  await click(firstAnswer);
  assert.equal(firstAnswer.getAttribute('aria-checked'), 'true', 'the placement answer is selected before closing');

  await click(closeButton());
  assert.equal(closeCalls, 1, 'Close calls the existing close route once');
  assert.equal(createdCalls, 0, 'closing an unfinished setup creates no path');
  await renderSetup(false);
  assert.equal(document.activeElement, trigger, 'closing returns focus to the opener');

  await renderSetup(true);
  assert.equal(heading(), 'Your learning path', 'reopening keeps the existing reset-to-goal behavior');
  assert.equal(dialog().querySelector('[role="radiogroup"]'), null, 'the unfinished placement answers stay cleared');
  assert.equal(createdCalls, 0, 'reopening still creates no path');
} finally {
  await act(async () => { root.unmount(); });
  container.remove();
  trigger.remove();
}

console.log('PASS path-setup-dialog render walk');
