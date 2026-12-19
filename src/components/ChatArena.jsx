import { useEffect, useRef, useState } from 'react';
import { langName } from '../lib/i18n';
import useRecorder from '../hooks/useRecorder';
import Waveform from './Waveform';
import { getScenarios } from '../lib/data';
import { transcribe, evaluateTurn, evaluateRedoTurn, getHint, friendlyError } from '../lib/groq';
import { scoreDelta, redoVerdict } from '../lib/redo';
import { speechMetrics } from '../lib/analytics';
import { activeLanguage } from '../lib/i18n';
import {
  getSrs, getSessions, getMetrics, getReviewEvents, getGrammarProgress, getEvidenceLedgerModel,
  getSettings, recordGrammarError, recordWeaknessError, recordWeaknessRepair, getDueWeaknesses, getLearnerBrief,
} from '../lib/storage';
import { currentSessionId, newEncounterId } from '../lib/evidenceIdentity';
import { recordAssistanceEvent, recordCorpusEntry } from '../lib/stores/researchStoreHeavy.js';
import { recordMistake, typeForCategory, mistakeId as graphIdFor } from '../lib/mistakeGraph';
import { saveMistakeGraph, getMistakeGraph, getConversationMode, setConversationMode } from '../lib/storage';
import { addErrorNotebook } from '../lib/errorNotebook';
import { categoryForTopic } from '../lib/errorTaxonomy';
import { allEntries } from '../lib/vocab';
import { GRAMMAR_TOPICS, getGrammarTopic } from '../lib/grammar';
import { buildLearningPlan } from '../lib/learningAdaptation';
import { SpeakButton, RateSlider, Spinner } from './ui';
import { speak, stopSpeaking } from '../lib/tts';
import { ArrowRight, Lightbulb, Mic, Square, scenarioIcon } from './icons';

// Per-language hesitation filler suggested when the coach detects a long
// pause mid-answer. The map (not a hard-coded French phrase) keeps the tip
// truthful for every studio language.
const PAUSE_FILLER = {
  fr: 'et puis…',
  de: 'ähm, also…',
  es: 'este…',
};
import ScenarioPicker from './ScenarioPicker';
import { Avatar, AiBubble, UserBubble, RedoCompare, STRONG_LEVELS } from './ArenaCorrections';
import TransferPrompt from './TransferPrompt';
import { markOutcomeRecurrence } from '../lib/studyFlow';

const CURVEBALL_TURN = 3; // the surprise lands on the learner's 3rd turn

// The correction the fresh-context transfer step should re-use: the strongest
// one from the turn the learner just redid, so the challenge demands exactly
// the structure that was repaired.
function pickTransferCorrection(turn) {
  const detailed = turn?.evaluation?.corrections_detailed || [];
  const strong = detailed.find((c) => STRONG_LEVELS.has(c.level)) || detailed[0];
  if (strong) {
    return {
      original: String(strong.original || ''),
      correction: String(strong.correction || ''),
      why: String(strong.note || ''),
      topic: turn?.evaluation?.grammar_topic || null,
    };
  }
  return {
    original: String(turn?.userText || ''),
    correction: String(turn?.redo?.retryText || turn?.userText || ''),
    why: '',
    topic: turn?.evaluation?.grammar_topic || null,
  };
}

// Conversation modes:
//   coach    — per-turn corrections, hints, redo (the classic Arena loop)
//   fluency  — no interruptions during the conversation; one debrief after,
//              surfacing only the highest-value 2–3 corrections
function readConversationMode() {
  return getConversationMode();
}

function readSessionBudget() {
  try {
    const m = +sessionStorage.getItem('fp.sessionMins');
    if (m === 5 || m === 10 || m === 15 || m === 16 || m === 20) return m * 60;
  } catch { /* ignore */ }
  return null;
}

