// Final weight of each combo on one street for one EV row (spec §7).
// Pure TS, no React.
//
// Precedence, highest first:
//   1. combo override (4×4 suit picker)
//   2. class override (brush on a 13×13 cell)
//   3. custom filters that match: the FIRST ✓ in table order decides; only ✗ → 0
//   4. combo-draw rows that match: same rule
//   5. generic rows (the made row + draw rows): the first ✓ in table order
//      (made row, then the draws top-down); no ✓ row matches → 0. A ✗ row is
//      weight 0 but never cancels another ✓ row that also matches ("Nada ✗" +
//      "BDFD ✓ 40" → 40).
// D178: the first ✓ — not the highest — decides, so a row lower in the table
// (e.g. «Una overcard» at 100) never undoes the weight given higher up (A8o in
// «Middle pair» at 62). In the category window those combos are locked.

import type { HandNotation } from '@/types/poker';
import {
  COMBO_DRAW_CATEGORIES,
  DRAW_CATEGORIES,
  MADE_CATEGORIES,
  type CategoryId,
  type ComboDrawCategory,
  type DrawCategory,
  type MadeCategory,
} from './categories';
import type { ComboClass } from './classify';
import { classOfCombo, COMBO_COUNT, type ComboId, type ComboWeights } from './combos';
import {
  CircularFilterError,
  exprMatches,
  type CustomFilter,
  type CustomFilterId,
  type FilterContext,
} from './filterExpr';

/** ✓ follow · ✗ exclude · null neutral. `w` is 0..100. */
export type RowState = { s: 'follow' | 'exclude' | null; w: number };

/** The continuation range of one EV row, as row states + manual overrides. */
export type ActionRowState = {
  /** Missing category = neutral. */
  cats: Partial<Record<CategoryId, RowState>>;
  custom: Record<CustomFilterId, RowState>;
  /** "AKs" → 0..100 */
  classOverrides: Record<HandNotation, number>;
  /** ComboId → 0..100 */
  comboOverrides: Record<number, number>;
  /** Differs from its preset. */
  edited: boolean;
  /**
   * D158: no filter yet («Sin filtro»): the whole range follows, the ✓ are
   * drawn faint and the first ✓ starts the filter. Any edit drops it; «Todo ✓
   * 100» gives the same rows without it (solid ✓, a click takes one out).
   */
  open?: boolean;
};

export function emptyActionRow(): ActionRowState {
  return { cats: {}, custom: {}, classOverrides: {}, comboOverrides: {}, edited: false };
}

/**
 * "Todo ✓ 100": every MADE row follows at 100, draws / combo draws / custom
 * filters stay neutral. Made rows partition the range, so the whole range
 * continues; and lowering a made row is exact, because no draw row is there
 * to "rescue" its combos unless the user marks it (D53).
 */
export function fullActionRow(): ActionRowState {
  const cats: Partial<Record<CategoryId, RowState>> = {};
  for (const c of MADE_CATEGORIES) cats[c] = { s: 'follow', w: 100 };
  return { cats, custom: {}, classOverrides: {}, comboOverrides: {}, edited: false };
}

/** «Sin filtro» (D158): «Todo ✓ 100» that has not been touched yet. */
export function unfilteredActionRow(): ActionRowState {
  return { ...fullActionRow(), open: true };
}

function toFactor(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return pct <= 0 ? 0 : pct >= 100 ? 1 : pct / 100;
}

/** A row that matches the combo: its id and its state in the edited EV row. */
type Candidate = { id: string; state: RowState | undefined };

/**
 * Applies the ✓/✗ rule to the matching rows, given in table order. Returns
 * the weight in percent and the deciding row (the first ✓, D178; or a ✗ when
 * only ✗ matched), or null when no row was marked (the next precedence level
 * decides).
 */
function decide(candidates: readonly Candidate[]): { pct: number; row: string } | null {
  let excludedBy: string | null = null;
  for (const { id, state } of candidates) {
    if (!state || state.s === null) continue;
    if (state.s === 'follow') return { pct: state.w, row: id };
    excludedBy ??= id;
  }
  return excludedBy !== null ? { pct: 0, row: excludedBy } : null;
}

/** Table order of the draw and combo-draw rows (D178). */
const DRAW_ORDER = new Map<string, number>(DRAW_CATEGORIES.map((c, i) => [c, i]));
const COMBO_DRAW_ORDER = new Map<string, number>(COMBO_DRAW_CATEGORIES.map((c, i) => [c, i]));
function byOrder(order: ReadonlyMap<string, number>) {
  return (a: { id: string }, b: { id: string }) =>
    (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size);
}

export type ResolveContext = {
  filters: readonly CustomFilter[];
  filterCtx: FilterContext;
};

/** Which level decided a combo's weight — for tests and for the UI help. */
export type WeightSource = 'combo' | 'class' | 'custom' | 'combo-draw' | 'generic';

