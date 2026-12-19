// Render test: the vocabulary follow-up check (production transfer) records
// ONE attempt per owed check, and the screen can never contradict the record.
//
// The parent FollowUpCheck records only the first verdict (its recordedRef
// guard), so ProductionBody used to allow unlimited re-grading: edit the
// sentence, press "Check it" again, and the body could show a green "real
// evidence" verdict while the evidence ledger and the parent's result box
// still held the first, failing attempt. The body now locks after the first
// graded attempt (read-only field with the learner's sentence preserved, the
// check button replaced by the verdict), the recorded verdict is announced
// through an always-mounted status region, and keyboard focus lands on the
// segment's Done button.
//
// Run: node --import ./tests/register-jsx.mjs tests/follow-up-production.render.test.mjs
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node ≥21 */ }
globalThis.localStorage = dom.window.localStorage;

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;

const FollowUpCheck = (await import('../src/components/FollowUpCheck.jsx')).default;
const storage = await import('../src/lib/storage.js');
const { followUpTask } = await import('../src/lib/followUp.js');

const container = document.getElementById('root');

const findButton = (text) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

const statusText = () => {
  const el = container.querySelector('[role="status"]');
  return el ? el.textContent : '';
};

async function typeSentence(textarea, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => {
    setter.call(textarea, value);
    textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

function makeTask(word, targetId) {
  return {
    id: `fu-${word}`,
    kind: 'production-transfer',
    type: 'transfer',
    skill: 'vocabulary',
    key: word,
    label: word,
    word,
    targetId,
    heldOut: false,
    encounterId: `followup:${targetId}:transfer:0`,
    prompt: `Use «${word}» in a sentence of your own — something new, not one from this app.`,
  };
}

async function renderCheck(task, advanced) {
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(FollowUpCheck, {
      task,
      onXp() {},
      onDone: () => advanced.push(true),
    }));
  });
  return root;
}

const evidenceCycles = () =>
  JSON.parse(globalThis.localStorage.getItem('fp.learningEvidence.v1') || '{"cycles":[]}').cycles || [];

// --- failing attempt: one recorded try, honestly shown ----------------------
{
  const advanced = [];
  const task = makeTask('bonjour', 'w-bonjour');
  const root = await renderCheck(task, advanced);

  assert.ok(container.querySelector('[role="status"]'), 'the status region is mounted before any verdict');
  const textarea = container.querySelector('textarea');
  assert.ok(textarea, 'the production check renders a sentence field');
  const checkBtn = findButton('Check it');
  assert.ok(checkBtn, 'the Check it button renders');
  assert.equal(checkBtn.disabled, true, 'Check it starts disabled while the field is empty');

  // The bare word is recall, not use: gradeProduction returns no-sentence.
  await typeSentence(textarea, 'bonjour');
  await act(async () => { findButton('Check it').click(); });

  assert.ok(
    container.innerHTML.includes('Give it a full sentence, not the word on its own.'),
    'the body shows the grading reason',
  );
  assert.equal(textarea.readOnly, true, 'the recorded attempt is locked read-only');
  assert.equal(textarea.value, 'bonjour', 'the learner’s sentence is preserved, not wiped');
  assert.equal(findButton('Check it'), undefined, 'no second grading is possible: the check button is gone');

  const recorded = 'Not this time — it goes back on the list, and you will meet it again.';
  assert.ok(container.innerHTML.includes(recorded), 'the parent result box shows the recorded verdict');
  assert.ok(statusText().includes(recorded), 'the same verdict is announced through the status region');
  assert.equal(document.activeElement, findButton('Done'), 'focus lands on the Done button');

  // The miss reached the learner-error model and the evidence ledger.
  assert.ok(
    storage.getLearnerErrors().some((e) => e.key === 'bonjour'),
    'the miss is recorded in the learner-error model',
  );
  assert.ok(
    evidenceCycles().some((c) => c?.target?.key === 'bonjour'),
    'the miss is recorded in the evidence ledger for this target',
  );

  await act(async () => { findButton('Done').click(); });
  assert.equal(advanced.length, 1, 'Done advances the session exactly once');
  await act(async () => { root.unmount(); });
}

