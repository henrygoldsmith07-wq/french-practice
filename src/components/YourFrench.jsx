import { useMemo } from 'react';
import { buildCapabilityMap, progressOverview } from '../lib/capabilityModel';
import { progressEvidenceStatements } from '../lib/progressEvidence';
import { weaknessLifecycle, lifecycleCopy, WEAKNESS_LIFECYCLE } from '../lib/weaknessLifecycle';
import { getLearnerErrors, getSettings, getLearningEvidenceState, getSessions, getMetrics } from '../lib/storage';
import { hasCapabilityNow } from '../lib/languages';
import { ChevronRight } from './icons';

// The default Progress screen — four questions, answered in plain language:
//   1. What can I do now?        → demonstrated capabilities
//   2. What am I improving?      → developing capabilities
//   3. What is still weak?       → open weaknesses in lifecycle language
//   4. What should I do next?    → one concrete action
//
// Detailed evidence and analytics stay one tap away (progressive disclosure);
// this screen never leads with statistical terminology. The anchor is the
// working level as an oversized numeral (design bar: big numerals).

const STATE_ORDER = [
  WEAKNESS_LIFECYCLE.RECURRED,
  WEAKNESS_LIFECYCLE.CONFIRMED,
  WEAKNESS_LIFECYCLE.DETECTED,
  WEAKNESS_LIFECYCLE.REPAIRING,
  WEAKNESS_LIFECYCLE.IMPROVING,
];

