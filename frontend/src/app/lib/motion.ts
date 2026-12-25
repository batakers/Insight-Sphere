/**
 * Durations of the motion in JavaScript, in ms (SPEC 4.11). The components in
 * `components/motion/` use them; CSS writes the same numbers as `duration-120`,
 * `duration-200`, and `duration-320`. Reduced motion turns everything off.
 */
export const MOTION_MS = {
  /** Before the content of a card follows its card. */
  base: 200,
  /** Page beside the sidebar; same as `duration-320` of the sidebar itself. */
  sidebar: 320,
  /** Menu pill, tab line: leading and trailing edge. */
  pillFront: 360,
  pillBack: 550,
  /** Cards, words, and card content entering one after another. */
  stagger: 70,
  /** The last of a group starts no later than this, however long the list is. */
  sweep: 700,
  /** One word, card, or piece of content coming in. */
  reveal: 560,
  /** KPI number counting up. */
  count: 950,
  /** The new theme spreading from its button. */
  theme: 1000,
} as const;

/** When number `index` of `count` starts, after the first. */
export const staggerMs = (index: number, count: number) =>
  index * Math.min(MOTION_MS.stagger, MOTION_MS.sweep / count);

/** ease.out for Motion (same curve as `ease-out`). */
export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
