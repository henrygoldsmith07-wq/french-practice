// Render coverage for the TrackPlayer comprehension-quiz keyboard journey.
//
// Run: node --import ./tests/register-jsx.mjs tests/listening-track-focus.render.test.mjs
//
// Start replaces its own button, answering locks the focused option and mounts
// Next, advancing replaces the question, and See my score replaces the quiz.
// Focus must follow each transition, and the verdict must be announced in
// words rather than carried by colour and icons alone.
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

const { TrackPlayer } = await import('../src/components/Listening.jsx');
const container = document.getElementById('root');
const root = createRoot(container);

const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const buttonWith = (text) => [...container.querySelectorAll('button')].find((button) => button.textContent.includes(text));
const quizCard = () => {
  const heading = [...container.querySelectorAll('h3')].find((item) => item.textContent === 'Comprehension check');
  assert.ok(heading, 'the comprehension card renders');
  return heading.parentElement;
};
const questionWith = (text) => [...quizCard().querySelectorAll('p')].find((item) => item.textContent === text);
const statusRegion = () => quizCard().querySelector('[role="status"][aria-live="polite"]');

const track = {
  id: 'focus-test-track',
  kind: 'dialogue',
  cefr: 'A2',
  title: 'Focus test track',
  description: 'A small authored track for the render walk.',
  sourceType: 'tts',
  lines: [{ fr: 'Bonjour, comment allez-vous ?', en: 'Hello, how are you?' }],
  questions: [
    {
      q: 'What is the first detail?',
      options: ['First correct answer', 'First wrong answer', 'Another wrong answer'],
      answer: 0,
    },
    {
      q: 'What is the second detail?',
      options: ['Second correct answer', 'Second wrong answer', 'Another second wrong answer'],
      answer: 0,
    },
  ],
};

const optionButtons = () => {
  const optionTexts = new Set(track.questions.flatMap((question) => question.options));
  return [...quizCard().querySelectorAll('button')].filter((button) => optionTexts.has(button.textContent.trim()));
};

const xpCalls = [];
const activityCalls = [];
const completionCalls = [];
const realRandom = Math.random;
Math.random = () => 0;

