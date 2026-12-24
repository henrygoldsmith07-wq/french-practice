import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { langName, activeLanguage } from '../lib/i18n';
import { hasCapabilityNow } from '../lib/capabilities';
import { randomPoolSentence, toWords, diffWords, displayHits } from '../lib/sentences';
import { COMPLETION_STARTERS, pickForLevel } from '../lib/writing';
import { judgeCompletion, friendlyError } from '../lib/groq';
import WritingStudio from './WritingStudio';
import AccentDrill from './AccentDrill';
import TranslateDrill from './TranslateDrill';
import { SpeakButton, Spinner } from './ui';
import { getErrorNotebook, markCorrectedByLearner } from '../lib/errorNotebook';
import { explainCorrection } from '../lib/writing';
import { Pencil, Check, X, RefreshCw, ChevronLeft, ChevronRight, MessageCircle, BookOpen, Clock, Target } from './icons';
import { CARD_ROW, ICON_BTN_ROUND, ICON_BTN_SQUARE } from '../components/classNames.js';

// Writing hub: typing drill (accent-exact), conjugation drill, sentence
// completion, free writing with AI correction, and the essay studio.

const ConjugationTrainer = lazy(() => import('./ConjugationTrainer'));

const MODES = [
  { id: 'conjugation', icon: Target, title: 'Conjugation trainer', subtitle: 'Type the right form — accents graded', cap: 'conjugation' },
  { id: 'accents', icon: Pencil, title: 'Accent trainer', subtitle: 'Retype words with every accent in place', cap: 'accent-trainer' },
  { id: 'translate', icon: RefreshCw, title: 'Translation drill', subtitle: 'Both directions, alternating', cap: 'translation' },
  { id: 'typing', icon: Clock, title: 'Typing drill', subtitle: 'Copy a sentence exactly — accents count', cap: 'typing' },
  { id: 'completion', icon: MessageCircle, title: 'Sentence completion', subtitle: 'Finish a starter naturally, get judged', cap: 'sentence-completion' },
  { id: 'free', icon: Pencil, title: 'Free writing', subtitle: 'A short text from a prompt, AI-corrected', cap: 'free-writing-prompts' },
  { id: 'essay', icon: BookOpen, title: 'Essay studio', subtitle: 'Longer form, structured feedback and scores', cap: 'essay-prompts' },
];

