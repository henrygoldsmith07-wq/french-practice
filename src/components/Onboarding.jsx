import { useRef, useState } from 'react';
import useDialogFocus from '../hooks/useDialogFocus.js';
import { LANGUAGE_LIST, getLanguage, maturityLabel, isFullSupport } from '../lib/languages';
import { syncLanguage } from '../lib/i18n';
import { SpeakButton } from './ui';
import { ArrowRight, Check, ChevronLeft, Sparkles } from './icons';
import Mascot from './Mascot';
import DiagnosticStep from './DiagnosticStep';

// Goals are language-aware: exam preparation is authored for French (UK
// boards + DELF), so a Beta language never advertises it — the same picker
// offers the goals the chosen language can actually deliver.
const GOALS = [
  { id: 'travel', label: 'Travel', topics: ['travel', 'food', 'shopping'] },
  { id: 'work', label: 'Work & business', topics: ['work', 'study'] },
  { id: 'study', label: 'School & exams', topics: ['study', 'culture'], fullOnly: true },
  { id: 'fluency', label: 'Fluency & confidence', topics: ['daily', 'culture'] },
  { id: 'culture', label: 'Culture & fun', topics: ['culture', 'food'], fullOnly: true },
  { id: 'family', label: 'Family & friends', topics: ['daily', 'health'] },
];
const goalsFor = (langId) => GOALS.filter((goal) => isFullSupport(langId) || !goal.fullOnly);

// "What's holding you back?" — asked right after the goal, and every answer
// routes to the feature that fixes it with a small preview of the payoff
// (Bevel onboarding playbook: the quiz must demo the product).
const PROBLEMS = [
  {
    id: 'speak',
    label: 'I freeze when I speak',
    feature: 'Speak',
    payoff: '5-minute conversations, corrected as you go.',
    demo: { kind: 'chat', before: "j'ai allé", after: 'je suis allé', rest: 'au cinéma' },
  },
  {
    id: 'words',
    label: 'I don’t know enough words',
    feature: 'Review',
    payoff: 'One card at a time, built from the words you meet.',
    demo: { kind: 'card', front: 'le brouillard', back: 'fog' },
  },
  {
    id: 'forget',
    label: 'I forget what I learn',
    feature: 'Review',
    payoff: 'Cards come back right before you forget them.',
    demo: { kind: 'schedule', steps: ['Today', 'In 3 days', 'In 2 weeks'] },
  },
  {
    id: 'listen',
    label: 'I can’t follow fast speech',
    feature: 'Dictée',
    payoff: 'Listen and type what you hear, one line at a time.',
    demo: { kind: 'listen', line: 'Il fait beau aujourd’hui.' },
  },
];

const FIRST_PHRASE = {
  fr: { text: 'Bonjour ! On y va ?', translation: 'Hello! Shall we get going?' },
  de: { text: 'Hallo! Auf geht’s?', translation: 'Hello! Shall we get going?' },
  es: { text: '¡Hola! ¿Vamos?', translation: 'Hello! Shall we get going?' },
};

const LEVELS = [
  { id: 'A1', label: 'A1 · Beginner', desc: 'Just starting out' },
  { id: 'A2', label: 'A2 · Elementary', desc: 'A few basics' },
  { id: 'B1', label: 'B1 · Intermediate', desc: 'Can hold simple conversations' },
  { id: 'B2', label: 'B2 · Upper-intermediate', desc: 'Comfortable in most situations' },
  { id: 'C1', label: 'C1 · Advanced', desc: 'Fluent, refining nuance' },
  { id: 'C2', label: 'C2 · Mastery', desc: 'Near-native' },
];

const DEFAULTS = {
  name: '', language: 'fr', goal: null, level: 'B1', dailyGoal: 30, weeklyGoal: 150,
  learningStyle: 'balanced', favouriteTopics: ['travel', 'food'], lessonLength: 'medium',
  avatarId: 'sourire', reminders: false, habits: ['Speak French out loud', 'Review my flashcards'],
  apiKey: '', mock: true, rhythm: 'daily', problem: PROBLEMS[0].id,
};

