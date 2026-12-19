// Render coverage for the shadowing and flip-card Phrase Drills journeys.
//
// Run: node --import ./tests/register-jsx.mjs tests/phrase-drills-modes-focus.render.test.mjs
//
// Revealing or advancing must not leave keyboard focus on the page body, and
// the revealed French line must be announced without changing the drill score.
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
const buttonWithText = (text) => buttons().find((button) => button.textContent.trim() === text);
const modeButton = (text) => buttons().find((button) => button.textContent.includes(text));
const status = () => container.querySelector('[role="status"][aria-live="polite"]');
const finalScore = () => [...container.querySelectorAll('p[tabindex="-1"]')]
  .find((paragraph) => /^\d+\/\d+$/.test(paragraph.textContent.trim()));
const playLine = () => buttons().find((button) => button.textContent.includes('Play line'));
const flipCard = () => buttons().find((button) => button.className.includes('min-h-[140px]'));

async function press(button) {
  assert.ok(button, 'the expected control is rendered');
  await act(async () => { button.focus(); button.click(); });
  await flush();
}

await act(async () => {
  root.render(React.createElement(PhraseDrills, { initialPool: 'starred', onXp() {}, onBack() {} }));
});
await flush();

// Shadowing: Show text unmounts its own button. Focus moves to the revealed
// line, then to Play line on the next phrase and to the final score.
await press(modeButton('Shadowing'));
const firstPlay = playLine();
assert.ok(firstPlay, 'shadowing starts with its audio action');
await press(buttonWithText('Show text'));
const revealedShadowLine = container.querySelector('p[lang="fr"]');
assert.ok(revealedShadowLine, 'the shadowing French line is revealed');
assert.ok(document.activeElement === revealedShadowLine, 'focus moves to the revealed shadowing line');
assert.match(status().textContent, /Bonjour|Merci/, 'the revealed shadowing line is announced');

await press(buttonWithText('Got it'));
assert.ok(playLine(), 'the next shadowing phrase renders');
assert.ok(document.activeElement === playLine(), 'focus returns to Play line after advancing');
assert.equal(status().textContent, '', 'the next shadowing phrase clears the old announcement');
await press(buttonWithText('Got it'));
assert.ok(finalScore(), 'the shadowing final score renders');
assert.ok(document.activeElement === finalScore(), 'focus lands on the shadowing final score');
assert.match(finalScore().textContent, /2\/2/, 'shadowing self-marking still counts both Got it answers');

// Return to the real hub and walk flip cards through the same transitions.
await press(buttonWithText('Back to drills'));
await press(modeButton('Flip cards'));
const firstFlip = flipCard();
assert.ok(firstFlip, 'the flip card is a keyboard button');
await press(firstFlip);
assert.ok(document.activeElement === firstFlip, 'flipping keeps focus on the card button');
assert.equal(firstFlip.getAttribute('aria-expanded'), 'true', 'the flip state is exposed to assistive technology');
assert.match(status().textContent, /Bonjour|Merci/, 'the revealed flip-card French line is announced');

await press(buttonWithText('Easy'));
const secondFlip = flipCard();
assert.ok(secondFlip, 'the next flip card renders');
assert.ok(document.activeElement === secondFlip, 'focus returns to the next flip card after rating');
assert.equal(secondFlip.getAttribute('aria-expanded'), 'false', 'the next flip card starts hidden');
assert.equal(status().textContent, '', 'the next flip card clears the old announcement');
await press(secondFlip);
await press(buttonWithText('Easy'));
assert.ok(finalScore(), 'the flip-card final score renders');
assert.ok(document.activeElement === finalScore(), 'focus lands on the flip-card final score');
assert.match(finalScore().textContent, /2\/2/, 'flip-card self-marking still counts both Easy answers');

await act(async () => { root.unmount(); });
console.log('PASS phrase-drills-modes-focus render walk');
