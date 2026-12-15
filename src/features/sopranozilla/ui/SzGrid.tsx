// 13×13 grid for Sopranozilla (D2: own component, RangeGrid/RangeCell are not
// touched). Amber = share of the class that continues, grey = in range but
// not continuing, dark = out of range. A selected table row highlights its
// hands and dims the rest; a hand set by hand to a weight the table would not
// give it gets a sky corner (D153).

import { memo, useEffect, useRef, type PointerEvent } from 'react';
import { cn } from '@/lib/cn';
import { categoryOf } from '@/utils/handUtils';
import type { HandCategory, HandNotation } from '@/types/poker';
import type { GridCell } from './viewModel';
import type { VbCell } from './valueBluff';
import { VB_COLORS } from './valueBluff';
import { handEquityColor } from './equityColors';

const AMBER = 'rgb(245 158 11)';
/** The part that re-raises all-in (D135), like a solver's raise color. */
const ROSE = 'rgb(244 63 94)';
const GREY = 'rgb(148 163 184 / 0.45)';
/** «Valor / Farol»: the part of the range not shown (folded), barely there. */
const FAINT = 'rgb(148 163 184 / 0.14)';

/** «Rango preflop» (D157): each hand type in its own color, pale when out of the range. */
const TYPE_RGB: Record<HandCategory, string> = {
  pair: '59 130 246',
  suited: '250 204 21',
  offsuit: '239 68 68',
};

const EMPTY_BG: Record<HandCategory, string> = {
  pair: 'bg-cell-empty-pair',
  suited: 'bg-cell-empty-suited',
  offsuit: 'bg-cell-empty-offsuit',
};

type CellProps = {
  hand: HandNotation;
  live: number;
  inRange: number;
  follows: number;
  highlighted: boolean | null;
  /** Part of the class in the selected table row (null = no row selected). */
  categoryShare: number | null;
  overridden: boolean;
  /** Its 4×4 suit picker is open. */
  open: boolean;
  /** Share of the class that re-raises all-in (inside `follows`). */
  shove: number;
  /** «Valor / Farol» (D140): the shown part split by group; null = normal colors. */
  vbValue: number | null;
  vbTie: number;
  vbBluff: number;
  /** «Equity matrix» (D145): the hand's equity vs Hero (null = off, NaN = not in range). */
  eqVal: number | null;
  /** Highlight in a pie color instead of violet (D150: hovering a pie slice). */
  ringHex: string | null;
  /** Colors by hand type (pairs / suited / offsuit) instead of amber (D157). */
  typed: boolean;
};