try {
  await act(async () => {
    root.render(React.createElement(TrackPlayer, {
      track,
      baseRate: 1,
      onXp: (amount) => xpCalls.push(amount),
      onActivity: (event) => activityCalls.push(event),
      onQuizComplete: (result) => completionCalls.push(result),
    }));
  });

  const exactButton = (label) => [...container.querySelectorAll('button')]
    .find((button) => button.textContent.trim() === label);
  const transcriptToggle = exactButton('Show');
  assert.ok(transcriptToggle, 'the transcript starts with a Show control');
  assert.ok(transcriptToggle.classList.contains('min-h-11'), 'Show has a 44px minimum height');
  assert.ok(transcriptToggle.classList.contains('min-w-11'), 'Show has a 44px minimum width');
  assert.equal(transcriptToggle.getAttribute('aria-expanded'), 'false', 'Show reports the collapsed state');
  const transcriptPanelId = transcriptToggle.getAttribute('aria-controls');
  assert.ok(transcriptPanelId, 'Show identifies its transcript panel');
  const transcriptPanel = () => document.getElementById(transcriptPanelId);
  assert.ok(transcriptPanel(), 'the controlled transcript state exists');

  await act(async () => { transcriptToggle.focus(); transcriptToggle.click(); });
  await tick();
  assert.equal(transcriptToggle.getAttribute('aria-expanded'), 'true', 'Show reports the expanded state');
  assert.ok(document.activeElement === transcriptToggle, 'opening the transcript keeps focus on its toggle');
  assert.match(transcriptPanel().textContent, /Bonjour, comment allez-vous/, 'Show reveals the French transcript');

  const translateToggle = exactButton('Translate');
  assert.ok(translateToggle, 'the revealed transcript offers Translate');
  assert.ok(translateToggle.classList.contains('min-h-11'), 'Translate has a 44px minimum height');
  assert.ok(translateToggle.classList.contains('min-w-11'), 'Translate has a 44px minimum width');
  assert.equal(translateToggle.getAttribute('aria-expanded'), 'false', 'Translate reports the collapsed state');
  assert.equal(translateToggle.getAttribute('aria-controls'), transcriptPanelId, 'Translate identifies the transcript region');
  await act(async () => { translateToggle.focus(); translateToggle.click(); });
  await tick();
  assert.equal(translateToggle.getAttribute('aria-expanded'), 'true', 'Translate reports the expanded state');
  assert.ok(document.activeElement === translateToggle, 'showing English keeps focus on its toggle');
  assert.match(transcriptPanel().textContent, /Hello, how are you/, 'Translate reveals the English line');

  await act(async () => { translateToggle.click(); });
  await tick();
  assert.equal(translateToggle.getAttribute('aria-expanded'), 'false', 'Hide English reports the collapsed state');
  assert.doesNotMatch(transcriptPanel().textContent, /Hello, how are you/, 'Hide English removes only the translation');
  assert.match(transcriptPanel().textContent, /Bonjour, comment allez-vous/, 'the French transcript stays visible');

  await act(async () => { transcriptToggle.focus(); transcriptToggle.click(); });
  await tick();
  assert.equal(transcriptToggle.getAttribute('aria-expanded'), 'false', 'Hide reports the collapsed transcript state');
  assert.ok(document.activeElement === transcriptToggle, 'closing the transcript keeps focus on its toggle');
  assert.ok(!exactButton('Translate'), 'hiding the transcript also hides its translation control');
  assert.match(transcriptPanel().textContent, /Hidden while you listen/, 'the hidden transcript state remains available');

  const lockedStart = buttonWith('Listen first to unlock');
  assert.ok(lockedStart, 'the quiz starts locked before listening');
  assert.equal(lockedStart.disabled, true, 'the locked start control is disabled');

  // jsdom has no speech engine, so speakLines takes its honest onEnd fallback.
  await act(async () => { container.querySelector('button[aria-label="Play"]').click(); });
  await tick();

  const start = buttonWith('Start the quiz');
  assert.ok(start, 'listening unlocks the quiz');
  assert.equal(start.disabled, false, 'the unlocked start control is enabled');
  await act(async () => { start.focus(); start.click(); });
  await tick();

  const firstQuestion = questionWith('What is the first detail?');
  assert.ok(firstQuestion, 'the first question renders after Start');
  const focusAfterStart = document.activeElement;
  const firstOptions = optionButtons();
  assert.equal(firstOptions.length, 3, 'all first-question options render');
  assert.equal(firstOptions[2].textContent.trim(), 'First correct answer', 'the deterministic shuffle moves the authored answer last');

  // A constant random makes the authored correct answer the last option, so
  // the first option is a known wrong answer without reading component state.
  await act(async () => { firstOptions[0].focus(); firstOptions[0].click(); });
  await tick();

  const wrongStatus = statusRegion();
  assert.ok(wrongStatus, 'the verdict is announced through a status region');
  assert.match(wrongStatus.textContent, /Not quite/, 'the wrong verdict is stated in words');
  assert.ok(wrongStatus.textContent.includes('First correct answer'), 'the status names the correct answer');
  assert.ok(focusAfterStart === firstQuestion, 'focus moves to the question after Start');
  assert.match(quizCard().textContent, /Not quite/, 'the visible verdict is text too');

  const next = buttonWith('Next question');
  assert.ok(next, 'a Next control is offered after answering');
  assert.ok(document.activeElement === next, 'focus moves to Next after answering');
  assert.ok(optionButtons().every((button) => button.disabled), 'the submitted options stay visible and locked');
  assert.match(quizCard().textContent, /First wrong answer/, 'the picked answer stays visible');

  await act(async () => { next.focus(); next.click(); });
  await tick();

  const secondQuestion = questionWith('What is the second detail?');
  assert.ok(secondQuestion, 'the second question renders after Next');
  assert.ok(document.activeElement === secondQuestion, 'focus moves to the fresh question after Next');
  assert.equal(statusRegion().textContent, '', 'the status clears for the next question');
  const secondOptions = optionButtons();
  assert.equal(secondOptions.length, 3, 'all second-question options render');
  assert.ok(secondOptions.every((button) => !button.disabled), 'the fresh options are enabled');
  assert.equal(secondOptions[2].textContent.trim(), 'Second correct answer', 'the second authored answer is also last');

  await act(async () => { secondOptions[2].focus(); secondOptions[2].click(); });
  await tick();

  assert.match(statusRegion().textContent, /Correct/, 'the correct verdict is announced in words');
  const seeScore = buttonWith('See my score');
  assert.ok(seeScore, 'the last answer offers the score control');
  assert.ok(document.activeElement === seeScore, 'focus moves to See my score after a correct answer');

  await act(async () => { seeScore.focus(); seeScore.click(); });
  await tick();

  assert.match(quizCard().textContent, /1\/2/, 'the existing grading still produces one out of two');
  const score = quizCard().querySelector('[tabindex="-1"]');
  assert.ok(score, 'the final score is programmatically focusable');
  assert.ok(document.activeElement === score, 'focus moves to the final score');
  assert.deepEqual(xpCalls, [5], 'the existing XP award is unchanged');
  assert.equal(activityCalls.length, 1, 'one scored activity is emitted');
  assert.equal(activityCalls[0].score, 50, 'the scored activity keeps the existing percentage');
  assert.equal(completionCalls.length, 1, 'one quiz completion is emitted');
  assert.equal(completionCalls[0].correct, 1, 'the completion keeps the correct count');
  assert.equal(completionCalls[0].total, 2, 'the completion keeps the question count');
  assert.equal(completionCalls[0].score, 50, 'the completion keeps the score');

  const retake = buttonWith('Retake');
  assert.ok(retake, 'the score offers Retake');
  await act(async () => { retake.focus(); retake.click(); });
  await tick();

  const retakeQuestion = questionWith('What is the first detail?');
  assert.ok(retakeQuestion, 'Retake presents a fresh first question');
  assert.ok(document.activeElement === retakeQuestion, 'focus moves to the fresh question after Retake');
  assert.equal(statusRegion().textContent, '', 'Retake clears the old verdict');
  assert.ok(optionButtons().every((button) => !button.disabled), 'Retake enables the fresh options');
} finally {
  await act(async () => { root.unmount(); });
  Math.random = realRandom;
}

console.log('PASS listening-track-focus render walk');
