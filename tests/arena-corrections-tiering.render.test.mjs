// Render check for the conversation's tiered correction feedback. Only
// definite/likely errors belong in the ranked error list. Suggestions stay
// visible as advice, and uncertain items stay behind their own disclosure.
//
// Run: node --import ./tests/register-jsx.mjs tests/arena-corrections-tiering.render.test.mjs
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
try { Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true }); } catch { /* Node exposes navigator */ }

const React = (await import('react')).default;
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const assert = (await import('node:assert/strict')).default;
const { AiBubble, TieredCorrections, UserBubble } = await import('../src/components/ArenaCorrections.jsx');

const detailed = [
  {
    original: "J'ai allé au marché",
    correction: 'Je suis allé au marché',
    level: 'definite_error',
    note: 'past tense with être',
    impact: 'grammar',
    targetSkill: 'past-tense',
  },
  {
    original: 'Je suis 25 ans',
    correction: "J'ai 25 ans",
    level: 'likely_error',
    note: 'avoir for age',
    impact: 'grammar',
    targetSkill: 'age',
  },
  {
    original: 'Je veux un café',
    correction: 'Je voudrais un café',
    level: 'stylistic_suggestion',
    note: 'a softer request',
    impact: 'vocabulary',
    targetSkill: 'word-choice',
  },
  {
    original: 'Je ne pas comprends',
    correction: 'Je ne comprends pas',
    level: 'uncertain',
    note: 'the tutor is not sure',
    impact: 'grammar',
    targetSkill: 'negation',
  },
];

const container = document.getElementById('root');
const root = createRoot(container);
const visibleText = () => {
  const copy = container.cloneNode(true);
  copy.querySelectorAll('[hidden]').forEach((element) => element.remove());
  return copy.textContent;
};
const findButton = (text) => [...container.querySelectorAll('button')]
  .find((button) => typeof text === 'string' ? button.textContent.trim() === text : text.test(button.textContent));
