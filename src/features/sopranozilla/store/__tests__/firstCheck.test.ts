import { beforeEach, describe, expect, it } from 'vitest';
import { parseCards, type CardId } from '../../engine/cards';
import { weightsFromHandRange } from '../../engine/combos';
import { fullActionRow } from '../../engine/weights';
import {
  isAllMarkedRow,
  isUnfilteredRow,
  resetAnalyzerStore,
  useAnalyzerStore,
} from '../analyzerStore';

const store = () => useAnalyzerStore.getState();
const edited = () => {
  const st = store().streets[store().activeStreet];
  return st.rows[st.selectedRow]!;
};
const TOP = { kind: 'cat', id: 'top-pair' } as const;
const SET = { kind: 'cat', id: 'set' } as const;
const NOTHING = { kind: 'cat', id: 'nothing' } as const;

beforeEach(() => {
  resetAnalyzerStore();
  store().loadHand(
    { hero: parseCards('AsKs') as [CardId, CardId], board: parseCards('Kh 9h 4c')! },
    weightsFromHandRange('22+, AJs+, KQs, QJs, JTs, T9s, AQo+'),
  );
});

describe('D154: the first ✓ starts the filter', () => {
  it('a new EV row has no filter', () => {
    expect(isUnfilteredRow(edited())).toBe(true);
  });

  it('✓ on an unfiltered row keeps only that row', () => {
    store().markRow(TOP, 'follow');
    expect(edited().cats).toEqual({ 'top-pair': { s: 'follow', w: 100 } });
    expect(isUnfilteredRow(edited())).toBe(false);
  });

  it('after the first ✓, the next ones add rows and a second click removes them', () => {
    store().markRow(TOP, 'follow');
    store().markRow(SET, 'follow');
    expect(edited().cats).toEqual({
      'top-pair': { s: 'follow', w: 100 },
      set: { s: 'follow', w: 100 },
    });
    store().markRow(SET, 'follow');
    expect(edited().cats.set?.s).toBeNull();
  });

  it('D179: taking off the only ✓ goes back to «Sin filtro», not to an empty filter', () => {
    store().markRow(TOP, 'follow');
    store().markRow(TOP, 'follow');
    expect(isUnfilteredRow(edited())).toBe(true);
    // The next ✓ starts the filter again.
    store().markRow(SET, 'follow');
    expect(edited().cats).toEqual({ set: { s: 'follow', w: 100 } });
  });

  it('D179: with another mark left (a ✗ or a painted hand) it stays a filter', () => {
    store().markRow(TOP, 'follow');
    store().markRow(NOTHING, 'exclude');
    store().markRow(TOP, 'follow');
    expect(isUnfilteredRow(edited())).toBe(false);
    expect(edited().cats.nothing?.s).toBe('exclude');
  });

  it('✗ on an unfiltered row only drops that row (everything else still follows)', () => {
    store().markRow(NOTHING, 'exclude');
    expect(edited().cats).toEqual({ ...fullActionRow().cats, nothing: { s: 'exclude', w: 100 } });
    expect(edited().open).toBeUndefined();
  });

  it('«Sin filtro» takes the row back to no filter', () => {
    store().markRow(TOP, 'follow');
    store().unfilterSelectedRow();
    expect(isUnfilteredRow(edited())).toBe(true);
    store().markRow(SET, 'follow');
    expect(edited().cats).toEqual({ set: { s: 'follow', w: 100 } });
  });

  it('D158: «Todo ✓ 100» marks on purpose — a ✓ click takes only that category out', () => {
    store().markRow(TOP, 'follow');
    store().fillSelectedRow();
    expect(isUnfilteredRow(edited())).toBe(false);
    expect(isAllMarkedRow(edited())).toBe(true);
    store().markRow(TOP, 'follow');
    expect(edited().cats).toEqual({ ...fullActionRow().cats, 'top-pair': { s: null, w: 100 } });
  });

  it('D159: marking while the grid edits the start range switches it to the filter', () => {
    store().setGridTarget('start');
    store().markRow(TOP, 'follow');
    expect(store().gridTarget).toBe('row');
  });

  it('a painted hand is a filter: the next ✓ toggles as usual', () => {
    store().setClassOverride('AA', 0);
    expect(isUnfilteredRow(edited())).toBe(false);
    store().markRow(TOP, 'follow');
    expect(edited().cats['top-pair']?.s).toBeNull();
  });
});
