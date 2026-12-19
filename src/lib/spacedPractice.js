// Spaced practice loop over the repo's existing exercises.
//
// Le Studio already has the pieces: `drills.scoreGuess` grades a typed French
// answer, `fsrs.rateFsrs` schedules a card, `memory.dueEntries` selects what is
// due, and `learningEvidence` owns the transfer/delayed proof. Until now those
// lived in separate call sites, with only the UI gluing them together and the
// real clock hard-wired into the storage facade. That made a three-day review
// impossible to run or verify outside the browser.
//
// This module is the headless loop. It is pure and injectable: every function
// takes `now`, so a learner's day 1/2/3 can be simulated with fixtures. The
// persistence bridge writes to the SAME keys the app reads (`fp.srs`,
// `fp.learningEvidence.v1`), so a loop run here is a loop the app sees.
//
// It never invents a result: an ungraded answer is not a success, and a
// delayed pass is only claimed when the caller supplies a genuine delay.

import { KEYS, read, write } from './storageCore.js';
import { scoreGuess } from './drills.js';
import { initFsrs, migrateFromSm2, rateFsrs, fsrsRetention } from './fsrs.js';
import { dueEntries } from './memory.js';
import {
  createLearningEvidenceState,
  recordLearningEvidence,
  dueLearningChecks,
  learningCycleStatus,
} from './learningEvidence.js';

const DAY = 86400000;
const SKILL = 'vocabulary';

function targetId(exercise) {
  return String(exercise?.id || exercise?.key || '');
}

/**
 * Grade a typed answer against an existing exercise using the repo's own
 * forgiving matcher. Returns plain-language feedback, never a bare boolean.
 *
 * @param {{id?: string, fr?: string, en?: string, answer?: string}} exercise
 * @param {string} guess
 */
export function gradeAnswer(exercise, guess) {
  const expected = exercise?.answer || exercise?.fr || '';
  const result = scoreGuess(guess, expected);
  return {
    ok: result.ok,
    exact: result.exact,
    similarity: result.similarity,
    expected,
    feedback: result.ok
      ? (result.exact ? 'Exact — well done.' : 'Close enough — that counts.')
      : `Not quite. Expected: ${expected}`,
  };
}

/** FSRS rating for a graded answer. A miss relearns today, not tomorrow. */
export function ratingFor(graded) {
  if (graded.ok) return graded.exact ? 'good' : 'hard';
  return 'again';
}

/**
 * Schedule one exercise answer without writing anything. `now` is required in
 * practice (the app passes Date.now(); tests pass a fixture timestamp).
 *
 * @param {object} card the previous FSRS card, or null for a new exercise
 * @param {{ok: boolean, exact?: boolean}} graded
 * @param {number} now
 */
export function scheduleAnswer(card, graded, now) {
  const previous = card ? migrateFromSm2(card) : initFsrs();
  const next = rateFsrs(previous, ratingFor(graded), now);
  return {
    card: next,
    intervalDays: next.interval,
    dueAt: next.due,
    retention: fsrsRetention(next, now),
  };
}

/**
 * Select the exercises due now from a library, using the repo's frequency-
 * gated due rule. Scheduled reviews are never capped; new cards are.
 *
 * @param {Array<object>} exercises
 * @param {object} srs map of card id -> FSRS card
 * @param {number} now
 */
export function selectDue(exercises, srs, now, options = {}) {
  const entries = (exercises || []).map((e) => ({
    ...e,
    id: targetId(e),
    freq: e.freq ?? 9,
  }));
  return dueEntries(entries, srs || {}, now, options);
}

/**
 * Record one answer in the learning-evidence model. The first miss opens the
 * baseline; a later correct answer is an intervention, then a transfer, then
 * a genuinely delayed proof. Encounter ids make re-submits idempotent.
 *
 * @param {object} state learning-evidence state
 * @param {object} exercise
 * @param {{ok: boolean}} graded
 * @param {{now: number, encounterId: string, phase?: string, delayHours?: number, heldOut?: boolean}} meta
 */
export function recordAnswer(state, exercise, graded, meta = {}) {
  const now = meta.now ?? Date.now();
  const phase = meta.phase || (graded.ok ? 'intervention' : 'baseline');
  return recordLearningEvidence(state || createLearningEvidenceState(), {
    phase,
    skill: SKILL,
    targetId: targetId(exercise),
    targetKey: targetId(exercise),
    label: exercise?.en || exercise?.fr || targetId(exercise),
    source: 'spaced-practice',
    sourceReliability: 'high',
    correct: graded.ok,
    score: graded.ok ? 1 : 0,
    assistance: 'none',
    independent: true,
    heldOut: Boolean(meta.heldOut),
    promptNovelty: meta.heldOut ? 1 : 0,
    encounterId: meta.encounterId || `spaced:${targetId(exercise)}:${phase}:${now}`,
    delayHours: meta.delayHours ?? 0,
  }, { at: new Date(now).toISOString() });
}

/**
 * What the learner owes next, from the single owner of that question.
 * `transfer` and `delayed` are only owed after their real floors.
 */
export function owedChecks(state, now) {
  return dueLearningChecks(state || createLearningEvidenceState(), now);
}

/** Mastery verdict: demonstrated needs a held-out transfer AND a delayed pass. */
export function mastery(state, exercise, now) {
  const target = `vocabulary:${targetId(exercise)}`;
  const cycle = (state?.cycles || []).find((c) => c.target?.id === target);
  return cycle ? learningCycleStatus(cycle, now) : null;
}

/**
 * The whole loop for one day: grade, schedule, record, and report what is due
 * next. Pure — the caller persists the returned state.
 *
 * @param {{exercises: Array, srs: object, evidence: object, exercise: object,
 *          guess: string, now: number, encounterId?: string, heldOut?: boolean,
 *          delayHours?: number, phase?: string}} input
 */
export function answerExercise(input = {}) {
  const now = input.now ?? Date.now();
  const exercise = input.exercise || {};
  const id = targetId(exercise);
  const graded = gradeAnswer(exercise, input.guess);
  const scheduled = scheduleAnswer(input.srs?.[id], graded, now);
  const srs = { ...(input.srs || {}), [id]: scheduled.card };
  const evidence = recordAnswer(input.evidence, exercise, graded, {
    now,
    encounterId: input.encounterId,
    heldOut: input.heldOut,
    delayHours: input.delayHours,
    phase: input.phase,
  });
  return {
    graded,
    card: scheduled.card,
    intervalDays: scheduled.intervalDays,
    dueAt: scheduled.dueAt,
    srs,
    evidence,
    due: selectDue(input.exercises || [], srs, now),
    owed: owedChecks(evidence, now),
    mastery: mastery(evidence, exercise, now),
  };
}

/**
 * Persistence bridge — the app's own storage layer, so a loop run here is a
 * loop the learner sees on reload. Both keys are learner-routed by storageCore,
 * so a household's members keep separate schedules and evidence.
 */
export function loadProgress() {
  return {
    srs: read(KEYS.srs, {}) || {},
    evidence: createLearningEvidenceState(read(KEYS.learningEvidence, null)),
  };
}

/** Persist only state this loop owns; never overwrite a newer card in place. */
export function saveProgress({ srs, evidence }) {
  if (srs) write(KEYS.srs, srs);
  if (evidence) write(KEYS.learningEvidence, evidence);
  return loadProgress();
}

export { DAY, SKILL };