export default function Onboarding({ open, initialLanguage, aiAvailable = false, apiKey = null, onComplete, onSkip, onStartConversation }) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState('fwd');
  // Seed from the ACTIVE language, not the French default: replaying
  // onboarding (Settings → Replay) must never silently rewrite the learner's
  // language back to French if they click through.
  const [d, setD] = useState(() => ({ ...DEFAULTS, language: initialLanguage || DEFAULTS.language }));
  const set = (patch) => setD((previous) => ({ ...previous, ...patch }));
  // This is a full-screen aria-modal dialog. Without the trap, Tab can walk
  // into the page behind it and focus is never returned to the opener on skip.
  const panelRef = useRef(null);
  useDialogFocus(panelRef, { active: open });

  if (!open) return null;

  const goTo = (nextStep) => {
    setDir(nextStep >= step ? 'fwd' : 'back');
    setStep(nextStep);
  };

  const chooseLanguage = (id) => {
    syncLanguage(id);
    // Language switch: a goal the new language cannot deliver (exam prep on a
    // Beta language) must never survive the transition.
    const patch = { language: id, habits: [`Speak ${getLanguage(id).name} out loud`, 'Review my flashcards'] };
    if (d.goal && !goalsFor(id).some((goal) => goal.id === d.goal)) {
      patch.goal = null;
      patch.favouriteTopics = [];
    }
    set(patch);
  };

  const chooseGoal = (goal) => set({
    goal: goal.id,
    favouriteTopics: [...new Set([...d.favouriteTopics, ...goal.topics])],
  });

  const lang = getLanguage(d.language);
  const phrase = FIRST_PHRASE[d.language] || FIRST_PHRASE.fr;
  // AI availability decides what the first session really is. `aiAvailable`
  // is passed in from App (which already resolves it) rather than imported
  // from lib/relay here: importing that module into this lazily-loaded chunk
  // put a `const` read in the chunk's temporal dead zone and crashed
  // first-run onboarding outright. Keep this component free of it.
  //
  // It MUST be declared before `steps`: the step bodies below reference it
  // while the array literal is evaluated, and a later declaration is a TDZ
  // crash at render, not a lint error.
  const aiReady = aiAvailable === true;
  const problem = PROBLEMS.find((p) => p.id === d.problem) || PROBLEMS[0];
  const level = LEVELS.find((l) => l.id === d.level) || LEVELS[2];
  const steps = [
    {
      title: 'Which language?',
      subtitle: 'Choose the language you want to speak',
      body: (
        <Cards
          items={LANGUAGE_LIST.map((languageOption) => ({
            id: languageOption.id,
            code: languageOption.id.toUpperCase(),
            label: `${languageOption.name} · ${maturityLabel(languageOption.id)}`,
            desc: `${languageOption.nativeName} · ${languageOption.hello}`,
          }))}
          selected={d.language}
          onPick={(languageOption) => chooseLanguage(languageOption.id)}
        />
      ),
    },
    {
      title: `What do you want ${lang.name} for?`,
      subtitle: 'Pick one — Today builds around it.',
      body: (
        <div className="space-y-3">
          <Cards items={goalsFor(d.language)} selected={d.goal} onPick={chooseGoal} />
          <button
            type="button"
            onClick={() => set({ goal: null, favouriteTopics: [] })}
            aria-pressed={d.goal == null}
            className={`w-full rounded-2xl border px-4 py-3 text-left text-sm transition-colors ${d.goal == null ? 'border-speak bg-speaksoft font-semibold text-ink' : 'border-line bg-surface text-ink2 hover:border-ink3'}`}
          >
            Skip goal for now
            <span className="mt-0.5 block text-xs font-normal text-ink3">Start with an open conversation instead.</span>
          </button>
        </div>
      ),
    },
    {
      title: 'What’s holding you back?',
      subtitle: 'Pick the one that sounds most like you.',
      body: (
        <div className="space-y-3">
          <Cards items={PROBLEMS} selected={d.problem} onPick={(p) => set({ problem: p.id })} />
          <Payoff problem={problem} />
        </div>
      ),
    },
    {
      title: 'What’s your level?',
      subtitle: 'A rough guess is fine — the studio adapts.',
      body: (
        <div className="space-y-3">
          <div className="flex items-end justify-center gap-2 pb-1" aria-hidden="true">
            <span className="text-[56px] font-extrabold leading-none tracking-[-0.04em] text-speak tabular-nums">{level.id}</span>
            <span className="pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink3">your level</span>
          </div>
          <Cards items={LEVELS} selected={d.level} onPick={(picked) => set({ level: picked.id })} />
          <p className="text-center text-[11px] text-ink3">
            {isFullSupport(d.language)
              ? 'You can take a placement test later from the Learning path.'
              : 'No placement test needed — Today adapts to you as you practise.'}
          </p>
        </div>
      ),
    },
    {
      title: 'Say a few sentences',
      subtitle: `A quick ${lang.name} check — it finds your first thing to fix`,
      body: (
        <DiagnosticStep
          apiKey={apiKey}
          mockMode={!aiReady}
          language={d.language}
          level={d.level}
          onResult={() => {}}
        />
      ),
    },
    {
      title: `Ready to speak ${lang.name}?`,
      subtitle: 'Everything else can be set up later',
      last: true,
      body: (
        <div className="space-y-4 py-1 text-center">
          <div className="rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-md)]">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink3">Your first phrase</p>
            <p className="mt-3 text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-ink" lang={d.language}>« {phrase.text} »</p>
            <p className="mt-1 text-xs italic text-ink3">“{phrase.translation}”</p>
            <div className="mt-3 flex justify-center"><SpeakButton text={phrase.text} label="Listen" /></div>
          </div>
          <p className="text-sm font-semibold text-ink">
            {aiReady
              ? 'AI feedback included — no key needed.'
              : 'Demo mode is ready now — scripted replies, no live AI.'}
          </p>
          <p className="text-xs text-ink3">
            First up: <span className="font-semibold text-ink">{problem.feature}</span> — {problem.payoff}
          </p>
          <p className="text-[11px] text-ink3">No account · Your data stays on this device</p>
          {!isFullSupport(d.language) && (
            <div className="rounded-2xl border border-line bg-surface2 px-4 py-3 text-left" data-testid="beta-note">
              <p className="text-xs font-bold uppercase tracking-wider text-ink2">{lang.name} · Beta</p>
              <p className="mt-1 text-xs leading-relaxed text-ink2">
                The core studio — Today sessions, conversation, vocabulary, dictée and the AI tutor — is ready in {lang.name}.
                Grammar topics, culture and exam papers are being built next.
              </p>
            </div>
          )}
        </div>
      ),
    },
  ];

  const current = steps[step];
  const next = () => {
    if (!current.last) {
      goTo(step + 1);
      return;
    }
    onComplete({ ...d, mock: !aiReady, apiKey: '' });
    onStartConversation?.();
  };

  return (
    <div ref={panelRef} className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-bg" role="dialog" aria-modal="true" aria-label="Getting started">
      <div className="shrink-0 px-4 pt-4">
        <div className="mx-auto flex max-w-md items-center gap-3">
          {step > 0
            ? <button type="button" onClick={() => goTo(step - 1)} aria-label="Back" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface2 text-ink2 hover:bg-line"><ChevronLeft size={18} /></button>
            : <span className="w-10 shrink-0" aria-hidden="true" />}
          <div className="flex flex-1 items-center justify-center gap-2" role="progressbar" aria-valuenow={step + 1} aria-valuemin="1" aria-valuemax={steps.length} aria-label={`Step ${step + 1} of ${steps.length}`}>
            {steps.map((s, index) => (
              <span key={s.title} className={`h-2 rounded-full transition-all ${index === step ? 'w-6 bg-speak' : index < step ? 'w-2 bg-speak' : 'w-2 bg-line'}`} />
            ))}
          </div>
          <button type="button" onClick={onSkip} className="w-10 shrink-0 text-right text-xs font-semibold text-ink3 hover:text-ink">Skip</button>
        </div>
      </div>

      <div className="flex-1 overflow-x-hidden overflow-y-auto nice-scroll px-4 py-6">
        <div key={step} className={`mx-auto max-w-md ${dir === 'fwd' ? 'step-fwd' : 'step-back'}`}>
          {step === 0 && <Mascot mood="sing" size={64} className="mx-auto mb-3 text-ink" aria-hidden="true" />}
          <h2 className="text-center text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-ink">{current.title}</h2>
          <p className="mb-6 mt-1 text-center text-sm text-ink2">{current.subtitle}</p>
          {current.body}
        </div>
      </div>

      <div className="shrink-0 border-t border-line bg-surface px-4 py-3">
        <button type="button" onClick={next} className="mx-auto flex min-h-13 w-full max-w-md items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-bold text-bg shadow-[var(--shadow-md)] transition hover:-translate-y-px hover:opacity-90 active:scale-[0.985]">
          {current.last ? <><Sparkles size={16} /> Start a 5-minute conversation</> : <>Continue <ArrowRight size={16} /></>}
        </button>
      </div>
    </div>
  );
}