const Cell = memo(function Cell({
  hand,
  live,
  inRange,
  follows,
  highlighted,
  categoryShare,
  overridden,
  open,
  shove,
  vbValue,
  vbTie,
  vbBluff,
  eqVal,
  ringHex,
  typed,
}: CellProps) {
  const f = Math.round(follows * 1000) / 10;
  const r = Math.round(inRange * 1000) / 10;
  const s = Math.min(f, Math.round(shove * 1000) / 10);
  let background: string | undefined;
  const kind = categoryOf(hand);
  const typeColor = typed ? TYPE_RGB[kind] : null;
  const matrix = eqVal !== null;
  const eqShown = matrix && Number.isFinite(eqVal);
  if (eqShown) {
    background = `linear-gradient(${handEquityColor(eqVal)}, ${handEquityColor(eqVal)})`;
  } else if (matrix) {
    background = undefined;
  } else if (live > 0 && r > 0 && vbValue !== null) {
    const v = Math.round(vbValue * 1000) / 10;
    const t = v + Math.round(vbTie * 1000) / 10;
    const b = Math.min(t + Math.round(vbBluff * 1000) / 10, 100);
    background = `linear-gradient(to right, ${VB_COLORS.value} 0 ${v}%, ${VB_COLORS.tie} ${v}% ${t}%, ${VB_COLORS.bluff} ${t}% ${b}%, ${FAINT} ${b}% ${Math.max(b, r)}%, transparent ${Math.max(b, r)}% 100%)`;
  } else if (typeColor) {
    if (live > 0 && r > 0) {
      background = `linear-gradient(to right, rgb(${typeColor}) 0 ${r}%, transparent ${r}% 100%)`;
    }
  } else if (live > 0 && r > 0) {
    background = `linear-gradient(to right, ${ROSE} 0 ${s}%, ${AMBER} ${s}% ${f}%, ${GREY} ${f}% ${r}%, transparent ${r}% 100%)`;
  }
  return (
    <button
      type="button"
      data-hand={hand}
      disabled={live === 0}
      aria-label={`${hand}: ${(inRange * 100).toFixed(0)}% en rango, ${(follows * 100).toFixed(0)}% sigue${overridden ? ', peso puesto a mano' : ''}`}
      className={cn(
        'relative flex aspect-square min-w-0 items-center justify-center rounded-[3px] text-[10px] font-medium leading-none transition-opacity sm:text-[11px]',
        !typeColor && EMPTY_BG[kind],
        // Dark text on amber (white on amber is hard to read); white on the grey
        // "in range" part; muted on empty cells. The equity matrix: dark text
        // on its colors, blank cells (not in the range) faded out.
        eqShown
          ? 'flex-col font-semibold text-slate-950'
          : typeColor
            ? inRange >= 0.5
              ? kind === 'suited'
                ? 'font-semibold text-slate-950'
                : 'font-semibold text-white'
              : 'text-content-muted'
          : matrix
            ? 'text-content-muted opacity-40'
            : follows >= 0.5
              ? 'font-semibold text-slate-950'
              : inRange > 0
                ? 'text-white'
                : 'text-content-muted',
        // Selected table row: its hands get a violet frame, the rest fade out.
        highlighted === false && 'opacity-15',
        highlighted === true && !ringHex && 'ring-2 ring-inset ring-violet-400',
        live === 0 && 'cursor-not-allowed opacity-20 line-through',
        open && 'outline outline-2 outline-offset-1 outline-amber-400',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-light',
      )}
      style={{
        ...(background ? { backgroundImage: background } : {}),
        ...(typeColor ? { backgroundColor: `rgb(${typeColor} / 0.16)` } : {}),
        ...(highlighted === true && ringHex ? { boxShadow: `inset 0 0 0 2px ${ringHex}` } : {}),
      }}
    >
      <span
        className={cn(
          'pointer-events-none',
          !matrix && follows < 0.5 && inRange > 0 && 'drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]',
        )}
      >
        {hand}
      </span>
      {eqShown && (
        <span className="pointer-events-none text-[7px] font-medium leading-none tabular-nums sm:text-[8px]">
          {(eqVal * 100).toFixed(2)}
        </span>
      )}
      {overridden && (
        // D153: weight set by hand that the table rows would not give. A
        // corner, not a frame: the violet / pie frames stay readable.
        <span
          aria-hidden
          className="pointer-events-none absolute right-0 top-0 h-[9px] w-[9px] rounded-tr-[3px] bg-sky-400"
          style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }}
        />
      )}
      {highlighted === true && categoryShare !== null && (
        // How much of the class the category explains (e.g. 2 of 4 combos).
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute bottom-[2px] left-[2px] h-[3px] rounded-full',
            !ringHex && 'bg-violet-400',
          )}
          style={{
            width: `calc(${Math.round(categoryShare * 100)}% - 4px)`,
            ...(ringHex ? { backgroundColor: ringHex } : {}),
          }}
        />
      )}
    </button>
  );
});

/** Left click / drag paints, right click removes (weight 0), Alt restores. */
export type PaintStroke = 'paint' | 'remove' | 'restore';

type SzGridProps = {
  cells: GridCell[];
  /** Read-only grid (the filter builder preview). */
  readOnly?: boolean;
  onPaint: (hand: HandNotation, stroke: PaintStroke) => void;
  /** Before the first cell of a stroke (a click, a drag, a key): one undo step. */
  onStrokeStart?: () => void;
  onHover: (hand: HandNotation | null) => void;
  /** Shift + click: open that class's 4×4 suit picker. */
  onOpen: (hand: HandNotation) => void;
  openHand: HandNotation | null;
  /** «Valor / Farol» (D140): per-hand groups; the grid is read-only meanwhile. */
  vb?: ReadonlyMap<HandNotation, VbCell> | null;
  /** «Equity matrix» (D145): per-hand villain equity vs Hero; the grid is read-only. */
  eqMatrix?: ReadonlyMap<HandNotation, number> | null;
  /** Color of the highlighted hands (a hovered pie slice); default violet. */
  highlightHex?: string | null;
  /** «Rango preflop» (D157): colors by hand type. */
  byType?: boolean;
  /**
   * D163: the filtered grid is for looking, like the reference tool — a click
   * opens the hand's suits; painting needs the «Pintar» toggle.
   */
  viewOnly?: boolean;
};

function handAt(e: PointerEvent<HTMLDivElement>): HandNotation | null {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-hand]');
  return el?.dataset.hand ?? null;
}

function strokeOf(e: { button?: number; altKey: boolean }): PaintStroke {
  if (e.button === 2) return 'remove';
  return e.altKey ? 'restore' : 'paint';
}

