// Today's conversation segment embeds ChatArena with the scenario already
// chosen by the plan. The standalone scenario rail and speed slider must not
// appear there: they had no working handlers and the rail's buttons wiped the
// transcript when tapped.
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;
dom.window.Element.prototype.scrollTo = function scrollTo() {}; // jsdom has no layout engine

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const ChatArena = (await import('../src/components/ChatArena.jsx')).default;
const assert = (await import('node:assert/strict')).default;

const scenario = {
  id: 'cafe', title: 'Au café', setup: 'Order at a café.', opener: 'Bonjour !',
  openerTranslation: 'Hello!',
};
const props = {
  apiKey: '', mockMode: true, ttsRate: 1, level: 'B1',
  onTtsRate() {}, onTurn() {}, onXp() {}, onGrammarTip() {},
  history: [], setHistory() {}, scenario, setScenario() {},
};

const container = document.getElementById('root');
const root = createRoot(container);
await act(async () => {
  root.render(React.createElement(ChatArena, { ...props, embedded: true }));
});
await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

assert.equal(container.querySelector('[aria-label="Choose a scenario"]'), null,
  'no inert scenario rail inside Today');
assert.equal(container.querySelector('[aria-label="Playback speed"]'), null,
  'no inert speed slider inside Today');
assert.ok(container.querySelector('[aria-label="Conversation mode"]'),
  'the working conversation-mode controls remain available');
assert.ok(container.querySelector('.px-3'),
  'the control rows keep their horizontal padding in the embedded view');
assert.equal(container.textContent.includes('Browse all'), false,
  'the browse-all button is hidden too');

// The standalone Speak tab still gets both controls.
await act(async () => {
  root.render(React.createElement(ChatArena, props));
});
await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
assert.ok(container.querySelector('[aria-label="Choose a scenario"]'), 'standalone rail still renders');
assert.ok(container.querySelector('[aria-label="Playback speed"]'), 'standalone slider still renders');

const redoTurn = {
  userText: 'Je suis 25 ans',
  mode: 'coach',
  evaluation: {
    scores: { overall: 82 },
    reply: 'Bonjour !',
    corrections: '',
    corrections_detailed: [],
    native_alternative: 'J’ai 25 ans',
    grammar_topic: null,
  },
  reply: 'Bonjour !',
  correctionPolicy: { preference: 'on', timing: 'immediate' },
};
await act(async () => {
  root.render(React.createElement(ChatArena, {
    ...props,
    embedded: true,
    history: [redoTurn],
    setHistory() {},
  }));
});
const redoButton = [...container.querySelectorAll('button')]
  .find((button) => button.textContent.trim() === 'Redo this turn →');
assert.ok(redoButton, 'the learner can start a redo');
await act(async () => {
  redoButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
});
assert.ok(container.textContent.includes('Retrying turn 1'), 'the composer enters redo mode');
const cancelButtons = [...container.querySelectorAll('button')]
  .filter((button) => button.textContent.trim() === 'Cancel redo');
assert.equal(cancelButtons.length, 2, 'both the bubble and composer redo controls render');
for (const [index, cancelButton] of cancelButtons.entries()) {
  assert.match(cancelButton.className, /(?:^|\s)min-h-11(?:\s|$)/, `Cancel redo ${index + 1} has a 44px minimum height`);
  assert.match(cancelButton.className, /(?:^|\s)min-w-11(?:\s|$)/, `Cancel redo ${index + 1} has a 44px minimum width`);
}
const retryInput = container.querySelector('input[aria-label="Retry reply"]');
assert.ok(retryInput, 'the redo composer keeps its retry input');
const inputSetter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
await act(async () => {
  inputSetter.call(retryInput, 'Je voudrais un café');
  retryInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
});
const composerCancel = [...container.querySelectorAll('button')]
  .filter((button) => button.textContent.trim() === 'Cancel redo')
  .at(-1);
await act(async () => {
  composerCancel.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
});
assert.equal(container.textContent.includes('Retrying turn 1'), false, 'cancelling leaves redo mode');
const preservedInput = container.querySelector('input[aria-label="Typed reply"]');
assert.ok(preservedInput, 'the ordinary composer returns after cancelling');
assert.equal(preservedInput.value, 'Je voudrais un café', 'cancelling redo preserves the learner draft');
await act(async () => { root.unmount(); });
