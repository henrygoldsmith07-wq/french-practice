import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Check, X } from './icons';
import { shuffleOptions } from '../lib/shuffleOptions';
import { FOLLOW_UP_KINDS, followUpCopy, gradeListening, gradeProduction } from '../lib/followUp';
import { recordLearnerError, recordLearnerSuccess } from '../lib/storage';
import { currentSessionId } from '../lib/evidenceIdentity';

// The same chunk TodaySession already lazy-loads for its Listen segment —
// reusing it keeps the player out of the static graph and out of the Today
// bundle, which the segment-budget gate treats as a product constraint.
const TrackPlayer = lazy(() => import('./Listening').then((m) => ({ default: m.TrackPlayer })));

// The segment that makes the last two links of the loop real.
//
// The learner model can owe a fresh-context check or a delayed retest. This
// runs it — against the exact weakness that owes it, on material the learner
// has not met (lib/followUp.js) — and records the real outcome so the debt is
// either discharged or renewed. Nothing here is simulated: a clean pass earns
// transfer evidence, a miss goes back into the model as a dated mistake.
//
// Grading is deterministic and offline. AI is an enhancement elsewhere in the
// app; it is never the source of this verdict.

// The recorded verdict in words. One copy source for the visible result box
// and the screen-reader status region, so the two can never drift apart.
function resultCopy(result) {
  if (result.assisted) return 'Logged as practice, not proof — the transcript was open, so this cannot count as an independent check.';
  if (result.correct && result.delayed) return 'Logged. You showed it again after the gap.';
  if (result.correct) return 'Logged. This counts as a real, independent check — the delayed one is still owed.';
  return 'Not this time — it goes back on the list, and you will meet it again.';
}

// The per-item verdict in the authored check, in words. One copy source for
// the visible line and the screen-reader announcement, so the two can never
// drift apart. The Check/X icons alone never carried the verdict: they are
// decorative (aria-hidden) and colour-only feedback is not perceivable.
function itemVerdictCopy(item, picked) {
  if (picked === item.answer) return 'Correct.';
  return `Not quite — the correct answer is «${item.options[item.answer]}».`;
}

export default function FollowUpCheck({ task, onDone, onXp }) {
  const [result, setResult] = useState(null);
  const recordedRef = useRef(false);
  const doneRef = useRef(null);
  const sessionId = useMemo(() => currentSessionId(), []);

  // When the verdict is recorded, announce it through the status region below
  // and land keyboard focus on the one next action. The focused control often
  // unmounts together with the verdict (Check it, See result), which would
  // otherwise drop focus to the page body.
  useEffect(() => {
    if (result) doneRef.current?.focus();
  }, [result]);

  const record = (correct, score, detail, extra = {}) => {
    if (recordedRef.current || !task) return;
    recordedRef.current = true;
    const recordedAt = new Date().toISOString();
    const payload = {
      category: task.skill,
      key: task.key,
      label: task.label,
      mode: 'followup',
      source: `followup-${task.type}`,
      score: Math.round(score),
      sessionId,
      encounterId: task.encounterId,
      activityId: `followup:${task.targetId}`,
      detail,
      ...extra,
    };
    if (correct) {
      // An assisted pass is a real success but NOT a demonstration: the answer
      // was supported, so it may extend "improving" and nothing more. That is
      // the rule the model claims, so the flag reflects it rather than being
      // set unconditionally.
      recordLearnerSuccess({
        ...payload,
        // dueLearningChecks builds a delayed task only after the real floor has
        // passed. Keep that pass in the delayed lane instead of filing it as
        // another transfer; only a transfer task claims new-context evidence.
        ...(task.type === 'delayed' ? { delayed: true } : {}),
        transferVerified: task.type !== 'delayed' && extra.transferVerified !== false && extra.assistance === undefined,
        heldOut: task.heldOut === true,
        promptNovelty: 1,
      }, { at: recordedAt });
    } else {
      recordLearnerError(payload, { at: recordedAt });
    }
    setResult({ correct, assisted: extra.assistance != null, score: Math.round(score), delayed: task.type === 'delayed' });
    onXp?.(correct ? 4 : 1);
  };

  if (!task) return null;

  return (
    <div className="h-full overflow-y-auto nice-scroll px-4 py-6">
      <div className="max-w-md mx-auto space-y-4">
        <p className="sr-only" role="status" aria-live="polite">{result ? resultCopy(result) : ''}</p>
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink3">
            {task.type === 'delayed' ? 'Check again' : 'Use it somewhere new'}
          </p>
          <p className="text-sm text-ink leading-snug">{followUpCopy(task)}</p>
        </div>
        <TaskBody task={task} onFinished={record} />
        {result && (
          <div className={`rounded-xl border p-3 text-xs ${result.correct ? 'border-success/40 bg-successsoft text-success' : 'border-line bg-surface2 text-ink2'}`}>
            {resultCopy(result)}
          </div>
        )}
        <button ref={doneRef} type="button" onClick={onDone} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
          Done
        </button>
      </div>
    </div>
  );
}

