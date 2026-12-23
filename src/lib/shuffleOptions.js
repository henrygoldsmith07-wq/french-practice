// Authored MCQs store the correct option first (answer: 0), so rendering them
// in stored order makes "tap the first button" score 100%. Shuffle at render
// and remap the answer index instead.
//
// Lives in lib/ so a component that only needs the shuffle (Today's Quiz and
// FollowUpCheck) does not pull the whole GrammarExercises chunk into its
// static graph.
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
