import { lazy, Suspense } from 'react';
import { getSettings } from '../lib/storage';
import { BarChart, Map, Clock, Target, Layers, Share } from './icons';
import { ChevronRight } from './icons';
import { featureAvailableNow, hasCapabilityNow } from '../lib/languages';
import EnhancedProgressInsights from './EnhancedProgressInsights';

const LazyProfile = lazy(() => import('./Profile'));
const LazyAnalytics = lazy(() => import('./Analytics'));
const LazyFocus = lazy(() => import('./Focus'));
const LazyLearningPath = lazy(() => import('./LearningPath'));
const LazyProficiency = lazy(() => import('./Proficiency'));
const LazyLivingLanguage = lazy(() => import('./LivingLanguage'));
const LazyYourFrench = lazy(() => import('./YourFrench'));
const LazyWeeklyReview = lazy(() => import('./WeeklyReviewCard'));

function ScreenLoader() {
  return (
    <div className="grid place-items-center py-12" role="status" aria-label="Loading">
      <span className="w-6 h-6 rounded-full border-2 border-line border-t-ink animate-spin" />
    </div>
  );
}

const SECTIONS_ALL = [
  { id: 'proficiency', title: 'Language ability', subtitle: 'Seven evidence-backed skills, CEFR working level and uncertainty.', icon: Target },
  { id: 'language', title: 'What you can use', subtitle: 'See which language transfers into independent, unassisted use.', icon: Layers },
  { id: 'analytics', title: 'Evidence & trends', subtitle: 'Skill breakdown, retention, weaknesses and change over time.', icon: BarChart },
  { id: 'path', title: 'Learning path', subtitle: 'Curriculum units, checkpoints and what comes next.', icon: Map },
  { id: 'stats', title: 'Activity', subtitle: 'XP, streak and weekly practice — activity, not proficiency.', icon: BarChart },
  { id: 'focus', title: 'Focus & habits', subtitle: 'Timer, Pomodoro & habit tracker.', icon: Clock },
];

// Utility sections (always available)
const UTILITY_SECTIONS = [
  { 
    id: 'socialSharing', 
    title: 'Share Progress', 
    subtitle: 'Create motivational progress cards', 
    icon: Share,
  },
];

// The 12-unit learning path is authored for French only; beta languages get
// the core loop and honest progress surfaces instead of a half-built path.
// Gated via the shared FULL_ONLY_FEATURES registry (languages.js).
// Capability-aware: sections derive from the shared capability matrix, so a
// section appears only for languages that actually offer it.
const SECTIONS = () => SECTIONS_ALL.filter(
  (s) => featureAvailableNow(s.id),
);

