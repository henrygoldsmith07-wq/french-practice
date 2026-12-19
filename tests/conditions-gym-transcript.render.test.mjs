// Render coverage for the Conditions Gym transcript disclosure.
//
// Run: node --import ./tests/register-jsx.mjs tests/conditions-gym-transcript.render.test.mjs
//
// The learner plays a synthetic condition, reveals the transcript to check
// what they heard, hides it again, and stops playback. The disclosure keeps
// its state, panel relationship and focus without changing the listening flow.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;

// The default hesitation condition uses speech but no Web Audio noise bed.
// Stub the browser speech engine so the real play handler can unlock the
// transcript in jsdom; no audio or network service is contacted.
Object.defineProperty(dom.window, 'speechSynthesis', {
  configurable: true,
  value: { getVoices: () => [], cancel() {}, speak() {} },
});
class TestUtterance {
  constructor(text) { this.text = text; }
}
globalThis.SpeechSynthesisUtterance = TestUtterance;
dom.window.SpeechSynthesisUtterance = TestUtterance;

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
const assert = (await import('node:assert/strict')).default;
const ConditionsGym = (await import('../src/components/ConditionsGym.jsx')).default;

const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const exactButton = (label) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.trim() === label);
const click = async (target) => {
  assert.ok(target, 'the expected control exists');
  await act(async () => { target.focus(); target.click(); });
  await tick();
};

try {
  await act(async () => {
    root.render(React.createElement(ConditionsGym, { ttsRate: 1, onBack() {} }));
  });
  await tick();

  const play = container.querySelector('button[aria-label="Play with condition"]');
  assert.ok(play, 'the synthetic condition can be played');
  assert.ok(!exactButton('Show'), 'the transcript stays locked before the first play');
  await click(play);

  const toggle = exactButton('Show');
  assert.ok(toggle, 'playing unlocks the transcript disclosure');
  assert.ok(toggle.classList.contains('min-h-11'), 'Show has a 44px minimum height');
  assert.ok(toggle.classList.contains('min-w-11'), 'Show has a 44px minimum width');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false', 'Show reports the collapsed state');
  const panelId = toggle.getAttribute('aria-controls');
  assert.ok(panelId, 'Show identifies its transcript panel');
  const panel = () => document.getElementById(panelId);
  assert.ok(panel(), 'the controlled transcript state exists');
  assert.match(panel().textContent, /Hidden — listen again, or reveal to check/, 'the hidden state explains how to reveal the transcript');

  await click(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true', 'Show reports the expanded state');
  assert.ok(document.activeElement === toggle, 'opening the transcript keeps focus on its toggle');
  assert.match(panel().textContent, /Bonjour|Paris|French|hello/i, 'Show reveals the authored French transcript');

  const hide = exactButton('Hide');
  assert.ok(hide, 'the revealed transcript offers Hide');
  await click(hide);
  assert.equal(hide.getAttribute('aria-expanded'), 'false', 'Hide reports the collapsed state');
  assert.ok(document.activeElement === hide, 'closing the transcript keeps focus on its toggle');
  assert.match(panel().textContent, /Hidden — listen again, or reveal to check/, 'hiding restores the listening prompt');

  const stop = container.querySelector('button[aria-label="Stop"]');
  await click(stop);
  assert.ok(container.querySelector('button[aria-label="Play with condition"]'), 'Stop returns to the play control');
  assert.ok(exactButton('Show'), 'stopping playback preserves the learner’s place at the transcript');
} finally {
  await act(async () => { root.unmount(); });
}

console.log('PASS conditions-gym-transcript render walk');
