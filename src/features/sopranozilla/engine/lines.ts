// Lines (D166–D168): a line is the row Hero (or the call / raise in
// «Villano apuesta») goes on with on every street. Pure TS.
//
//   · the range each street starts with follows the line (`streetView` with
//     a `path`), not only the played row;
//   · the pot of each street follows the line: the hand's pot while the line
//     is the one played, and from the first street that differs, pot + 2 × what
//     Hero puts in (check = same pot; the bet is called), never more than the
//     effective stack;
//   · the EV of a line, backwards from its last street:
//       last street  = the street's EV (same formulas as the calculator)
//       check        = value of the rest with the same pot (the villain
//                      checks behind: his bet is not modelled yet)
//       bet B        = fold eq. × P + (1 − fold eq.) × (rest with P + 2B − B)
//       call V       = rest with P + 2V − V
//       raise R      = fold eq. × (P + V) + (1 − fold eq.) × (rest with P + 2R − R)
//     The villain never raises a bet of the line; no equity realization.

import type { ComboWeights } from './combos';
import {
  availableStreets,
  STREETS,
  streetView,
  type ActionRow,
  type ChainInput,
  type LinePath,
  type StreetView,
} from './chain';
import type { EqComboTable, Street } from './equity';
import { betEv, callEv, raiseEv } from './ev';
import type { Response } from './recorded';

/** What the pots need to know of a street, besides its rows. */
export type LineStreetRef = {
  /** The row the hand's next pot belongs to (recorded action; a test hand's first bet). */
  refRow: string | null;
  /** How the other player answered the recorded action. */
  recordedResponse: Response | null;
  /** Effective stack typed by hand on this street (bb). */
  effStackBb: number | null;
};

export type LineStreet = {
  street: Street;
  rowId: string;
  row: ActionRow | undefined;
  view: StreetView;
  /** Pot when the street starts, in bb (undefined: the hand has no pot). */
  pot: number | undefined;
  /** Effective stack behind when the street starts, in bb (null: unknown). */
  stack: number | null;
  /** The pot comes from the line, not from the hand. */
  potFromLine: boolean;
  /** Σ weights when the street starts. */
  total: number;
  /** Σ weights that go on with the line's row (what reaches the next street). */
  cont: number;
};

const sum = (w: ComboWeights): number => {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i] ?? 0;
  return s;
};

/** Hero equity vs a weighted range (NaN while a combo is missing). */
export function equityVs(weights: ComboWeights, table: EqComboTable | null | undefined): number {
  if (!table) return Number.NaN;
  let num = 0;
  let den = 0;
  for (let id = 0; id < weights.length; id++) {
    const w = weights[id] ?? 0;
    if (w <= 0) continue;
    const e = table[id] ?? Number.NaN;
    if (Number.isNaN(e)) return Number.NaN;
    num += w * e;
    den += w;
  }
  return den > 0 ? num / den : Number.NaN;
}

/**
 * Chips Hero puts in on a street with `row` when the line goes on (the bet
 * called, the villain's bet called, the raise called), capped at the stack.
 * Null: the line ends on this row (fold, re-raise).
 */
export function lineInvest(
  row: ActionRow | undefined,
  pot: number,
  villainBetPct: number,
  stack: number | null,
): number | null {
  if (!row) return null;
  let amount: number;
  if (row.kind === 'check') amount = 0;
  else if (row.kind === 'bet') amount = (pot * (row.size ?? 0)) / 100;
  else if (row.kind === 'call') amount = (pot * villainBetPct) / 100;
  else if (row.kind === 'raise') amount = ((pot * villainBetPct) / 100) * (row.size ?? 1);
  else return null;
  return stack !== null ? Math.min(amount, Math.max(0, stack)) : amount;
}

/** The villain's bet in «Villano apuesta», capped at the stack. */
function villainBet(pot: number, pct: number, stack: number | null): number {
  const v = (pot * pct) / 100;
  return stack !== null ? Math.min(v, Math.max(0, stack)) : v;
}

/** Does the hand's next pot belong to this row? (the line is the one played) */
function onRecord(
  rowId: string,
  row: ActionRow | undefined,
  ref: LineStreetRef | undefined,
): boolean {
  if (!ref || ref.refRow === null || rowId !== ref.refRow) return false;
  // Hero bet and the villain raised: the next pot is not «bet called».
  return !(row?.kind === 'bet' && ref.recordedResponse === 'raise');
}

