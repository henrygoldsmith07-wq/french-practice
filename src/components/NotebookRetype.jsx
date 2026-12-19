import { useEffect, useMemo, useRef, useState } from 'react';import {
  getErrorNotebook, markCorrectedByLearner, selectDueRetypes,
} from '../lib/errorNotebook';
import { getLearnerErrors, recordLearnerSuccess } from '../lib/storage';
import { currentSessionId, newEncounterId } from '../lib/evidenceIdentity';
import { Pencil } from './icons';

// Retype queue for notebook corrections: the mistake was captured in the
// Arena; here the learner proves the fix by typing it. Accent-insensitive
// check (markCorrectedByLearner), XP on success, entry retires on pass.
//
// Lives in its own module (split out of Memory.jsx) so TodaySession — which
// is part of the entry chunk — can import it without dragging the Memory
// dashboard (and, through it, the whole lazy vocab library) into the first
// bundle.

export function NotebookRetype({ onXp, onCleared }) {
  const [tick, setTick] = useState(0);
  const [draft, setDraft] = useState('');
  const [feedback, setFeedback] = useState(null);
  const clearedRef = useRef(false);
  const inputRef = useRef(null);
  const completeRef = useRef(null);
  const pending = useMemo(() => {
    void tick; // refresh signal: re-scan the notebook after corrections
    // A rehearsed entry comes back for its DELAYED proof the next day —
    // typing it right after seeing the answer was exposure, not learning.
    return selectDueRetypes(getErrorNotebook());
  }, [tick]);
  const entry = pending[0] || null;
  const entryId = entry?.id ?? null;
  const focusTransitionRef = useRef({ entryId, count: pending.length, feedback: null });

  useEffect(() => {
    if (pending.length) {
      clearedRef.current = false;
      return;
    }
    if (clearedRef.current) return;
    clearedRef.current = true;
    onCleared?.();
  }, [pending.length, onCleared]);

  // Check clears the draft and can disable its own button. Move focus to the
  // fresh input when the queue advances, or to the completion message when
  // the final entry retires. Comparing the transition makes StrictMode replay
  // and unrelated parent renders no-ops.
  useEffect(() => {
    const previous = focusTransitionRef.current;
    if (previous.entryId === entryId && previous.count === pending.length && previous.feedback === feedback) return;
    focusTransitionRef.current = { entryId, count: pending.length, feedback };
    if (!pending.length && feedback && feedback.kind !== 'wrong') completeRef.current?.focus();
    else if (feedback?.kind === 'wrong' && previous.feedback !== feedback) inputRef.current?.focus();
    else if (entryId && previous.entryId !== entryId) inputRef.current?.focus();
  }, [entryId, pending.length, feedback]);

  if (!pending.length) {
    if (!feedback || feedback.kind === 'wrong') return null;
    return (
      <section className="bg-surface border border-line rounded-2xl p-5 space-y-3">
        <p className="sr-only" role="status" aria-live="polite">{feedback.text}</p>
        <p ref={completeRef} tabIndex={-1} className="text-sm text-ink2 rounded-lg focus:outline-none focus:ring-2 focus:ring-ink/30">
          {feedback.text}
        </p>
      </section>
    );
  }

  const check = () => {
    if (!draft.trim() || !entry) return;
    const outcome = markCorrectedByLearner(entry.id, draft);
    if (!outcome) {
      setFeedback({
        entryId: entry.id,
        kind: 'wrong',
        text: 'Not quite — match the corrected sentence exactly (accents forgiven).',
      });
      return;
    }
    setFeedback({
      entryId: entry.id,
      kind: outcome,
      text: outcome === 'retired'
        ? 'Correction retired. This delayed check is complete.'
        : 'Rehearsed — that was exposure, not proof. This correction returns tomorrow for the delayed check; passing it is what retires it.',
    });
    setDraft('');
    if (outcome === 'retired') {
      onXp(5);
      setTick((t) => t + 1);
      // Close the loop on the learnerErrors side too: a typed-from-memory
      // correction is a clean pass for the matching grammar gap (if one is
      // being tracked). Its second clean pass resolves the entry — this
      // component never resolves a gap on its own.
      try {
        const gap = getLearnerErrors({ limit: 40 }).find((e) =>
          e.category === 'grammar'
          && (e.label === entry.original || e.label === entry.corrected
            || e.label.toLowerCase().includes(entry.original.toLowerCase())));
        if (gap) recordLearnerSuccess({ category: 'grammar', key: gap.key, mode: 'retype', score: 100, source: 'notebook-retype', sessionId: currentSessionId(), encounterId: newEncounterId(), activityId: gap.key });
      } catch { /* loop bookkeeping must never break the retype */ }
    } else {
      // Rehearsed: the delayed proof arrives tomorrow.
      onXp(2);
      setTick((t) => t + 1);
    }
  };

  const visibleFeedback = feedback && (feedback.entryId === entry.id || feedback.kind !== 'wrong')
    ? feedback
    : null;
  const visibleFeedbackText = visibleFeedback && visibleFeedback.entryId !== entry.id
    ? `Previous correction: ${visibleFeedback.text}`
    : visibleFeedback?.text;

  return (
    <section className="bg-surface border border-line rounded-2xl p-5 space-y-3">
      <p className="sr-only" role="status" aria-live="polite">{feedback?.text || ''}</p>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink2">Retype the correction</h3>
        <span className="text-[11px] text-ink3 tabular-nums">{pending.length} pending</span>
      </div>
      <p className="text-sm text-ink2">
        You wrote: <span className="line-through decoration-ink3" lang="fr">«{entry.original}»</span>
      </p>
      <p className="text-sm text-ink">
        Write it right: <span className="font-semibold" lang="fr">{entry.corrected}</span>
      </p>
      {entry.why && <p className="text-xs text-ink3">{entry.why}</p>}
      <div className="flex gap-2">
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setFeedback(null); }}
          onKeyDown={(e) => e.key === 'Enter' && check()}
          placeholder="Type the corrected sentence…"
          lang="fr"
          aria-label="Retype the corrected sentence"
          aria-invalid={visibleFeedback?.kind === 'wrong' ? true : undefined}
          className={`flex-1 min-w-0 bg-surface2 border rounded-xl px-3 py-2.5 text-sm text-ink placeholder:text-ink3 focus:outline-none ${visibleFeedback?.kind === 'wrong' ? 'border-red-400' : 'border-line focus:border-ink'}`}
        />
        <button onClick={check} disabled={!draft.trim()} className="btn btn-primary px-4 rounded-xl text-sm min-h-11 inline-flex items-center gap-1.5 disabled:opacity-40">
          <Pencil size={13} /> Check
        </button>
      </div>
      {visibleFeedback && (
        <p className={visibleFeedback.kind === 'wrong'
          ? 'text-xs text-red-500'
          : 'text-xs text-ink2 bg-surface2 border border-line rounded-lg px-3 py-2'}>
          {visibleFeedbackText}
        </p>
      )}
    </section>
  );
}
