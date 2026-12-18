// The range pie (D150): what continues by color + what folds, on the default
// test hand's flop (K♥ 9♥ 4♣).

import { beforeEach, describe, expect, it } from 'vitest';
import { streetView, type ChainInput } from '../../engine/chain';
import { fullActionRow, pinEffect, resolveRowWeights } from '../../engine/weights';
import { makeFilterContext } from '../../engine/filterExpr';
import { defaultStreetState } from '../../store/analyzerStore';
import { ROW_COLORS_STORE_KEY, useRowColorsStore } from '../../store/rowColorsStore';
import { rangePie } from '../rangePie';
import { rowColorOf } from '../rowColors';
import { combosOfClass } from '../../engine/combos';
import { categoryWeightCells, classCombos, gridCells, startRef, tableModel } from '../viewModel';
import { buildTestHand, DEFAULT_TEST_HAND } from '../testHand';

const built = buildTestHand(DEFAULT_TEST_HAND);
if (!built.ok) throw new Error('default test hand must build');

function input(): ChainInput {
  return {
    hand: built.ok ? built.hand : (undefined as never),
    villainPreflop: built.ok ? built.villain : (undefined as never),
    streets: {
      flop: defaultStreetState('flop'),
      turn: defaultStreetState('turn'),
      river: defaultStreetState('river'),
    },
    filters: [],
  };
}

const view = streetView(input(), 'flop')!;
const ctx = { filters: [], filterCtx: makeFilterContext(view.board, []) };
const contOf = (row: ReturnType<typeof fullActionRow>) => {
  const f = resolveRowWeights(view.classes, row, ctx);
  return view.start.map((w, i) => w * (f[i] ?? 0));
};
const sliceOf = (pie: ReturnType<typeof rangePie>, hand: string) =>
  [...pie.hands].filter(([, m]) => (m.get(hand) ?? 0) > 0).map(([k]) => k);

describe('range pie (D150)', () => {
  it('«Todo ✓ 100»: everything continues, nothing folds, slices add up to the range', () => {
    const row = fullActionRow();
    const pie = rangePie(view, contOf(row), row, view.start, [], {});
    expect(pie.slices.some((s) => s.key === 'fold')).toBe(false);
    const sum = pie.slices.reduce((a, s) => a + s.combos, 0);
    expect(sum).toBeCloseTo(pie.total, 9);
    expect(pie.slices.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 9);
  });

  it('colors by the strongest row the combo belongs to, not by the row that decided', () => {
    const row = fullActionRow();
    const pie = rangePie(view, contOf(row), row, view.start, [], {});
    // K♥ 9♥ 4♣: KQo = top pair (green); 99 = set (blue).
    expect(sliceOf(pie, 'KQo')).toEqual(['green']);
    expect(sliceOf(pie, '99')).toEqual(['blue']);
    // QJs: the hearts combo is FD + gutshot (blue); the others are a gutshot
    // with nothing — they continue through «Nada» but show as orange.
    expect(sliceOf(pie, 'QJs').sort()).toEqual(['blue', 'orange']);
  });

  it('what does not continue is fold; a ✗ row gives no color', () => {
    const row = fullActionRow();
    row.cats['top-pair'] = { s: 'exclude', w: 100 };
    const pie = rangePie(view, contOf(row), row, view.start, [], {});
    expect(sliceOf(pie, 'KQo')).toContain('fold');
    expect(pie.hands.get('green')?.get('KQo') ?? 0).toBe(0);
    expect(pie.slices.at(-1)!.key).toBe('fold');
  });

  it('a row with half the weight: half of its hands fold', () => {
    const row = fullActionRow();
    row.cats['top-pair'] = { s: 'follow', w: 50 };
    const pie = rangePie(view, contOf(row), row, view.start, [], {});
    // KQo has no draw on K♥9♥4♣ except the K♥/Q♥ backdoors (no color).
    expect(pie.hands.get('fold')?.get('KQo')).toBeCloseTo(0.5, 9);
  });

  it('the user color wins over the default', () => {
    const row = fullActionRow();
    const pie = rangePie(view, contOf(row), row, view.start, [], { 'cat:top-pair': 'sky' });
    expect(sliceOf(pie, 'KQo')).toEqual(['sky']);
    const none = rangePie(view, contOf(row), row, view.start, [], { 'cat:top-pair': null });
    expect(sliceOf(none, 'KQo')).toEqual(['none']);
  });
});

