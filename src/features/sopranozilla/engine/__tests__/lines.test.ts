// Lines (D166–D167): the range and the pot follow the line, and the EV of a
// line is computed backwards. Invented hand, no real players.

import { describe, expect, it } from 'vitest';
import { parseCards, type CardId } from '../cards';
import { streetView, type ChainInput, type StreetState } from '../chain';
import { COMBO_COUNT, weightsFromHandRange } from '../combos';
import type { Street } from '../equity';
import { betEv } from '../ev';
import { lineEv, lineInvest, lineStreets, splitStreet, type LineStreetRef } from '../lines';
import { emptyActionRow, fullActionRow, type ActionRowState } from '../weights';

function cards(text: string): CardId[] {
  const out = parseCards(text);
  if (!out) throw new Error(`bad cards: ${text}`);
  return out;
}

const HERO = cards('AsKs') as [CardId, CardId];
const BOARD = cards('Qh Jd 2c 7s 3h');
const PREFLOP = weightsFromHandRange('22+, A2s+, KTs+, QTs+, JTs, T9s, ATo+, KJo+');

/** Folds everything but the made hands from top pair up. */
const strongOnly: ActionRowState = {
  ...emptyActionRow(),
  cats: Object.fromEntries(
    [
      'sf-quads',
      'full-house',
      'flush',
      'straight',
      'set',
      'trips',
      'two-pair',
      'overpair',
      'top-pair',
    ].map((c) => [c, { s: 'follow' as const, w: 100 }]),
  ),
};

function street(played: string, extra: Partial<StreetState> = {}): StreetState {
  return {
    actionRows: [
      { id: 'check', label: 'Check', kind: 'check', mode: 'hero' },
      { id: 'bet-33', label: 'Bet 33%', kind: 'bet', size: 33, mode: 'hero' },
      { id: 'bet-50', label: 'Bet 50%', kind: 'bet', size: 50, mode: 'hero' },
    ],
    rows: { check: fullActionRow(), 'bet-33': strongOnly, 'bet-50': strongOnly },
    selectedRow: played,
    playedRow: played,
    ...extra,
  };
}

function input(
  pots?: Partial<Record<Street, number>>,
  stacks?: Partial<Record<Street, number>>,
): ChainInput {
  return {
    hand: { hero: HERO, board: BOARD, pots, stacks },
    villainPreflop: PREFLOP,
    // The hand: flop bet 33%, turn bet 33%, river bet 33% (all called). On the
    // turn top pair goes on only half the time against the bet.
    streets: {
      flop: street('bet-33'),
      turn: street('bet-33', {
        rows: {
          check: fullActionRow(),
          'bet-33': {
            ...strongOnly,
            cats: { ...strongOnly.cats, 'top-pair': { s: 'follow', w: 50 } },
          },
          'bet-50': strongOnly,
        },
      }),
      river: street('bet-33'),
    },
    filters: [],
  };
}

const sum = (w: Float64Array) => w.reduce((a, b) => a + b, 0);

const REFS: Record<Street, LineStreetRef> = {
  flop: { refRow: 'bet-33', recordedResponse: 'call', effStackBb: null },
  turn: { refRow: 'bet-33', recordedResponse: 'call', effStackBb: null },
  river: { refRow: 'bet-33', recordedResponse: 'call', effStackBb: null },
};

describe('the river follows the line (D166)', () => {
  it('checking the turn sends the whole turn range to the river, not the bet range', () => {
    const inp = input();
    const turn = streetView(inp, 'turn')!;
    const played = streetView(inp, 'river')!;
    const checked = streetView(inp, 'river', { turn: 'check' })!;
    // Check = the whole turn range (minus the river card's blockers).
    const riverCard = BOARD[4]!;
    let expected = 0;
    for (let id = 0; id < COMBO_COUNT; id++) {
      if ((checked.liveMask[id] ?? 0) === 1) expected += turn.start[id] ?? 0;
    }
    expect(sum(checked.start)).toBeCloseTo(expected, 9);
    expect(sum(checked.start)).toBeGreaterThan(sum(played.start));
    expect(riverCard).toBeDefined();
  });

  it('without a path each street chains its played row, as before', () => {
    const inp = input();
    expect([...streetView(inp, 'river', {})!.start]).toEqual([...streetView(inp, 'river')!.start]);
  });
});