/**
 * Every street of a line, in order: its range, pot and stack. The line stops
 * after a row that ends the hand (fold) or where the board ends.
 */
export function lineStreets(
  input: ChainInput,
  path: LinePath,
  refs: Partial<Record<Street, LineStreetRef>>,
): LineStreet[] {
  const out: LineStreet[] = [];
  const streets = availableStreets(input.hand);
  let pot: number | undefined = input.hand.pots?.flop;
  let stack: number | null = refs.flop?.effStackBb ?? input.hand.stacks?.flop ?? null;
  let fromLine = false;
  for (let i = 0; i < streets.length; i++) {
    const street = streets[i]!;
    const view = streetView(input, street, path);
    if (!view) break;
    const st = input.streets[street];
    const rowId = path[street] ?? st.playedRow;
    const row = st.actionRows.find((r) => r.id === rowId);
    const total = sum(view.start);
    const passes = st.invertedRows?.includes(rowId) ? view.inverse[rowId] : view.rows[rowId];
    out.push({
      street,
      rowId,
      row,
      view,
      pot,
      stack,
      potFromLine: fromLine,
      total,
      cont: passes ? sum(passes) : 0,
    });
    const next = streets[i + 1];
    if (!next) break;
    const invest = pot !== undefined ? lineInvest(row, pot, st.villainBetPct ?? 0, stack) : 0;
    if (invest === null) break;
    const handPot = input.hand.pots?.[next];
    const typedStack = refs[next]?.effStackBb ?? null;
    if (!fromLine && onRecord(rowId, row, refs[street]) && handPot !== undefined) {
      pot = handPot;
      stack = typedStack ?? input.hand.stacks?.[next] ?? null;
    } else if (pot !== undefined) {
      fromLine = true;
      pot = pot + 2 * invest;
      stack = typedStack ?? (stack !== null ? Math.max(0, stack - invest) : null);
    } else {
      // No pot to build on: the hand's own (typed) pot, if any.
      pot = handPot;
      stack = typedStack ?? input.hand.stacks?.[next] ?? null;
    }
  }
  return out;
}

export type LineNodeEv = {
  street: Street;
  /** EV of this street alone (equity to the river, as the calculator shows it). */
  streetEv: number;
  /** EV of the line from the start of this street to its end. */
  restEv: number;
  /** Share of the start that folds to the line's row (bets / raises). */
  foldEq: number | null;
  /** Hero equity vs what goes on (vs everything for a check). */
  heroEq: number;
  /** What Hero puts in on this street if the line goes on. */
  invest: number;
};

export type LineEv = {
  nodes: LineNodeEv[];
  /** Pots used, in bb or (unit 'pot') in units of the first street's pot. */
  pots: number[];
  unit: 'bb' | 'pot';
  /** Some equity is still being computed. */
  pending: boolean;
};

/**
 * EV of one street's row with the calculator's formulas (D60, D73): check,
 * bet, call or raise. `stack` caps the villain's bet and the raise.
 */
function streetRowEv(
  s: LineStreet,
  pot: number,
  stack: number | null,
  villainBetPct: number,
  table: EqComboTable | null | undefined,
): { ev: number; foldEq: number | null; heroEq: number; betRange: number } {
  const row = s.row;
  const v = s.view;
  if (!row || row.kind === 'fold') return { ev: 0, foldEq: null, heroEq: Number.NaN, betRange: 0 };
  const w = v.rows[s.rowId];
  if (row.kind === 'check') {
    const eq = equityVs(v.start, table);
    return { ev: eq * pot, foldEq: null, heroEq: eq, betRange: 0 };
  }
  if (row.kind === 'bet') {
    const bet =
      stack !== null
        ? Math.min((pot * (row.size ?? 0)) / 100, stack)
        : (pot * (row.size ?? 0)) / 100;
    const cont = w ? sum(w) : 0;
    const eqCont = w ? equityVs(w, table) : Number.NaN;
    const r = betEv({ pot, bet, total: s.total, cont, eqCont });
    return { ev: r.ev, foldEq: r.foldEq, heroEq: eqCont, betRange: 0 };
  }
  // «Villano apuesta»: conditional on the villain betting (his Call row).
  const callW = v.rows['call'];
  const betRange = callW ? sum(callW) : 0;
  const V = villainBet(pot, villainBetPct, stack);
  if (row.kind === 'call') {
    const eq = callW ? equityVs(callW, table) : Number.NaN;
    return { ev: callEv(pot, V, eq), foldEq: null, heroEq: eq, betRange };
  }
  const R = stack !== null ? Math.min(V * (row.size ?? 1), stack) : V * (row.size ?? 1);
  const cont = w ? sum(w) : 0;
  const eqCont = w ? equityVs(w, table) : Number.NaN;
  const r = raiseEv({ pot, bet: V, raiseTo: R, betRange, cont, eqCont });
  return { ev: r.ev, foldEq: r.foldEq, heroEq: eqCont, betRange };
}

