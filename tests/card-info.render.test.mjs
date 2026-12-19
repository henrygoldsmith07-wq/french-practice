// Card Info, reached the way a learner reaches it: Vocabulary -> a pack deck
// -> "Card info". The panel must show the real stored history, not a mock.
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;
globalThis.localStorage = dom.window.localStorage;
const container = document.getElementById('root');

const click = async (button) => {
  await act(async () => { button.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

localStorage.setItem('fp.srs', JSON.stringify({
  'qty-beaucoup': {
    S: 5, D: 4, interval: 5, due: '2020-01-01T00:00:00.000Z',
    lastReviewed: '2026-11-28T10:00:00.000Z', reps: 2, lapses: 1, lastRating: 'good',
    history: [
      { at: '2026-11-26T10:00:00.000Z', rating: 'again' },
      { at: '2026-11-28T10:00:00.000Z', rating: 'good' },
    ],
  },
}));

const Vocabulary = (await import('../src/components/Vocabulary.jsx')).default;
const app = createRoot(container);
await act(async () => {
  app.render(React.createElement(Vocabulary, { apiKey: '', mockMode: true, onActivity() {}, onXp() {} }));
});
await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const pack = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Quantities & Amounts'));
assert.ok(pack, 'the learner can open a themed pack from the hub');
await click(pack);
assert.match(container.textContent, /beaucoup/, 'the studied word is the card on screen');

const toggle = [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Card info');
assert.ok(toggle, 'the review surface offers card info');
assert.equal(toggle.getAttribute('aria-expanded'), 'false');
await click(toggle);

const panel = container.querySelector('#card-info-panel');
assert.ok(panel, 'card info opens on the real review deck');
assert.equal(toggle.getAttribute('aria-expanded'), 'true', 'the toggle reports its state');
const text = panel.textContent;
for (const label of ['Next review', 'Due now', 'Last gap', '5 days', 'Recall chance', 'Misses', 'Recent answers']) {
  assert.ok(text.includes(label), `card info shows ${label}`);
}
assert.match(text, /Good[\s\S]*Again/, 'history is newest first');
assert.ok(text.includes('26 Nov 2026') && text.includes('28 Nov 2026'), 'real answer dates are shown');
assert.equal(/stability|difficulty|retrievability/i.test(text), false, 'no engine jargon is exposed');

const close = [...panel.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Close card info');
assert.ok(close, 'the panel can be dismissed');
await act(async () => { close.focus(); });
assert.equal(document.activeElement, close, 'the Close control can receive keyboard focus');
await click(close);
assert.equal(container.querySelector('#card-info-panel'), null, 'closing hides the panel');
assert.ok(document.activeElement === toggle, 'closing returns focus to the Card info toggle');

// A word with no stored card says so instead of inventing a history.
const next = [...container.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Next card');
assert.ok(next, 'the deck can advance');
await click(next);
const reopen = [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Card info');
await click(reopen);
assert.match(container.querySelector('#card-info-panel').textContent, /hasn't been studied yet/);

await act(async () => { app.unmount(); });
