// Lines (D166–D168, D171): a line is the row Hero (or the call / raise in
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

/** Pot and stack carried from one street of a line to the next. */
type Carry = { pot: number | undefined; stack: number | null; fromLine: boolean };

function startCarry(input: ChainInput, refs: Partial<Record<Street, LineStreetRef>>): Carry {
  return {
    pot: input.hand.pots?.flop,
    stack: refs.flop?.effStackBb ?? input.hand.stacks?.flop ?? null,
    fromLine: false,
  };
}

/** One street of a line: its range (`view`, chained along the line) with one row. */
function streetOf(view: StreetView, input: ChainInput, rowId: string, carry: Carry): LineStreet {
  const st = input.streets[view.street];
  const row = st.actionRows.find((r) => r.id === rowId);
  const passes = st.invertedRows?.includes(rowId) ? view.inverse[rowId] : view.rows[rowId];
  return {
    street: view.street,
    rowId,
    row,
    view,
    pot: carry.pot,
    stack: carry.stack,
    potFromLine: carry.fromLine,
    total: sum(view.start),
    cont: passes ? sum(passes) : 0,
  };
}

/** Pot and stack of the next street; null when the line ends on this row (fold). */
function nextCarry(
  input: ChainInput,
  refs: Partial<Record<Street, LineStreetRef>>,
  s: LineStreet,
  next: Street,
  carry: Carry,
): Carry | null {
  const st = input.streets[s.street];
  const invest = lineInvest(s.row, carry.pot ?? 0, st.villainBetPct ?? 0, carry.stack);
  if (invest === null) return null;
  const handPot = input.hand.pots?.[next];
  const typedStack = refs[next]?.effStackBb ?? null;
  if (!carry.fromLine && onRecord(s.rowId, s.row, refs[s.street]) && handPot !== undefined) {
    return {
      pot: handPot,
      stack: typedStack ?? input.hand.stacks?.[next] ?? null,
      fromLine: false,
    };
  }
  if (carry.pot !== undefined) {
    return {
      pot: carry.pot + 2 * invest,
      stack: typedStack ?? (carry.stack !== null ? Math.max(0, carry.stack - invest) : null),
      fromLine: true,
    };
  }
  // No pot to build on: the hand's own (typed) pot, if any.
  return { pot: handPot, stack: typedStack ?? input.hand.stacks?.[next] ?? null, fromLine: false };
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
  let carry = startCarry(input, refs);
  for (let i = 0; i < streets.length; i++) {
    const street = streets[i]!;
    const view = streetView(input, street, path);
    if (!view) break;
    const s = streetOf(view, input, path[street] ?? input.streets[street].playedRow, carry);
    out.push(s);
    const next = streets[i + 1];
    if (!next) break;
    const c = nextCarry(input, refs, s, next, carry);
    if (!c) break;
    carry = c;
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

// ── Line tree (D171) ─────────────────────────────────────────────────────────
//
// Every line Hero can take with the rows of each street (check and the bet
// sizes; fold / call / raise in «Villano apuesta»), as a tree: one node per
// street reached, one edge per row. Each street's range is computed once per
// node (the rows of a street only differ in what goes on).

export type LineTreeEdge = {
  /** The street with this edge's row (its range, pot and stack). */
  here: LineStreet;
  /** The line up to this street, this row included. */
  path: LinePath;
  /** The next street, or null when the line ends (fold, last street). */
  child: LineTreeNode | null;
};

export type LineTreeNode = {
  street: Street;
  /** Rows of the streets before this one. */
  prefix: LinePath;
  view: StreetView;
  mode: 'hero' | 'villain';
  /** «Villano apuesta»: his bet in % of the pot. */
  villainBetPct: number;
  edges: LineTreeEdge[];
};

/** Rows a street offers in the tree: those of its mode, a re-raise lives inside its raise. */
function treeRows(input: ChainInput, street: Street): ActionRow[] {
  const st = input.streets[street];
  const mode = st.mode ?? 'hero';
  return st.actionRows.filter((r) => (r.mode ?? 'hero') === mode && r.kind !== 'reraise');
}

export function lineTree(
  input: ChainInput,
  refs: Partial<Record<Street, LineStreetRef>>,
): LineTreeNode | null {
  const streets = availableStreets(input.hand);
  const build = (i: number, prefix: LinePath, carry: Carry): LineTreeNode | null => {
    const street = streets[i];
    if (!street) return null;
    const view = streetView(input, street, prefix);
    if (!view) return null;
    const st = input.streets[street];
    const next = streets[i + 1];
    const edges = treeRows(input, street).map((row): LineTreeEdge => {
      const here = streetOf(view, input, row.id, carry);
      const path: LinePath = { ...prefix, [street]: row.id };
      const c = next ? nextCarry(input, refs, here, next, carry) : null;
      return { here, path, child: c ? build(i + 1, path, c) : null };
    });
    return {
      street,
      prefix,
      view,
      mode: st.mode ?? 'hero',
      villainBetPct: st.villainBetPct ?? 0,
      edges,
    };
  };
  return build(0, {}, startCarry(input, refs));
}

/** Every node of the tree, depth first. */
export function treeNodes(root: LineTreeNode | null): LineTreeNode[] {
  const out: LineTreeNode[] = [];
  const walk = (n: LineTreeNode) => {
    out.push(n);
    for (const e of n.edges) if (e.child) walk(e.child);
  };
  if (root) walk(root);
  return out;
}

/** Key of a (partial) line: its row per street. */
export function pathKey(path: LinePath): string {
  return STREETS.map((s) => path[s] ?? '').join('>');
}

export type LineTreeEv = {
  /** EV of each edge (key = its path) from the start of its street, playing the best after. */
  ev: Map<string, number>;
  /** Best row of each node (key = its prefix), when it has more than one. */
  best: Map<string, string>;
  /** The line that takes the best row everywhere. */
  bestPath: LinePath;
  unit: LineEv['unit'];
  pending: boolean;
};

/**
 * EV of every edge (D171): the line's EV from that street (`lineEv`), taking
 * after it the row with the highest EV on each later street. Every line's EV
 * is `a + b × (EV of what follows)` with b ≥ 0, so the best of the leaves
 * below an edge is the best play after it. NaN while an equity is missing.
 */
export function lineTreeEv(
  root: LineTreeNode | null,
  villainBetPcts: Partial<Record<Street, number>>,
  tables: Partial<Record<Street, EqComboTable>>,
): LineTreeEv {
  const ev = new Map<string, number>();
  let pending = false;
  let unit: LineEv['unit'] = 'bb';
  const walk = (node: LineTreeNode, trail: LineStreet[]) => {
    for (const e of node.edges) {
      const line = [...trail, e.here];
      if (e.child) {
        walk(e.child, line);
        continue;
      }
      const r = lineEv(line, villainBetPcts, tables);
      if (r.pending) pending = true;
      unit = r.unit;
      const upTo: LinePath = {};
      line.forEach((s, i) => {
        upTo[s.street] = s.rowId;
        const k = pathKey(upTo);
        const v = r.nodes[i]?.restEv ?? Number.NaN;
        const old = ev.get(k);
        ev.set(
          k,
          old === undefined
            ? v
            : Number.isNaN(old) || Number.isNaN(v)
              ? Number.NaN
              : Math.max(old, v),
        );
      });
    }
  };
  if (root) walk(root, []);

  const best = new Map<string, string>();
  const bestPath: LinePath = {};
  const pick = (node: LineTreeNode): LineTreeEdge | null => {
    let top: LineTreeEdge | null = null;
    let topEv = Number.NEGATIVE_INFINITY;
    for (const e of node.edges) {
      const v = ev.get(pathKey(e.path)) ?? Number.NaN;
      if (Number.isFinite(v) && v > topEv + 1e-9) {
        topEv = v;
        top = e;
      }
    }
    return top;
  };
  for (const node of treeNodes(root)) {
    const top = node.edges.length > 1 ? pick(node) : null;
    if (top) best.set(pathKey(node.prefix), top.here.rowId);
  }
  let node: LineTreeNode | null = root;
  while (node) {
    const top = pick(node);
    if (!top) break;
    bestPath[node.street] = top.here.rowId;
    node = top.child;
  }
  return { ev, best, bestPath, unit, pending };
}

/**
 * How the villain answers the edge's row: the share of his range that folds
 * and that goes on (of all of it for a bet, of his betting range for a
 * raise); null for a check, a call or a fold.
 */
export function villainAnswer(here: LineStreet): { fold: number; goOn: number } | null {
  const kind = here.row?.kind;
  let of: number;
  if (kind === 'bet') of = here.total;
  else if (kind === 'raise') {
    const w = here.view.rows['call'];
    of = w ? sum(w) : 0;
  } else return null;
  if (!(of > 0)) return null;
  const goOn = Math.min(here.cont, of) / of;
  return { fold: 1 - goOn, goOn };
}

// ── Each player's stack (D173) ──────────────────────────────────────────────

export type PlayerStacks = { hero: number; villain: number };

/**
 * Hero's and the villain's stacks when the flop starts, in bb: both put in
 * the same preflop (the action closed with a call), and the effective flop
 * stack is the shorter one minus that. Null when a number is missing.
 */
export function flopStacksOf(
  heroStart: number | null | undefined,
  villainStart: number | null | undefined,
  effFlop: number | null | undefined,
): PlayerStacks | null {
  if (heroStart == null || villainStart == null || effFlop == null) return null;
  const preflop = Math.min(heroStart, villainStart) - effFlop;
  if (!(preflop >= 0)) return null;
  return { hero: heroStart - preflop, villain: villainStart - preflop };
}

/**
 * Each player's stack behind when street `i` of the line starts: the flop
 * stacks minus what both put in along the line (the drop of the effective
 * stack). Null without a stack.
 */
export function playerStacksAt(
  line: readonly LineStreet[],
  i: number,
  flop: PlayerStacks | null,
): PlayerStacks | null {
  const first = line[0]?.stack;
  const here = line[i]?.stack;
  if (!flop || first == null || here == null) return null;
  const put = Math.max(0, first - here);
  return { hero: Math.max(0, flop.hero - put), villain: Math.max(0, flop.villain - put) };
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
