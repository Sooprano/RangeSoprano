// Compact board above the grid. It lives in the sticky column, so the board
// stays in view while scrolling the category table (the top bar does not).

import { SUIT_BG } from '@/data/suitColors';
import { Pencil } from 'lucide-react';
import { cn } from '@/lib/cn';
import { fromCardId, type CardId } from '../engine/cards';
import type { Street } from '../engine/equity';
import { bb } from './format';

const STREET_LABEL: Record<Street, string> = { flop: 'Flop', turn: 'Turn', river: 'River' };

function MiniCard({ id, isNew = false }: { id: CardId; isNew?: boolean }) {
  const c = fromCardId(id);
  return (
    <span
      className={cn(
        'flex h-7 w-5 flex-col items-center justify-center rounded text-white shadow-sm select-none',
        isNew && 'ring-2 ring-amber-400 ring-offset-1 ring-offset-bg',
      )}
      style={{ backgroundColor: SUIT_BG[c.suit] }}
    >
      <span className="text-xs font-bold leading-none">{c.rank}</span>
      <span className="text-[8px] leading-none text-white/60">{c.suit}</span>
    </span>
  );
}

export type StripStacks = {
  hero: number | null;
  villain: number | null;
  effective: number | null;
  /** The effective stack was typed by hand on this street or before. */
  typed: boolean;
};

const n1 = (x: number) => `${x.toFixed(1)} bb`;

const PILL_TONE = {
  pot: 'border-border bg-surface-hover/60',
  hero: 'border-accent/50 bg-accent/15',
  villain: 'border-rose-500/50 bg-rose-500/10',
} as const;

function Pill(p: { tone: keyof typeof PILL_TONE; label: string; value: string; title: string }) {
  return (
    <span title={p.title} className={cn('rounded-md border px-1.5 py-0.5', PILL_TONE[p.tone])}>
      <span className="text-content-muted">{p.label}</span>{' '}
      <b className="text-[13px] font-semibold text-content">{p.value}</b>
    </span>
  );
}

type Props = {
  street: Street;
  board: readonly CardId[];
  hero: readonly CardId[];
  pot: number | undefined;
  /**
   * Stacks behind when the street starts, along the line (D173): each
   * player's when the table says them, else only the effective one.
   */
  stacks?: StripStacks | undefined;
  /** Opens «Editar cartas» (D102). */
  onEdit?: (() => void) | undefined;
};

export function BoardStrip({ street, board, hero, pot, stacks, onEdit }: Props) {
  const label = board
    .map((id) => fromCardId(id))
    .map((c) => `${c.rank}${c.suit}`)
    .join(' ');
  return (
    <div
      aria-label={`${STREET_LABEL[street]}: ${label}`}
      className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-surface/80 px-2 py-1 text-xs backdrop-blur"
    >
      <span className="font-semibold">{STREET_LABEL[street]}</span>
      <span className="flex gap-1">
        {board.map((id, i) => (
          <MiniCard key={id} id={id} isNew={i === board.length - 1 && board.length > 3} />
        ))}
      </span>
      <span className="ml-auto flex items-center gap-1 text-content-muted">
        Hero
        {hero.map((id) => (
          <MiniCard key={id} id={id} />
        ))}
      </span>

      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          title="Cambiar el board o tus cartas"
          aria-label="Editar cartas"
          className="rounded p-1 text-content-muted hover:bg-surface-hover hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      )}
      {/* Pot and stacks when the street starts, along the line (D173). */}
      <div className="flex basis-full flex-wrap items-center gap-1.5 border-t border-border/60 pt-1 tabular-nums">
        <Pill
          tone="pot"
          label="Bote"
          value={bb(pot)}
          title="Bote al empezar la calle (siguiendo tu línea)"
        />
        {stacks?.hero != null && stacks.villain != null ? (
          <>
            <Pill
              tone="hero"
              label="Hero"
              value={n1(stacks.hero)}
              title="Lo que le queda a Hero detrás al empezar la calle"
            />
            <Pill
              tone="villain"
              label="Villano"
              value={n1(stacks.villain)}
              title="Lo que le queda al villano detrás al empezar la calle"
            />
          </>
        ) : (
          <Pill
            tone="pot"
            label={stacks?.typed ? 'Stack efectivo (a mano)' : 'Stack efectivo'}
            value={stacks?.effective != null ? n1(stacks.effective) : '—'}
            title={
              stacks?.typed
                ? 'Stack efectivo escrito a mano en la calculadora'
                : 'El más corto de los dos stacks, al empezar la calle'
            }
          />
        )}
      </div>
    </div>
  );
}
