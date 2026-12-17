// The line on screen (D166) and older saves with kept lines (D167, D171).

import { beforeEach, describe, expect, it } from 'vitest';
import { parseCards, type CardId } from '../../engine/cards';
import { weightsFromHandRange } from '../../engine/combos';
import { currentLine, potRefRow, resetAnalyzerStore, useAnalyzerStore } from '../analyzerStore';
import { parseSavedStreets } from '../savedStreets';

const store = () => useAnalyzerStore.getState();
const hand = {
  hero: parseCards('AsKs') as [CardId, CardId],
  board: parseCards('Kh 9h 4c 7s 2d')!,
  pots: { flop: 5.5, turn: 9.1, river: 18.2 },
};

beforeEach(() => {
  resetAnalyzerStore();
  store().loadHand(hand, weightsFromHandRange('22+, AJs+, KQs, AQo+'), {
    recorded: {
      flop: { mode: 'hero', kind: 'bet', sizePct: 33, response: 'call' },
      turn: { mode: 'villain', betPct: 50, response: 'call' },
    },
  });
});

describe('«Analizar esta línea» (D166)', () => {
  it('every street goes on with the line row, in its mode, and edits it', () => {
    store().setLine({ flop: 'check', turn: 'bet-75', river: 'check' }, 'river');
    const { flop, turn, river } = store().streets;
    expect([flop.playedRow, turn.playedRow, river.playedRow]).toEqual(['check', 'bet-75', 'check']);
    expect(turn.mode).toBe('hero');
    // The villain mode remembers what it had.
    expect(turn.modeMemory.villain.playedRow).toBe('call');
    expect(turn.selectedRow).toBe('bet-75');
    expect(store().activeStreet).toBe('river');
    expect(currentLine(store().streets)).toEqual({ flop: 'check', turn: 'bet-75', river: 'check' });
  });

  it('a row that does not exist is skipped', () => {
    const before = store().streets.turn;
    store().setLine({ turn: 'bet-999' });
    expect(store().streets.turn).toBe(before);
  });

  it('the pot reference is the recorded row, or a test hand’s first bet', () => {
    const s = store();
    expect(potRefRow(s.streets.flop, 'flop', s.recorded)).toBe('bet-33');
    expect(potRefRow(s.streets.river, 'river', s.recorded)).toBeNull();
    expect(potRefRow(s.streets.turn, 'turn', {})).toBe('call');
    const test = { ...s.streets.turn, recordedRow: null };
    expect(potRefRow(test, 'turn', {})).toBe('bet-50');
  });
});

describe('saves with kept lines (D167, D171)', () => {
  it('still load: the lines are read and ignored, the tree shows every line', () => {
    const s = store();
    const saved = { version: 1, key: 'k', activeStreet: 'flop', streets: s.streets };
    expect(parseSavedStreets(JSON.parse(JSON.stringify(saved)))).not.toBeNull();
    const withLines = { ...saved, lines: [{ flop: 'check', turn: 'bet-50' }] };
    expect(parseSavedStreets(JSON.parse(JSON.stringify(withLines)))).not.toBeNull();
  });
});

describe('older saves edit the line (D170)', () => {
  it('a row edited off the line comes back as the line\'s row', () => {
    const s = store();
    const flop = { ...s.streets.flop, selectedRow: 'check', playedRow: 'bet-33' };
    store().restoreStreets({ ...s.streets, flop }, 'flop');
    expect(store().streets.flop.selectedRow).toBe('bet-33');
    expect(store().streets.flop.playedRow).toBe('bet-33');
  });
});