function Cards({ items, selected, onPick }) {
  return (
    <div className="space-y-2">
      {items.map((item) => {
        const selectedItem = selected === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onPick(item)}
            aria-pressed={selectedItem}
            className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors ${selectedItem ? 'border-speak bg-speaksoft' : 'border-line bg-surface hover:border-ink3'}`}
          >
            {item.code && (
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[11px] font-bold tracking-wide ${selectedItem ? 'bg-speak text-onspeak' : 'bg-surface2 text-ink2'}`} aria-hidden="true">{item.code}</span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-ink">{item.label}</span>
              {item.desc && <span className="block text-xs text-ink3">{item.desc}</span>}
            </span>
            {selectedItem && <Check size={16} className="shrink-0 text-speak" />}
          </button>
        );
      })}
    </div>
  );
}

// The payoff preview — each "what's holding you back" answer shows the real
// feature that fixes it, so the quiz demonstrates the product before sign-up.
function Payoff({ problem }) {
  const demo = problem.demo;
  return (
    <div className="rounded-2xl border border-speak/30 bg-surface p-4 shadow-[var(--shadow-sm)]" data-testid="problem-payoff">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-speak">{problem.feature}</p>
      <p className="mt-1 text-sm font-semibold text-ink">{problem.payoff}</p>
      {demo.kind === 'chat' && (
        <div className="mt-3 rounded-xl bg-surface2 px-3 py-2 text-left text-[13px] text-ink">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-[0.12em] text-ink3">Correction</span>
          <div><s className="text-ink3">{demo.before}</s> → <mark className="rounded bg-speak px-1 font-semibold text-onspeak">{demo.after}</mark> {demo.rest}</div>
        </div>
      )}
      {demo.kind === 'card' && (
        <div className="mt-3 rounded-xl bg-surface2 px-3 py-2 text-left">
          <p className="text-[15px] font-bold text-ink" lang="fr">{demo.front}</p>
          <p className="text-xs text-ink2">{demo.back}</p>
        </div>
      )}
      {demo.kind === 'schedule' && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-left text-[11px] font-semibold text-ink2">
          {demo.steps.map((s, i) => (
            <span key={s} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true" className="text-line">→</span>}
              <span className="rounded-full border border-line bg-surface2 px-2 py-0.5">{s}</span>
            </span>
          ))}
        </div>
      )}
      {demo.kind === 'listen' && (
        <div className="mt-3 rounded-xl bg-surface2 px-3 py-2 text-left">
          <p className="text-[13px] font-semibold text-ink" lang="fr">« {demo.line} »</p>
          <p className="text-[11px] text-ink3">Listen, then type it.</p>
        </div>
      )}
    </div>
  );
}
