// The hand's action, street by street, as it was played (D168): what the
// «Historial» panel shows as «Original». Kept small inside the saved hand so
// it survives a reload. Amounts in bb (or in the hand's money without a big
// blind); every player by table position. Pure TS.

import type { Position } from '@/types/poker';
import type { ParsedHand, Street as HhStreet } from '@/utils/handHistory';

export type LogActionType = 'check' | 'call' | 'bet' | 'raise' | 'fold' | 'allin';

export type LogAction = {
  /** Index into `HandLog.players`. */
  p: number;
  type: LogActionType;
  /** Chips this action put in (bb, or money). */
  amount: number;
  /** Bets, raises and all-ins: the player's total on the street. */
  to: number | null;
};

export type LogStreet = {
  street: HhStreet;
  /** Pot when the street starts (bb, or money). */
  pot: number;
  actions: LogAction[];
};

export type LogPlayer = {
  /** Position («BTN»), or «Asiento N» when the button is unknown. */
  label: string;
  /** To find Hero and the analyzed villain (never shown). */
  name: string;
  hero: boolean;
};

export type HandLog = {
  /** 'bb', or the hand's currency symbol ('' for chips) when there is no big blind. */
  unit: string;
  players: LogPlayer[];
  streets: LogStreet[];
};

const round2 = (x: number) => Math.round(x * 100) / 100;

/** The hand as played, or null when it has no hero. */
export function handLogOf(
  hand: ParsedHand,
  positions: Map<string, Position> | null,
): HandLog | null {
  if (!hand.hero) return null;
  const bb = hand.bigBlind && hand.bigBlind > 0 ? hand.bigBlind : null;
  const conv = (x: number) => round2(bb ? x / bb : x);
  const players: LogPlayer[] = [];
  const index = new Map<string, number>();
  const playerOf = (name: string): number => {
    let i = index.get(name);
    if (i === undefined) {
      const seat = hand.players.find((p) => p.name === name)?.seat;
      i = players.length;
      players.push({
        label:
          positions?.get(name) ?? (seat !== undefined ? `Asiento ${seat}` : `Jugador ${i + 1}`),
        name,
        hero: name === hand.hero,
      });
      index.set(name, i);
    }
    return i;
  };
  const streets: LogStreet[] = hand.streets.map((sd) => {
    const put = new Map<string, number>();
    const actions: LogAction[] = [];
    for (const d of sd.decisions) {
      // Blinds count toward a raise "to"; antes do not (D128).
      if (d.type === 'post') {
        if (!d.isAnte) put.set(d.actor, (put.get(d.actor) ?? 0) + d.amount);
        continue;
      }
      const total = (put.get(d.actor) ?? 0) + d.amount;
      put.set(d.actor, total);
      const aggressive = d.type === 'bet' || d.type === 'raise' || d.type === 'allin';
      actions.push({
        p: playerOf(d.actor),
        type: d.type,
        amount: conv(d.amount),
        to: aggressive ? conv(total) : null,
      });
    }
    return { street: sd.street, pot: conv(sd.potStart), actions };
  });
  return { unit: bb ? 'bb' : hand.currency, players, streets };
}
