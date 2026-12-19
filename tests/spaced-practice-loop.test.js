// Spaced practice loop over an existing exercise, across three simulated days.
//
// Acceptance: answer feedback, due-item selection, delayed recall and
// persistence all have to pass through the real modules the app uses. The
// fixture starts with a miss, then a correction, a held-out transfer on day 2
// and an independent delayed pass on day 3. A reload is simulated by importing
// the module fresh over the same localStorage fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installMemoryStorage, freshModuleTag } from './helpers/memory-storage.js';

const DAY = 86400000;
const T0 = Date.parse('2026-03-01T09:00:00Z');
const at = (days, hours = 0) => T0 + days * DAY + hours * 3600000;

const EXERCISE = { id: 'cafe:je_voudrais_un_cafe', fr: 'Je voudrais un café', en: 'I would like a coffee', freq: 1 };
const LIBRARY = [EXERCISE, { id: 'cafe:oui', fr: 'Oui', en: 'Yes', freq: 2 }];

const load = async (tag) => import(`../src/lib/spacedPractice.js?loop=${tag}`);

test('three-day spaced loop: miss, correct, transfer, delayed proof, reload', async () => {
  const store = installMemoryStorage();
  const loop = await load(freshModuleTag());

  // Day 1 — the learner misses the exercise. Feedback names the expected line,
  // the card relearns today, and the first miss opens the weakness.
  const d1 = loop.answerExercise({
    exercises: LIBRARY,
    exercise: EXERCISE,
    guess: 'je veux un the',
    now: at(0),
    encounterId: 'day1-miss',
  });
  assert.equal(d1.graded.ok, false, 'a wrong answer must not count as correct');
  assert.match(d1.graded.feedback, /Je voudrais un café/);
  assert.equal(d1.card.lapses, 1);
  assert.equal(d1.intervalDays, 0, 'a miss is due again today');
  assert.equal(d1.mastery, 'active-weakness');
  // The exercise is still selectable today: a miss stays in the due queue.
  assert.ok(d1.due.some((e) => e.id === EXERCISE.id));

  // Still day 1 — the learner corrects the same exercise later. Accents and
  // punctuation are forgiving; this is the repair (intervention) the evidence
  // engine requires before a transfer can be owed.
  const repair = loop.answerExercise({
    exercises: LIBRARY,
    srs: d1.srs,
    evidence: d1.evidence,
    exercise: EXERCISE,
    guess: 'je voudrais un cafe!',
    now: at(0, 2),
    encounterId: 'day1-repair',
  });
  assert.equal(repair.graded.ok, true, 'accents and punctuation must not fail an answer');
  assert.ok(repair.intervalDays >= 1, 'a correct answer extends the interval');
  assert.equal(repair.card.lapses, 1, 'the earlier lapse is kept in the card history');

  // Day 2 — a fresh, held-out attempt is the transfer: same rule, unseen line.
  const d2 = loop.answerExercise({
    exercises: LIBRARY,
    srs: repair.srs,
    evidence: repair.evidence,
    exercise: EXERCISE,
    guess: 'Je voudrais un café',
    now: at(1),
    encounterId: 'day2-transfer',
    heldOut: true,
    phase: 'transfer',
  });
  assert.equal(d2.graded.ok, true);
  assert.ok(d2.card.interval >= repair.card.interval, 'repeated correct answers do not shorten the interval');
  // The card must not be due again the day after a good answer.
  assert.ok(!d2.due.some((e) => e.id === EXERCISE.id), 'a scheduled card is not due early');

  // The delayed check is owed only after the real 20-hour floor, not the
  // morning after a same-day pass.
  assert.equal(loop.owedChecks(d2.evidence, at(1, 12)).length, 0, 'no delayed check before the floor');
  assert.ok(loop.owedChecks(d2.evidence, at(2)).some((c) => c.type === 'delayed'));

  // Day 3 — an independent, genuinely delayed pass demonstrates mastery.
  const d3 = loop.answerExercise({
    exercises: LIBRARY,
    srs: d2.srs,
    evidence: d2.evidence,
    exercise: EXERCISE,
    guess: 'Je voudrais un café',
    now: at(3),
    encounterId: 'day3-delayed',
    heldOut: true,
    delayHours: 48,
    phase: 'delayed',
  });
  assert.equal(d3.graded.ok, true);
  assert.equal(d3.mastery, 'demonstrated');
  assert.ok(d3.card.interval > d2.card.interval, 'repeated correct answers lengthen the interval');
  assert.equal(d3.owed.length, 0, 'nothing remains owed after a demonstrated check');

  // Persistence through the app's own storage layer, then a module reload over
  // the same localStorage fixture — the same path a page refresh takes.
  loop.saveProgress({ srs: d3.srs, evidence: d3.evidence });
  assert.ok(store.getItem('fp.srs'), 'storageCore wrote the SRS key');
  assert.ok(store.getItem('fp.learningEvidence.v1'), 'storageCore wrote the evidence key');
  const reloaded = await load(freshModuleTag());
  const { srs, evidence } = reloaded.loadProgress();
  assert.ok(srs[EXERCISE.id], 'SRS card survived the reload');
  assert.equal(srs[EXERCISE.id].lapses, 1);
  assert.ok(evidence.cycles.length >= 1, 'evidence survived the reload');
  assert.equal(reloaded.mastery(evidence, EXERCISE, at(3)), 'demonstrated');
  assert.equal(reloaded.selectDue(LIBRARY, srs, at(3)).some((e) => e.id === EXERCISE.id), false);
});