export type ResolvedWeight = {
  weight: number;
  source: WeightSource;
  /** Deciding row: a CategoryId or a custom filter id (absent for overrides
   * and when nothing matched). */
  row?: string;
};

/** Weight (0..1) of one classified combo under one action row, and why. */
export function resolveComboWeight(
  combo: ComboId,
  cls: ComboClass,
  row: ActionRowState,
  ctx: ResolveContext,
): ResolvedWeight {
  const comboOverride = row.comboOverrides[combo];
  if (comboOverride !== undefined) return { weight: toFactor(comboOverride), source: 'combo' };

  const classOverride = row.classOverrides[classOfCombo(combo)];
  if (classOverride !== undefined) return { weight: toFactor(classOverride), source: 'class' };

  const customs: Candidate[] = [];
  for (const f of ctx.filters) {
    const state = row.custom[f.id];
    if (!state || state.s === null) continue;
    let hit = false;
    try {
      hit = exprMatches(f.expr, combo, cls, ctx.filterCtx);
    } catch (err) {
      // Cycles are rejected on save/import; a stray one simply never matches.
      if (!(err instanceof CircularFilterError)) throw err;
    }
    if (hit) customs.push({ id: f.id, state });
  }
  const custom = decide(customs);
  if (custom) return { weight: toFactor(custom.pct), source: 'custom', row: custom.row };

  const comboDraw = decide(
    [...cls.comboDraws]
      .sort(byOrder(COMBO_DRAW_ORDER))
      .map((d) => ({ id: d.id, state: row.cats[d.id as ComboDrawCategory] })),
  );
  if (comboDraw) {
    return { weight: toFactor(comboDraw.pct), source: 'combo-draw', row: comboDraw.row };
  }

  const generic: Candidate[] = [{ id: cls.made, state: row.cats[cls.made as MadeCategory] }];
  for (const d of [...cls.draws].sort(byOrder(DRAW_ORDER))) {
    if (d.id !== 'bdsd') generic.push({ id: d.id, state: row.cats[d.id as DrawCategory] });
  }
  const g = decide(generic);
  return g
    ? { weight: toFactor(g.pct), source: 'generic', row: g.row }
    : { weight: 0, source: 'generic' };
}

/**
 * Street factor (0..1) for every classified combo under one action row.
 * Combos without a classification (blocked by Hero or the board) are 0.
 */
export function resolveRowWeights(
  classes: ReadonlyMap<ComboId, ComboClass>,
  row: ActionRowState,
  ctx: ResolveContext,
): ComboWeights {
  const out = new Float64Array(COMBO_COUNT);
  for (const [id, cls] of classes) out[id] = resolveComboWeight(id, cls, row, ctx).weight;
  return out;
}

/** A table row: a category or a custom filter. */
export type RowRef = { kind: 'cat'; id: CategoryId } | { kind: 'custom'; id: CustomFilterId };

/**
 * D178: the row that decides this combo even if `target` were ✓ — a row
 * higher in the table (or of a stronger level: custom filter, combo draw).
 * The combo is then locked in `target`'s window: its weight is not
 * `target`'s to give. Weights painted by hand do not count (they belong to
 * the row that decides the combo). Null = `target` would decide it.
 * In «Sin filtro» (D158) nothing is locked: the first ✓ starts the filter.
 */
export function lockedBy(
  combo: ComboId,
  cls: ComboClass,
  row: ActionRowState,
  target: RowRef,
  ctx: ResolveContext,
): string | null {
  if (row.open) return null;
  const follow: RowState = { s: 'follow', w: 100 };
  const probe: ActionRowState = {
    ...row,
    cats: target.kind === 'cat' ? { ...row.cats, [target.id]: follow } : row.cats,
    custom: target.kind === 'custom' ? { ...row.custom, [target.id]: follow } : row.custom,
    classOverrides: {},
    comboOverrides: {},
  };
  const r = resolveComboWeight(combo, cls, probe, ctx);
  return r.row !== undefined && r.row !== target.id ? r.row : null;
}

/** A combo whose weight was set by hand: what it gets and what the table rows alone would give. */
export type PinEffect = { pinned: number; table: number };

/**
 * D153: a combo with an override (combo or class) whose weight differs from
 * what the table rows alone would give it — the grid's corner mark and the
 * table's ⚙. Null when it has no override, or when the override changes
 * nothing (painted at 100 where the row already gives 100).
 */
export function pinEffect(
  combo: ComboId,
  cls: ComboClass,
  row: ActionRowState,
  ctx: ResolveContext,
): PinEffect | null {
  if (
    row.comboOverrides[combo] === undefined &&
    row.classOverrides[classOfCombo(combo)] === undefined
  ) {
    return null;
  }
  const pinned = resolveComboWeight(combo, cls, row, ctx).weight;
  const table = resolveComboWeight(
    combo,
    cls,
    { ...row, comboOverrides: {}, classOverrides: {} },
    ctx,
  ).weight;
  return Math.abs(pinned - table) > 1e-9 ? { pinned, table } : null;
}
