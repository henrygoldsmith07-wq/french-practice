// The panel is the normal entry point: its "Current Streak" number used to cap
// at 2 however many days the learner had practised. Seed four real consecutive
// practice days through the canonical session-history key and read the number
// the learner actually sees.
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }

const dayBack = (n) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d.toISOString();
};
const sessions = [0, 1, 2, 3].map((n) => ({ id: `s${n}`, date: dayBack(n), xpEarned: 30 }));
globalThis.localStorage = dom.window.localStorage;
localStorage.setItem('fp.sessionHistory.v1', JSON.stringify(sessions));

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const HabitTracker = (await import('../src/components/HabitTracker.jsx')).default;
const assert = (await import('node:assert/strict')).default;

const container = document.getElementById('root');
const root = createRoot(container);
await act(async () => {
  root.render(React.createElement(HabitTracker, { open: true, onClose() {} }));
});
await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

const text = container.textContent;
assert.match(text, /Current Streak/i, 'the streak panel renders');
const four = [...container.querySelectorAll('span')].some((el) => el.textContent.trim() === '4');
assert.ok(four, `four consecutive practice days must display 4, not 2 (panel text: ${text.slice(0, 300)})`);
// "Longest streak" is only rendered when it exceeds the current run; four
// consecutive days make them equal, so no shorter historical number is shown.
assert.doesNotMatch(text, /Longest streak:\s*[123]\b/);

await act(async () => { root.unmount(); });
