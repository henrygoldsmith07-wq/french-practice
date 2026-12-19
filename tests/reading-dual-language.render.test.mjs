// Render coverage for Reading's dual-language disclosure in both reader types.
//
// Run: node --import ./tests/register-jsx.mjs tests/reading-dual-language.render.test.mjs
//
// The learner opens a graded reader and an interactive story, shows and hides
// English, and keeps the current quiz answer or story place. The toggle must
// expose its state and controlled reading region without changing the flow.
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
const Reading = (await import('../src/components/Reading.jsx')).default;

const container = document.getElementById('root');
const root = createRoot(container);
const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const exactButton = (label) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.trim() === label);
const buttonWith = (text) => [...container.querySelectorAll('button')]
  .find((button) => button.textContent.includes(text));
const click = async (target) => {
  assert.ok(target, 'the expected control exists');
  await act(async () => { target.focus(); target.click(); });
  await tick();
};
const controlledPanel = (toggle) => {
  const panelId = toggle.getAttribute('aria-controls');
  assert.ok(panelId, 'the disclosure identifies its reading region');
  const panel = document.getElementById(panelId);
  assert.ok(panel, 'the controlled reading region exists');
  return panel;
};
const assertTargetAndState = (toggle) => {
  assert.ok(toggle.classList.contains('min-h-11'), 'Dual-language has a 44px minimum height');
  assert.ok(toggle.classList.contains('min-w-11'), 'Dual-language has a 44px minimum width');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false', 'Dual-language reports the collapsed state');
  controlledPanel(toggle);
};

try {
  await act(async () => {
    root.render(React.createElement(Reading, { apiKey: '', mockMode: true, onXp() {}, onActivity() {} }));
  });
  await tick();

  // Graded reader: the English disclosure keeps focus and the French text.
  await click(buttonWith('Un week-end à Lyon'));
  let toggle = exactButton('Dual-language');
  assert.ok(toggle, 'the graded reader offers Dual-language');
  assertTargetAndState(toggle);
  let panel = controlledPanel(toggle);
  assert.doesNotMatch(panel.textContent, /Saturday morning/, 'English starts hidden');
  await click(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true', 'Show English reports the expanded state');
  assert.ok(document.activeElement === toggle, 'showing English keeps focus on the toggle');
  assert.match(panel.textContent, /Saturday morning/, 'Show English reveals the authored translation');
  assert.match(panel.textContent, /Samedi matin/, 'the French passage stays visible');
  let hide = exactButton('Hide English');
  await click(hide);
  assert.equal(hide.getAttribute('aria-expanded'), 'false', 'Hide English reports the collapsed state');
  assert.ok(document.activeElement === hide, 'hiding English keeps focus on the toggle');
  assert.doesNotMatch(panel.textContent, /Saturday morning/, 'Hide English removes only the translation');
  assert.match(panel.textContent, /Samedi matin/, 'hiding English preserves the French passage');

  // A quiz answer and its Next action survive a mid-attempt language toggle.
  await click(exactButton('Start the quiz'));
  await click(buttonWith('A typical Lyon restaurant'));
  assert.ok(exactButton('Next question'), 'the answered quiz offers Next question');
  await click(exactButton('Dual-language'));
  assert.ok(exactButton('Next question'), 'showing English preserves the answered quiz');
  assert.match(container.textContent, /What is a "bouchon"\?/, 'the current question stays on screen');
  await click(exactButton('Hide English'));
  assert.ok(exactButton('Next question'), 'hiding English preserves the answered quiz');

  // Interactive story: the same disclosure works after a branching choice.
  await click(container.querySelector('button[aria-label="Back to reading"]'));
  await click(buttonWith('La porte bleue'));
  toggle = exactButton('Dual-language');
  assert.ok(toggle, 'the interactive story offers Dual-language');
  assertTargetAndState(toggle);
  panel = controlledPanel(toggle);
  await click(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true', 'the story disclosure reports expanded state');
  assert.match(panel.textContent, /One Tuesday evening/, 'the story reveals its English translation');
  await click(buttonWith('Vous ouvrez la porte.'));
  hide = exactButton('Hide English');
  assert.ok(hide, 'the story choice preserves the learner’s language choice');
  panel = controlledPanel(hide);
  assert.match(panel.textContent, /Behind the door/, 'the next story node keeps English visible');
  await click(hide);
  assert.equal(hide.getAttribute('aria-expanded'), 'false', 'the story disclosure reports collapsed state');
  assert.doesNotMatch(panel.textContent, /Behind the door/, 'hiding English affects the current story node');
  assert.match(panel.textContent, /Derrière la porte/, 'the current French story node remains visible');
} finally {
  await act(async () => { root.unmount(); });
}

console.log('PASS reading-dual-language render walk');