/**
 * EV of a line from its first street (D167), backwards. `tables` = Hero's
 * equity per combo on each street's board. When a pot is missing the whole
 * line is computed in units of its first pot.
 */
export function lineEv(
  line: readonly LineStreet[],
  villainBetPcts: Partial<Record<Street, number>>,
  tables: Partial<Record<Street, EqComboTable>>,
): LineEv {
  const inBb = line.length > 0 && line.every((s) => s.pot !== undefined && s.pot > 0);
  // Pots and stacks: the line's own, or rebuilt from 1 without stacks.
  const pots: number[] = [];
  const stacks: (number | null)[] = [];
  if (inBb) {
    for (const s of line) {
      pots.push(s.pot!);
      stacks.push(s.stack);
    }
  } else {
    let p = 1;
    for (let i = 0; i < line.length; i++) {
      const s = line[i]!;
      pots.push(p);
      stacks.push(null);
      const inv = lineInvest(s.row, p, villainBetPcts[s.street] ?? 0, null);
      p = p + 2 * (inv ?? 0);
    }
  }

  let pending = false;
  const nodes: LineNodeEv[] = new Array(line.length);
  let rest = Number.NaN;
  for (let i = line.length - 1; i >= 0; i--) {
    const s = line[i]!;
    const P = pots[i]!;
    const stack = stacks[i] ?? null;
    const pct = villainBetPcts[s.street] ?? 0;
    const table = tables[s.street];
    const one = streetRowEv(s, P, stack, pct, table);
    if (!Number.isFinite(one.ev) && s.total > 0 && s.row?.kind !== 'fold') pending = true;
    const invest = lineInvest(s.row, P, pct, stack) ?? 0;
    const last = i === line.length - 1;
    let value: number;
    if (last || !s.row || s.row.kind === 'fold' || s.row.kind === 'reraise') {
      value = one.ev;
    } else if (s.row.kind === 'check') {
      value = rest;
    } else if (s.row.kind === 'bet') {
      const f = s.total > 0 ? 1 - Math.min(s.cont, s.total) / s.total : Number.NaN;
      // Nobody goes on: the rest never happens.
      value = f >= 1 ? P : f * P + (1 - f) * (rest - invest);
    } else if (s.row.kind === 'call') {
      value = rest - invest;
    } else {
      const V = villainBet(P, pct, stack);
      const f = one.betRange > 0 ? 1 - Math.min(s.cont, one.betRange) / one.betRange : Number.NaN;
      value = f >= 1 ? P + V : f * (P + V) + (1 - f) * (rest - invest);
    }
    nodes[i] = {
      street: s.street,
      streetEv: one.ev,
      restEv: value,
      foldEq: one.foldEq,
      heroEq: one.heroEq,
      invest,
    };
    rest = value;
  }
  return { nodes, pots, unit: inBb ? 'bb' : 'pot', pending };
}

/** First street where the lines do not all take the same row (or the first street). */
export function splitStreet(lines: readonly LinePath[], streets: readonly Street[]): Street | null {
  if (streets.length === 0) return null;
  for (const s of streets) {
    const ids = new Set(lines.map((l) => l[s]));
    if (ids.size > 1) return s;
  }
  return streets[0]!;
}

/** Same rows on every street of `streets`. */
export function sameLine(a: LinePath, b: LinePath, streets: readonly Street[] = STREETS): boolean {
  return streets.every((s) => a[s] === b[s]);
}

/** Union (max per combo) of several weight vectors; null when there are none. */
export function maxWeights(list: readonly ComboWeights[]): ComboWeights | null {
  if (list.length === 0) return null;
  const out = new Float64Array(list[0]!.length);
  for (const w of list) {
    for (let i = 0; i < out.length; i++) {
      const x = w[i] ?? 0;
      if (x > out[i]!) out[i] = x;
    }
  }
  return out;
}