export default function Writing({ apiKey, mockMode, level, onXp, onActivity }) {
  const [mode, setMode] = useState(null);
  const active = MODES.find((m) => m.id === mode);

  if (!active) {
    return (
      <div className="h-full overflow-y-auto nice-scroll px-4 py-6">
        <div className="max-w-lg mx-auto space-y-4">
          <div className="text-center">
            <h2 className="text-lg font-semibold text-ink">Writing</h2>
            <p className="text-xs text-ink2 mt-1">From accurate typing to argued essays — always with feedback.</p>
          </div>
          <div className="space-y-2.5">
            {/* French-authored trainers (conjugation tables, French accent
                retype) are capability-gated — one matrix, no hand-rolled
                language checks. */}
            {MODES.filter((m) => !m.cap || hasCapabilityNow(m.cap)).map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={CARD_ROW}
              >
                <span className={ICON_BTN_SQUARE}><m.icon size={18} /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-ink">{m.title}</span>
                  <span className="block text-xs text-ink3">{m.subtitle}</span>
                </span>
                <ChevronRight size={16} className="text-ink3 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto nice-scroll px-4 py-5">
      <div className="max-w-md mx-auto space-y-4">
        <div className="flex items-center gap-2">
          <button onClick={() => setMode(null)} aria-label="Back to writing" className={ICON_BTN_ROUND}>
            <ChevronLeft size={18} />
          </button>
          <h2 className="flex-1 text-center text-sm font-semibold text-ink">{active.title}</h2>
          <span className="w-10" aria-hidden="true" />
        </div>
        {mode === 'conjugation' && hasCapabilityNow('conjugation') && (
          <Suspense fallback={<Spinner label="Loading verbs…" />}>
            <ConjugationTrainer onXp={onXp} />
          </Suspense>
        )}
        {mode === 'accents' && hasCapabilityNow('accent-trainer') && <AccentDrill onXp={onXp} />}
        {mode === 'translate' && hasCapabilityNow('translation') && <TranslateDrill onXp={onXp} />}
        {mode === 'typing' && hasCapabilityNow('typing') && <><TypingDrill onXp={onXp} /><div className="pt-4"><ErrorNotebookCard /></div></>}
        {mode === 'completion' && hasCapabilityNow('sentence-completion') && <Completion apiKey={apiKey} mockMode={mockMode} level={level} onXp={onXp} />}
        {mode === 'free' && hasCapabilityNow('free-writing-prompts') && <WritingStudio depth="quick" apiKey={apiKey} mockMode={mockMode} level={level} onXp={onXp} onActivity={onActivity} />}
        {mode === 'essay' && hasCapabilityNow('essay-prompts') && <WritingStudio depth="essay" apiKey={apiKey} mockMode={mockMode} level={level} onXp={onXp} onActivity={onActivity} />}
      </div>
    </div>
  );
}

function ErrorNotebookCard(){
  const [tick, setTick] = useState(0);
  const [typed, setTyped] = useState({});
  const [feedback, setFeedback] = useState({});
  const feedbackId = useId();
  const items = getErrorNotebook().slice(0,5);

  const showSaveError = (id) => {
    setFeedback((current) => ({
      ...current,
      [id]: { kind: 'error', text: 'Could not save this check. Your draft is kept. Please try again.' },
    }));
  };

  const check = (entry) => {
    const draft = String(typed[entry.id] || '').trim();
    if (!draft) return;
    let outcome;
    try {
      outcome = markCorrectedByLearner(entry.id, draft);
      if (outcome) {
        // The storage facade can report quota loss without throwing, so reread
        // the saved row before presenting the outcome as successful.
        const saved = getErrorNotebook().find((item) => item.id === entry.id);
        const persisted = outcome === 'retired'
          ? saved?.correctedByLearner === true
          : saved?.rehearsedAt != null;
        if (!persisted) {
          showSaveError(entry.id);
          return;
        }
      }
    } catch {
      showSaveError(entry.id);
      return;
    }
    if (!outcome) {
      setFeedback((current) => ({
        ...current,
        [entry.id]: { kind: 'wrong', text: 'Not quite. Compare your answer with the corrected sentence and try again. Your draft is kept.' },
      }));
      return;
    }
    setFeedback((current) => ({
      ...current,
      [entry.id]: {
        kind: outcome,
        text: outcome === 'retired'
          ? 'Corrected by you. This delayed check is complete.'
          : 'Rehearsed. This was exposure, not proof. This correction returns tomorrow for the delayed check.',
      },
    }));
    setTick((t) => t + 1);
  };

  if(!items.length) return <p className="text-[11px] text-ink3">Error notebook empty — corrections with explanations appear here.</p>;
  return (
    <section className="space-y-2" aria-label="Error notebook">
      <p className="text-[11px] font-bold uppercase tracking-wider text-ink3">Error notebook — retype to clear</p>
      {items.map((e, index) => {
        const result = feedback[e.id];
        const resultId = `${feedbackId}-notebook-${index}`;
        return (
          <div key={e.id} className="bg-surface border border-line rounded-xl p-3 space-y-1">
            <p className="text-xs text-ink2">“{e.original}” → <span className="font-semibold text-ink">{e.corrected}</span></p>
            <p className="text-[11px] text-ink3">{e.why || explainCorrection(e.original, e.corrected)}</p>
            <div className="flex gap-2">
              <input
                value={typed[e.id] || ''}
                onChange={(ev) => {
                  setTyped((current) => ({ ...current, [e.id]: ev.target.value }));
                  setFeedback((current) => ({ ...current, [e.id]: null }));
                }}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') {
                    ev.preventDefault();
                    check(e);
                  }
                }}
                placeholder="Retype the correction…"
                lang={activeLanguage().id}
                aria-label={`Retype the correction for ${e.original}`}
                aria-invalid={result?.kind === 'wrong' ? true : undefined}
                aria-describedby={result ? resultId : undefined}
                className="flex-1 min-w-0 bg-surface2 border border-line rounded-lg px-3 py-2.5 text-sm text-ink placeholder:text-ink3 focus:outline-none focus:border-ink"
              />
              <button
                type="button"
                onClick={() => check(e)}
                disabled={!String(typed[e.id] || '').trim()}
                aria-label={`Check the correction for ${e.original}`}
                className="btn btn-secondary min-h-11 px-3 rounded-lg text-xs disabled:opacity-40"
              >
                Check
              </button>
            </div>
            {result ? (
              <p
                id={resultId}
                role={result.kind === 'error' ? 'alert' : 'status'}
                aria-live={result.kind === 'error' ? 'assertive' : 'polite'}
                className={`text-xs rounded-lg px-3 py-2 ${
                  result.kind === 'wrong' || result.kind === 'error'
                    ? 'bg-surface text-red-500'
                    : result.kind === 'retired'
                      ? 'bg-successsoft text-success'
                      : 'bg-surface2 text-ink2'
                }`}
              >
                {result.text}
              </p>
            ) : e.correctedByLearner ? (
              <p className="text-[11px] text-ink">✓ Corrected by you.</p>
            ) : null}
            {void tick}
          </div>
        );
      })}
    </section>
  );
}
// Copy the sentence exactly. Case-insensitive, but accents and every word
// must match — the drill that finally teaches é vs è vs ê.
function TypingDrill({ onXp }) {
  const [sentence, setSentence] = useState(() => randomPoolSentence());
  const [input, setInput] = useState('');
  const [result, setResult] = useState(null);

  const words = sentence.text.split(/\s+/);

  const check = () => {
    const target = toWords(sentence.text);
    const hits = diffWords(target, toWords(input));
    const matched = hits.filter(Boolean).length;
    const accuracy = Math.round((matched / Math.max(1, target.length)) * 100);
    const gained = Math.max(1, Math.round(accuracy / 20));
    onXp(gained);
    setResult({ hits: displayHits(sentence.text, hits), accuracy, gained });
  };

  const next = () => {
    setSentence(randomPoolSentence(sentence.text));
    setInput('');
    setResult(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-surface border border-line rounded-2xl p-5 text-center space-y-2">
        <p className="text-[15px] text-ink leading-relaxed" lang="fr">
          {result
            ? words.map((w, i) => (
                <span key={i} className={result.hits[i] ? 'text-ink' : 'text-ink3 underline decoration-2 underline-offset-2'}>{w}{' '}</span>
              ))
            : sentence.text}
        </p>
        <p className="text-xs text-ink3 italic">{sentence.translation}</p>
        <SpeakButton text={sentence.text} label="Listen" />
      </div>

      {!result ? (
        <div className="space-y-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={2}
            lang="fr"
            placeholder="Type the sentence exactly, accents included…"
            aria-label="Type the sentence"
            className="w-full bg-surface border border-line rounded-xl px-4 py-3 text-sm text-ink placeholder:text-ink3 focus:outline-none focus:border-ink resize-none"
          />
          <button onClick={check} disabled={!input.trim()} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
            <Check size={14} /> Check
          </button>
        </div>
      ) : (
        <div className="fade-in bg-surface border border-line rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-2xl font-bold text-ink tabular-nums">{result.accuracy}%</span>
            <span className="text-xs text-ink2">
              {result.accuracy === 100 ? 'Flawless, accents and all.' : 'Underlined words differ — check the accents.'} +{result.gained} XP
            </span>
          </div>
          <p className="text-xs text-ink3">You typed: <span className="text-ink2" lang="fr">{input}</span></p>
          <div className="flex gap-2">
            <button onClick={() => setResult(null)} className="btn btn-secondary flex-1 min-h-11 rounded-xl text-sm">Try again</button>
            <button onClick={next} className="btn btn-primary flex-1 min-h-11 rounded-xl text-sm"><RefreshCw size={13} /> Next</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Completion({ apiKey, mockMode, level, onXp }) {
  // The starter is picked at the learner's own level: a B1 learner is not
  // handed a B2 subordinate clause on their first attempt. The level is shown
  // on the card, so the difficulty is never a surprise.
  const [starter, setStarter] = useState(() => pickForLevel(COMPLETION_STARTERS, undefined, level));
  const [completion, setCompletion] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Judging is a network round-trip, and the learner can leave mid-request.
  // The old `submit` then applied the verdict and awarded XP on an unmounted
  // tree — React warned about the setState, and more to the point the XP was
  // granted for an attempt whose result the learner never saw.
  const aliveRef = useRef(true);
  useEffect(() => () => { aliveRef.current = false; }, []);

  const submit = async () => {
    setChecking(true);
    setError(null);
    try {
      const r = await judgeCompletion(apiKey, { starter: starter.fr, completion: completion.trim(), level, mock: mockMode });
      if (!aliveRef.current) return;
      onXp(r.natural ? 5 : 2);
      setResult(r);
    } catch (e) {
      if (!aliveRef.current) return;
      setError(friendlyError(e));
    }
    if (aliveRef.current) setChecking(false);
  };

  const next = () => {
    setStarter(pickForLevel(COMPLETION_STARTERS, starter, level));
    setCompletion('');
    setResult(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-surface border border-line rounded-2xl p-5 space-y-1.5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink3">Finish this sentence · {starter.hint}</p>
          <span className="shrink-0 rounded-md bg-surface2 px-1.5 py-0.5 text-[10px] font-bold text-ink3">{starter.cefr}</span>
        </div>
        <p className="text-[17px] text-ink font-medium" lang="fr">{starter.fr} …</p>
        <p className="text-xs text-ink3 italic">{starter.en} …</p>
      </div>

      {!result ? (
        <div className="space-y-2">
          <textarea
            value={completion}
            onChange={(e) => setCompletion(e.target.value)}
            rows={2}
            lang="fr"
            placeholder={`…your ending, in ${langName()}`}
            aria-label="Your completion"
            className="w-full bg-surface border border-line rounded-xl px-4 py-3 text-sm text-ink placeholder:text-ink3 focus:outline-none focus:border-ink resize-none"
          />
          {checking ? (
            <Spinner label="Judging your sentence…" />
          ) : (
            <button onClick={submit} disabled={!completion.trim()} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
              <Check size={14} /> Judge it
            </button>
          )}
        </div>
      ) : (
        <div className="fade-in bg-surface border border-line rounded-2xl p-5 space-y-3">
          <p className="text-sm text-ink flex items-start gap-2">
            {result.natural ? <Check size={15} className="shrink-0 mt-0.5" /> : <X size={15} className="shrink-0 mt-0.5" />}
            <span>{result.feedback}</span>
          </p>
          <button onClick={next} className="btn btn-secondary w-full min-h-11 rounded-xl text-sm">
            <RefreshCw size={13} /> Another starter
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-ink text-center">{error}</p>}
    </div>
  );
}