// --- passing attempt: success is recorded, never an error entry -------------
{
  const advanced = [];
  const task = makeTask('merci', 'w-merci');
  const root = await renderCheck(task, advanced);

  const textarea = container.querySelector('textarea');
  await typeSentence(textarea, 'Merci pour ton aide hier soir.');
  await act(async () => { findButton('Check it').click(); });

  assert.ok(
    container.innerHTML.includes('Used it on your own, in a new sentence. That is real evidence.'),
    'the body shows the pass verdict',
  );
  assert.equal(textarea.readOnly, true, 'the recorded attempt is locked read-only after a pass too');
  assert.equal(findButton('Check it'), undefined, 'no second grading is possible after a pass either');

  const recorded = 'Logged. This counts as a real, independent check — the delayed one is still owed.';
  assert.ok(container.innerHTML.includes(recorded), 'the parent result box shows the recorded verdict');
  assert.ok(statusText().includes(recorded), 'the same verdict is announced through the status region');
  assert.equal(document.activeElement, findButton('Done'), 'focus lands on the Done button');

  assert.ok(
    evidenceCycles().some((c) => c?.target?.key === 'merci'),
    'the pass is recorded in the evidence ledger for this target',
  );
  assert.ok(
    !storage.getLearnerErrors().some((e) => e.key === 'merci'),
    'a first-time pass never creates a learner-error entry from nothing',
  );

  await act(async () => { findButton('Done').click(); });
  assert.equal(advanced.length, 1, 'Done advances the session exactly once');
  await act(async () => { root.unmount(); });
}

// --- delayed retest: the pass discharges the delayed debt it was run for ---
{
  globalThis.localStorage.clear();
  const advanced = [];
  const now = Date.now();
  const hoursAgo = (hours) => new Date(now - hours * 3600000).toISOString();
  const target = { category: 'vocabulary', key: 'fromage', label: 'fromage' };

  // Seed a real cycle whose transfer pass is old enough to owe a delayed retest.
  storage.recordLearnerError({ ...target, mode: 'cards', score: 0, encounterId: 'seed-error', sessionId: 'seed' }, { at: hoursAgo(50) });
  storage.recordLearnerSuccess({ ...target, mode: 'cards', score: 80, encounterId: 'seed-repair', sessionId: 'seed' }, { at: hoursAgo(49) });
  storage.recordLearnerSuccess({
    ...target,
    mode: 'followup',
    source: 'followup-transfer',
    score: 100,
    encounterId: 'seed-transfer',
    sessionId: 'seed',
    transferVerified: true,
    heldOut: false,
    promptNovelty: 1,
  }, { at: hoursAgo(48) });

  const due = storage.getLearningEvidenceOverview().due.find((d) => d.target.id === 'vocabulary:fromage');
  assert.equal(due?.type, 'delayed', 'the seeded cycle owes a delayed retest');
  const task = followUpTask(due, { dayIndex: 0 });
  assert.equal(task.type, 'delayed', 'the runner builds the delayed form of the check');

  const renderedAt = Date.now();
  const root = await renderCheck(task, advanced);
  const textarea = container.querySelector('textarea');
  await typeSentence(textarea, 'Je mange du fromage ce soir.');
  await act(async () => { findButton('Check it').click(); });

  const cycle = storage.getLearningEvidenceState().cycles.find((c) => c.target.id === 'vocabulary:fromage');
  assert.equal(cycle.transfers.length, 1, 'the delayed pass is not filed as another transfer');
  assert.equal(cycle.delayed.length, 1, 'the pass lands in the delayed lane');
  assert.equal(cycle.delayed[0].phase, 'delayed');
  assert.ok(Date.parse(cycle.delayed[0].at) >= renderedAt, 'the evidence timestamp is the retest time, not the previous saved update');
  assert.ok(
    !storage.getLearningEvidenceOverview().due.some((d) => d.target.id === 'vocabulary:fromage' && d.type === 'delayed'),
    'the delayed debt is discharged',
  );

  const recorded = 'Logged. You showed it again after the gap.';
  assert.ok(container.innerHTML.includes(recorded), 'the result box acknowledges the delayed attempt without claiming more than the record shows');
  assert.ok(statusText().includes(recorded), 'the same completion message is announced');

  await act(async () => { root.unmount(); });
}

console.log('follow-up-production render test: all assertions passed');