describe('row colors store', () => {
  beforeEach(() => {
    useRowColorsStore.getState().resetColors();
  });

  it('keeps only what differs from the default', () => {
    const { setColor } = useRowColorsStore.getState();
    setColor({ kind: 'cat', id: 'top-pair' }, 'sky');
    expect(useRowColorsStore.getState().colors).toEqual({ 'cat:top-pair': 'sky' });
    setColor({ kind: 'cat', id: 'top-pair' }, 'green');
    expect(useRowColorsStore.getState().colors).toEqual({});
    setColor({ kind: 'cat', id: 'gutshot-1' }, null);
    expect(rowColorOf({ kind: 'cat', id: 'gutshot-1' }, useRowColorsStore.getState().colors)).toBe(
      null,
    );
    expect(rowColorOf({ kind: 'cat', id: 'ace-high' }, {})).toBe(null);
    expect(ROW_COLORS_STORE_KEY).toBe('range-soprano/sopranozilla-colors');
  });
});

describe('category window cells (D151)', () => {
  it('each hand of the category shows the part of it that continues', () => {
    const row = fullActionRow();
    const target = { kind: 'cat', id: 'top-pair' } as const;
    // KQo top pair at 50: its cell reads 0.5; a hand outside the row is NaN.
    row.cats['top-pair'] = { s: 'follow', w: 50 };
    const cells = categoryWeightCells(view, contOf(row), view.start, target, []);
    const kq = cells.find((c) => c.hand === 'KQo')!;
    expect(kq.weight).toBeCloseTo(0.5, 9);
    expect(kq.combos).toBeGreaterThan(0);
    expect(cells.find((c) => c.hand === '22')!.weight).toBeNaN();
  });

  it('in «rango de inicio» it is the weight of the category combos in the range', () => {
    const row = fullActionRow();
    const target = { kind: 'cat', id: 'top-pair' } as const;
    const cells = categoryWeightCells(view, contOf(row), view.start, target, [], true);
    for (const c of cells) if (!Number.isNaN(c.weight)) expect(c.weight).toBeLessThanOrEqual(1);
  });

  // KQo at 50 % and KJo out of the range (both top pair on K♥ 9♥ 4♣).
  const startWith = (kq: number, kj: number) => {
    const start = Float64Array.from(view.start);
    for (const id of combosOfClass('KQo')) if (view.liveMask[id] === 1) start[id] = kq;
    for (const id of combosOfClass('KJo')) if (view.liveMask[id] === 1) start[id] = kj;
    return { ...view, start };
  };
  const target = { kind: 'cat', id: 'top-pair' } as const;

  it('D176: editing the range, a hand outside it is not in the window', () => {
    const v = startWith(0.5, 0);
    const cells = categoryWeightCells(v, v.start, v.start, target, [], true, v.start);
    expect(cells.find((c) => c.hand === 'KJo')!.weight).toBeNaN();
    expect(cells.find((c) => c.hand === 'KQo')!.combos).toBeGreaterThan(0);
  });

  it('D176: a hand lowered to 0 in the window stays, to bring it back', () => {
    const opened = startWith(0.5, 0).start;
    const v = startWith(0, 0);
    const kq = categoryWeightCells(v, v.start, v.start, target, [], true, opened).find(
      (c) => c.hand === 'KQo',
    )!;
    expect(kq.weight).toBe(0);
  });

  it('D177: the weight is relative to the range when it opened (100 = como estaba)', () => {
    const opened = startWith(0.5, 0).start;
    // As it was: a 50 % hand reads 100, not 50.
    let v = startWith(0.5, 0);
    let kq = categoryWeightCells(v, v.start, v.start, target, [], true, opened);
    expect(kq.find((c) => c.hand === 'KQo')!.weight).toBeCloseTo(1, 9);
    // Half of it (25 % in total) reads 50.
    v = startWith(0.25, 0);
    kq = categoryWeightCells(v, v.start, v.start, target, [], true, opened);
    expect(kq.find((c) => c.hand === 'KQo')!.weight).toBeCloseTo(0.5, 9);
    // What «100» means per combo: the weight it had, so 100 never lifts it.
    expect(startRef(0.25, 0.5)).toBe(0.5);
    expect(startRef(0.3, 0)).toBe(0.3);
    expect(startRef(0, 0)).toBe(0);
  });
});

