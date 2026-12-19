// Render coverage for GlobalSearch's word-saving journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/global-search-save.render.test.mjs
//
// Saving keeps the query and result in place, exposes a phone-sized and
// clearly named action, survives reopening Search, and reports a failed write
// without marking the word as saved.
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
const GlobalSearch = (await import('../src/components/GlobalSearch.jsx')).default;
const { getNotebook } = await import('../src/lib/storage.js');

const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonWith = (text) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.trim() === text);
const searchInput = () => container.querySelector('input[aria-label="Search the whole studio"]');
const noticeText = () => [...container.querySelectorAll('[role="status"], [role="alert"]')]
  .map((node) => node.textContent).join(' ');

const renderSearch = async (open = true) => {
  await act(async () => {
    root.render(React.createElement(GlobalSearch, { open, onClose() {}, onGo() {} }));
  });
  await tick();
};

const search = async (value) => {
  const field = searchInput();
  assert.ok(field, 'the search input renders');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(field, value);
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await tick();
};

const click = async (target) => {
  assert.ok(target, 'the expected control exists');
  await act(async () => { target.focus(); target.click(); });
  await tick();
};

localStorage.clear();

try {
  await renderSearch();
  await search('le pain');

  const save = buttonWith('Save');
  assert.ok(save, 'the word result offers Save');
  assert.ok(save.classList.contains('min-h-11'), 'Save has a 44px minimum height');
  assert.ok(save.classList.contains('min-w-11'), 'Save has a 44px minimum width');
  assert.equal(save.getAttribute('aria-label'), 'Save le pain to your notebook', 'Save names the word and destination');
  assert.equal(searchInput().value, 'le pain', 'the query is intact before saving');

  await click(save);
  assert.equal(getNotebook().filter((entry) => entry.fr === 'le pain').length, 1, 'the word is written once');
  assert.equal(searchInput().value, 'le pain', 'saving preserves the query');
  assert.match(container.textContent, /le pain/, 'saving preserves the French result');
  const saved = buttonWith('Saved');
  assert.ok(saved, 'the saved state is visible as text');
  assert.equal(saved.getAttribute('aria-label'), 'le pain is saved in your notebook', 'the saved state has an accessible name');
  assert.equal(saved.disabled, true, 'a saved word cannot be saved twice');
  assert.match(noticeText(), /le pain saved to your notebook/, 'the successful save is announced');

  // Reopening resets the query but must not forget the notebook's saved state.
  await renderSearch(false);
  await renderSearch(true);
  await search('le pain');
  const reopenedSaved = buttonWith('Saved');
  assert.ok(reopenedSaved, 'an existing notebook word is still shown as saved after reopening');
  assert.equal(reopenedSaved.disabled, true, 'the reopened saved action remains unavailable');
  assert.equal(getNotebook().filter((entry) => entry.fr === 'le pain').length, 1, 'reopening does not duplicate the word');

  // The existing empty result remains available and keeps the learner's text.
  await search('no-such-word-zzz');
  assert.match(container.textContent, /Nothing for/, 'an empty search has a clear empty state');
  assert.equal(searchInput().value, 'no-such-word-zzz', 'the empty state preserves the query');

  // A quota failure must not be presented as a successful save.
  await search('fromage');
  const failureSave = buttonWith('Save');
  assert.ok(failureSave, 'a second word offers Save');
  const originalSetItem = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = function () { throw new dom.window.DOMException('full', 'QuotaExceededError'); };
  try {
    await click(failureSave);
  } finally {
    dom.window.Storage.prototype.setItem = originalSetItem;
  }
  assert.equal(getNotebook().some((entry) => entry.fr === 'le fromage'), false, 'a failed write is not recorded');
  assert.equal(buttonWith('Save')?.disabled, false, 'a failed save remains retryable');
  assert.match(container.querySelector('[role="alert"]')?.textContent || '', /Could not save le fromage/, 'the failed write has an alert');
  assert.equal(searchInput().value, 'fromage', 'a failed save preserves the query');
} finally {
  await act(async () => { root.unmount(); });
  container.remove();
}

console.log('PASS global-search-save render walk');
