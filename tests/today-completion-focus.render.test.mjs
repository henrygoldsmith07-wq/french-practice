// Regression coverage for the parent Today session's final focus handoff.
// Run: node --import ./tests/register-jsx.mjs tests/today-completion-focus.render.test.mjs
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;
globalThis.sessionStorage = dom.window.sessionStorage;
dom.window.Element.prototype.scrollTo = function scrollTo() {}; // jsdom has no layout engine

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;
const storage = await import('../src/lib/storage.js');
const studyFlow = await import('../src/lib/studyFlow.js');
const studyAsync = await import('../src/lib/studyFlowAsync.js');
const { loadAllEntries } = await import('../src/lib/vocabAsync.js');
const { getScenariosAsync } = await import('../src/lib/data.js');
const { ensureGrammarTopics } = await import('../src/lib/todayCapabilities.js');
const { loadListeningTracks } = await import('../src/lib/listeningAsync.js');
const TodaySession = (await import('../src/components/TodaySession.jsx')).default;

const container = document.getElementById('root');
const root = createRoot(container);
const button = (label) => [...container.querySelectorAll('button')]
  .find((node) => node.textContent.trim().includes(label) || node.getAttribute('aria-label')?.includes(label));
const click = async (label) => {
  const target = button(label);
  assert.ok(target, `the ${label} control renders`);
  await act(async () => { target.click(); });
};
const settle = async (ms = 30) => {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
};

try {
  localStorage.clear();
  sessionStorage.clear();
  // Use the app's consent-first path, then place enrolment on a real check day.
  studyFlow.recordStudyConsent('accepted', { enrol: { startLevel: 'A1' } });
  const state = storage.getStudyState();
  assert.ok(state?.participantId, 'the real study participant is enrolled');
  const { FIRST_CHECK_DAY, isCheckDay } = await import('../src/lib/evidenceStudy.js');
  // Day 2 is the first check ordinal, whose protocol skill is vocabulary.
  // Choose a deterministic participant for whom that day is scheduled.
  let participantId = null;
  for (let n = 0; n < 1000 && !participantId; n += 1) {
    const candidate = `participant-focus-${n}`;
    if (isCheckDay(candidate, FIRST_CHECK_DAY)) participantId = candidate;
  }
  assert.ok(participantId, 'a deterministic participant has a day-2 vocabulary check');
  const checkDay = FIRST_CHECK_DAY;
  storage.saveStudyState({
    ...state,
    participantId,
    enrolledAt: new Date(Date.now() - checkDay * 86400000).toISOString(),
  });

  // Load the real content registries used by TodaySession's body.
  await loadAllEntries();
  await getScenariosAsync();
  await ensureGrammarTopics();
  await loadListeningTracks();
  await studyAsync.loadStudyFlow();

  const depsImpl = {
    entries: () => loadAllEntries(),
    scenarios: () => getScenariosAsync(),
    grammar: () => ensureGrammarTopics(),
    listening: () => loadListeningTracks(),
    study: () => studyAsync.loadStudyFlow(),
  };

  await act(async () => {
    root.render(React.createElement(TodaySession, {
      open: true,
      onClose() {},
      minutes: 5,
      apiKey: '',
      mockMode: true,
      level: 'A1',
      ttsRate: 1,
      depsImpl,
    }));
  });
  await settle(100);

  // Complete or skip ordinary segments until the real held-out check appears.
  for (let guard = 0; guard < 12 && !container.textContent.includes('New material'); guard += 1) {
    const typedReply = container.querySelector('input[aria-label="Typed reply"]');
    if (typedReply) {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      await act(async () => {
        setter.call(typedReply, 'Bonjour, je voudrais un membre.');
        typedReply.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
      await click('Send');
      await settle(80);
    }
    const skip = button('Skip');
    const end = button('End Session');
    if (skip) await act(async () => { skip.click(); });
    else if (end) await act(async () => { end.click(); });
    else if (!typedReply) break;
    await settle(40);
  }
  assert.ok(container.textContent.includes('New material'), 'the real held-out check is reached');
  const checks = storage.getStudyChecks();
  assert.equal(checks.length, 1, 'the plan created one real check record');
  assert.ok(checks[0].items.length > 0, 'the check has assessment items');

  // Answer every item through its actual runner. The scheduled skill can vary
  // by participant, so use the visible controls rather than assuming a modality.
  for (let guard = 0; guard < 12 && !container.textContent.includes('Session complete'); guard += 1) {
    if (button('Finish check') || button('Record & next')) {
      await click(button('Finish check') ? 'Finish check' : 'Record & next');
      await settle(40);
      continue;
    }
    const option = [...container.querySelectorAll('button')]
      .find((node) => !node.disabled && node.closest('[role="group"][aria-label^="Check item"]')
        && !/Play|Replay|Record|Finish|Record & next|Managed|Unsure|Could not/.test(node.textContent));
    if (option) {
      await act(async () => { option.click(); });
      await settle(30);
      continue;
    }
    const input = container.querySelector('input[aria-label="Your answer in French"]');
    if (input) {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      await act(async () => {
        setter.call(input, 'réponse');
        input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
      await click('Submit answer');
      await settle(30);
      continue;
    }
    // Listening requires confirmed playback; speaking requires a microphone.
    // This test uses a participant/day whose scheduled skill is vocabulary.
    throw new Error(`unsupported scheduled runner: ${checks[0].scheduledSkill}`);
  }

  assert.ok(container.textContent.includes('Session complete'), 'the parent completion screen renders');
  const completeDialog = container.querySelector('[role="dialog"][aria-label$="complete"]');
  assert.ok(completeDialog, 'the completion dialog has an accessible name');
  assert.ok(document.activeElement === completeDialog, 'focus moves to the completion dialog after Finish');
  assert.equal(storage.getStudyChecks()[0].results.total, checks[0].items.length, 'the real check evidence is recorded once');
  console.log('today-completion-focus render test: PASS');
} finally {
  await act(async () => { root.unmount(); });
}
