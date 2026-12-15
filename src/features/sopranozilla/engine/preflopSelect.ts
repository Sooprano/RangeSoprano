// Preflop range selector (D157): fill the range by percent along the hand
// order (PREFLOP_ORDER, best first) and the quick groups All / Pocket /
// Broadway / Suited. Pure TS.

import type { HandNotation } from '@/types/poker';
import { ALL_HANDS, categoryOf } from '@/utils/handUtils';
import { combosOfClass, COMBO_COUNT, emptyWeights, type ComboWeights } from './combos';
import { PREFLOP_ORDER } from './preflopOrder';

export type PreflopGroup = 'all' | 'pocket' | 'broadway' | 'suited';

const BROADWAY = new Set(['A', 'K', 'Q', 'J', 'T']);

/** Classes of a quick-select group. Broadway = both cards T or higher (pairs TT+ included). */
export function groupHands(group: PreflopGroup): HandNotation[] {
  switch (group) {
    case 'all':
      return [...ALL_HANDS];
    case 'pocket':
      return ALL_HANDS.filter((h) => categoryOf(h) === 'pair');
    case 'suited':
      return ALL_HANDS.filter((h) => categoryOf(h) === 'suited');
    case 'broadway':
      return ALL_HANDS.filter((h) => BROADWAY.has(h[0]!) && BROADWAY.has(h[1]!));
  }
}

/**
 * Classes between `lo` % and `hi` % of the 1 326 combos along the order: a
 * class is in when the middle of its combos falls inside [lo, hi] (so 100 %
 * takes every class and a class is never split).
 */
export function handsByPercent(
  lo: number,
  hi: number,
  order: readonly HandNotation[] = PREFLOP_ORDER,
): HandNotation[] {
  const from = Math.min(lo, hi);
  const to = Math.max(lo, hi);
  const out: HandNotation[] = [];
  let before = 0;
  for (const h of order) {
    const n = combosOfClass(h).length;
    const mid = ((before + n / 2) / COMBO_COUNT) * 100;
    if (mid >= from && mid <= to) out.push(h);
    before += n;
  }
  return out;
}

/** Weights (0..1) with every combo of `hands` at `weight` %. */
export function weightsOfHands(hands: readonly HandNotation[], weight: number): ComboWeights {
  const w = emptyWeights();
  const f = Math.min(100, Math.max(0, weight)) / 100;
  for (const h of hands) for (const c of combosOfClass(h)) w[c] = f;
  return w;
}

/** Weighted combos of a preflop range (dead cards ignored: it is the preflop range). */
export function rangeCombos(range: Readonly<Record<number, number>>): number {
  let s = 0;
  for (const v of Object.values(range)) s += v;
  return s;
}
