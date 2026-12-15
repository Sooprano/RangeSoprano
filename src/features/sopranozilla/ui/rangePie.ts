// The range pie (D150): the range the edited row filters, split into what
// continues — by the color of the strongest colored row each combo belongs
// to — and what folds. Pure, so it can be tested and memoized.
//
// A combo takes the FIRST color in priority order among the rows it belongs
// to (its made row, its draws, its combo draws, the custom filters that match)
// whatever row decided its weight: in «Todo ✓ 100» a gutshot with nothing
// continues through «Nada», and it still has to show as a gutshot. A row
// marked ✗ gives no color (that category is said not to continue).

import type { HandNotation } from '@/types/poker';
import type { StreetView } from '../engine/chain';
import { classOfCombo, type ComboWeights } from '../engine/combos';
import { makeFilterContext, type CustomFilter } from '../engine/filterExpr';
import type { ActionRowState } from '../engine/weights';
import type { RowTarget } from '../store/analyzerStore';
import {
  FOLD_HEX,
  NO_COLOR_HEX,
  ROW_COLOR_KEYS,
  ROW_COLORS,
  rowColorOf,
  type RowColorKey,
} from './rowColors';
import { inRow } from './viewModel';

/** A color, «sigue sin color», or what folds. */
export type PieSliceKey = RowColorKey | 'none' | 'fold';

export type PieSlice = {
  key: PieSliceKey;
  /** Σ weight (combos). */
  combos: number;
  /** combos / total, 0..1. */
  share: number;
};

export type RangePie = {
  /** Non-empty slices: colors in priority order, then «sin color», then fold. */
  slices: PieSlice[];
  /** Σ weight of the range the row filters. */
  total: number;
  /** Per slice, the share of each hand's in-range weight that falls in it (0..1). */
  hands: Map<PieSliceKey, Map<HandNotation, number>>;
};

const ORDER: readonly PieSliceKey[] = [...ROW_COLOR_KEYS, 'none', 'fold'];
const PRIORITY = new Map<RowColorKey, number>(ROW_COLOR_KEYS.map((k, i) => [k, i]));

export function rangePie(
  view: StreetView,
  cont: ComboWeights,
  row: ActionRowState | undefined,
  base: ComboWeights,
  filters: readonly CustomFilter[],
  colors: Readonly<Record<string, RowColorKey | null>>,
): RangePie {
  const filterCtx = makeFilterContext(view.board, filters);
  const sums = new Map<PieSliceKey, number>();
  const perHand = new Map<PieSliceKey, Map<HandNotation, number>>();
  const handTotal = new Map<HandNotation, number>();
  let total = 0;

  const excluded = (t: RowTarget) =>
    (t.kind === 'cat' ? row?.cats[t.id] : row?.custom[t.id])?.s === 'exclude';
  const add = (key: PieSliceKey, hand: HandNotation, w: number) => {
    if (w <= 0) return;
    sums.set(key, (sums.get(key) ?? 0) + w);
    const m = perHand.get(key) ?? new Map<HandNotation, number>();
    m.set(hand, (m.get(hand) ?? 0) + w);
    perHand.set(key, m);
  };

  for (const [id, cls] of view.classes) {
    if (view.liveMask[id] !== 1) continue;
    const w = base[id] ?? 0;
    if (w <= 0) continue;
    const f = Math.min(w, Math.max(0, cont[id] ?? 0));
    const hand = classOfCombo(id);
    total += w;
    handTotal.set(hand, (handTotal.get(hand) ?? 0) + w);

    let best: RowColorKey | null = null;
    const consider = (t: RowTarget) => {
      if (excluded(t)) return;
      const c = rowColorOf(t, colors);
      if (c !== null && (best === null || PRIORITY.get(c)! < PRIORITY.get(best)!)) best = c;
    };
    if (f > 0) {
      consider({ kind: 'cat', id: cls.made });
      for (const d of cls.draws) if (d.id !== 'bdsd') consider({ kind: 'cat', id: d.id });
      for (const d of cls.comboDraws) consider({ kind: 'cat', id: d.id });
      for (const flt of filters) {
        const t: RowTarget = { kind: 'custom', id: flt.id };
        if (rowColorOf(t, colors) !== null && inRow(id, cls, t, filters, filterCtx)) consider(t);
      }
    }
    add(best ?? 'none', hand, f);
    add('fold', hand, w - f);
  }

  const slices: PieSlice[] = [];
  for (const key of ORDER) {
    const combos = sums.get(key) ?? 0;
    if (combos > 1e-9) slices.push({ key, combos, share: total > 0 ? combos / total : 0 });
  }
  const hands = new Map<PieSliceKey, Map<HandNotation, number>>();
  for (const [key, m] of perHand) {
    const shares = new Map<HandNotation, number>();
    for (const [hand, w] of m) shares.set(hand, w / (handTotal.get(hand) ?? 1));
    hands.set(key, shares);
  }
  return { slices, total, hands };
}

export function sliceHex(key: PieSliceKey): string {
  if (key === 'fold') return FOLD_HEX;
  if (key === 'none') return NO_COLOR_HEX;
  return ROW_COLORS[key].hex;
}

export function sliceLabel(key: PieSliceKey): string {
  if (key === 'fold') return 'Foldea';
  if (key === 'none') return 'Sin color';
  return ROW_COLORS[key].label;
}

/** Each slice with where it starts and ends, in turns (0..1). */
export function pieArcs(slices: readonly PieSlice[]): (PieSlice & { from: number; to: number })[] {
  const out: (PieSlice & { from: number; to: number })[] = [];
  let at = 0;
  for (const s of slices) {
    out.push({ ...s, from: at, to: at + s.share });
    at += s.share;
  }
  return out;
}
