import { useEffect, useRef, useState } from 'react';
import { recordSkillScore } from '../lib/storage';
import { newEncounterId } from '../lib/evidenceIdentity';
import { RefreshCw, Check, X, Play } from './icons';
import { EMPTY_CARD } from '../components/classNames.js';

// Accent typing trainer: the word appears stripped of its accents — retype
// it correctly. On-screen accent keys mean no OS keyboard gymnastics, and
// the muscle memory transfers to every writing exercise in the app.

const WORDS = [
  ['déjà', 'already'], ['été', 'summer'], ['français', 'French'], ['où', 'where'],
  ['hôtel', 'hotel'], ['forêt', 'forest'], ['âge', 'age'], ['père', 'father'],
  ['élève', 'pupil'], ['ça', 'that'], ['garçon', 'boy'], ['leçon', 'lesson'],
  ['très', 'very'], ['après', 'after'], ['première', 'first'], ['théâtre', 'theatre'],
  ['fenêtre', 'window'], ['Noël', 'Christmas'], ['naïve', 'naive'], ['goût', 'taste'],
  ['coûter', 'to cost'], ['bientôt', 'soon'], ['plutôt', 'rather'], ['dîner', 'dinner'],
  ['s’il vous plaît', 'please'], ['peut-être', 'maybe'], ['préférée', 'favourite (f)'], ['déçu', 'disappointed'],
  ['cœur', 'heart'], ['sœur', 'sister'], ['œuf', 'egg'], ['numéro', 'number'],
];

const ACCENT_KEYS = ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'ù', 'û', 'î', 'ï', 'ô', 'œ', '’'];
const ROUNDS = 10;

const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/’/g, "'");

