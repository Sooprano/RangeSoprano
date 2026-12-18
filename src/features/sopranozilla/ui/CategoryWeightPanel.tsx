// One table row's weight, color and suits in a floating window (D151), like
// the filter window of a range analyzer: its own 13×13 grid with only the
// category's hands, each with its % and a bar, so the weight of every hand is
// readable. The slider picks a weight; a click (or drag) on a hand gives that
// weight to the hand's combos of the category, «Toda la categoría» to all of
// them. Replaces the violet control under the grid (D113 / D124).
// D178: hands another row decides (a row higher in the table) show in that
// row's color with a lock; they are not painted here and a click opens that
// row's window.

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Lock, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { HandNotation } from '@/types/poker';
import { combos as fmtCombos, pct } from './format';
import { RowSuitFilter } from './RowSuitFilter';
import { NO_COLOR_HEX, ROW_COLOR_KEYS, ROW_COLORS, type RowColorKey } from './rowColors';
import type { PaintStroke } from './SzGrid';
import type { CategoryWeightCell, SuitRule } from './viewModel';

const CHIPS = [0, 25, 50, 75, 100] as const;

type Props = {
  label: string;
  /** «qué % sigue en «Call»» / «peso en el rango preflop». */
  meaning: string;
  cells: CategoryWeightCell[];
  /** Σ combos of the category and of the range it is part of. */
  combos: number;
  total: number;
  /** Part of the category that continues (0..1; NaN in «rango de inicio»). */
  follows: number;
  color: RowColorKey | null;
  onColor: (color: RowColorKey | null) => void;
  /** The weight the row has now (starting value of the slider). */
  initialWeight: number;
  /** Gives `weight` to the hand's combos of the category (null = restore). */
  onPaint: (hand: HandNotation, stroke: PaintStroke, weight: number) => void;
  onStrokeStart: () => void;
  /** The whole category at `weight`. */
  onApplyAll: (weight: number) => void;
  rule: SuitRule;
  onRule: (rule: SuitRule) => void;
  onClose: () => void;
  /** D178: name and color of the row that decides locked hands. */
  ownerOf: (rowId: string) => { label: string; hex: string };
  /** D178: a click on a locked hand opens the window of the row deciding it. */
  onOpenOwner: (rowId: string) => void;
};

/** A hand whose combos in the category are all decided by another row (D178). */
function allLocked(c: CategoryWeightCell): boolean {
  return c.locked > 0 && c.locked >= c.combos - 1e-9;
}

function strokeOf(e: { button?: number; altKey: boolean }): PaintStroke {
  if (e.button === 2) return 'remove';
  return e.altKey ? 'restore' : 'paint';
}

/**
 * D162: a weight's color on one gradient — rose at 0, amber at 50, green at
 * 100 (hue −10° → 40° → 145°), bright enough on the dark pill.
 */
function weightColor(w: number): string {
  const t = Math.max(0, Math.min(100, w));
  const hue = t <= 50 ? -10 + (50 * t) / 50 : 40 + (105 * (t - 50)) / 50;
  return `hsl(${Math.round((hue + 360) % 360)} 90% 62%)`;
}