export default function ProgressHub({
  view,
  onView,
  onXp,
  weeklyGoal,
  onHeaderChange,
  path,
  dueCount,
  onStartLesson,
  onOpenPathSetup,
  onOpenGrammar,
  onOpenSpeaking,
  onSocialShare,
}) {
  // Handle utility section clicks
  const handleUtilitySection = (id) => {
    if (id === 'socialSharing' && onSocialShare) {
      onSocialShare(id);
    } else {
      onView(id);
    }
  };
  if (view === 'stats') {
    return (
      <div className="h-full flex flex-col min-h-0">
        <HubBack onBack={() => onView(null)} label="Progress" />
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Suspense fallback={<ScreenLoader />}>
            <LazyProfile open onClose={() => onView(null)} onXp={onXp} weeklyGoal={weeklyGoal} onHeaderChange={onHeaderChange} />
          </Suspense>
        </div>
      </div>
    );
  }
  if (view === 'path') {
    return (
      <div className="h-full flex flex-col min-h-0">
        <HubBack onBack={() => onView(null)} label="Progress" />
        <div className="flex-1 min-h-0 overflow-y-auto px-[22px] py-4">
          <Suspense fallback={<ScreenLoader />}>
            <LazyLearningPath path={path} dueCount={dueCount} onStartLesson={onStartLesson} onOpenSetup={onOpenPathSetup} />
          </Suspense>
        </div>
      </div>
    );
  }
  if (view === 'proficiency') {
    return (
      <div className="h-full flex flex-col min-h-0">
        <HubBack onBack={() => onView(null)} label="Progress" />
        <div className="flex-1 min-h-0">
          <Suspense fallback={<ScreenLoader />}>
            <LazyProficiency onXp={onXp} />
          </Suspense>
        </div>
      </div>
    );
  }
  if (view === 'language') {
    return (
      <div className="h-full flex flex-col min-h-0">
        <HubBack onBack={() => onView(null)} label="Progress" />
        <div className="flex-1 min-h-0">
          <Suspense fallback={<ScreenLoader />}>
            <LazyLivingLanguage onOpenGrammar={onOpenGrammar} onOpenSpeaking={onOpenSpeaking} />
          </Suspense>
        </div>
      </div>
    );
  }
  if (view === 'analytics') {
    return (
      <div className="h-full flex flex-col min-h-0">
        <HubBack onBack={() => onView(null)} label="Progress" />
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Suspense fallback={<ScreenLoader />}>
            <LazyAnalytics open onClose={() => onView(null)} />
          </Suspense>
        </div>
      </div>
    );
  }
  if (view === 'focus') {
    return (
      <div className="h-full flex flex-col min-h-0">
        <HubBack onBack={() => onView(null)} label="Progress" />
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Suspense fallback={<ScreenLoader />}>
            <LazyFocus open onClose={() => onView(null)} />
          </Suspense>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto nice-scroll">
      <div className="max-w-[1020px] mx-auto px-[22px] py-6 space-y-6">
        <div className="text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink3">Progress</p>
          {/* Copy stays honest per language: no advertising a gated feature
              in the hub the learner is standing in. */}
          <h2 className="mt-1 text-[clamp(20px,3.8vw,26px)] font-bold tracking-[-0.02em]">
            {hasCapabilityNow('learning-path')
              ? 'What your French can do now'
              : 'What your language can do now'}
          </h2>
        </div>
        {/* The default answer to the four learner questions. Detailed
            evidence and analytics stay one tap away (progressive disclosure). */}
        <Suspense fallback={<ScreenLoader />}>
          <LazyYourFrench
            level={null}
            onOpenDetails={() => onView('analytics')}
          />
        </Suspense>

        {/* Enhanced progress visualization with confidence intervals */}
        <EnhancedProgressInsights />

        <Suspense fallback={null}>
          <LazyWeeklyReview />
        </Suspense>
        <div className="mx-auto max-w-xl overflow-hidden rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          {SECTIONS().map((s) => (
            <SectionRow
              key={s.id}
              testId={`progress-section-${s.id}`}
              icon={s.icon}
              title={s.title}
              subtitle={s.subtitle}
              onClick={() => onView(s.id)}
            />
          ))}
          {UTILITY_SECTIONS.map((u) => (
            <SectionRow
              key={u.id}
              testId={`progress-utility-${u.id}`}
              icon={u.icon}
              title={u.title}
              subtitle={u.subtitle}
              onClick={() => handleUtilitySection(u.id)}
            />
          ))}
        </div>
        {/* Progressive disclosure: study enrolment, evidence experiments and
            diagnostics serve research operators, not the learner scoreboard.
            They appear only when the developer panel is enabled in Settings,
            and open as an overlay so the section grid stays predictable. */}
        {getSettings().devPanel && (
          <div className="pt-2 text-center">
            <button
              onClick={() => onView('dev')}
              className="inline-flex items-center gap-1.5 bg-surface border border-line rounded-full px-3.5 py-1.5 text-xs font-semibold text-ink3 hover:text-ink transition"
            >
              Research &amp; diagnostics <ChevronRight size={12} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SectionRow({ testId, icon: Icon, title, subtitle, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className="flex w-full items-center gap-3 border-b border-line px-4 py-3.5 text-left transition last:border-b-0 hover:bg-surface2 focus-visible:bg-surface2"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-speaksoft text-speak"><Icon size={17} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold tracking-[-0.01em] text-ink">{title}</span>
        <span className="block text-xs text-ink3">{subtitle}</span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-ink3" />
    </button>
  );
}

function HubBack({ onBack, label }) {
  return (
    <button onClick={onBack} className="flex items-center gap-1.5 px-[22px] py-2 text-[11px] font-semibold text-ink3 hover:text-ink shrink-0">
      <ChevronRight size={13} className="rotate-180" /> Back to {label}
    </button>
  );
}