export default function ChatArena({ apiKey, mockMode, ttsRate, level, onTtsRate, onTurn, onGrammarTip, onXp, history, setHistory, scenario, setScenario, onEndSession, conversationMode: conversationModeProp, onConversationMode, showEndButton = false, embedded = false }) {
  const [phase, setPhase] = useState('idle'); // idle | transcribing | editing | thinking
  const [draft, setDraft] = useState(''); // transcription editor / manual text
  const [spoken, setSpoken] = useState(null); // delivery coaching for a voice turn
  // Controlled from App when it passes a mode; TodaySession uses the local
  // default (coach — the daily session keeps per-turn corrections).
  const [localMode, setLocalMode] = useState(readConversationMode);
  const conversationMode = conversationModeProp || localMode;
  const [hintLevel, setHintLevel] = useState(0);
  const [hint, setHint] = useState('');
  const [hintLoading, setHintLoading] = useState(false);
  const [error, setError] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(readSessionBudget);
  // Active redo: idx of the turn being retried. While set, the correction
  // for that turn is hidden so the learner must recall it.
  const [redoIdx, setRedoIdx] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [weaknessDue, setWeaknessDue] = useState(() => getDueWeaknesses()[0] || null);
  const isFluency = conversationMode === 'fluency';
  const setMode = (mode) => {
    setLocalMode(mode);
    setConversationMode(mode);
    onConversationMode?.(mode);
    // Switching mode restarts the conversation: corrections only make sense
    // if the policy was consistent for every turn.
    if (history.length) { setHistory([]); }
    setRedoIdx(null);
    setHint('');
    setHintLevel(0);
    setPhase('idle');
  };
  const scrollRef = useRef(null);
  // Assistance-fading evidence: how many hints the learner burned on the turn
  // in flight. Recorded with the turn's score once the evaluation lands.
  const hintsUsedRef = useRef(0);
  // In-flight guard: bumped on scenario switch/unmount so a slow LLM response
  // for the old conversation can never land in (or speak over) the new one.
  const flightRef = useRef(0);
  const hintSeqRef = useRef(0);

  // Leaving the Arena must silence the partner mid-sentence, and must orphan
  // any turn still in flight. Silencing alone was not enough: `flightRef` was
  // only bumped on a scenario switch, so a turn whose `evaluateTurn` resolved
  // after unmount passed the `stale()` check and went on to append to App's
  // shared history, award XP, and speak the partner's reply aloud on whatever
  // screen the learner had moved to.
  useEffect(() => () => {
    flightRef.current += 1;
    hintSeqRef.current += 1;
    stopSpeaking();
  }, []);

  // Honour Home's 5/10/15 min presets: countdown only, never auto-sends speech.
  //
  // `onEndSession` is an inline arrow in App, so it is a NEW identity on every
  // App render. Without a fired-guard this effect re-runs whenever it does,
  // and the `secondsLeft <= 0` branch re-dispatches — which re-renders App,
  // which produces a new callback, which re-runs this effect: an unbounded
  // loop ending in "Maximum update depth exceeded" and a blank screen. The
  // expiry must be a one-shot event, so it is guarded like every other one-shot
  // in this codebase (DailyChallenge, HeldOutCheck, TodaySegments).
  const timerExpiredRef = useRef(false);
  useEffect(() => {
    if (secondsLeft == null) return undefined;
    if (secondsLeft <= 0) {
      if (timerExpiredRef.current) return undefined;
      timerExpiredRef.current = true;
      try { sessionStorage.removeItem('fp.sessionMins'); } catch { /* ignore */ }
      onEndSession?.();
      return undefined;
    }
    const id = setInterval(() => setSecondsLeft((s) => (s == null ? s : s - 1)), 1000);
    return () => clearInterval(id);
  }, [secondsLeft, onEndSession]);

  // Spoken production for the session: voiced milliseconds per turn, keyed
  // by encounter so a re-submit of the same recording can never double-count.
  // Only the learner's mic feeds this — the AI partner's playback is not an
  // input, and silence contributes nothing (useRecorder measures voiced time
  // directly). Reset on scenario switch below.
  const spokenRef = useRef([]);
  // Voiced milliseconds of the recording awaiting submission (one attempt =
  // one presentation, attached to the turn it produces).
  const lastVoicedRef = useRef(0);

  const recorder = useRecorder({
    onComplete: async (blob, durationMs, acoustic = {}) => {
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]); // haptic: stopped
      setPhase('transcribing');
      setError(null);
      try {
        const text = await transcribe(apiKey, blob, { mock: mockMode });
        setDraft(text);
        // Coach on delivery from the raw spoken transcript, before any edits.
        const m = speechMetrics(text, durationMs, activeLanguage().id);
        const delivery = { ...m, pauseCount: acoustic.pauseCount || 0, longestPauseMs: acoustic.longestPauseMs || 0 };
        // Voiced production only: the acoustic loop separates speech from
        // silence, so a one-minute turn with 12 s of talking is 12 s.
        spokenRef.current.push({ voicedMs: Number(acoustic.voicedMs) || 0, at: new Date().toISOString() });
        lastVoicedRef.current = Number(acoustic.voicedMs) || 0;
        setSpoken(
          delivery.fillers > 0 || delivery.pace === 'fast' || delivery.pauseCount >= 2 || delivery.longestPauseMs > 1800
            ? delivery
            : null
        );
        setPhase('editing'); // review/edit before it goes to the LLM
      } catch (e) {
        setError(friendlyError(e));
        setPhase('idle');
      }
    },
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [history, phase]);

  const [reversed, setReversed] = useState(false);

  // Mic-failure fallback line: the partner's latest message, else the opener.
  // Speech failure always falls back to tap-to-listen + typing — never a dead
  // mic screen.
  const fallbackListenText = (() => {
    for (let i = history.length - 1; i >= 0; i -= 1) {
      const reply = history[i]?.evaluation?.reply;
      if (typeof reply === 'string' && reply.trim()) return reply;
    }
    return scenario.opener;
  })();

  const changeScenario = (id) => {
    const s = getScenarios().find((x) => x.id === id);
    if (!s) return;
    flightRef.current += 1; // orphan any in-flight turn/hint from the old chat
    hintSeqRef.current += 1;
    stopSpeaking();
    spokenRef.current = []; // a new conversation starts its own speaking total
    setScenario(s);
    setHistory([]);
    setHint('');
    setHintLevel(0);
    setError(null);
    setPhase('idle');
    setRedoIdx(null);
    setPickerOpen(false);
    // If this scenario targets a due weakness, count it as a deliberate retest attempt
    const due = weaknessDue;
    if (due && due.topicId) {
      // Mark the retest as started; outcome is recorded on next error/repair
      try { window.dispatchEvent(new CustomEvent('fp:retest-start', { detail: { topicId: due.topicId, scenarioId: id } })); } catch { /* ignore */ }
    }
    setWeaknessDue(getDueWeaknesses()[0] || null);
  };

  const send = async (text) => {
    const userText = text.trim();
    if (!userText || phase === 'thinking') return;
    const flight = ++flightRef.current;
    const stale = () => flightRef.current !== flight;
    // Redo path: re-evaluate the same turn with correction hidden
    if (redoIdx != null) {
      const idx = redoIdx;
      const original = history[idx];
      if (!original) { setRedoIdx(null); return; }
      setDraft('');
      setSpoken(null);
      setPhase('thinking');
      setError(null);
      try {
        const redoEval = await evaluateRedoTurn(apiKey, {
          scenario,
          historyBefore: history.slice(0, idx),
          originalText: original.userText,
          retryText: userText,
          level,
          mock: mockMode,
        });
        if (stale()) return;
        if (redoEval.grammar_topic) {
          recordGrammarError(redoEval.grammar_topic);
          recordWeaknessError(redoEval.grammar_topic, { scenarioId: scenario.id });
        }
        // Repair signal: a successful redo counts as evidence the learner
        // recovered the form — for the SAME encounter as the original turn
        // (a re-answer of the same drill), so it can never increment
        // independent mastery twice on its own.
        if (original.evaluation?.grammar_topic) {
          const improved = (redoEval.scores?.overall ?? 0) > (original.evaluation.scores?.overall ?? 0);
          if (improved) recordWeaknessRepair(original.evaluation.grammar_topic, {
            scenarioId: scenario.id,
            sessionId: original.sessionId || currentSessionId(),
            encounterId: original.encounterId || null,
            activityId: scenario.id,
            passed: true,
          });
        }
        const { deltas, deltaOverall } = scoreDelta(original.evaluation.scores, redoEval.scores);
        const verdict = redoVerdict(deltaOverall);
        const redo = { retryText: userText, evaluation: redoEval, deltas, deltaOverall, verdict, note: redoEval.redo_note };
        setHistory((h) => h.map((t, i) => (i === idx ? { ...t, redo } : t)));
        onTurn(redoEval.scores);
        speak(redoEval.reply, { rate: ttsRate });
      } catch (e) {
        if (stale()) return;
        setError(friendlyError(e));
        setDraft(userText);
        setPhase('editing');
        return;
      }
      setRedoIdx(null);
      setPhase('idle');
      return;
    }
    setDraft('');
    setSpoken(null);
    setHint('');
    setHintLevel(0);
    hintsUsedRef.current = 0;
    setPhase('thinking');
    setError(null);
    const turnNumber = history.length + 1;
    // Evidence identity for THIS encounter (one drill presentation): shared
    // by the turn object, any error it records and any later redo, so a
    // re-answer of the same turn can never count twice toward mastery.
    const encounterId = newEncounterId();
    try {
      const learner = getLearnerBrief();
      const learningPlan = buildLearningPlan({
        level,
        entries: allEntries(),
        srs: getSrs(),
        sessions: getSessions(),
        metrics: getMetrics(),
        reviewEvents: getReviewEvents(),
        grammarTopics: GRAMMAR_TOPICS,
        grammarProgress: getGrammarProgress(),
        errorModel: getEvidenceLedgerModel(),
        correctionFrequency: getSettings().correctionFrequency,
        confidence: learner.errorQueue?.length ? 0.45 : 0.55,
        userRate: ttsRate,
        userText,
      });
      const evaluation = await evaluateTurn(apiKey, {
        scenario,
        history,
        userText,
        curveball: turnNumber === CURVEBALL_TURN ? scenario.curveball : null,
        level,
        knownWords: learningPlan.input.knownWords,
        learningPlan,
        reversed,
        learner,
        mock: mockMode,
      });
      if (stale()) return; // scenario switched mid-flight — discard, don't append
      if (evaluation.grammar_topic) recordWeaknessError(evaluation.grammar_topic, { scenarioId: scenario.id, sessionId: currentSessionId(), encounterId });
      if (evaluation.grammar_topic) recordGrammarError(evaluation.grammar_topic);
      // Permanent learning object: definite/likely errors become notebook
      // entries automatically — retype drill now, recurrence tracking forever.
      // Stylistic suggestions are advice, not mistakes; they don't get kept.
      try {
        const strong = (evaluation.corrections_detailed || []).find((c) => STRONG_LEVELS.has(c.level));
        if (strong && conversationMode !== 'fluency') {
          // Permanent learning object: definite/likely errors become notebook
          // entries automatically — retype drill now, recurrence tracking
          // forever. In fluency mode this happens once, after the session
          // (the debrief records only the highest-value mistakes).
          // Structural mistake graph: concept + type + mastery lifecycle.
          // (ASR-uncertainty lives at the transcription layer; a typed or
          // edited send is by definition what the learner meant to say.)
          const category = categoryForTopic(evaluation.grammar_topic || '');
          const type = typeForCategory(category);
          const graphNodeId = graphIdFor({ type, concept: evaluation.grammar_topic || 'unknown' });
          // Mutate-then-save: the graph must be written AFTER recordMistake.
          const graph = getMistakeGraph();
          const existing = graph.some((m) => m.id === graphNodeId);
          recordMistake(graph, {
            type,
            concept: evaluation.grammar_topic || 'unknown',
            source: 'conversation',
            attempt: userText,
            corrected: evaluation.native_alternative || strong.correction,
            confidence: 0.5,
            asrUncertain: false,
            related: [evaluation.grammar_topic].filter(Boolean),
          });
          saveMistakeGraph(graph);
          // Study: a fresh occurrence of a known mistake is recurrence
          // evidence against every outcome row that targeted it.
          try {
            if (existing) markOutcomeRecurrence({ mistakeId: graphNodeId, recurred: true });
          } catch { /* study bookkeeping never breaks a turn */ }
          addErrorNotebook({
            original: userText,
            corrected: evaluation.native_alternative || strong.correction,
            why: strong.note || strong.correction,
            ruleId: evaluation.grammar_topic || null,
            mistakeId: graphNodeId,
          });
        }
      } catch { /* notebook must never break a turn */ }
      // Assistance-fading evidence: did this score happen with scaffolding or
      // without? Feeds the dependence check in assistanceValidation.
      try {
        recordAssistanceEvent({
          skill: 'speaking',
          support: hintsUsedRef.current > 0 ? 'with' : 'without',
          score: evaluation.scores.overall,
          hintsUsed: hintsUsedRef.current,
          retries: 0,
          taskId: scenario.id,
        });
      } catch { /* logging must never break a turn */ }
      // Speaking corpus seed: store the AI side of this turn so a human rater
      // can pair their mark against it later (updateCorpusHumanMark, then a
      // second rater via updateCorpusSecondMark). Never fabricates the human
      // half — the entry waits as AI-only until raters add theirs.
      try {
        recordCorpusEntry({
          mode: 'speaking',
          prompt: scenario.title || scenario.id,
          response: userText,
          aiScore: evaluation.scores.overall,
          aiCorrections: evaluation.corrections || null,
          criterion: 'communication',
        });
      } catch { /* corpus logging must never break a turn */ }
      const turn = {
        userText,
        evaluation,
        reply: evaluation.reply,
        // Spoken production for THIS turn: voiced milliseconds measured on
        // the learner's mic recording (never the partner's playback, never
        // silence). Attached to the turn so a reload keeps the session's
        // speaking total intact and one presentation counts once.
        voicedMs: lastVoicedRef.current,
        // Evidence identity for this encounter (one drill presentation): a
        // redo of this turn re-answers the SAME encounter and must never
        // double-count toward independent mastery. Persisted with the turn so
        // a restored session keeps its identity after a reload.
        sessionId: currentSessionId(),
        encounterId,
        activityId: scenario.id,
        curveball: turnNumber === CURVEBALL_TURN,
        mode: conversationMode,
        correctionPolicy: isFluency
          ? { ...learningPlan.correction, preference: 'off', timing: 'end-of-session' }
          : learningPlan.correction,
        learningSnapshot: {
          targetLevel: learningPlan.progression.targetLevel,
          listeningStage: learningPlan.listening.stage,
          newWords: learningPlan.input.newWords,
          speechRate: learningPlan.speech.rate,
        },
      };
      setHistory((h) => [...h, turn]);
      onTurn(evaluation.scores);
      speak(evaluation.reply, { rate: learningPlan.speech.rate });
    } catch (e) {
      if (stale()) return;
      setError(friendlyError(e));
      setDraft(userText); // don't lose their words
      setPhase('editing');
      return;
    }
    if (!stale()) setPhase('idle');
  };

  const askHint = async () => {
    const seq = ++hintSeqRef.current;
    const depth = Math.min(3, hintLevel + 1);
    setHintLoading(true);
    setHintLevel(depth);
    hintsUsedRef.current = depth;
    try {
      const lastAiReply = history.length ? history[history.length - 1].reply : scenario.opener;
      // The hint is pitched at the learner's own weak spots, so it takes the
      // profile the conversation partner already gets. Read it at request time
      // (not render time) so the hint reflects what the learner has actually
      // slipped on, including anything learned earlier in this session.
      const learner = getLearnerBrief();
      const h = await getHint(apiKey, { scenario, lastAiReply, level: depth, cefr: level, learner, mock: mockMode });
      if (hintSeqRef.current !== seq) return; // a newer hint (or scenario switch) superseded this one
      setHint(h);
    } catch {
      if (hintSeqRef.current !== seq) return;
      setHint(scenario.staticHints[depth - 1]); // offline fallback
    }
    if (hintSeqRef.current === seq) setHintLoading(false);
  };

  const busy = phase === 'transcribing' || phase === 'thinking';

  return (
    <div className="flex flex-col h-full">
      {/* Scenario selection belongs to the standalone Speak tab. In an
          embedded Today session the plan already chose the scenario, so
          showing inert buttons here used to delete the transcript on tap. */}
      <div className="border-b border-line bg-surface px-3 pt-2.5 pb-2 space-y-1.5">
       {!embedded && <>
        <div className="snap-rail flex gap-2 overflow-x-auto" role="group" aria-label="Choose a scenario">
          {getScenarios().map((s) => {
            const active = s.id === scenario.id;
            const ScenarioIcon = scenarioIcon(s.id);
            return (
              <button
                key={s.id}
                onClick={() => changeScenario(s.id)}
                aria-pressed={active}
                className={`shrink-0 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-colors ${
                  active
                    ? 'border-ink bg-surface shadow-sm'
                    : 'border-line bg-surface hover:border-ink3'
                }`}
              >
                <ScenarioIcon size={16} className={active ? 'text-ink' : 'text-ink3'} />
                <span className={`text-xs font-semibold whitespace-nowrap ${active ? 'text-ink' : 'text-ink2'}`}>
                  {s.title}
                </span>
              </button>
            );
          })}
          <button onClick={() => setPickerOpen(true)} className="shrink-0 px-3.5 py-2.5 rounded-xl border border-dashed border-line bg-surface text-xs font-semibold text-ink2 hover:border-ink3 hover:text-ink whitespace-nowrap">Browse all {getScenarios().length} →</button>
        </div>
        <ScenarioPicker open={pickerOpen} activeId={scenario.id} onPick={changeScenario} onClose={() => setPickerOpen(false)} />
       </>}
        {/* Conversation mode: Coach corrects per turn; Fluency stays silent
            until the end-of-session debrief. */}
        <div className="flex items-center gap-1.5" role="group" aria-label="Conversation mode">
          {['coach', 'fluency'].map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              aria-pressed={conversationMode === m}
              title={m === 'coach'
                ? 'Corrections on every turn, hints, redo'
                : 'No interruptions — full debrief when you finish'}
              className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                conversationMode === m
                  ? 'border-ink bg-surface2 text-ink'
                  : 'border-line text-ink3 hover:text-ink2'
              }`}
            >
              {m === 'coach' ? '🎯 Coach' : '🌊 Fluency'}
            </button>
          ))}
          <span className="text-[10px] text-ink3 hidden sm:inline">
            {isFluency ? 'Keep talking — corrections come at the end.' : 'Corrections each turn.'}
          </span>
        </div>
        {weaknessDue && !isFluency && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 flex items-center justify-between gap-2" role="status">
            <span className="text-xs text-ink"><span className="font-bold">Retest due:</span> {(() => { const t = getGrammarTopic(weaknessDue.topicId); return t ? t.title : weaknessDue.topicId; })()} — last slip {Math.max(1, Math.round((Date.now() - new Date(weaknessDue.lastErrorAt).getTime())/86400000))}d ago. Practise it again?</span>
            {!embedded && <button onClick={() => changeScenario(scenario.id)} className="shrink-0 text-xs font-semibold text-amber-800 underline">Keep this scenario</button>}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between pr-1 gap-2">
          <button
            onClick={() => { setReversed((v) => !v); setHistory([]); setHint(''); setHintLevel(0); setPhase('idle'); }}
            aria-pressed={reversed}
            title="Swap roles: you play the professional, the AI plays the customer"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
              reversed ? 'border-ink bg-surface2 text-ink' : 'border-line text-ink3 hover:text-ink2'
            }`}
          >
            🔄 {reversed ? 'Roles swapped — you serve' : 'Swap roles'}
          </button>
          <div className="flex items-center gap-2">
            {secondsLeft != null && (
              <span
                className={`tabular-nums text-[11px] font-bold px-2 py-1 rounded-lg border ${
                  secondsLeft <= 60 ? 'border-ink text-ink bg-surface2' : 'border-line text-ink3'
                }`}
                title="Session timer from Home preset"
                aria-live="polite"
              >
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
              </span>
            )}
            {showEndButton && history.length > 0 && (
              <button
                onClick={() => onEndSession?.()}
                className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg border border-ink text-ink bg-surface2 whitespace-nowrap"
                title="Finish this conversation and see the report"
              >
                End Session
              </button>
            )}
            {!embedded && <RateSlider rate={ttsRate} onChange={onTtsRate} />}
          </div>
        </div>
      </div>

      {/* transcript */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto nice-scroll px-4 py-4">
        <div className="max-w-2xl mx-auto space-y-4">
        <p className="text-center text-[11px] text-ink3 max-w-sm mx-auto">{scenario.setup}</p>
        <AiBubble text={scenario.opener} translation={scenario.openerTranslation} ttsRate={ttsRate} />
        {redoIdx != null && history[redoIdx] && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-ink" role="status">
            <span className="font-bold">Redo mode</span> — correction hidden. Recall the fix from memory, then re-speak or re-type the same turn. We’ll compare the two attempts.
          </div>
        )}
        {history.map((turn, i) => (
          <div key={i} className="space-y-4">
            <UserBubble
              turn={turn}
              idx={i}
              redoActive={redoIdx === i}
              onRedo={(idx) => { setRedoIdx(idx); setDraft(''); setSpoken(null); setError(null); setPhase('idle'); }}
              onCancelRedo={() => setRedoIdx(null)}
              onGrammarTip={onGrammarTip}
              apiKey={apiKey}
              mockMode={mockMode}
              level={level}
              correctionPolicy={turn.correctionPolicy}
              onXp={onXp}
            />
            {turn.curveball && (
              <p className="text-center text-[11px] text-ink/90 font-semibold tracking-wide uppercase">
                Curveball
              </p>
            )}
            <AiBubble text={turn.evaluation.reply} translation={turn.evaluation.translation} ttsRate={ttsRate} />
            {turn.redo && <RedoCompare redo={turn.redo} before={turn.evaluation.scores} idx={i} />}
            {turn.redo && turn.redo.verdict !== 'worse' && !turn.transferDone && (
              <TransferPrompt
                correction={pickTransferCorrection(turn)}
                contextId={scenario.id}
                difficulty={2}
                onSubmit={({ result, usedStructure }) => {
                  // One clean pass in a new context is transfer evidence —
                  // recorded through the weakness memory so the delayed
                  // retest is scheduled. Never mastery on its own.
                  if (usedStructure && turn.evaluation?.grammar_topic) {
                    recordWeaknessRepair(turn.evaluation.grammar_topic, {
                      scenarioId: scenario.id,
                      sessionId: turn.sessionId || currentSessionId(),
                      encounterId: `transfer:${turn.encounterId || i}`,
                      activityId: `${scenario.id}:transfer`,
                      passed: result.independent,
                      // The novelty check is what makes this a new context: a
                      // re-typed copy of the correction is memorisation and
                      // must stay an ordinary intervention.
                      transferVerified: result.countsAsTransfer === true,
                    });
                  }
                  onTurn?.({ transfer: { correct: usedStructure, independent: result.independent } });
                  setHistory((h) => h.map((t, j) => (j === i ? { ...t, transferDone: true } : t)));
                }}
                onSkip={() => setHistory((h) => h.map((t, j) => (j === i ? { ...t, transferDone: true } : t)))}
              />
            )}
          </div>
        ))}
        {phase === 'thinking' && (
          <div className="flex items-end gap-2 bubble-in" aria-label="Your partner is typing…">
            <Avatar />
            <div className="bg-surface2 rounded-2xl rounded-bl-md px-4 py-3.5 flex gap-1.5">
              <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-xs text-ink bg-surface2 border border-line rounded-xl px-3 py-2">
            {error}
          </p>
        )}
        </div>
      </div>

      {/* hint strip */}
      {(hint || hintLoading) && !isFluency && (
        <div className="mx-4 sm:max-w-2xl sm:mx-auto sm:w-full mb-2 fade-in rounded-xl bg-surface2 border border-line px-3 py-2">
          {hintLoading
            ? <Spinner label={`Hint ${hintLevel}/3…`} />
            : <p className="text-xs text-ink2"><span className="font-bold">Hint {hintLevel}/3:</span> {hint}</p>}
        </div>
      )}

      {/* composer */}
      <div className="border-t border-line bg-surface px-4 pt-3 pb-safe">
        <div className="max-w-2xl mx-auto">
        {redoIdx != null && phase === 'idle' && !recorder.recording && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
            <span className="text-xs text-ink"><span className="font-bold">Retrying turn {redoIdx + 1}</span> — say it again without peeking.</span>
            <button onClick={() => setRedoIdx(null)} className="text-xs font-semibold text-ink2 hover:text-ink min-h-11 min-w-11 px-2">Cancel redo</button>
          </div>
        )}
        {recorder.recording ? (
          <div className="space-y-2">
            <Waveform analyserRef={recorder.analyserRef} peakDb={recorder.peakDb} elapsed={recorder.elapsed} />
            <div className="flex items-center justify-center gap-4">
              <button
                onClick={recorder.cancel}
                className="min-h-11 px-4 rounded-xl text-sm text-ink2 hover:text-ink"
              >
                Cancel
              </button>
              <button
                onClick={recorder.stop}
                aria-label="Stop and send"
                className="rec-pulse w-16 h-16 rounded-full bg-accent text-onaccent text-2xl grid place-items-center active:scale-90 transition"
              >
                <Square size={20} />
              </button>
              <span className="text-[11px] text-ink3 w-20">3.5 s of silence auto-sends</span>
            </div>
          </div>
        ) : phase === 'editing' ? (
          <div className="space-y-2 fade-in">
            <p className="text-[11px] text-ink2 font-medium">Check your transcription before sending:</p>
            {spoken && (
              <p className="text-[11px] text-review bg-reviewsoft rounded-lg px-2.5 py-1.5" role="status">
                {spoken.fillers > 0
                  ? <>Coach: you hesitated on «{spoken.fillerWords.join('», «')}» — try to land the phrase in one breath.</>
                  : spoken.longestPauseMs > 1800
                    ? <>Coach: a {(spoken.longestPauseMs / 1000).toFixed(1)}s pause mid-answer — bridge with «{PAUSE_FILLER[activeLanguage().id] || PAUSE_FILLER.fr}» while you think.</>
                    : <>Coach: that came out fast ({spoken.wpm} wpm) — a slightly slower pace reads clearer.</>}
              </p>
            )}
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              autoFocus
              className="w-full bg-surface2 border border-line rounded-xl px-3 py-2.5 text-sm text-ink focus:outline-none focus:border-ink resize-none"
              aria-label="Transcription to review"
            />
            <div className="flex gap-2">
              <button onClick={() => { setDraft(''); setSpoken(null); setPhase('idle'); }} className="min-h-11 px-4 rounded-xl text-sm text-ink2 hover:text-ink">
                Redo
              </button>
              <button
                onClick={() => send(draft)}
                disabled={!draft.trim()}
                className="btn btn-primary flex-1 min-h-11 rounded-xl text-sm"
              >
                Send <ArrowRight size={14} />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-end gap-2">
            {!isFluency && (
              <button
                onClick={askHint}
                disabled={busy || hintLevel >= 3}
                className="btn btn-secondary min-h-11 px-3 rounded-xl text-xs whitespace-nowrap"
              >
                <Lightbulb size={14} /> {hintLevel === 0 ? 'Hint' : `Hint ${Math.min(3, hintLevel + 1)}/3`}
              </button>
            )}
            <div className={`flex-1 flex items-center gap-2 rounded-xl border px-3 ${redoIdx != null ? 'bg-amber-50 border-amber-300 focus-within:border-amber-400' : 'bg-surface2 border-line focus-within:border-ink'}`}>
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && send(draft)}
                placeholder={busy ? '…' : redoIdx != null ? `Redo turn ${redoIdx + 1} — type your improved ${langName()}…` : `Or type in ${langName()}…`}
                disabled={busy}
                className="flex-1 bg-transparent py-3 text-sm text-ink placeholder:text-ink3 focus:outline-none"
                aria-label={redoIdx != null ? 'Retry reply' : 'Typed reply'}
              />
              {draft.trim() && (
                <button onClick={() => send(draft)} disabled={busy} aria-label={redoIdx != null ? 'Send retry' : 'Send'} className="text-ink px-1 min-h-11 grid place-items-center"><ArrowRight size={16} /></button>
              )}
            </div>
            <button
              onClick={recorder.start}
              disabled={busy}
              aria-label="Record my reply"
              className="btn btn-primary w-14 h-14 rounded-full"
            >
              {phase === 'transcribing' ? <span className="w-5 h-5 rounded-full border-2 border-onaccent border-t-transparent animate-spin" /> : <Mic size={22} />}
            </button>
          </div>
        )}

        {recorder.error && (
          <div role="alert" className="mt-2 rounded-xl border border-line bg-surface2 px-3 py-2.5 space-y-1.5">
            <p className="text-[11px] text-ink">{recorder.error} No problem — listen below and type your reply instead.</p>
            <div className="flex flex-wrap items-center gap-2">
              <SpeakButton text={fallbackListenText} rate={ttsRate} label="Tap to listen" />
              <button
                type="button"
                onClick={() => recorder.start()}
                className="min-h-9 px-3 rounded-lg text-xs font-semibold text-ink2 hover:text-ink border border-line"
              >
                Try microphone again
              </button>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
