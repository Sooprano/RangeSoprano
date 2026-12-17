// «Historial» (D168): the hand as it was played («Original») next to the line
// being analyzed («Línea analizada»), which copies the original until the
// first action that differs and from there is marked. Pure TS.

import type { HandLog, LogAction } from '../adapters/handLog';
import { formatCardSymbol, type CardId } from '../engine/cards';
import type { ActionRow } from '../engine/chain';
import type { Street } from '../engine/equity';
import type { LineStreet } from '../engine/lines';
import type { Response } from '../engine/recorded';

export type HistRole = 'hero' | 'villain' | 'other';
/** What kind of action, to compare the two columns. */
type Kind = 'check' | 'call' | 'aggr' | 'fold';

export type HistAction = {
  role: HistRole;
  who: string;
  kind: Kind;
  text: string;
  changed: boolean;
};

export type HistStreet = {
  street: Street | 'preflop';
  title: string;
  /** Pot when the street starts, already formatted («9.1 bb»), or null. */
  pot: string | null;
  actions: HistAction[];
  /** «en la mano: …» on the first street that differs. */
  note: string | null;
  changed: boolean;
};

const STREET_TITLE: Record<Street | 'preflop', string> = {
  preflop: 'Preflop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
};
const BOARD_LEN: Record<Street, number> = { flop: 3, turn: 4, river: 5 };
/** Postflop order of action: the blinds first, the button last. */
const POSTFLOP_ORDER = ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'];

const num = (x: number) => String(Number(x.toFixed(2)));

export function money(x: number, unit: string): string {
  return unit === 'bb' ? `${num(x)} bb` : `${unit}${num(x)}`;
}

function boardText(board: readonly CardId[], street: Street | 'preflop'): string {
  if (street === 'preflop') return '';
  const cards = board.slice(0, BOARD_LEN[street]).map(formatCardSymbol);
  if (cards.length < BOARD_LEN[street]) return '';
  return street === 'flop' ? cards.join(' ') : `${cards.slice(0, -1).join(' ')} · ${cards.at(-1)}`;
}

const kindOf = (t: LogAction['type']): Kind =>
  t === 'check' ? 'check' : t === 'call' ? 'call' : t === 'fold' ? 'fold' : 'aggr';

function logText(a: LogAction, unit: string): string {
  switch (a.type) {
    case 'check':
      return 'check';
    case 'fold':
      return 'fold';
    case 'call':
      return `call ${money(a.amount, unit)}`;
    case 'bet':
      return `bet ${money(a.to ?? a.amount, unit)}`;
    case 'raise':
      return `raise a ${money(a.to ?? a.amount, unit)}`;
    case 'allin':
      return `all-in ${money(a.to ?? a.amount, unit)}`;
  }
}

export type HistoryInput = {
  log: HandLog | null | undefined;
  /** Analyzed villain's name in the log (null: the first opponent). */
  villainName: string | null;
  heroLabel: string;
  villainLabel: string;
  board: readonly CardId[];
  /** The line on screen, street by street (`lineStreets`). */
  line: readonly LineStreet[];
  /** The hand's pots (bb), for the original without a log. */
  pots: Partial<Record<Street, number>>;
  /** The villain's bet (% of the pot) the line uses on each street («Villano apuesta»). */
  villainBetPcts: Partial<Record<Street, number>>;
  /** Per street: the recorded row, how it was answered, and the villain's bet (%). */
  recorded: Partial<
    Record<Street, { row: ActionRow | null; response: Response | null; villainBetPct: number }>
  >;
};

/** Does Hero act before the villain after the flop? */
export function heroActsFirst(input: HistoryInput): boolean {
  const flop = input.log?.streets.find((s) => s.street === 'flop');
  if (flop && input.log) {
    for (const a of flop.actions) {
      const p = input.log.players[a.p];
      if (!p) continue;
      if (p.hero) return true;
      if (isVillain(input, a.p)) return false;
    }
  }
  const h = POSTFLOP_ORDER.indexOf(input.heroLabel);
  const v = POSTFLOP_ORDER.indexOf(input.villainLabel);
  return h < 0 || v < 0 ? true : h < v;
}

