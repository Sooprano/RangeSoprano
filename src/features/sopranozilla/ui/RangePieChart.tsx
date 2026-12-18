// The range pie (D150): what continues in the edited row by color, and what
// folds (grey). Hovering a slice or its % in the legend lights those hands up
// in the grid.

import { cn } from '@/lib/cn';
import { combos as fmtCombos, pct } from './format';
import { pieArcs, sliceHex, sliceLabel, type PieSliceKey, type RangePie } from './rangePie';

/** Under the grid: circle and legend side by side. */
const SIZE = 180;
/**
 * Its own column on a wide screen (D174): drawn at this size and scaled to
 * fill the column (about ¾ of the grid, as in the reference tool), legend
 * below with % and combos (D175).
 */
const BIG = 300;

/** Inside a slice: 39 or 165.5, not 39.00 (D175). */
function shortCombos(n: number): string {
  return String(Number(n.toFixed(1)));
}

function arcPath(from: number, to: number, r: number, C: number): string {
  // Angles in turns (0..1), clockwise from 12 o'clock.
  const pt = (t: number) => {
    const a = 2 * Math.PI * t - Math.PI / 2;
    return `${(C + r * Math.cos(a)).toFixed(3)} ${(C + r * Math.sin(a)).toFixed(3)}`;
  };
  const large = to - from > 0.5 ? 1 : 0;
  return `M ${C} ${C} L ${pt(from)} A ${r} ${r} 0 ${large} 1 ${pt(to)} Z`;
}

type Props = {
  pie: RangePie;
  /** What the pie is about, e.g. «Lo que sigue en «Call»». */
  title: string;
  hovered: PieSliceKey | null;
  onHover: (key: PieSliceKey | null) => void;
  /** Its own column (D174): a bigger circle with the legend below it. */
  big?: boolean;
};

export function RangePieChart({ pie, title, hovered, onHover, big = false }: Props) {
  if (pie.total <= 0) return null;
  const arcs = pieArcs(pie.slices);
  const size = big ? BIG : SIZE;
  const C = size / 2;
  const R = C - 2;
  return (
    <div className={cn('rounded-xl border border-border bg-surface/40 p-3', !big && 'mt-3')}>
      <p className="mb-2 text-[11px] text-content-muted">
        {title}: <span className="text-content">por fuerza de mano</span> · gris oscuro = foldea
      </p>
      <div className={cn('flex gap-2', big ? 'flex-col items-center gap-3' : 'items-center')}>
        <svg
          {...(big ? { width: '100%' } : { width: size, height: size })}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`${title}: ${arcs.map((a) => `${sliceLabel(a.key)} ${pct(a.share)}`).join(', ')}`}
          className={cn('shrink-0', big && 'h-auto max-w-[22rem]')}
          onMouseLeave={() => onHover(null)}
        >
          {arcs.map((a) =>
            a.share >= 0.9999 ? (
              <circle
                key={a.key}
                cx={C}
                cy={C}
                r={R}
                fill={sliceHex(a.key)}
                onMouseEnter={() => onHover(a.key)}
              />
            ) : (
              <path
                key={a.key}
                d={arcPath(a.from, a.to, R, C)}
                fill={sliceHex(a.key)}
                stroke="rgb(15 23 42 / 0.6)"
                strokeWidth={hovered === a.key ? 2 : 0.75}
                opacity={hovered !== null && hovered !== a.key ? 0.45 : 1}
                onMouseEnter={() => onHover(a.key)}
                className="cursor-pointer transition-opacity"
              />
            ),
          )}
          {arcs
            .filter((a) => a.share >= 0.08)
            .map((a) => {
              const mid = 2 * Math.PI * ((a.from + a.to) / 2) - Math.PI / 2;
              const r = a.share >= 0.9999 ? 0 : R * 0.64;
              return (
                <text
                  key={`t-${a.key}`}
                  x={C + r * Math.cos(mid)}
                  y={C + r * Math.sin(mid)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  dy={big ? '-0.5em' : undefined}
                  className={cn(
                    'pointer-events-none fill-white font-semibold tabular-nums',
                    big ? 'text-[15px]' : 'text-[12px]',
                  )}
                  style={{ paintOrder: 'stroke', stroke: 'rgb(0 0 0 / 0.55)', strokeWidth: 2 }}
                >
                  {Math.round(a.share * 100)}%
                  {/* Big circle: the slice's combos under its % (D175). */}
                  {big && (
                    <tspan
                      x={C + r * Math.cos(mid)}
                      dy="1.15em"
                      className="text-[11px] font-medium"
                    >
                      {shortCombos(a.combos)}c
                    </tspan>
                  )}
                </text>
              );
            })}
        </svg>
        <ul
          className={cn(
            'min-w-0 leading-tight',
            big ? 'w-full max-w-[22rem] text-[12px]' : 'flex-1 text-[10px]',
          )}
        >
          {arcs.map((a) => (
            <li key={a.key}>
              <button
                type="button"
                onMouseEnter={() => onHover(a.key)}
                onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(a.key)}
                onBlur={() => onHover(null)}
                title={`${sliceLabel(a.key)}: ${fmtCombos(a.combos)} combos`}
                className={cn(
                  'flex w-full items-center gap-1 rounded px-1 py-[3px] text-left tabular-nums hover:bg-surface-hover',
                  hovered === a.key && 'bg-surface-hover ring-1 ring-inset ring-border',
                )}
              >
                <span
                  aria-hidden
                  className={cn('shrink-0 rounded-sm', big ? 'h-2.5 w-2.5' : 'h-2 w-2')}
                  style={{ backgroundColor: sliceHex(a.key) }}
                />
                <span className="truncate text-content-muted">{sliceLabel(a.key)}</span>
                <span className="ml-auto text-content">{pct(a.share)}</span>
                <span className={cn('text-right text-content-muted', big ? 'w-11' : 'w-10')}>
                  {fmtCombos(a.combos)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