export function SzGrid({
  cells,
  readOnly = false,
  onPaint,
  onStrokeStart,
  onHover,
  onOpen,
  openHand,
  vb = null,
  eqMatrix = null,
  highlightHex = null,
  byType = false,
  viewOnly = false,
}: SzGridProps) {
  const painting = useRef<{ stroke: PaintStroke } | null>(null);

  useEffect(() => {
    const stop = () => {
      painting.current = null;
    };
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);

  return (
    <div
      role="group"
      aria-label="Rango del villano, 13 por 13"
      // The page grid (anchors the floating suit picker); not the builder preview.
      data-sz-grid={readOnly ? undefined : ''}
      className={cn(
        'grid gap-[2px] select-none',
        !readOnly && (viewOnly ? 'cursor-pointer' : 'cursor-crosshair'),
      )}
      style={{ gridTemplateColumns: 'repeat(13, minmax(0, 1fr))' }}
      onPointerDown={(e) => {
        const hand = handAt(e);
        if (readOnly || !hand) return;
        if ((e.shiftKey || viewOnly) && e.button === 0) {
          onOpen(hand);
          return;
        }
        if (viewOnly) return;
        const stroke = strokeOf(e);
        painting.current = { stroke };
        onStrokeStart?.();
        onPaint(hand, stroke);
      }}
      onPointerOver={(e) => {
        const hand = handAt(e);
        // Over the 2px gaps there is no hand: keep the last one (clearing it
        // made the panels under the grid jump). Leaving the grid clears it.
        if (!hand) return;
        onHover(hand);
        if (painting.current) onPaint(hand, painting.current.stroke);
      }}
      onPointerLeave={() => onHover(null)}
      onContextMenu={(e) => {
        if (!readOnly) e.preventDefault();
      }}
      onKeyDown={(e) => {
        if (readOnly || (e.key !== 'Enter' && e.key !== ' ')) return;
        const hand = (e.target as HTMLElement).dataset.hand;
        if (!hand) return;
        e.preventDefault();
        if (e.shiftKey || viewOnly) {
          onOpen(hand);
          return;
        }
        onStrokeStart?.();
        onPaint(hand, e.altKey ? 'restore' : 'paint');
      }}
    >
      {cells.map((c) => (
        <Cell
          key={c.hand}
          hand={c.hand}
          live={c.live}
          inRange={c.inRange}
          follows={c.follows}
          categoryShare={c.categoryShare}
          // «Valor / Farol» is a reading view: no row highlight (it dimmed the
          // rest of the grid) and no «painted by hand» frames.
          highlighted={vb || eqMatrix ? null : c.highlighted}
          overridden={vb || eqMatrix ? false : c.overridden}
          open={c.hand === openHand}
          shove={c.shove}
          vbValue={vb ? (vb.get(c.hand)?.value ?? 0) : null}
          vbTie={vb?.get(c.hand)?.tie ?? 0}
          vbBluff={vb?.get(c.hand)?.bluff ?? 0}
          eqVal={eqMatrix ? (eqMatrix.get(c.hand) ?? Number.NaN) : null}
          ringHex={vb || eqMatrix ? null : highlightHex}
          typed={byType && !vb && !eqMatrix}
        />
      ))}
    </div>
  );
}

/** One line under the grid: what its colors and marks mean (D153). */
/** The legend of the «Rango preflop» grid (D157). */
export function TypeLegend() {
  const sw = (rgb: string) => (
    <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: `rgb(${rgb})` }} />
  );
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-content-muted">
      <span className="inline-flex items-center gap-1">{sw(TYPE_RGB.pair)} pares</span>
      <span className="inline-flex items-center gap-1">{sw(TYPE_RGB.suited)} suited</span>
      <span className="inline-flex items-center gap-1">{sw(TYPE_RGB.offsuit)} offsuit</span>
      <span>claro = fuera del rango · el ancho = peso</span>
    </p>
  );
}

export function GridLegend({
  shove = false,
  rowLabel = null,
}: {
  /** A raise row: the all-in part shows in rose. */
  shove?: boolean;
  /** Selected table row: its hands get a violet frame. */
  rowLabel?: string | null;
}) {
  const sw = (bg: string) => (
    <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: bg }} />
  );
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-content-muted">
      <span className="inline-flex items-center gap-1">
        {sw(AMBER)} sigue <span className="opacity-70">(el ancho = %)</span>
      </span>
      <span className="inline-flex items-center gap-1">{sw(GREY)} en rango, foldea</span>
      {shove && <span className="inline-flex items-center gap-1">{sw(ROSE)} all-in</span>}
      <span
        className="inline-flex items-center gap-1"
        title="La pintaste a un peso distinto del que le da la tabla: los ✓ / ✗ y pesos de las filas ya no la mueven. Alt+clic la devuelve a la tabla."
      >
        <span
          aria-hidden
          className="relative inline-block h-2.5 w-2.5 rounded-sm bg-cell-empty-offsuit"
        >
          <span
            className="absolute right-0 top-0 h-[7px] w-[7px] bg-sky-400"
            style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }}
          />
        </span>
        peso puesto a mano
      </span>
      {rowLabel && (
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden
            className="inline-block h-2.5 w-2.5 rounded-sm ring-2 ring-inset ring-violet-400"
          />
          «{rowLabel}»
        </span>
      )}
    </p>
  );
}
