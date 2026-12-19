// Render coverage for the typed Phrase Drills keyboard and screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/phrase-drills-focus.render.test.mjs
//
// Check disables the answer and removes its button; Next removes itself. Focus
// must follow those transitions, and the verdict must be announced in words.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;

const lines = [
  { id: 'test:hello', fr: 'Bonjour', en: 'Hello', source: 'Test' },
  { id: 'test:thanks', fr: 'Merci', en: 'Thank you', source: 'Test' },
];
localStorage.setItem('fp.starredLines', JSON.stringify(lines));

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const assert = (await import('node:assert/strict')).default;
const PhraseDrills = (await import('../src/components/PhraseDrills.jsx')).default;

const container = document.getElementById('root');
const root = createRoot(container);
const flush = async () => {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};
const buttons = () => [...container.querySelectorAll('button')];
const answer = () => container.querySelector('input[lang="fr"]');
const nextAction = () => buttons().find((button) => /^(Next|See result)/.test(button.textContent.trim()));
const checkAction = () => buttons().find((button) => button.textContent.trim() === 'Check');
const currentLine = () => lines.find((line) => container.textContent.includes(line.en));

await act(async () => {
  root.render(React.createElement(PhraseDrills, { initialPool: 'starred', onXp() {}, onBack() {} }));
});
await flush();

const modeButton = buttons().find((button) => button.textContent.includes('Say it in French'));
assert.ok(modeButton, 'the typed drill is reachable from the real hub');
await act(async () => { modeButton.click(); });
await flush();

async function enterWrongAnswer() {
  const field = answer();
  const line = currentLine();
  assert.ok(field, 'the typed answer field renders');
  assert.ok(line, 'the current authored prompt is identifiable');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(field, 'definitely wrong');
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  return line;
}

let line = await enterWrongAnswer();
await act(async () => { checkAction().focus(); checkAction().click(); });
await flush();

const status = container.querySelector('[role="status"][aria-live="polite"]');
assert.ok(status, 'the verdict is announced through a polite status region');
assert.match(status.textContent, /Not quite/);
assert.ok(status.textContent.includes(line.fr), 'the announcement includes the expected French line');
assert.equal(answer().value, 'definitely wrong', 'checking preserves the submitted answer');
assert.equal(answer().disabled, true, 'the submitted answer stays visible but locked');

const firstNext = nextAction();
assert.ok(firstNext, 'the checked answer offers Next');
assert.equal(document.activeElement, firstNext, 'focus moves to Next after checking');
await act(async () => { firstNext.click(); });
await flush();

assert.ok(answer(), 'the second phrase renders after Next');
assert.equal(answer().value, '', 'the next answer starts empty');
assert.equal(document.activeElement, answer(), 'focus returns to the next answer field');
assert.equal(status.textContent, '', 'the announcement clears for the next phrase');

line = await enterWrongAnswer();
await act(async () => { checkAction().focus(); checkAction().click(); });
await flush();
const seeResult = nextAction();
assert.ok(seeResult, 'the last checked answer offers See result');
assert.match(seeResult.textContent, /See result/);
assert.equal(document.activeElement, seeResult, 'focus moves to See result after the last check');
await act(async () => { seeResult.click(); });
await flush();

assert.equal(answer(), null, 'the answer surface unmounts at the final score');
const finalScore = container.querySelector('[tabindex="-1"]');
assert.ok(finalScore, 'the final score is programmatically focusable');
assert.equal(document.activeElement, finalScore, 'focus lands on the final score');
assert.match(finalScore.textContent, /0\/2/, 'the existing score is unchanged');

await act(async () => { root.unmount(); });
console.log('PASS phrase-drills-focus render walk');
