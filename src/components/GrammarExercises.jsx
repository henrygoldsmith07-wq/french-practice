import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, X, RefreshCw } from './icons';

// Interactive grammar exercises: MCQ drills with instant feedback + a why,
// tap-to-order sentence building, and a scored quiz. All local.

// Authored MCQs store the correct option first (answer: 0), so rendering them
// in stored order makes "tap the first button" score 100%. Shuffle at render
// and remap the answer index instead.
export function shuffleOptions(item) {
  if (!item?.options?.length) return item;
  const order = item.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    ...item,
    options: order.map((i) => item.options[i]),
    answer: order.indexOf(item.answer),
  };
}

// One copy source for the visible verdict and the screen-reader announcement.
// The Check/X icons are decorative, so colour and icons cannot carry the result.
function itemVerdictCopy(item, picked) {
  if (picked === item.answer) return 'Correct.';
  return `Not quite — the correct answer is «${item.options[item.answer]}».`;
}

// Move focus only for a learner-driven answer or navigation transition. The
// previous-state ref makes StrictMode's mount effect replay a no-op.
function useAnswerFocus(index, picked, done = false) {
  const nextRef = useRef(null);
  const questionRef = useRef(null);
  const resultRef = useRef(null);
  const previousRef = useRef({ index, picked, done });

  useEffect(() => {
    const previous = previousRef.current;
    if (previous.index === index && previous.picked === picked && previous.done === done) return;
    previousRef.current = { index, picked, done };
    if (done) resultRef.current?.focus();
    else if (picked !== null) nextRef.current?.focus();
    else if (previous.picked !== null || previous.done) questionRef.current?.focus();
  }, [index, picked, done]);

  return { nextRef, questionRef, resultRef };
}