describe('pots along a line (D166)', () => {
  const pots = { flop: 10, turn: 16.6, river: 27.56 };

  it('the line that was played keeps the hand pots', () => {
    const ls = lineStreets(input(pots), { flop: 'bet-33', turn: 'bet-33', river: 'bet-33' }, REFS);
    expect(ls.map((s) => s.pot)).toEqual([10, 16.6, 27.56]);
    expect(ls.every((s) => !s.potFromLine)).toBe(true);
  });

  it('X keeps the pot and a called bet adds 2B, from the first street that differs', () => {
    const xLine = lineStreets(
      input(pots),
      { flop: 'bet-33', turn: 'check', river: 'bet-33' },
      REFS,
    );
    expect(xLine[2]!.pot).toBeCloseTo(16.6, 9);
    expect(xLine[2]!.potFromLine).toBe(true);
    const big = lineStreets(input(pots), { flop: 'bet-33', turn: 'bet-50', river: 'bet-33' }, REFS);
    expect(big[2]!.pot).toBeCloseTo(16.6 + 2 * 8.3, 9);
  });

  it('a bet never puts in more than the effective stack', () => {
    const ls = lineStreets(
      input(pots, { flop: 40, turn: 33.4, river: 5 }),
      { flop: 'bet-33', turn: 'bet-50', river: 'bet-33' },
      REFS,
    );
    // Turn: 16.6 pot, 33.4 behind → bet 8.3 fits.
    expect(ls[2]!.pot).toBeCloseTo(33.2, 9);
    expect(ls[2]!.stack).toBeCloseTo(25.1, 9);
    expect(lineInvest(ls[0]!.row, 100, 0, 7)).toBe(7);
  });

  it('a street the hand never reached gets the pot from the line', () => {
    const ls = lineStreets(input({ flop: 10, turn: 16.6 }), {}, REFS);
    expect(ls[2]!.pot).toBeCloseTo(16.6 * 1.66, 9);
    expect(ls[2]!.potFromLine).toBe(true);
  });
});

describe('EV of a line, backwards (D167)', () => {
  const pots = { flop: 10, turn: 16.6, river: 27.56 };
  // Hero wins 60% against every combo, on every street.
  const table = new Float64Array(COMBO_COUNT).fill(0.6);
  const tables = { flop: table, turn: table, river: table };

  it('the last street is the calculator EV; a bet before it = f·P + (1 − f)·(rest − B)', () => {
    const ls = lineStreets(input(pots), { flop: 'bet-33', turn: 'bet-50', river: 'bet-33' }, REFS);
    const ev = lineEv(ls, {}, tables);
    const river = ls[2]!;
    const riverCont = sum(river.view.rows['bet-33']!);
    const b = (river.pot! * 33) / 100;
    const riverEv = betEv({
      pot: river.pot!,
      bet: b,
      total: river.total,
      cont: riverCont,
      eqCont: 0.6,
    }).ev;
    expect(ev.nodes[2]!.restEv).toBeCloseTo(riverEv, 9);
    const turn = ls[1]!;
    const f = 1 - turn.cont / turn.total;
    const B = turn.pot! * 0.5;
    expect(ev.nodes[1]!.restEv).toBeCloseTo(f * turn.pot! + (1 - f) * (riverEv - B), 9);
    expect(ev.unit).toBe('bb');
    expect(ev.pending).toBe(false);
  });

  it('a check carries the rest with the same pot (the villain checks behind)', () => {
    const ls = lineStreets(input(pots), { flop: 'bet-33', turn: 'check', river: 'check' }, REFS);
    const ev = lineEv(ls, {}, tables);
    expect(ev.nodes[2]!.restEv).toBeCloseTo(0.6 * 16.6, 9);
    expect(ev.nodes[1]!.restEv).toBeCloseTo(ev.nodes[2]!.restEv, 9);
  });

  it('without pots the line is in units of the first pot', () => {
    const ev = lineEv(lineStreets(input(), {}, REFS), {}, tables);
    expect(ev.unit).toBe('pot');
    expect(ev.pots[0]).toBe(1);
    expect(ev.pots[1]).toBeCloseTo(1.66, 9);
  });

  it('missing equity leaves the line pending', () => {
    const ev = lineEv(lineStreets(input(pots), {}, REFS), {}, {});
    expect(ev.pending).toBe(true);
    expect(Number.isFinite(ev.nodes[0]!.restEv)).toBe(false);
  });
});

describe('where lines split', () => {
  it('is the first street where they take different rows', () => {
    const streets: Street[] = ['flop', 'turn', 'river'];
    expect(
      splitStreet(
        [
          { flop: 'bet-33', turn: 'check', river: 'bet-33' },
          { flop: 'bet-33', turn: 'bet-33', river: 'bet-50' },
        ],
        streets,
      ),
    ).toBe('turn');
    expect(splitStreet([{ flop: 'bet-33', turn: 'check' }], streets)).toBe('flop');
  });
});