test('loop runs on real authored exercises and handles empty or bad input', async () => {
  const { allSituationPhrases } = await import('../src/lib/drills.js');
  const loop = await load(freshModuleTag());
  const library = allSituationPhrases().slice(0, 6);
  assert.ok(library.length > 0, 'the real phrase pool is available');

  const exercise = library[0];
  const first = loop.answerExercise({
    exercises: library,
    exercise,
    guess: exercise.fr,
    now: at(0),
    encounterId: 'real-1',
  });
  assert.equal(first.graded.ok, true, 'an exact real phrase passes');
  assert.ok(first.due.length > 0, 'other real exercises remain selectable');

  // Empty and malformed answers are honestly wrong, not a crash or a pass.
  for (const guess of ['', null, undefined, 42]) {
    const graded = loop.gradeAnswer(exercise, guess);
    assert.equal(graded.ok, false, `bad input ${String(guess)} must not pass`);
  }
  // A card with no exercise id cannot corrupt the schedule.
  const anonymous = loop.answerExercise({ exercise: {}, guess: 'x', now: at(0) });
  assert.equal(anonymous.graded.ok, false);
  assert.ok(anonymous.card);
});

test('submitting the same presentation twice does not mint two evidence rows', async () => {
  const loop = await load(freshModuleTag());
  const first = loop.answerExercise({
    exercises: LIBRARY, exercise: EXERCISE, guess: 'wrong',
    now: at(0), encounterId: 'duplicate-encounter',
  });
  const again = loop.answerExercise({
    exercises: LIBRARY, srs: first.srs, evidence: first.evidence,
    exercise: EXERCISE, guess: 'wrong', now: at(0),
    encounterId: 'duplicate-encounter',
  });
  const cycle = again.evidence.cycles.find((c) => c.target.id === `vocabulary:${EXERCISE.id}`);
  assert.equal(cycle.baseline.filter((e) => e.encounterId === 'duplicate-encounter').length, 1);
});

test('a same-session retest cannot claim a delayed pass', async () => {
  const loop = await load(freshModuleTag());
  const d1 = loop.answerExercise({
    exercises: LIBRARY, exercise: EXERCISE, guess: 'wrong',
    now: at(0), encounterId: 'miss-2',
  });
  const repair = loop.answerExercise({
    exercises: LIBRARY, srs: d1.srs, evidence: d1.evidence, exercise: EXERCISE,
    guess: 'Je voudrais un café', now: at(0, 2), encounterId: 'repair-2',
  });
  const d2 = loop.answerExercise({
    exercises: LIBRARY, srs: repair.srs, evidence: repair.evidence, exercise: EXERCISE,
    guess: 'Je voudrais un café', now: at(1), encounterId: 'transfer-2',
    heldOut: true, phase: 'transfer',
  });
  const sameDay = loop.answerExercise({
    exercises: LIBRARY, srs: d2.srs, evidence: d2.evidence, exercise: EXERCISE,
    guess: 'Je voudrais un café', now: at(1, 1), encounterId: 'fake-delayed-2',
    phase: 'delayed', delayHours: 0,
  });
  assert.notEqual(sameDay.mastery, 'demonstrated', 'a same-session retest must not prove mastery');
});