export function Drill({ items }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);

  const item = useMemo(() => (items?.length ? shuffleOptions(items[index]) : null), [items, index]);
  const { nextRef, questionRef } = useAnswerFocus(index, picked);
  const answered = picked !== null && Boolean(item);
  const correct = answered && picked === item.answer;
  const verdict = answered ? itemVerdictCopy(item, picked) : '';

  const next = () => {
    if (!items?.length) return;
    setPicked(null);
    setIndex((i) => (i + 1) % items.length);
  };

  if (!item) return <p className="text-sm text-ink2">No drills available.</p>;

  return (
    <div className="space-y-3">
      <p className="sr-only" role="status" aria-live="polite">{verdict}</p>
      <p className="text-[11px] text-ink3 tabular-nums">Drill {index + 1}/{items.length}</p>
      <p ref={questionRef} tabIndex={-1} className="text-[15px] text-ink leading-relaxed" lang="fr">{item.q}</p>
      <div className="space-y-2" role="radiogroup" aria-label="Answer options">
        {item.options.map((opt, i) => {
          let cls = 'border-line bg-surface text-ink2 hover:border-ink3';
          if (answered && i === item.answer) cls = 'border-ink bg-surface2 text-ink font-semibold';
          else if (answered && i === picked) cls = 'border-line bg-surface text-ink3 line-through';
          return (
            <button
              key={i}
              role="radio"
              aria-checked={picked === i}
              disabled={answered}
              onClick={() => setPicked(i)}
              lang="fr"
              className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors ${cls}`}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {answered && (
        <div className="fade-in bg-surface2 border border-line rounded-xl px-3.5 py-2.5 text-sm text-ink">
          <p className="flex items-baseline gap-1.5 font-medium">
            {correct ? <Check size={13} className="self-center" /> : <X size={13} className="self-center" />}
            <span>{verdict}</span>
          </p>
          {item.why && <p className="mt-1 text-xs text-ink2">{item.why}</p>}
        </div>
      )}
      {answered && (
        <button ref={nextRef} onClick={next} className="btn btn-secondary w-full min-h-11 rounded-xl text-sm">
          Next drill
        </button>
      )}
    </div>
  );
}

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function sentenceVerdictCopy(item, checked) {
  if (checked) return 'Exactly right.';
  return `Not quite — the correct sentence is «${item.fr}».`;
}

export function SentenceBuilder({ items }) {
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState([]); // indexes into the tile array
  const [checked, setChecked] = useState(null); // true/false once verified

  const item = items?.[index] ?? null;
  const target = useMemo(() => (item ? item.fr.split(/\s+/) : []), [item]);
  const tiles = useMemo(() => {
    if (!item) return [];
    // Reshuffle until the order differs from the answer (for short sentences).
    let t = shuffle(target.map((word, i) => ({ word, i })));
    if (t.map((x) => x.word).join(' ') === item.fr) t = [...t].reverse();
    return t;
  }, [item, target]);

  const { nextRef, questionRef } = useAnswerFocus(index, checked);
  const rootRef = useRef(null);
  const wordFocusRef = useRef(null);

  // A word button unmounts from one tray and mounts in the other. Move focus
  // with that word so keyboard activation never drops to the page body.
  useEffect(() => {
    const wordIndex = wordFocusRef.current;
    if (wordIndex === null) return;
    wordFocusRef.current = null;
    rootRef.current?.querySelector(`[data-word-index="${wordIndex}"]`)?.focus();
  }, [chosen]);

  const remaining = tiles.filter((t) => !chosen.includes(t.i));
  const sentence = chosen.map((i) => target[i]).join(' ');
  const verdict = item && checked !== null ? sentenceVerdictCopy(item, checked) : '';

  const check = () => setChecked(sentence === item.fr);

  const next = () => {
    if (!items?.length) return;
    setChosen([]);
    setChecked(null);
    setIndex((i) => (i + 1) % items.length);
  };

  if (!item) return <p className="text-sm text-ink2">No sentences available.</p>;

  return (
    <div ref={rootRef} className="space-y-3">
      <p className="sr-only" role="status" aria-live="polite">{verdict}</p>
      <p className="text-[11px] text-ink3 tabular-nums">Sentence {index + 1}/{items.length}</p>
      <p ref={questionRef} tabIndex={-1} className="text-sm text-ink2">Build: <span className="text-ink font-medium">“{item.en}”</span></p>

      {/* the sentence under construction */}
      <div
        className="min-h-14 bg-surface border border-line rounded-xl px-3 py-2.5 flex flex-wrap gap-1.5 items-center"
        aria-label="Your sentence"
      >
        {chosen.length === 0 && <span className="text-xs text-ink3">Tap the words below in order…</span>}
        {chosen.map((ti) => (
          <button
            key={ti}
            data-word-index={ti}
            aria-label={`Remove ${target[ti]} from your sentence`}
            disabled={checked !== null}
            onClick={() => {
              if (checked !== null) return;
              wordFocusRef.current = ti;
              setChosen((c) => c.filter((x) => x !== ti));
            }}
            className="px-2.5 py-1.5 rounded-lg bg-accent text-onaccent text-sm"
          >
            <span lang="fr">{target[ti]}</span>
          </button>
        ))}
      </div>

      {/* word tiles */}
      <div className="flex flex-wrap gap-1.5">
        {remaining.map((t) => (
          <button
            key={t.i}
            data-word-index={t.i}
            aria-label={`Add ${t.word} to your sentence`}
            disabled={checked !== null}
            onClick={() => {
              if (checked !== null) return;
              wordFocusRef.current = t.i;
              setChosen((c) => [...c, t.i]);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-ink text-sm hover:border-ink3"
          >
            <span lang="fr">{t.word}</span>
          </button>
        ))}
      </div>

      {checked == null ? (
        <button
          onClick={check}
          disabled={chosen.length !== target.length}
          className="btn btn-primary w-full min-h-11 rounded-xl text-sm"
        >
          Check sentence
        </button>
      ) : (
        <div className="space-y-2 fade-in">
          <div className="bg-surface2 border border-line rounded-xl px-3.5 py-2.5 text-sm text-ink">
            <span className="inline-flex items-baseline gap-1.5">
              {checked ? <Check size={13} className="self-center" /> : <X size={13} className="self-center" />}
              <span>{verdict}</span>
            </span>
          </div>
          <button ref={nextRef} onClick={next} className="btn btn-secondary w-full min-h-11 rounded-xl text-sm">
            <RefreshCw size={13} /> Next sentence
          </button>
        </div>
      )}
    </div>
  );
}

export function Quiz({ items, onFinish }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [done, setDone] = useState(false);

  const item = useMemo(() => (items?.length ? shuffleOptions(items[index]) : null), [items, index]);
  const { nextRef, questionRef, resultRef } = useAnswerFocus(index, picked, done);
  const answered = picked !== null && Boolean(item);
  const verdict = answered ? itemVerdictCopy(item, picked) : '';

  const next = () => {
    if (!item || picked === null) return;
    const gained = picked === item.answer ? 1 : 0;
    const total = correctCount + gained;
    setCorrectCount(total);
    setPicked(null);
    if (index + 1 < items.length) {
      setIndex(index + 1);
    } else {
      const score = Math.round((total / items.length) * 100);
      setDone(true);
      onFinish(score);
    }
  };

  if (!item) return <p className="text-sm text-ink2">No quiz questions available.</p>;

  if (done) {
    const score = Math.round((correctCount / items.length) * 100);
    return (
      <div className="text-center space-y-3 fade-in">
        <div ref={resultRef} tabIndex={-1} className="w-20 h-20 mx-auto grid place-items-center rounded-full border-2 border-ink text-xl font-bold text-ink tabular-nums">
          {score}%
        </div>
        <p className="text-sm text-ink2">
          {correctCount}/{items.length} correct.{' '}
          {score >= 80 ? 'Strong quiz result. This score is saved as practice evidence, not proof of mastery.' : 'Reread the explanation and try again.'}
        </p>
        <button
          onClick={() => { setIndex(0); setPicked(null); setCorrectCount(0); setDone(false); }}
          className="btn btn-secondary min-h-11 px-5 rounded-xl text-sm"
        >
          <RefreshCw size={13} /> Retake quiz
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="sr-only" role="status" aria-live="polite">{verdict}</p>
      <div className="h-1 rounded-full bg-surface2 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-ink transition-all duration-300" style={{ width: `${(index / items.length) * 100}%` }} />
      </div>
      <p className="text-[11px] text-ink3 tabular-nums">Question {index + 1}/{items.length}</p>
      <p ref={questionRef} tabIndex={-1} className="text-[15px] text-ink leading-relaxed" lang="fr">{item.q}</p>
      <div className="space-y-2" role="radiogroup" aria-label="Answer options">
        {item.options.map((opt, i) => {
          let cls = 'border-line bg-surface text-ink2 hover:border-ink3';
          if (answered && i === item.answer) cls = 'border-ink bg-surface2 text-ink font-semibold';
          else if (answered && i === picked) cls = 'border-line bg-surface text-ink3 line-through';
          else if (picked === i) cls = 'border-ink bg-surface2 text-ink font-semibold';
          return (
            <button
              key={i}
              role="radio"
              aria-checked={picked === i}
              disabled={answered}
              onClick={() => setPicked(i)}
              lang="fr"
              className={`w-full text-left px-4 py-3 rounded-xl border text-sm transition-colors ${cls}`}
            >
              {opt}
            </button>
          );
        })}
      </div>
      {answered && (
        <div className="fade-in bg-surface2 border border-line rounded-xl px-3.5 py-2.5 text-xs text-ink2">
          <p className="font-medium text-ink">{verdict}</p>
          {item.why && <p className="mt-1">{item.why}</p>}
        </div>
      )}
      {answered && (
        <button ref={nextRef} onClick={next} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
          {index + 1 < items.length ? 'Next question' : 'See my score'}
        </button>
      )}
    </div>
  );
}
