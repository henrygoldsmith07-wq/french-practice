// Render coverage for the Dictation listening drill's keyboard and
// screen-reader journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/dictation-focus.render.test.mjs
//
// Check unmounts the textarea and its button; Next sentence unmounts the
// result and remounts a disabled textarea. Focus must follow the learner
// through each transition, and the verdict must be announced in words through
// a status region, not carried by colour alone.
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

const Dictation = (await import('../src/components/Dictation.jsx')).default;
const container = document.getElementById('root');
const root = createRoot(container);

await act(async () => {
  root.render(React.createElement(Dictation, { ttsRate: 1, onXp() {}, onActivity() {} }));
});
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

assert.match(container.textContent, /Dictée/, 'the drill heading renders');

// Before play, the textarea is disabled and the Play button is the way in.
const textareaBefore = container.querySelector('textarea');
assert.ok(textareaBefore, 'the answer field exists');
assert.equal(textareaBefore.disabled, true, 'the answer field starts disabled until the audio is played');

const playButton = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Play'));
assert.ok(playButton, 'a Play control is offered');

// Pressing Play enables the textarea and moves focus into it.
await act(async () => { playButton.focus(); playButton.click(); });
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

const textarea = container.querySelector('textarea');
assert.equal(textarea.disabled, false, 'the answer field enables after play');
assert.equal(document.activeElement, textarea, 'focus moves to the answer field after play');

// Type an answer and check it. The textarea and Check button unmount; the
// result appears. Focus must land on the result, not the page body.
await act(async () => {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(textarea, 'zzz wrong answer');
  textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
});

const checkButton = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Check'));
assert.ok(checkButton, 'a Check control is offered');
await act(async () => { checkButton.focus(); checkButton.click(); });
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

// The result is announced in words through a polite status region.
const status = container.querySelector('[role="status"][aria-live="polite"]');
assert.ok(status, 'the verdict is announced through a status region');
assert.match(status.textContent, /percent/, 'the status region states the score in words');
assert.match(status.textContent, /XP/, 'the status region states the XP earned');

// Focus lands on the result container, which is programmatically focusable.
const resultBox = container.querySelector('[tabindex="-1"]');
assert.ok(resultBox, 'the result container is programmatically focusable');
assert.equal(document.activeElement, resultBox, 'focus moves to the result after checking');

// The submitted answer stays visible beside the feedback.
assert.match(container.textContent, /You wrote/, 'the submitted answer section is shown');
assert.match(container.textContent, /zzz wrong answer/, 'the submitted words are preserved');

// Next sentence unmounts the result and remounts a disabled textarea. Focus
// returns to the Play button, the only enabled way forward.
const nextButton = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Next sentence'));
assert.ok(nextButton, 'a Next sentence control is offered');
await act(async () => { nextButton.focus(); nextButton.click(); });
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

const textareaAfter = container.querySelector('textarea');
assert.ok(textareaAfter, 'a fresh answer field remounts');
assert.equal(textareaAfter.disabled, true, 'the fresh answer field waits for play again');
assert.equal(textareaAfter.value, '', 'the fresh answer field is empty');

const playButtonAfter = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Play'));
assert.equal(document.activeElement, playButtonAfter, 'focus returns to Play after advancing');

// The status region clears for the new sentence.
assert.equal(status.textContent, '', 'the status region clears for the next sentence');

await act(async () => { root.unmount(); });
console.log('PASS dictation-focus render walk');