export function CategoryWeightPanel({
  label,
  meaning,
  cells,
  combos,
  total,
  follows,
  color,
  onColor,
  initialWeight,
  onPaint,
  onStrokeStart,
  onApplyAll,
  rule,
  onRule,
  onClose,
  ownerOf,
  onOpenOwner,
}: Props) {
  const [weight, setWeight] = useState(initialWeight);
  const painting = useRef<PaintStroke | null>(null);
  const hex = color ? ROW_COLORS[color].hex : NO_COLOR_HEX;

  useEffect(() => {
    const stop = () => {
      painting.current = null;
    };
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);

  const handAt = (e: PointerEvent<HTMLDivElement>): HandNotation | null =>
    (e.target as HTMLElement).closest<HTMLElement>('[data-cw-hand]')?.dataset.cwHand ?? null;
  // Painting skips hands fully decided by another row (D178).
  const inCat = new Set(
    cells.filter((c) => !Number.isNaN(c.weight) && !allLocked(c)).map((c) => c.hand),
  );
  const lockedTotal = cells.reduce((a, c) => a + c.locked, 0);
  const lockedOwners = [
    ...new Set(cells.flatMap((c) => (c.lockedBy ? [ownerOf(c.lockedBy).label] : []))),
  ];

  return (
    <div className="p-3">
      <div className="mb-2 flex items-start gap-2">
        <span
          aria-hidden
          className="mt-1 h-3 w-3 shrink-0 rounded-sm"
          style={{ backgroundColor: hex }}
        />
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold text-content">{label}</span>
          <span className="tabular-nums text-content-muted">
            : {pct(total > 0 ? combos / total : 0)} ({fmtCombos(combos)} combos de{' '}
            {fmtCombos(total)})
          </span>
          {lockedTotal > 0 && (
            <span className="block text-xs text-content-muted">
              <Lock aria-hidden className="mr-0.5 inline h-3 w-3 align-[-2px]" />
              <span className="tabular-nums text-content">{fmtCombos(lockedTotal)}</span> combos los
              decide otra fila de más arriba ({lockedOwners.join(', ')}): aquí no se cambian
            </span>
          )}
          {!Number.isNaN(follows) && (
            <span className="block text-xs text-content-muted">
              Sigue <span className="tabular-nums text-content">{pct(follows)}</span> de la
              categoría
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="rounded p-1 text-content-muted hover:bg-surface-hover hover:text-content"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        role="group"
        aria-label={`Manos de «${label}»`}
        className="grid cursor-crosshair select-none gap-[2px]"
        style={{ gridTemplateColumns: 'repeat(13, minmax(0, 1fr))' }}
        onPointerDown={(e) => {
          const hand = handAt(e);
          // A locked hand: its row's window (D178).
          const lockedCell = cells.find((c) => c.hand === hand && allLocked(c));
          if (lockedCell?.lockedBy && e.button === 0) {
            onOpenOwner(lockedCell.lockedBy);
            return;
          }
          if (!hand || !inCat.has(hand)) return;
          const stroke = strokeOf(e);
          painting.current = stroke;
          onStrokeStart();
          onPaint(hand, stroke, weight);
        }}
        onPointerOver={(e) => {
          const hand = handAt(e);
          if (hand && painting.current && inCat.has(hand)) onPaint(hand, painting.current, weight);
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {cells.map((c) => {
          const on = !Number.isNaN(c.weight);
          const w = on ? Math.round(c.weight * 100) : 0;
          const lockAll = on && allLocked(c);
          const owner = c.lockedBy ? ownerOf(c.lockedBy) : null;
          const cellHex = lockAll && owner ? owner.hex : hex;
          const title = !on
            ? `${c.hand}: no está en «${label}»`
            : lockAll && owner
              ? `${c.hand}: ${w}% · lo decide «${owner.label}», más arriba en la tabla. Clic para abrir su ventana.`
              : `${c.hand}: ${w}% · ${fmtCombos(c.combos - c.locked)} combos en «${label}»` +
                (c.locked > 0 && owner
                  ? ` · ${fmtCombos(c.locked)} los decide «${owner.label}»`
                  : '');
          return (
            <div
              key={c.hand}
              data-cw-hand={c.hand}
              title={title}
              className={cn(
                'relative flex aspect-square min-w-0 flex-col items-center justify-center rounded-[3px] pb-[3px] text-[9px] font-semibold leading-none sm:text-[10px]',
                on ? 'text-white' : 'bg-cell-empty-offsuit text-content-muted opacity-25',
                lockAll && 'cursor-pointer opacity-80 ring-1 ring-inset ring-white/25',
              )}
              style={on ? { backgroundColor: `${cellHex}${w > 0 ? 'cc' : '55'}` } : undefined}
            >
              {on && c.locked > 0 && (
                <Lock
                  aria-hidden
                  className={cn(
                    'pointer-events-none absolute right-[1px] top-[1px] text-white drop-shadow-[0_1px_1px_rgb(0_0_0/0.8)]',
                    lockAll ? 'h-2.5 w-2.5' : 'h-2 w-2 opacity-70',
                  )}
                />
              )}
              <span className="pointer-events-none drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]">
                {c.hand}
              </span>
              {on && (
                <>
                  {/* D161–D162: the weight in a dark pill, colored on a
                      gradient (rose 0 → amber 50 → green 100), so 100 and 50
                      read apart on any row color. */}
                  <span
                    className="pointer-events-none mt-[1px] rounded-[3px] bg-slate-950/80 px-[3px] py-[1px] text-[8px] font-bold tabular-nums sm:text-[9px]"
                    style={{ color: weightColor(w) }}
                  >
                    {w}
                  </span>
                  {/* The weight as a bar, in the same color. */}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-[2px] bottom-[2px] h-[3px] overflow-hidden rounded-full bg-slate-950/70"
                  >
                    <span
                      className="block h-full"
                      style={{ width: `${w}%`, backgroundColor: weightColor(w) }}
                    />
                  </span>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <label htmlFor="sz-cat-weight" className="text-xs text-content-muted">
          Peso
        </label>
        <input
          id="sz-cat-weight"
          type="range"
          min={0}
          max={100}
          step={1}
          value={weight}
          onChange={(e) => setWeight(Number(e.target.value))}
          className="flex-1"
          style={{ accentColor: hex }}
        />
        <input
          type="number"
          min={0}
          max={100}
          value={weight}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) setWeight(Math.max(0, Math.min(100, Math.round(n))));
          }}
          aria-label="Peso (0 a 100)"
          className="w-14 rounded-md border border-border bg-surface px-1.5 py-0.5 text-right text-sm tabular-nums"
        />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setWeight(c)}
            aria-pressed={weight === c}
            className={cn(
              'rounded-md border px-2 py-0.5 text-xs tabular-nums',
              weight === c
                ? 'border-content bg-surface-hover text-content'
                : 'border-border text-content-muted hover:bg-surface-hover',
            )}
          >
            {c}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onApplyAll(weight)}
          className="ml-auto rounded-md border px-2 py-1 text-xs font-medium text-content hover:bg-surface-hover"
          style={{ borderColor: hex }}
        >
          Toda la categoría al {weight}%
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-content-muted">
        Peso = {meaning}. Clic o arrastre en una mano: le pone el peso solo a sus combos de la
        categoría · clic derecho: 0 · Alt+clic: restaurar.
      </p>

      <div className="mt-3 border-t border-border pt-2">
        <p className="mb-1 text-xs text-content-muted">Color de la fila (la ✓ y el círculo):</p>
        <div className="flex flex-wrap gap-1">
          {ROW_COLOR_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onColor(k)}
              aria-pressed={color === k}
              title={ROW_COLORS[k].label}
              aria-label={`Color ${ROW_COLORS[k].label}`}
              className={cn(
                'h-6 w-6 rounded-md border-2',
                color === k ? 'border-content' : 'border-transparent',
              )}
              style={{ backgroundColor: ROW_COLORS[k].hex }}
            />
          ))}
          <button
            type="button"
            onClick={() => onColor(null)}
            aria-pressed={color === null}
            className={cn(
              'rounded-md border px-2 text-xs',
              color === null
                ? 'border-content text-content'
                : 'border-border text-content-muted hover:bg-surface-hover',
            )}
          >
            Sin color
          </button>
        </div>
      </div>

      <RowSuitFilter label={label} rule={rule} onApply={onRule} />
    </div>
  );
}
