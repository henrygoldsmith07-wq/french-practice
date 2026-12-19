// Render check for the Session Report radar labels. The side labels must stay
// inside the canvas, and the canvas must scale down instead of overflowing a
// narrow phone screen.
//
// Run: node --import ./tests/register-jsx.mjs tests/radar-chart.render.test.mjs
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
Object.defineProperty(dom.window, 'devicePixelRatio', { value: 1, configurable: true });

const axes = ['Grammar', 'Fluency', 'Vocabulary', 'Pronunciation', 'Speed'];
// Measured in Chromium with the chart's real `11px system-ui, sans-serif` font.
const textWidths = {
  Grammar: 45.33740234375,
  Fluency: 36.6416015625,
  Vocabulary: 53.3564453125,
  Pronunciation: 67.50927734375,
  Speed: 30.29296875,
};
const labels = [];
const canvasContext = {
  textAlign: 'start',
  textBaseline: 'alphabetic',
  setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
  stroke() {}, fill() {}, arc() {}, closePath() {},
  measureText(text) {
    return { width: textWidths[text] ?? text.length * 6 };
  },
  fillText(text, x, y) {
    labels.push({ text, x, y, align: this.textAlign, baseline: this.textBaseline });
  },
};
dom.window.HTMLCanvasElement.prototype.getContext = () => canvasContext;

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;
const { RadarChart } = await import('../src/components/charts.jsx');

const container = document.getElementById('root');
const root = createRoot(container);

try {
  await act(async () => {
    root.render(React.createElement(RadarChart, { axes, values: [80, 70, 60, 50, 40] }));
    await Promise.resolve();
  });

  const canvas = container.querySelector('canvas');
  assert.ok(canvas, 'the radar canvas renders');
  assert.equal(labels.length, axes.length, 'every axis label is drawn');
  assert.equal(canvas.getAttribute('role'), 'img', 'the chart keeps its image role');
  assert.equal(
    canvas.getAttribute('aria-label'),
    'Radar: Grammar 80, Fluency 70, Vocabulary 60, Pronunciation 50, Speed 40',
    'the accessible name keeps every axis and value',
  );

  const padding = 4;
  for (const label of labels) {
    const width = textWidths[label.text];
    const left = label.align === 'left' ? label.x : label.align === 'right' ? label.x - width : label.x - width / 2;
    const right = left + width;
    const top = label.baseline === 'middle' ? label.y - 5.5 : label.y - 11;
    const bottom = top + 11;
    assert.ok(
      left >= padding && right <= canvas.width - padding && top >= padding && bottom <= canvas.height - padding,
      `${label.text} stays inside the canvas: ${JSON.stringify({ left, right, top, bottom, width: canvas.width, height: canvas.height })}`,
    );
  }

  assert.equal(canvas.style.maxWidth, '100%', 'the canvas can shrink to its container');
  assert.equal(canvas.style.height, 'auto', 'the canvas keeps its square ratio when it shrinks');

  console.log('RadarChart render test: PASS');
} finally {
  await act(async () => { root.unmount(); });
}