function isVillain(input: HistoryInput, p: number): boolean {
  const pl = input.log?.players[p];
  if (!pl || pl.hero) return false;
  if (input.villainName) return pl.name === input.villainName;
  return pl.label === input.villainLabel;
}

/** Hero / villain actions of a line row on one street. */
function rowActions(
  row: ActionRow | undefined,
  pot: number | undefined,
  stack: number | null,
  villainBetPct: number,
  response: 'call' | Response | null,
  heroFirst: boolean,
  unit: string,
  heroLabel: string,
  villainLabel: string,
): Omit<HistAction, 'changed'>[] {
  const H = (kind: Kind, text: string) => ({
    role: 'hero' as const,
    who: `${heroLabel} (Hero)`,
    kind,
    text,
  });
  const V = (kind: Kind, text: string) => ({
    role: 'villain' as const,
    who: villainLabel,
    kind,
    text,
  });
  const amount = (x: number) =>
    pot !== undefined ? money(stack !== null ? Math.min(x, stack) : x, unit) : '';
  const pctOf = (p: number) => `${Math.round(p)}%`;
  const allIn = (x: number) => stack !== null && pot !== undefined && x >= stack - 0.005;
  const answer = (r: 'call' | Response | null, who: typeof H | typeof V, bet: string) =>
    r === 'fold'
      ? who('fold', 'fold')
      : r === 'raise'
        ? who('aggr', 'sube')
        : who('call', `call ${bet}`.trim());
  if (!row) return [];
  if (row.kind === 'check') {
    return heroFirst
      ? [H('check', 'check'), V('check', 'check')]
      : [V('check', 'check'), H('check', 'check')];
  }
  if (row.kind === 'bet') {
    const b = pot !== undefined ? (pot * (row.size ?? 0)) / 100 : 0;
    const text =
      pot === undefined
        ? `bet ${pctOf(row.size ?? 0)}`
        : allIn(b)
          ? `all-in ${amount(b)}`
          : `bet ${amount(b)} (${pctOf(row.size ?? 0)})`;
    const out = [H('aggr', text), answer(response, V, amount(b))];
    return heroFirst ? out : [V('check', 'check'), ...out];
  }
  const vb = pot !== undefined ? (pot * villainBetPct) / 100 : 0;
  const vText =
    pot === undefined
      ? `bet ${pctOf(villainBetPct)}`
      : `bet ${amount(vb)} (${pctOf(villainBetPct)})`;
  const lead = heroFirst ? [H('check', 'check')] : [];
  if (row.kind === 'fold') return [...lead, V('aggr', vText), H('fold', 'fold')];
  if (row.kind === 'call')
    return [...lead, V('aggr', vText), H('call', `call ${amount(vb)}`.trim())];
  if (row.kind === 'raise') {
    const r = vb * (row.size ?? 1);
    const rText =
      pot === undefined
        ? `raise ${row.size ?? ''}x`
        : allIn(r)
          ? `all-in ${amount(r)}`
          : `raise a ${amount(r)}`;
    return [...lead, V('aggr', vText), H('aggr', rText), V('call', `call ${amount(r)}`.trim())];
  }
  return [];
}