describe('D178: locked hands in the category window', () => {
  const over = { kind: 'cat', id: 'one-overcard' } as const;
  const cellOf = (row: ReturnType<typeof fullActionRow>, hand: string) =>
    categoryWeightCells(view, contOf(row), view.start, over, [], false, null, row).find(
      (c) => c.hand === hand,
    )!;

  it('A9o (middle pair + an overcard): «Middle pair» above decides, locked in «Una overcard»', () => {
    const row = fullActionRow();
    row.cats['middle-pair'] = { s: 'follow', w: 62 };
    const a9 = cellOf(row, 'A9o');
    expect(a9.locked).toBeCloseTo(a9.combos, 9);
    expect(a9.lockedBy).toBe('middle-pair');
    expect(a9.weight).toBeCloseTo(0.62, 9);
    // And «Una overcard» at 100 does not lift it (first ✓ decides).
    row.cats['one-overcard'] = { s: 'follow', w: 100 };
    expect(cellOf(row, 'A9o').weight).toBeCloseTo(0.62, 9);
  });

  it('A-high ✗ leaves AQo free for «Una overcard»', () => {
    const row = fullActionRow();
    row.cats['ace-high'] = { s: 'exclude', w: 100 };
    const aq = cellOf(row, 'AQo');
    expect(aq.locked).toBe(0);
    expect(aq.lockedBy).toBe(null);
  });

  it('editing the range nothing is locked', () => {
    const row = fullActionRow();
    const cells = categoryWeightCells(view, view.start, view.start, over, [], true, null, null);
    expect(cells.every((c) => c.locked === 0)).toBe(true);
    expect(row.open).toBeUndefined();
  });
});

describe('⚙ on rows with hands of their own weight', () => {
  const rowOf = (m: ReturnType<typeof tableModel>, id: string) =>
    m.groups.flatMap((g) => g.rows).find((r) => r.target.kind === 'cat' && r.target.id === id)!;

  it('no overrides: no row is marked', () => {
    const row = fullActionRow();
    const m = tableModel(view, contOf(row), row, null, []);
    expect(m.groups.flatMap((g) => g.rows).every((r) => r.tweaked === null)).toBe(true);
  });

  it('one KQo combo at 0 marks top pair (1 hand) and says what really continues', () => {
    const row = fullActionRow();
    const one = combosOfClass('KQo').find((id) => view.liveMask[id] === 1)!;
    row.comboOverrides[one] = 0;
    const m = tableModel(view, contOf(row), row, null, []);
    const top = rowOf(m, 'top-pair');
    expect(top.tweaked).not.toBeNull();
    expect(top.tweaked!.hands).toBe(1);
    expect(top.tweaked!.of).toBeGreaterThan(1);
    expect(top.tweaked!.follows).toBeGreaterThan(0.5);
    expect(top.tweaked!.follows).toBeLessThan(1);
    expect(rowOf(m, 'set').tweaked).toBeNull();
  });

  it('a brushed cell (class override) marks its rows too', () => {
    const row = fullActionRow();
    row.classOverrides['99'] = 50;
    const m = tableModel(view, contOf(row), row, null, []);
    // Set on K♥ 9♥ 4♣ = 99 + 44 (3 combos each): 99 at 50 → 75 % continues.
    expect(rowOf(m, 'set').tweaked).toMatchObject({ hands: 1, of: 2 });
    expect(rowOf(m, 'set').tweaked!.follows).toBeCloseTo(0.75, 9);
    expect(rowOf(m, 'top-pair').tweaked).toBeNull();
  });

  it('D153: a weight set by hand that equals what the table gives marks nothing', () => {
    const row = fullActionRow();
    row.classOverrides['KQo'] = 100; // top pair ✓ 100 already gives 100
    const cont = contOf(row);
    const m = tableModel(view, cont, row, null, []);
    expect(rowOf(m, 'top-pair').tweaked).toBeNull();
    const cell = gridCells(view, cont, row, null, []).find((c) => c.hand === 'KQo')!;
    expect(cell.overridden).toBe(false);
    expect(classCombos(view, cont, row, 'KQo', []).every((c) => c.pin === null)).toBe(true);
  });

  it('D153: …but it shows once the row moves away from it (the hand stays pinned)', () => {
    const row = fullActionRow();
    row.classOverrides['KQo'] = 100;
    row.cats['top-pair'] = { s: 'follow', w: 50 };
    const cont = contOf(row);
    expect(rowOf(tableModel(view, cont, row, null, []), 'top-pair').tweaked).not.toBeNull();
    expect(gridCells(view, cont, row, null, []).find((c) => c.hand === 'KQo')!.overridden).toBe(
      true,
    );
    const pins = classCombos(view, cont, row, 'KQo', []).filter((c) => c.pin);
    expect(pins.length).toBeGreaterThan(0);
    expect(pins[0]!.pin).toEqual({ pinned: 1, table: 0.5 });
  });

  it('pinEffect: no override → null; grey pinned at 0 → table weight', () => {
    const row = fullActionRow();
    const id = combosOfClass('KQo').find((c) => view.liveMask[c] === 1)!;
    const cls = view.classes.get(id)!;
    expect(pinEffect(id, cls, row, ctx)).toBeNull();
    row.comboOverrides[id] = 0;
    expect(pinEffect(id, cls, row, ctx)).toEqual({ pinned: 0, table: 1 });
  });
});