export default function YourFrench({ level, onOpenDetails }) {
  const data = useMemo(() => {
    try {
      const errorEntries = getLearnerErrors({ limit: 20 });
      const learningEvidence = hasCapabilityNow('learning-path') ? getLearningEvidenceState() : {};
      const capabilityMap = buildCapabilityMap({
        errorEntries,
        cycles: Array.isArray(learningEvidence?.cycles) ? learningEvidence.cycles : [],
        sessions: getSessions(),
        metrics: getMetrics(),
      });
      const weakRows = errorEntries
        .filter((e) => e.status !== 'resolved')
        .map((e) => {
          const life = weaknessLifecycle(e, {});
          return {
            label: String(e.label || e.key),
            state: life?.state || WEAKNESS_LIFECYCLE.DETECTED,
            ...lifecycleCopy(life?.state || WEAKNESS_LIFECYCLE.DETECTED),
          };
        })
        .sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state));
      const next = nextAction(capabilityMap, weakRows);
      // Evidence-based statements: what actually happened, in plain language.
      const evidence = progressEvidenceStatements({
        learningEvidence: Array.isArray(learningEvidence?.cycles) ? learningEvidence : {},
        errorEntries,
      });
      return {
        overview: progressOverview({
          capabilityMap,
          weaknessLifecycle: weakRows,
          nextAction: next,
          level: level || getSettings().level || null,
          bootstrapping: errorEntries.length === 0 && (learningEvidence?.cycles || []).length === 0,
        }),
        evidence,
      };
    } catch {
      return { overview: null, evidence: { strengths: [], improving: [], weak: [], fixed: [] } };
    }
  }, [level]);

  const overview = data.overview;
  const evidence = data.evidence || { strengths: [], improving: [], weak: [], fixed: [] };
  if (!overview) return null;
  const bootstrapping = overview.bootstrapping;
  const workingLevel = overview.level || level || getSettings().level;

  const strongCount = overview.canDo.length + evidence.strengths.length + evidence.fixed.length;
  const improvingCount = overview.improving.length + evidence.improving.length;
  const attentionCount = overview.weak.length + evidence.weak.length;

  return (
    <section className="mx-auto max-w-xl rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-sm)]" aria-label="Your French">
      <header className="text-center">
        <h2 className="text-[22px] font-bold tracking-[-0.02em]">Your French</h2>
        {workingLevel && (
          <div className="mt-3 flex items-end justify-center gap-2">
            <span className="text-[56px] font-extrabold leading-none tracking-[-0.04em] text-speak tabular-nums">{workingLevel}</span>
            <span className="pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink3">working level</span>
          </div>
        )}
      </header>

      <div className="mt-5 grid grid-cols-3 gap-2">
        <Stat value={strongCount} label="strong" />
        <Stat value={improvingCount} label="improving" />
        <Stat value={attentionCount} label="to fix" />
      </div>

      {bootstrapping ? (
        <p className="mt-4 text-center text-xs leading-relaxed text-ink2">
          Le Studio is learning what you already know — practise a little and this fills in.
        </p>
      ) : (
        <div className="mt-5 space-y-4">
          {evidence.fixed.length > 0 && (
            <Block title="Fixed" items={[]} statements={evidence.fixed} />
          )}
          <Block
            title="Strong"
            items={overview.canDo}
            statements={evidence.strengths}
            fallback="Nothing confirmed yet — keep practising and this fills in."
          />
          <Block
            title="Improving"
            items={overview.improving}
            statements={evidence.improving}
            fallback="No skills in motion right now — today's session will start some."
          />
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink2">Needs attention</h3>
            {(overview.weak.length || evidence.weak.length) ? (
              <ul className="mt-2 space-y-1.5">
                {evidence.weak.map((line) => (
                  <li key={line} className="text-sm text-ink2 leading-snug flex items-start gap-2">
                    <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-ink3 shrink-0" aria-hidden />
                    <span>{line}</span>
                  </li>
                ))}
                {overview.weak.map((w) => (
                  <li key={w.label} className="text-sm text-ink2 leading-snug flex items-start gap-2">
                    <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-ink3 shrink-0" aria-hidden />
                    <span>
                      <span className="font-semibold text-ink">{w.label}</span>
                      {w.state === WEAKNESS_LIFECYCLE.RECURRED && (
                        <span className="ml-1.5 text-[11px] text-ink3">— this came back after improving, so we're practising it again</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink2">Nothing outstanding. Anything that slips will show up here.</p>
            )}
          </div>
        </div>
      )}

      <p className="mt-5 border-t border-line pt-4 text-sm text-ink2">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink3">Next</span>
        <span className="mt-1 block font-semibold text-ink">
          {overview.next ? overview.next : 'Open today’s session — it picks the next step for you.'}
        </span>
      </p>

      {onOpenDetails && (
        <button
          onClick={onOpenDetails}
          className="mt-3 text-xs font-semibold text-ink3 hover:text-ink inline-flex items-center gap-1"
        >
          See detailed evidence <ChevronRight size={12} />
        </button>
      )}
    </section>
  );
}

function Stat({ value, label }) {
  return (
    <div className="rounded-xl bg-surface2 px-2 py-3 text-center">
      <span className="block text-[26px] font-extrabold leading-none tracking-[-0.03em] text-ink tabular-nums">{value}</span>
      <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-ink3">{label}</span>
    </div>
  );
}

function Block({ title, items, statements = [], fallback }) {
  return (
    <div>
      <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink2">{title}</h3>
      {(items.length || statements.length) ? (
        <ul className="mt-2 space-y-1.5">
          {statements.map((line) => (
            <li key={line} className="text-sm text-ink2 leading-snug flex items-start gap-2">
              <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-success shrink-0" aria-hidden />
              <span>{line}</span>
            </li>
          ))}
          {items.map((item) => (
            <li key={item.id} className="text-sm text-ink2 leading-snug flex items-start gap-2">
              <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-success shrink-0" aria-hidden />
              <span>{item.statement}</span>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-ink2">{fallback}</p>}
    </div>
  );
}

function nextAction(capabilityMap, weakRows) {
  const recurred = weakRows.find((w) => w.state === WEAKNESS_LIFECYCLE.RECURRED);
  if (recurred) return `Use ${recurred.label.toLowerCase()} correctly in a new speaking situation.`;
  const improving = weakRows.find((w) => w.state === WEAKNESS_LIFECYCLE.IMPROVING);
  if (improving) return `Keep ${improving.label.toLowerCase()} in play during today's session.`;
  const developing = capabilityMap?.developing?.[0];
  if (developing) return `Practise ${developing.statement}.`;
  const confirmed = weakRows.find((w) => w.state === WEAKNESS_LIFECYCLE.CONFIRMED);
  if (confirmed) return `Repair ${confirmed.label.toLowerCase()} in today's session.`;
  return null;
}