const click = async (button) => {
  assert.ok(button, 'the disclosure button renders');
  await act(async () => {
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
};

try {
  await act(async () => {
    root.render(React.createElement(React.StrictMode, null,
      React.createElement(TieredCorrections, { detailed }),
    ));
  });

  const firstList = container.querySelector('ul');
  assert.ok(firstList.textContent.includes('Je suis allé au marché'), 'the definite error leads the ranked list');
  assert.ok(!firstList.textContent.includes("J'ai 25 ans"), 'the second strong error waits behind the budget');
  assert.ok(
    container.textContent.includes('Je voudrais un café'),
    'a stylistic suggestion stays visible as advice instead of entering the ranked errors',
  );
  assert.ok(
    container.textContent.includes('Suggestions — your version already works'),
    'the suggestion keeps its own explanatory heading',
  );

  const overflow = findButton('Show 1 more correction');
  assert.ok(overflow, 'only the second strong error counts toward the overflow budget');
  assert.ok(!visibleText().includes('Je ne comprends pas'), 'the uncertain correction starts collapsed');

  const uncertainToggle = findButton(/tutor wasn’t sure about/);
  assert.ok(uncertainToggle, 'the uncertain correction has its own disclosure');
  assert.equal(uncertainToggle.getAttribute('aria-expanded'), 'false', 'the collapsed disclosure exposes its state');
  const uncertainPanelId = uncertainToggle.getAttribute('aria-controls');
  assert.ok(uncertainPanelId, 'the uncertain disclosure names its controlled panel');
  const uncertainPanel = document.getElementById(uncertainPanelId);
  assert.ok(uncertainPanel, 'the controlled uncertain panel renders');
  assert.equal(uncertainPanel.hidden, true, 'the uncertain panel starts hidden');
  uncertainToggle.focus();
  await click(uncertainToggle);
  const expandedToggle = findButton(/tutor wasn’t sure about/);
  assert.equal(document.activeElement, expandedToggle, 'expanding uncertain corrections keeps focus on the button');
  assert.equal(expandedToggle.getAttribute('aria-expanded'), 'true', 'the expanded disclosure exposes its state');
  assert.equal(expandedToggle.getAttribute('aria-controls'), uncertainPanelId, 'the uncertain disclosure keeps the same controlled panel');
  assert.equal(document.getElementById(uncertainPanelId), uncertainPanel, 'the uncertain panel stays mounted');
  assert.equal(uncertainPanel.hidden, false, 'the uncertain panel becomes visible');
  assert.ok(visibleText().includes('Je ne comprends pas'), 'the learner can explicitly reveal the uncertain item');
  await click(expandedToggle);
  const collapsedToggle = findButton(/tutor wasn’t sure about/);
  assert.equal(document.activeElement, collapsedToggle, 'collapsing uncertain corrections keeps focus on the button');
  assert.equal(collapsedToggle.getAttribute('aria-expanded'), 'false', 'the disclosure can collapse again');
  assert.equal(uncertainPanel.hidden, true, 'collapsing hides the uncertain panel again');
  assert.equal(document.getElementById(uncertainPanelId), uncertainPanel, 'the collapsed uncertain panel stays mounted');
  assert.ok(!visibleText().includes('Je ne comprends pas'), 'collapsing hides the uncertain item again');

  const initialExpanded = overflow.getAttribute('aria-expanded');
  const overflowPanelId = overflow.getAttribute('aria-controls');
  const initialPanel = overflowPanelId ? document.getElementById(overflowPanelId) : null;
  const initiallyHidden = initialPanel?.hidden;
  overflow.focus();
  await click(overflow);
  const expandedOverflow = findButton('Show fewer corrections');
  assert.ok(expandedOverflow, 'Show more keeps its button mounted so keyboard focus is not lost');
  assert.equal(document.activeElement, expandedOverflow, 'expanding strong errors keeps focus on the disclosure button');
  assert.equal(initialExpanded, 'false', 'the collapsed strong-error disclosure exposes its state');
  assert.equal(initiallyHidden, true, 'the strong-error overflow starts hidden');
  assert.ok(overflowPanelId, 'the strong-error disclosure names its controlled panel');
  assert.equal(expandedOverflow.getAttribute('aria-expanded'), 'true', 'the expanded strong-error disclosure exposes its state');
  assert.equal(expandedOverflow.getAttribute('aria-controls'), overflowPanelId, 'the disclosure keeps the same controlled panel');
  const overflowPanel = document.getElementById(overflowPanelId);
  assert.ok(overflowPanel, 'the controlled strong-error panel renders');
  assert.equal(overflowPanel.hidden, false, 'Show more reveals the controlled panel');
  assert.ok(overflowPanel.textContent.includes("J'ai 25 ans"), 'Show more reveals only the remaining strong error');
  assert.ok(!firstList.textContent.includes("J'ai 25 ans"), 'the original correction budget is not duplicated');
  assert.ok(container.textContent.includes('Je voudrais un café'), 'expanding strong errors does not duplicate or hide the suggestion');
  assert.ok(!visibleText().includes('Je ne comprends pas'), 'expanding strong errors leaves the uncertain item collapsed');

  await click(expandedOverflow);
  const collapsedOverflow = findButton('Show 1 more correction');
  assert.ok(collapsedOverflow, 'the strong-error disclosure can collapse again');
  assert.equal(document.activeElement, collapsedOverflow, 'collapsing strong errors also keeps focus on the button');
  assert.equal(collapsedOverflow.getAttribute('aria-expanded'), 'false', 'the collapsed state is exposed again');
  assert.equal(document.getElementById(overflowPanelId).hidden, true, 'collapsing hides the overflow panel again');
} finally {
  await act(async () => { root.unmount(); });
}

const emptyRoot = createRoot(container);
try {
  await act(async () => {
    emptyRoot.render(React.createElement(TieredCorrections, { detailed: [] }));
  });
  assert.ok(container.textContent.includes('No corrections — that landed cleanly.'), 'the empty state remains honest');
} finally {
  await act(async () => { emptyRoot.unmount(); });
}

const translationRoot = createRoot(container);
try {
  await act(async () => {
    translationRoot.render(React.createElement(AiBubble, {
      text: 'Bonjour !',
      translation: 'Hello!',
      ttsRate: 1,
    }));
  });
  const translateToggle = findButton('Translate');
  assert.ok(translateToggle, 'the translation disclosure renders');
  assert.equal(translateToggle.getAttribute('aria-expanded'), 'false', 'translation starts collapsed');
  const translationPanelId = translateToggle.getAttribute('aria-controls');
  assert.ok(translationPanelId, 'the translation disclosure names its controlled panel');
  const translationPanel = document.getElementById(translationPanelId);
  assert.ok(translationPanel, 'the controlled translation panel renders');
  assert.equal(translationPanel.hidden, true, 'the translation panel starts hidden');
  assert.ok(!visibleText().includes('Hello!'), 'the translation is not visible before disclosure');
  translateToggle.focus();
  await click(translateToggle);
  const hideTranslation = findButton('Hide');
  assert.ok(hideTranslation, 'the translation button stays mounted');
  assert.equal(document.activeElement, hideTranslation, 'expanding translation keeps focus on the button');
  assert.equal(hideTranslation.getAttribute('aria-expanded'), 'true', 'expanded translation exposes its state');
  assert.equal(hideTranslation.getAttribute('aria-controls'), translationPanelId, 'translation keeps the same controlled panel');
  assert.equal(document.getElementById(translationPanelId), translationPanel, 'the translation panel stays mounted');
  assert.equal(translationPanel.hidden, false, 'translation becomes visible');
  assert.ok(visibleText().includes('Hello!'), 'the learner can reveal the translation');
  await click(hideTranslation);
  const collapsedTranslation = findButton('Translate');
  assert.equal(document.activeElement, collapsedTranslation, 'collapsing translation keeps focus on the button');
  assert.equal(collapsedTranslation.getAttribute('aria-expanded'), 'false', 'translation can collapse again');
  assert.equal(translationPanel.hidden, true, 'collapsing hides the translation panel');
  assert.equal(document.getElementById(translationPanelId), translationPanel, 'the collapsed translation panel stays mounted');
  assert.ok(!visibleText().includes('Hello!'), 'collapsing hides the translation again');
} finally {
  await act(async () => { translationRoot.unmount(); });
}

const changingTranslationRoot = createRoot(container);
try {
  await act(async () => {
    changingTranslationRoot.render(React.createElement(AiBubble, {
      text: 'Bonjour !',
      translation: 'Hello!',
      ttsRate: 1,
    }));
  });
  const initialToggle = findButton('Translate');
  initialToggle.focus();
  await click(initialToggle);
  assert.ok(findButton('Hide'), 'the first reply translation can be expanded');

  await act(async () => {
    changingTranslationRoot.render(React.createElement(AiBubble, {
      text: 'Comment ça va ?',
      translation: 'How are you?',
      ttsRate: 1,
    }));
  });
  const changedToggle = findButton('Translate');
  assert.ok(changedToggle, 'a changed reply starts with its translation collapsed');
  assert.equal(changedToggle.getAttribute('aria-expanded'), 'false', 'the changed reply exposes its reset state');
  const changedPanel = document.getElementById(changedToggle.getAttribute('aria-controls'));
  assert.equal(changedPanel.hidden, true, 'the changed reply does not inherit the old expanded panel');
  assert.ok(!visibleText().includes('How are you?'), 'the new translation stays hidden until requested');
  assert.ok(visibleText().includes('Comment ça va ?'), 'the new partner reply remains visible');
  assert.equal(document.activeElement, changedToggle, 'the disclosure keeps focus when the reply changes');

  await click(changedToggle);
  assert.ok(findButton('Hide'), 'the new reply translation can be expanded');
  await act(async () => {
    changingTranslationRoot.render(React.createElement(AiBubble, {
      text: 'Comment ça va ?',
      translation: 'How are you?',
      ttsRate: 0.8,
    }));
  });
  assert.ok(findButton('Hide'), 'an unrelated playback-rate update preserves the expanded translation');
  assert.equal(document.getElementById(changedToggle.getAttribute('aria-controls')).hidden, false, 'the same reply panel stays visible');

  await act(async () => {
    changingTranslationRoot.render(React.createElement(AiBubble, {
      text: 'Au revoir !',
      translation: '',
      ttsRate: 0.8,
    }));
  });
  assert.ok(!findButton('Translate') && !findButton('Hide'), 'removing translation content removes its disclosure');
  assert.ok(!visibleText().includes('How are you?'), 'the previous reply translation is not retained');

  await act(async () => {
    changingTranslationRoot.render(React.createElement(AiBubble, {
      text: 'À bientôt !',
      translation: 'See you soon!',
      ttsRate: 0.8,
    }));
  });
  const returningToggle = findButton('Translate');
  assert.ok(returningToggle, 'a later translation starts collapsed after an empty reply');
  assert.equal(returningToggle.getAttribute('aria-expanded'), 'false', 'the later reply does not inherit stale expansion');
  assert.equal(document.getElementById(returningToggle.getAttribute('aria-controls')).hidden, true, 'the later translation panel starts hidden');
} finally {
  await act(async () => { changingTranslationRoot.unmount(); });
}

const emptyTranslationRoot = createRoot(container);
try {
  for (const translation of [undefined, '', '   ']) {
    await act(async () => {
      emptyTranslationRoot.render(React.createElement(AiBubble, {
        text: 'Bonjour !',
        translation,
        ttsRate: 1,
      }));
    });
    assert.ok(!findButton('Translate'), 'no Translate control renders without translation content');
    assert.ok(!findButton('Hide'), 'no empty translation disclosure can be opened');
    assert.equal(container.querySelectorAll('p').length, 1, 'no empty translation panel renders without translation content');
    assert.ok(container.textContent.includes('Bonjour !'), 'the partner reply remains visible without a translation');
  }
} finally {
  await act(async () => { emptyTranslationRoot.unmount(); });
}

const feedbackRoot = createRoot(container);
const feedbackTurn = {
  userText: 'Je suis 25 ans',
  mode: 'coach',
  redo: false,
  evaluation: {
    scores: { overall: 82 },
    corrections: '',
    corrections_detailed: [],
    native_alternative: 'J’ai 25 ans',
    grammar_topic: null,
  },
};
const feedbackProps = {
  turn: feedbackTurn,
  idx: 0,
  redoActive: false,
  onRedo() {},
  onCancelRedo() {},
  onGrammarTip() {},
  apiKey: '',
  mockMode: true,
  level: 'B1',
  correctionPolicy: { preference: 'on', timing: 'immediate' },
  onXp() {},
};
try {
  await act(async () => {
    feedbackRoot.render(React.createElement(UserBubble, feedbackProps));
  });
  const feedbackToggle = findButton('Corrections & native version');
  assert.ok(feedbackToggle, 'the feedback disclosure renders');
  assert.equal(feedbackToggle.getAttribute('aria-expanded'), 'false', 'feedback starts collapsed');
  const feedbackPanelId = feedbackToggle.getAttribute('aria-controls');
  assert.ok(feedbackPanelId, 'the feedback disclosure names its controlled panel');
  const feedbackPanel = document.getElementById(feedbackPanelId);
  assert.ok(feedbackPanel, 'the controlled feedback panel renders');
  assert.equal(feedbackPanel.hidden, true, 'the feedback panel starts hidden');
  assert.ok(!visibleText().includes('Like a native'), 'feedback content is not visible before disclosure');
  feedbackToggle.focus();
  await click(feedbackToggle);
  const hideFeedback = findButton('Hide feedback');
  assert.ok(hideFeedback, 'the feedback button stays mounted');
  assert.equal(document.activeElement, hideFeedback, 'expanding feedback keeps focus on the button');
  assert.equal(hideFeedback.getAttribute('aria-expanded'), 'true', 'expanded feedback exposes its state');
  assert.equal(hideFeedback.getAttribute('aria-controls'), feedbackPanelId, 'feedback keeps the same controlled panel');
  assert.equal(document.getElementById(feedbackPanelId), feedbackPanel, 'the feedback panel stays mounted');
  assert.equal(feedbackPanel.hidden, false, 'feedback becomes visible');
  assert.ok(visibleText().includes('Like a native'), 'the learner can reveal feedback');
  await click(hideFeedback);
  const collapsedFeedback = findButton('Corrections & native version');
  assert.equal(document.activeElement, collapsedFeedback, 'collapsing feedback keeps focus on the button');
  assert.equal(collapsedFeedback.getAttribute('aria-expanded'), 'false', 'feedback can collapse again');
  assert.equal(feedbackPanel.hidden, true, 'collapsing hides the feedback panel');
  assert.equal(document.getElementById(feedbackPanelId), feedbackPanel, 'the collapsed feedback panel stays mounted');
  assert.ok(!visibleText().includes('Like a native'), 'collapsing hides feedback again');
  await act(async () => {
    feedbackRoot.render(React.createElement(UserBubble, { ...feedbackProps, redoActive: true }));
  });
  assert.equal(feedbackPanel.hidden, true, 'redo keeps the feedback panel hidden');
  assert.ok(visibleText().includes('Correction hidden — redo the turn from memory.'), 'redo keeps its recall instruction visible');
  assert.ok(!visibleText().includes('Like a native'), 'redo does not expose the saved correction');
} finally {
  await act(async () => { feedbackRoot.unmount(); });
}

const redoOpenRoot = createRoot(container);
try {
  await act(async () => {
    redoOpenRoot.render(React.createElement(UserBubble, feedbackProps));
  });
  const openFeedback = findButton('Corrections & native version');
  await click(openFeedback);
  const openPanel = document.getElementById(openFeedback.getAttribute('aria-controls'));
  assert.equal(openPanel.hidden, false, 'feedback is open before the learner starts a redo');

  await act(async () => {
    redoOpenRoot.render(React.createElement(UserBubble, { ...feedbackProps, redoActive: true }));
  });
  const lockedFeedback = findButton(/Hide feedback|Corrections & native version/);
  assert.ok(lockedFeedback, 'the feedback disclosure remains mounted during redo');
  assert.equal(openPanel.hidden, true, 'redo hides feedback even when it was already open');
  assert.equal(lockedFeedback.getAttribute('aria-expanded'), 'false', 'redo exposes the collapsed state');
  assert.equal(lockedFeedback.disabled, true, 'redo prevents reopening feedback before the retry');
  assert.ok(visibleText().includes('Correction hidden — redo the turn from memory.'), 'the recall instruction remains visible for an initially open panel');
  await click(lockedFeedback);
  assert.equal(openPanel.hidden, true, 'activating the locked disclosure cannot expose corrections during redo');

  await act(async () => {
    redoOpenRoot.render(React.createElement(UserBubble, feedbackProps));
  });
  const unlockedFeedback = findButton('Corrections & native version');
  assert.equal(unlockedFeedback.disabled, false, 'feedback can be reopened after the retry ends');
  assert.equal(openPanel.hidden, true, 'feedback stays collapsed after redo instead of reopening stale corrections');
} finally {
  await act(async () => { redoOpenRoot.unmount(); });
}

const touchRoot = createRoot(container);
const touchTurn = {
  ...feedbackTurn,
  evaluation: {
    ...feedbackTurn.evaluation,
    corrections_detailed: [detailed[0]],
    grammar_topic: 'passe-compose',
  },
};
const touchProps = { ...feedbackProps, turn: touchTurn };
const touchView = (redoActive = false) => React.createElement('div', null,
  React.createElement(AiBubble, { text: 'Bonjour !', translation: 'Hello!', ttsRate: 1 }),
  React.createElement(TieredCorrections, { detailed }),
  React.createElement(UserBubble, { ...touchProps, redoActive }),
);
const assertTouchTarget = (button, label) => {
  assert.ok(button, `${label} renders`);
  assert.match(button.className, /(?:^|\s)min-h-11(?:\s|$)/, `${label} has a 44px minimum height`);
  assert.match(button.className, /(?:^|\s)min-w-11(?:\s|$)/, `${label} has a 44px minimum width`);
};
try {
  await act(async () => { touchRoot.render(touchView()); });
  assertTouchTarget(findButton('Translate'), 'Translate');
  assertTouchTarget(findButton('Show 1 more correction'), 'Show more corrections');
  assertTouchTarget(findButton(/tutor wasn’t sure about/), 'uncertain corrections');
  assertTouchTarget(findButton('Corrections & native version'), 'feedback');
  assertTouchTarget(findButton('Redo this turn →'), 'redo');
  await click(findButton('Corrections & native version'));
  assertTouchTarget(findButton('Micro-drill this'), 'Micro-drill this');
  assertTouchTarget(findButton('Add as flashcard'), 'Add as flashcard');
  assertTouchTarget(findButton(/Why\? Explain the rule/), 'Explain the rule');
  assertTouchTarget(findButton(/Grammar tip:/), 'Grammar tip');

  await act(async () => { touchRoot.render(touchView(true)); });
  assertTouchTarget(findButton('Cancel redo'), 'Cancel redo');
  assertTouchTarget(findButton(/Hide feedback|Corrections & native version/), 'locked feedback');
} finally {
  await act(async () => { touchRoot.unmount(); });
}

console.log('Arena correction tiering and disclosure render test: PASS');
