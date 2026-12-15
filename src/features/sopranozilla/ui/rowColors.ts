// Color of each table row (D150), like the colored filters of a range
// analyzer: the ✓ of a row is drawn in its color and the range pie groups
// what continues by these colors. Pure data + pure functions.
//
// The colors are a closed, curated set: what is persisted is the KEY, never a
// hex, so a corrupt blob cannot inject CSS into the inline styles.

import type { CategoryId } from '../engine/categories';
import type { RowTarget } from '../store/analyzerStore';

/** In priority order: a combo in several colored rows takes the first one. */
export const ROW_COLOR_KEYS = ['blue', 'green', 'red', 'pink', 'orange', 'sky', 'lime'] as const;
export type RowColorKey = (typeof ROW_COLOR_KEYS)[number];

export type RowColorInfo = { label: string; hex: string };

export const ROW_COLORS: Record<RowColorKey, RowColorInfo> = {
  blue: { label: 'Azul', hex: '#2563eb' },
  green: { label: 'Verde', hex: '#16a34a' },
  red: { label: 'Rojo', hex: '#dc2626' },
  pink: { label: 'Rosa', hex: '#d946ef' },
  orange: { label: 'Naranja', hex: '#f97316' },
  sky: { label: 'Celeste', hex: '#38bdf8' },
  lime: { label: 'Verde claro', hex: '#a3e635' },
};

/** A ✓ row without color, and what continues through no colored row. */
export const NO_COLOR_HEX = '#94a3b8';
/** What folds (does not continue) in the pie. */
export const FOLD_HEX = '#52525b';

/**
 * Default colors (asked by the user): blue = two pair or better, overpair
 * and the combo draws that pair a draw with a draw or a pair; green = top
 * pair; red = the other pairs; pink = OESD and flush draws; orange =
 * gutshots. Sky and lime are left free. Everything else has no color.
 */
export const DEFAULT_ROW_COLORS: Partial<Record<CategoryId, RowColorKey>> = {
  'sf-quads': 'blue',
  'full-house': 'blue',
  flush: 'blue',
  straight: 'blue',
  set: 'blue',
  trips: 'blue',
  'two-pair': 'blue',
  overpair: 'blue',
  'fd-oesd': 'blue',
  'fd-gutshot': 'blue',
  'fd-pair': 'blue',
  'oesd-pair': 'blue',
  'gutshot-pair': 'blue',
  'fd-overcards': 'blue',
  'top-pair': 'green',
  'pp-below-top': 'red',
  'middle-pair': 'red',
  'pp-below-second': 'red',
  'weak-pair': 'red',
  'pp-below-board': 'red',
  'oesd-2': 'pink',
  'oesd-1': 'pink',
  'double-gutshot': 'pink',
  'fd-2': 'pink',
  'fd-1': 'pink',
  'gutshot-2': 'orange',
  'gutshot-1': 'orange',
};

/** "cat:top-pair" / "custom:<id>": the key of a row in the color overrides. */
export function rowKey(target: RowTarget): string {
  return `${target.kind}:${target.id}`;
}

/**
 * The row's color: the user's choice (null = «sin color») or the default.
 * Custom filters have no default color.
 */
export function rowColorOf(
  target: RowTarget,
  overrides: Readonly<Record<string, RowColorKey | null>>,
): RowColorKey | null {
  const key = rowKey(target);
  if (key in overrides) return overrides[key] ?? null;
  return target.kind === 'cat' ? (DEFAULT_ROW_COLORS[target.id] ?? null) : null;
}