export default function AccentDrill({ onXp, onActivity, sessionMode, onDone }) {
  const [game, setGame] = useState(null);
  const inputRef = useRef(null);
  const nextRef = useRef(null);
  const scoreRef = useRef(null);
  const focusTransitionRef = useRef({ active: false, checked: false, done: false, n: 0 });

  // Keep keyboard focus with the learner through each transition. Start
  // unmounts its own button; Check disables the input and removes its
  // button; Next word removes itself on advance; See my score replaces the
  // whole card. Comparing the last transition makes StrictMode mount replay
  // a no-op, and ordinary typing (same round, same flags) never steals focus.
  useEffect(() => {
    const current = { active: !!game, checked: !!game?.checked, done: !!game?.done, n: game?.n ?? 0 };
    const previous = focusTransitionRef.current;
    if (previous.active === current.active && previous.checked === current.checked
      && previous.done === current.done && previous.n === current.n) return;
    focusTransitionRef.current = current;
    if (current.done && !previous.done) scoreRef.current?.focus();
    else if (current.checked && !previous.checked) nextRef.current?.focus();
    else if (current.active && !current.checked && !current.done) inputRef.current?.focus();
  }, [game]);

  const draw = (used) => {
    let i;
    do { i = Math.floor(Math.random() * WORDS.length); } while (used.includes(i));
    return i;
  };

  const start = () => {
    const first = draw([]);
    // One 10-word round = one presentation = one encounter. Minted here, at
    // the start of the run, and carried to the scored event below; "Again"
    // calls start again, which is a new presentation with a new encounter.
    setGame({ n: 1, wordIdx: first, used: [first], input: '', checked: false, correct: 0, encounterId: newEncounterId() });
  };

  const insert = (ch) => {
    if (!game || game.checked) return;
    setGame({ ...game, input: game.input + ch });
    inputRef.current?.focus();
  };

  const check = () => {
    const target = WORDS[game.wordIdx][0];
    // Accents stay strict, capitalisation doesn't — matching the lenient
    // case handling of every other typed drill in the app.
    const ok = game.input.trim().toLowerCase().replace(/'/g, '’') === target.toLowerCase();
    setGame({ ...game, checked: true, lastOk: ok, correct: game.correct + (ok ? 1 : 0) });
  };

  const next = () => {
    if (game.n >= ROUNDS) {
      const score = Math.round((game.correct / ROUNDS) * 100);
      // This is a WRITING drill: it trains which letters carry which marks, so
      // the score belongs to the writing skill. It used to file its score
      // under 'writing' in metrics while the session comment claimed a
      // pronunciation repair that recordLearningActivity never performed —
      // the pronunciation gap this round was scheduled against stayed active
      // forever. The activity event is what closes the loop; the pronunciation
      // gap itself is now repaired by a real read-aloud drill instead.
      recordSkillScore('writing', score);
      onActivity?.({ type: 'writing', mode: 'accent-retype', score, label: 'Accent retype accuracy', encounterId: game.encounterId });
      onXp(Math.max(1, game.correct * 2));
      setGame({ ...game, done: true, score });
      return;
    }
    const idx = draw(game.used);
    setGame({ n: game.n + 1, wordIdx: idx, used: [...game.used, idx], input: '', checked: false, correct: game.correct });
  };

  if (!game) {
    return (
      <div className={EMPTY_CARD}>
        <p className="text-sm text-ink2">
          The word appears without its accents — retype it with every é, è, ç and œ in place.
          Use the accent keys below the input.
        </p>
        <button onClick={start} className="btn btn-primary min-h-11 px-6 rounded-xl text-sm"><Play size={14} /> Start</button>
      </div>
    );
  }

  if (game.done) {
    const passed = game.score >= 80;
    return (
      <div className="bg-surface border border-line rounded-2xl p-6 text-center space-y-3 fade-in">
        <p ref={scoreRef} tabIndex={-1} className="text-3xl font-bold text-ink tabular-nums">{game.correct}/{ROUNDS}</p>
        <p className="text-xs text-ink2">{passed ? 'Accents impeccables !' : 'è vs é trips everyone — one more round.'}</p>
        {/* Session mode: the score was already filed as a writing activity
            event above; a clean round ends the segment, below 80 the learner
            goes straight back in. */}
        {sessionMode && passed ? (
          <button onClick={onDone} className="btn btn-primary min-h-11 px-5 rounded-xl text-sm"><Check size={14} /> Done drilling</button>
        ) : (
          <button onClick={start} className="btn btn-secondary min-h-10 px-4 rounded-xl text-xs"><RefreshCw size={12} /> Again</button>
        )}
      </div>
    );
  }

  const [word, meaning] = WORDS[game.wordIdx];

  return (
    <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
      <div className="flex items-center justify-between text-[11px] text-ink3 tabular-nums">
        <span>Word {game.n}/{ROUNDS}</span>
        <span>{game.correct} ✓</span>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {game.checked ? `${game.lastOk ? 'Correct' : 'Not quite'}. Expected: ${word}` : ''}
      </p>
      <div className="text-center">
        <p className="text-2xl font-bold text-ink tracking-wide">{strip(word)}</p>
        <p className="text-xs text-ink3 mt-1">{meaning}</p>
      </div>
      <input
        ref={inputRef}
        value={game.input}
        onChange={(e) => setGame({ ...game, input: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter') (game.checked ? next() : check()); }}
        disabled={game.checked}
        lang="fr"
        autoCapitalize="none"
        placeholder="Retype it with the accents…"
        aria-label="Type the word with correct accents"
        className="w-full bg-surface2 border border-line rounded-xl px-4 py-2.5 text-sm text-ink text-center placeholder:text-ink3 focus:outline-none focus:border-ink"
      />
      <div className="flex flex-wrap justify-center gap-1.5">
        {ACCENT_KEYS.map((ch) => (
          <button key={ch} onClick={() => insert(ch)} disabled={game.checked}
            className="w-9 h-9 rounded-lg bg-surface2 border border-line text-sm text-ink hover:border-ink3 disabled:opacity-40">
            {ch}
          </button>
        ))}
      </div>
      {game.checked ? (
        <div className="space-y-2 fade-in">
          <p className={`text-sm font-semibold inline-flex items-center gap-1.5 ${game.lastOk ? 'text-ink' : 'text-ink2'}`}>
            {game.lastOk ? <Check size={14} /> : <X size={14} />}
            {game.lastOk ? 'Parfait !' : <>It's written: <span lang="fr" className="font-bold">{word}</span></>}
          </p>
          <button ref={nextRef} onClick={next} className="btn btn-primary w-full min-h-11 rounded-xl text-sm">
            {game.n >= ROUNDS ? 'See my score' : 'Next word'}
          </button>
        </div>
      ) : (
        <button onClick={check} disabled={!game.input.trim()} className="btn btn-primary w-full min-h-11 rounded-xl text-sm disabled:opacity-50">Check</button>
      )}
    </div>
  );
}
