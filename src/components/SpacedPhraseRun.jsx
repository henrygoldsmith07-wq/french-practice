import { useEffect, useMemo, useRef, useState } from 'react';
import { buildDrillPool } from '../lib/drills';
import {
  answerExercise, loadProgress, saveProgress, selectDue, owedChecks,
} from '../lib/spacedPractice';
import { ChevronLeft, Check, X, Trophy } from './icons';

// Spaced phrase review — the user-facing entry point for the repo's spaced
// practice loop. Only phrases that are due appear; a wrong answer comes back
// today, a correct one is scheduled forward, and both the card schedule and
// the learning evidence are saved through the app's real storage layer.
//
// The copy never claims mastery: a first correct answer is a repair, and a
// held-out delayed pass is still owed. Nothing is invented when the queue is
// empty or the answer is wrong.

const NEW_CARDS_PER_RUN = 8;

export default function SpacedPhraseRun({ poolMode = 'all', starred = [], onXp, onBack }) {
  const seed = useMemo(() => Date.now(), []);
  const initial = useMemo(() => {
    const progress = loadProgress();
    const library = buildDrillPool({ mode: poolMode, starred, limit: 40, seed });
    return {
      library,
      srs: progress.srs,
      evidence: progress.evidence,
      due: selectDue(library, progress.srs, Date.now(), { newCardCap: NEW_CARDS_PER_RUN }),
    };
    // A run's queue is frozen: rebuilding it mid-run would shift indices and
    // silently repeat or skip a phrase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolMode, seed]);

  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState('');
  const [outcome, setOutcome] = useState(null);
  const [state, setState] = useState({ srs: initial.srs, evidence: initial.evidence });
  const [correct, setCorrect] = useState(0);
  const [done, setDone] = useState(false);
  const [awarded, setAwarded] = useState(false);
  const answerRef = useRef(null);
  const nextRef = useRef(null);
  const resultRef = useRef(null);
  const focusTransitionRef = useRef({ index, outcome, done });

  // Keep keyboard focus with the learner when the answer field disables and
  // when Next/See results unmounts. Comparing the last transition makes mount
  // replay a no-op, including React StrictMode.
  useEffect(() => {
    const previous = focusTransitionRef.current;
    if (previous.index === index && previous.outcome === outcome && previous.done === done) return;
    focusTransitionRef.current = { index, outcome, done };
    if (done) resultRef.current?.focus();
    else if (outcome) nextRef.current?.focus();
    else if (previous.outcome || previous.done || previous.index !== index) answerRef.current?.focus();
  }, [index, outcome, done]);

  const item = initial.due[index];
  const total = initial.due.length;

  const check = () => {
    if (outcome || !guess.trim() || !item) return;
    const now = Date.now();
    const result = answerExercise({
      exercises: initial.library,
      exercise: item,
      guess,
      now,
      srs: state.srs,
      evidence: state.evidence,
      encounterId: `phrase:${item.id}:${now}:${index}`,
    });
    const next = saveProgress({ srs: result.srs, evidence: result.evidence });
    setState({ srs: next.srs, evidence: next.evidence });
    setOutcome(result);
    if (result.graded.ok) setCorrect((c) => c + 1);
  };

  useEffect(() => {
    if (done && !awarded) {
      setAwarded(true);
      if (correct) onXp?.(correct * 5);
    }
  }, [done, awarded, correct, onXp]);

  const next = () => {
    if (index + 1 >= total) setDone(true);
    else { setIndex((i) => i + 1); setGuess(''); setOutcome(null); }
  };

  const owed = owedChecks(state.evidence, Date.now());

  if (!total) {
    return (
      <div className="h-full grid place-items-center px-4">
        <div className="max-w-xs text-center space-y-3">
          <Trophy size={28} className="mx-auto text-ink" aria-hidden="true" />
          <p className="text-sm text-ink2">Nothing is due right now — the phrases you have seen come back when recall starts to fade.</p>
          <button type="button" onClick={onBack} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">Back to drills</button>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="h-full overflow-y-auto nice-scroll px-4 py-5">
        <div className="max-w-md mx-auto space-y-4 text-center">
          <Trophy size={28} className="mx-auto text-ink" aria-hidden="true" />
          <p ref={resultRef} tabIndex={-1} className="text-3xl font-bold text-ink tabular-nums">{correct}/{total}</p>
          <p className="text-sm text-ink2">
            { owed.length
              ? `${owed.length} check${owed.length === 1 ? '' : 's'} still owed — a fresh-context pass and a later retest prove it stuck.`
              : 'Nothing else is owed today.'}
          </p>
          <button type="button" onClick={onBack} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">Back to drills</button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto nice-scroll px-4 py-5">
      <div className="max-w-md mx-auto space-y-5">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onBack} aria-label="Exit spaced review" className="w-11 h-11 grid place-items-center rounded-full border border-line text-ink">
            <ChevronLeft size={18} />
          </button>
          <div className="flex-1 min-w-0 text-center">
            <h2 className="text-sm font-semibold text-ink">Spaced review</h2>
            <p className="text-[11px] text-ink3 tabular-nums">{index + 1}/{total} due</p>
          </div>
          <span className="w-11" aria-hidden="true" />
        </div>

        <div className="h-1.5 rounded-full bg-surface2 overflow-hidden">
          <div className="h-full rounded-full bg-ink bar-anim" style={{ width: `${Math.round((index / total) * 100)}%` }} />
        </div>

        <div className="rounded-2xl border border-line bg-surface px-4 py-6 text-center space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Say it in French</p>
          <p className="text-xl font-bold text-ink" lang="en">{item.en}</p>
        </div>

        <div className="space-y-2" role="group" aria-label="Spaced review answer">
          <label htmlFor="spaced-answer" className="block text-[11px] font-bold uppercase tracking-wider text-ink3">Your answer</label>
          <input
            ref={answerRef}
            id="spaced-answer"
            value={guess}
            onChange={(e) => setGuess(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (outcome ? next() : check())}
            disabled={!!outcome}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            lang="fr"
            className="w-full bg-surface border border-line rounded-xl px-4 py-3 text-base text-ink focus:outline-none focus:border-ink text-center min-h-11"
          />
          {!outcome && (
            <button type="button" onClick={check} disabled={!guess.trim()} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">Check</button>
          )}
        </div>

        {outcome && (
          <div className="space-y-3" role="status" aria-live="polite">
            <div className={`rounded-xl px-4 py-3 text-sm ${outcome.graded.ok ? 'bg-successsoft text-ink' : 'bg-surface2 text-ink'}`}>
              <p className="font-semibold inline-flex items-center gap-1.5">
                {outcome.graded.ok ? <><Check size={15} className="text-success" /> Correct</> : <><X size={15} /> Not quite</>}
              </p>
              <p className="mt-1" lang="fr">{outcome.graded.feedback}</p>
              <p className="mt-1 text-ink3">
                {outcome.graded.ok
                  ? `Back in ${outcome.intervalDays} day${outcome.intervalDays === 1 ? '' : 's'}.`
                  : 'This one comes back today.'}
              </p>
            </div>
            <button ref={nextRef} type="button" onClick={next} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
              {index + 1 >= total ? 'See results' : 'Next'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