// ── Authored: unseen items on the same rule ──────────────────────────────
function AuthoredBody({ task, onFinished }) {
  // Memoised so the item list is a stable dependency of the shuffle below.
  const items = useMemo(() => (Array.isArray(task.exercises) ? task.exercises : []), [task.exercises]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState(null);
  const [correct, setCorrect] = useState(0);
  const [done, setDone] = useState(false);
  const nextRef = useRef(null);
  const questionRef = useRef(null);
  const previousIdxRef = useRef(idx);
  // Shuffled once per item so the answer is not always first.
  //
  // `picked` must NOT be a dependency. It was, and the memo returned `null` the
  // instant an option was chosen — which is the render the learner is looking
  // at — so `item.q` threw on the first tap. That propagated to the ROOT
  // error boundary and replaced the entire app with "Oups — something broke".
  // Because it killed the component, `onFinished` never fired: no success was
  // recorded and the due check stayed owed forever, so the authored
  // grammar/writing transfer and delayed retest — the segment the whole repair
  // loop exists for — could never be completed. Re-shuffling needs `idx` (a new
  // item) or `done`, both of which are here; `picked` only controls which option
  // is highlighted. Quiz.jsx gets this right.
  const options = useMemo(
    () => (done ? null : shuffleOptions(items[Math.min(idx, items.length - 1)])),
    [items, idx, done],
  );

  useEffect(() => {
    if (!done || items.length === 0) return;
    const score = (correct / items.length) * 100;
    const timer = setTimeout(() => onFinished(correct === items.length, score, `${correct}/${items.length} on unseen items`), 0);
    return () => clearTimeout(timer);
  }, [done, correct, items.length, onFinished]);

  // Picking an option disables every option button, including the focused
  // one, which drops keyboard focus to the page body in real browsers. Land
  // focus on the one next action instead; the verdict itself is announced
  // through the status region below.
  useEffect(() => {
    if (picked !== null) nextRef.current?.focus();
  }, [picked]);

  // "Next item" unmounts itself when pressed, which would drop focus to the
  // page body again. Land focus on the new question so keyboard and
  // screen-reader users start the next item at its top. Comparing the last
  // index skips the initial mount and makes the effect idempotent when
  // StrictMode replays it, so opening the segment never steals focus.
  useEffect(() => {
    if (previousIdxRef.current === idx) return;
    previousIdxRef.current = idx;
    questionRef.current?.focus();
  }, [idx]);

  if (!items.length) return null;
  if (done) {
    return <p className="text-sm text-ink2 tabular-nums">{correct}/{items.length}</p>;
  }
  const item = options;
  if (!item || !Array.isArray(item.options) || !item.options.length) return null;
  const choose = (i) => {
    if (picked !== null) return;
    setPicked(i);
    if (i === item.answer) setCorrect((c) => c + 1);
  };
  const next = () => {
    setPicked(null);
    if (idx + 1 < items.length) setIdx((i) => i + 1);
    else setDone(true);
  };
  // The verdict for the current item, shared by the visible line and the
  // announcement so the two cannot drift apart.
  const verdict = picked !== null ? itemVerdictCopy(item, picked) : '';
  return (
    <div className="space-y-3">
      <p className="sr-only" role="status" aria-live="polite">{verdict}</p>
      <p className="text-[10px] text-ink3 text-center">Item {idx + 1}/{items.length}</p>
      <div className="bg-surface border border-line rounded-2xl p-5">
        <p ref={questionRef} tabIndex={-1} className="text-[15px] text-ink font-medium leading-relaxed" lang="fr">{item.q}</p>
      </div>
      <div className="space-y-2">
        {item.options.map((opt, i) => {
          const isAnswer = i === item.answer;
          const isPicked = i === picked;
          let cls = 'border-line bg-surface hover:border-ink3';
          if (picked !== null) {
            cls = isAnswer ? 'border-ink bg-surface2' : 'border-line bg-surface opacity-60';
          }
          return (
            <button
              key={i}
              type="button"
              onClick={() => choose(i)}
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
          <p className={`text-xs rounded-xl px-3 py-2 border ${picked === item.answer ? 'border-success/40 bg-successsoft text-success' : 'border-line bg-surface2 text-ink2'}`}>
            {verdict}
          </p>
          {item.why && <div className="bg-surface2 border border-line rounded-xl px-3.5 py-2.5"><p className="text-xs text-ink2">{item.why}</p></div>}
          <button ref={nextRef} type="button" onClick={next} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
            {idx + 1 < items.length ? 'Next item' : 'See result'}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Production: the word, used in a sentence of the learner's own ────────
function ProductionBody({ task, onFinished }) {
  const [text, setText] = useState('');
  const [checked, setChecked] = useState(null);

  // One owed check is ONE recorded attempt: the parent records only the first
  // verdict, so grading again here could only display a verdict the evidence
  // never received. Lock the attempt after the first check instead of letting
  // the body and the record disagree.
  const check = () => {
    if (checked) return;
    const value = text.trim();
    if (!value) return;
    const outcome = gradeProduction(task, value);
    setChecked(outcome);
    onFinished(outcome.correct, outcome.correct ? 100 : 0, outcome.reason);
  };

  return (
    <div className="space-y-3">
      <div className="bg-surface border border-line rounded-2xl p-5">
        <p className="text-[15px] text-ink font-medium leading-relaxed" lang="fr">{task.prompt}</p>
      </div>
      <label className="block">
        <span className="sr-only">Your sentence</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={checked !== null}
          rows={3}
          className="w-full rounded-xl border border-line bg-surface2 px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-ink/30"
          placeholder="Write a sentence of your own…"
        />
      </label>
      {checked && (
        <p className={`text-xs rounded-xl px-3 py-2 border ${checked.correct ? 'border-success/40 bg-successsoft text-success' : 'border-line bg-surface2 text-ink2'}`}>
          {checked.correct
            ? 'Used it on your own, in a new sentence. That is real evidence.'
            : checked.reason === 'target-missing'
              ? `This one needs «${task.word}» in the sentence.`
              : checked.reason === 'no-sentence'
                ? 'Give it a full sentence, not the word on its own.'
                : 'Write it in your own words — a copy of the studied line does not count.'}
        </p>
      )}
      {!checked && (
        <button
          type="button"
          onClick={check}
          disabled={!text.trim()}
          className="btn btn-primary w-full min-h-11 rounded-xl text-sm disabled:opacity-40"
        >
          Check it
        </button>
      )}
    </div>
  );
}

// ── Listening: a comprehension check on a recording never heard before ────
//
// The player grades itself: it marks every question and reports the result
// with how much support was used. All this body has to do is turn that into an
// honest verdict — a full, unassisted pass is transfer evidence; a partial one
// is a real miss; a pass the learner read off the transcript is practice, and
// is recorded as practice rather than dressed up as one or the other.
function ListeningBody({ task, onFinished }) {
  const done = useRef(false);
  const track = task.track;
  if (!track) return null;

  const onQuizComplete = (result) => {
    if (done.current) return;
    done.current = true;
    const verdict = gradeListening(task, result);
    const detail = `${result.correct}/${result.total} on a track the learner had not heard`;
    if (verdict.assisted) {
      // Right answer, supported answer: record the success, withhold the claim.
      onFinished(true, verdict.score, detail, { assistance: 'scaffolded', transferVerified: false });
      return;
    }
    onFinished(verdict.correct, verdict.score, detail);
  };

  return (
    <Suspense fallback={<p className="text-sm text-ink2">Loading the player…</p>}>
      <TrackPlayer
        track={track}
        baseRate={1}
        level={track.cefr || 'B1'}
        onXp={() => {}}
        onQuizComplete={onQuizComplete}
      />
    </Suspense>
  );
}

function TaskBody({ task, onFinished }) {
  if (task.kind === FOLLOW_UP_KINDS.AUTHORED) return <AuthoredBody task={task} onFinished={onFinished} />;
  if (task.kind === FOLLOW_UP_KINDS.PRODUCTION) return <ProductionBody task={task} onFinished={onFinished} />;
  if (task.kind === FOLLOW_UP_KINDS.LISTENING) return <ListeningBody task={task} onFinished={onFinished} />;
  return null;
}