/** The original column: from the log, or (older saves) rebuilt from the recorded action. */
export function originalColumn(input: HistoryInput): HistStreet[] | null {
  const { log } = input;
  if (log) {
    return log.streets.map((s) => ({
      street: s.street,
      title: [STREET_TITLE[s.street], boardText(input.board, s.street)].filter(Boolean).join(' · '),
      pot: s.street === 'preflop' ? null : money(s.pot, log.unit),
      note: null,
      changed: false,
      actions: s.actions.map((a) => {
        const p = log.players[a.p];
        const role: HistRole = p?.hero ? 'hero' : isVillain(input, a.p) ? 'villain' : 'other';
        return {
          role,
          who: p ? (p.hero ? `${p.label} (Hero)` : p.label) : '?',
          kind: kindOf(a.type),
          text: logText(a, log.unit),
          changed: false,
        };
      }),
    }));
  }
  const streets = (['flop', 'turn', 'river'] as const).filter((s) => input.recorded[s]?.row);
  if (streets.length === 0) return null;
  const heroFirst = heroActsFirst(input);
  return streets.map((s) => {
    const r = input.recorded[s]!;
    const pot = input.pots[s];
    return {
      street: s,
      title: [STREET_TITLE[s], boardText(input.board, s)].filter(Boolean).join(' · '),
      pot: pot !== undefined ? money(pot, 'bb') : null,
      note: null,
      changed: false,
      actions: rowActions(
        r.row ?? undefined,
        pot,
        null,
        r.villainBetPct,
        r.response,
        heroFirst,
        'bb',
        input.heroLabel,
        input.villainLabel,
      ).map((a) => ({ ...a, changed: false })),
    };
  });
}

/** «Bet 33% · pagó», what was played on a street, for the note. */
function playedSummary(street: HistStreet | undefined): string {
  if (!street) return 'la mano no llegó a esta calle';
  const hv = street.actions.filter((a) => a.role !== 'other');
  if (hv.length === 0) return 'sin acción';
  return hv.map((a) => `${a.role === 'hero' ? 'Hero' : 'villano'} ${a.text}`).join(', ');
}

/**
 * The analyzed column: the original until the first street the line changes,
 * then the line's own actions (Hero vs the villain), marked from the first one
 * that is not what happened.
 */
export function analyzedColumn(input: HistoryInput, original: HistStreet[] | null): HistStreet[] {
  const heroFirst = heroActsFirst(input);
  const unit = input.log?.unit === 'bb' || !input.log ? 'bb' : input.log.unit;
  const out: HistStreet[] = [];
  const pre = original?.find((s) => s.street === 'preflop');
  if (pre) out.push(pre);
  let diverged = original === null;
  for (const ls of input.line) {
    const orig = original?.find((s) => s.street === ls.street);
    const actions = rowActions(
      ls.row,
      ls.pot,
      ls.stack,
      input.villainBetPcts[ls.street] ?? 0,
      'call',
      heroFirst,
      unit,
      input.heroLabel,
      input.villainLabel,
    );
    const rec = input.recorded[ls.street];
    const sameRow = rec?.row?.id === ls.rowId;
    const title = [STREET_TITLE[ls.street], boardText(input.board, ls.street)]
      .filter(Boolean)
      .join(' · ');
    const pot = ls.pot !== undefined ? money(ls.pot, unit) : null;
    if (!diverged && orig && sameRow) {
      // Same row: equal until the first action that differs (the villain folded…).
      const hv = orig.actions.filter((a) => a.role !== 'other');
      const firstDiff = actions.findIndex(
        (a, i) => hv[i]?.role !== a.role || hv[i]?.kind !== a.kind,
      );
      if (firstDiff < 0) {
        out.push({ ...orig, pot: pot ?? orig.pot });
        continue;
      }
      diverged = true;
      out.push({
        street: ls.street,
        title,
        pot,
        actions: actions.map((a, i) => ({ ...a, changed: i >= firstDiff })),
        note: `en la mano: ${playedSummary(orig)}`,
        changed: true,
      });
      continue;
    }
    const first = !diverged && original !== null;
    diverged = true;
    // On the first street that differs, what still matches the hand (the
    // villain's check before Hero acts) stays unmarked.
    const hv = first && orig ? orig.actions.filter((a) => a.role !== 'other') : [];
    const same = first
      ? actions.findIndex((a, i) => hv[i]?.role !== a.role || hv[i]?.kind !== a.kind)
      : 0;
    const from = same < 0 ? actions.length : same;
    out.push({
      street: ls.street,
      title,
      pot,
      actions: actions.map((a, i) => ({ ...a, changed: original !== null && i >= from })),
      note: first ? `en la mano: ${playedSummary(orig)}` : null,
      changed: original !== null,
    });
  }
  return out;
}
