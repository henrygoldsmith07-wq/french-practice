import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, X, ArrowRight } from './icons';
import { shuffleOptions } from '../lib/shuffleOptions';

// One copy source for the visible verdict and the screen-reader announcement.
// The Check/X icons are decorative, so colour and icons alone cannot carry it.
function itemVerdictCopy(item, picked) {
  if (picked === item.answer) return 'Correct.';
  return `Not quite — the correct answer is «${item.options[item.answer]}».`;
}

// Multiple-choice quiz runner over normalised exercises ({ q, options, answer,
// why }). Shared by the AI exercise generator, the mistake-bank lesson and the
// post-conversation quiz. `footer` renders on the results screen.
export default function Quiz({ exercises, onXp, footer, focusOnMount = false }) {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState(0);
  const nextRef = useRef(null);
  const questionRef = useRef(null);
  const resultRef = useRef(null);
  const done = idx >= exercises.length;
  const transitionRef = useRef({ idx, done });
  const initialFocusPendingRef = useRef(focusOnMount);

  // Shuffle per question — generated exercises often park the answer first.
  const ex = useMemo(() => (done ? null : shuffleOptions(exercises[idx])), [exercises, idx, done]);

  // The picked option disables itself. Land focus on the one next action
  // instead of letting it fall back to the page body.
  useEffect(() => {
    if (picked !== null) nextRef.current?.focus();
  }, [picked]);

  // Next/Finish unmounts itself. Start the next question at its question, or
  // the completed run at its score. Comparing the last transition makes this
  // idempotent: StrictMode's mount replay cannot steal focus on open, and a
  // repeated effect cannot move focus twice for one transition. focusOnMount
  // is opt-in for a parent whose async trigger disappeared during loading.
  useEffect(() => {
    const previous = transitionRef.current;
    const initialFocus = initialFocusPendingRef.current;
    if (previous.idx === idx && previous.done === done && !initialFocus) return;
    initialFocusPendingRef.current = false;
    transitionRef.current = { idx, done };
    if (done) resultRef.current?.focus();
    else questionRef.current?.focus();
  }, [idx, done]);

  const pick = (i) => {
    if (picked !== null) return;
    setPicked(i);
    if (i === ex.answer) {
      setScore((s) => s + 1);
      onXp(3);
    }
  };

  if (done) {
    return (
      <div className="fade-in bg-surface border border-line rounded-2xl p-5 text-center space-y-3">
        <p ref={resultRef} tabIndex={-1} className="text-2xl font-bold text-ink tabular-nums">{score}/{exercises.length}</p>
        <p className="text-xs text-ink2">{score === exercises.length ? 'Perfect round.' : 'Review the explanations and go again.'}</p>
        {footer}
      </div>
    );
  }

  const verdict = picked !== null ? itemVerdictCopy(ex, picked) : '';

  return (
    <div className="space-y-3">
      <p className="sr-only" role="status" aria-live="polite">{verdict}</p>
      <p className="text-[10px] font-bold uppercase tracking-wider text-ink3 text-center">
        Question {idx + 1} of {exercises.length}
      </p>
      <div className="bg-surface border border-line rounded-2xl p-5">
        <p ref={questionRef} tabIndex={-1} className="text-[15px] text-ink font-medium leading-relaxed" lang="fr">{ex.q}</p>
      </div>
      <div className="space-y-2">
        {ex.options.map((opt, i) => {
          const isAnswer = i === ex.answer;
          const isPicked = i === picked;
          let cls = 'bg-surface border-line hover:border-ink3';
          if (picked !== null) {
            if (isAnswer) cls = 'bg-surface2 border-ink';
            else if (isPicked) cls = 'bg-surface border-line opacity-60';
            else cls = 'bg-surface border-line opacity-60';
          }
          return (
            <button
              key={i}
              onClick={() => pick(i)}
              disabled={picked !== null}
              className={`w-full flex items-center gap-3 border rounded-xl px-4 py-3 text-left text-sm text-ink transition-colors ${cls}`}
            >
              <span className="flex-1" lang="fr">{opt}</span>
              {picked !== null && isAnswer && <Check size={15} className="shrink-0" />}
              {picked !== null && isPicked && !isAnswer && <X size={15} className="shrink-0" />}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="fade-in space-y-3">
          <p className={`text-xs rounded-xl px-3 py-2 border ${picked === ex.answer ? 'border-success/40 bg-successsoft text-success' : 'border-line bg-surface2 text-ink2'}`}>
            {verdict}
          </p>
          {ex.why && (
            <div className="bg-surface2 border border-line rounded-xl px-3.5 py-2.5">
              <p className="text-xs text-ink2">{ex.why}</p>
            </div>
          )}
          <button ref={nextRef} type="button" onClick={() => { setIdx(idx + 1); setPicked(null); }} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
            {idx + 1 < exercises.length ? 'Next question' : 'Finish'} <ArrowRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
