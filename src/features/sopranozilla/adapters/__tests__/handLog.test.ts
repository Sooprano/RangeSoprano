// «Historial» (D168): the log saved with the hand and the two columns.
// Invented hand and players.

import { describe, expect, it } from 'vitest';
import { SAMPLE_RANGES } from '@/data/sampleRanges';
import { parseHandHistory } from '@/utils/handHistory';
import { parseCards, type CardId } from '../../engine/cards';
import { lineStreets, type LineStreetRef } from '../../engine/lines';
import type { Street } from '../../engine/equity';
import { fromSavedHand, parseSavedHand } from '../../store/lastHand';
import { currentLine, defaultStreetState } from '../../store/analyzerStore';
import { analyzedColumn, originalColumn, type HistoryInput } from '../../ui/lineHistory';
import { handLogOf } from '../handLog';
import { savedHandFromParsed } from '../openHand';
import { positionsOf } from '../positions';

const TEXT = `Poker Hand #RC1234567: Hold'em No Limit ($0.05/$0.10) - 2026/10/01 12:00:00
Table 'RushAndCash123' 6-max Seat #4 is the button
Seat 1: UTGp ($10.00 in chips)
Seat 2: HJp ($10.00 in chips)
Seat 3: COp ($10.00 in chips)
Seat 4: Hero ($10.00 in chips)
Seat 5: SBp ($10.00 in chips)
Seat 6: BBp ($10.00 in chips)
SBp: posts small blind $0.05
BBp: posts big blind $0.10
*** HOLE CARDS ***
Dealt to Hero [As Ks]
UTGp: folds
HJp: folds
COp: folds
Hero: raises $0.15 to $0.25
SBp: folds
BBp: calls $0.15
*** FLOP *** [Kh 9h 4c]
BBp: checks
Hero: bets $0.18
BBp: calls $0.18
*** TURN *** [Kh 9h 4c] [7s]
BBp: checks
Hero: bets $0.30
BBp: calls $0.30
*** RIVER *** [Kh 9h 4c 7s] [2d]
BBp: checks
Hero: checks`;

const parsed = parseHandHistory(TEXT).hand!;

describe('the hand log', () => {
  it('keeps every action in bb, by position, with the street totals', () => {
    const log = handLogOf(parsed, positionsOf(parsed))!;
    expect(log.unit).toBe('bb');
    const pre = log.streets[0]!;
    const open = pre.actions.find((a) => log.players[a.p]!.hero)!;
    expect(open).toMatchObject({ type: 'raise', to: 2.5 });
    expect(log.players[open.p]!.label).toBe('BTN');
    const flop = log.streets.find((s) => s.street === 'flop')!;
    expect(flop.pot).toBe(5.5);
    expect(flop.actions.map((a) => a.type)).toEqual(['check', 'bet', 'call']);
  });

  it('is saved with the hand and survives the round trip', () => {
    const r = savedHandFromParsed(parsed, [], SAMPLE_RANGES);
    if (!r.ok) throw new Error(r.error);
    const back = parseSavedHand(JSON.parse(JSON.stringify(r.saved)));
    expect(back?.meta?.log?.streets).toHaveLength(4);
    expect(fromSavedHand(back!)).not.toBeNull();
  });
});

describe('original vs analyzed line', () => {
  const r = savedHandFromParsed(parsed, [], SAMPLE_RANGES);
  if (!r.ok) throw new Error(r.error);
  const loaded = fromSavedHand(r.saved)!;
  const streets = {
    flop: defaultStreetState('flop', loaded.recorded.flop),
    turn: defaultStreetState('turn', loaded.recorded.turn),
    river: defaultStreetState('river', loaded.recorded.river),
  };
  const refs = Object.fromEntries(
    (['flop', 'turn', 'river'] as const).map((s) => [
      s,
      {
        refRow: streets[s].recordedRow,
        recordedResponse: streets[s].recordedResponse,
        effStackBb: null,
      },
    ]),
  ) as Record<Street, LineStreetRef>;
  const chain = (turn: string) => {
    const path = { ...currentLine(streets), turn };
    return lineStreets(
      { hand: loaded.hand, villainPreflop: loaded.villain, streets, filters: [] },
      path,
      refs,
    );
  };
  const inputFor = (turn: string): HistoryInput => ({
    log: r.saved.meta?.log,
    villainName: r.saved.meta?.villainName ?? null,
    heroLabel: 'BTN',
    villainLabel: 'BB',
    board: parseCards('Kh 9h 4c 7s 2d') as CardId[],
    line: chain(turn),
    pots: loaded.hand.pots ?? {},
    villainBetPcts: { flop: 33, turn: 50, river: 66 },
    recorded: Object.fromEntries(
      (['flop', 'turn', 'river'] as const).map((s) => [
        s,
        {
          row: streets[s].actionRows.find((x) => x.id === streets[s].recordedRow) ?? null,
          response: streets[s].recordedResponse,
          villainBetPct: 50,
        },
      ]),
    ),
  });

  it('the line played is the original, nothing marked', () => {
    const input = inputFor(streets.turn.playedRow);
    const original = originalColumn(input)!;
    const analyzed = analyzedColumn(input, original);
    expect(analyzed.every((s) => !s.changed)).toBe(true);
    expect(analyzed.map((s) => s.street)).toEqual(['preflop', 'flop', 'turn', 'river']);
  });

  it('checking the turn is marked from the turn, with what was played', () => {
    const input = inputFor('check');
    const original = originalColumn(input)!;
    const analyzed = analyzedColumn(input, original);
    const flop = analyzed.find((s) => s.street === 'flop')!;
    const turn = analyzed.find((s) => s.street === 'turn')!;
    expect(flop.changed).toBe(false);
    expect(turn.changed).toBe(true);
    expect(turn.actions.map((a) => `${a.role} ${a.text}`)).toEqual(['villain check', 'hero check']);
    expect(turn.note).toContain('Hero bet');
    // The villain's check is what happened; Hero's check is the change.
    expect(turn.actions.map((a) => a.changed)).toEqual([false, true]);
    // X-X keeps the turn pot on the river.
    expect(analyzed.find((s) => s.street === 'river')!.pot).toBe('9.1 bb');
  });

  it('a test hand has no original: the line is shown unmarked', () => {
    const input = { ...inputFor('check'), log: null, recorded: {} };
    expect(originalColumn(input)).toBeNull();
    expect(analyzedColumn(input, null).every((s) => !s.changed)).toBe(true);
  });
});
