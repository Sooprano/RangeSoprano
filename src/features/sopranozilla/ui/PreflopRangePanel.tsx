// Preflop range selector under the grid in «Rango preflop» mode (D157), laid
// out like the range tool players already know: quick groups, a two-handle
// bar along the hand order (right handle fills from the best equity down,
// left handle takes the best hands out — e.g. what 3-bets), the combo count
// and the range as text. Everything paints with the brush weight.

import { useState } from 'react';
import type { HandNotation } from '@/types/poker';
import { cn } from '@/lib/cn';
import { COMBO_COUNT, type ComboWeights } from '../engine/combos';
import {
  groupHands,
  handsByPercent,
  weightsOfHands,
  type PreflopGroup,
} from '../engine/preflopSelect';
import { exportRange } from '../engine/rangeExport';
import { parseRangeText } from '../engine/rangeText';

type Props = {
  /** The villain's preflop range as weights (0..1). */
  weights: ComboWeights;
  /** Brush weight (%): what the bar and the buttons fill with. */
  brush: number;
  /** One undo step; calls with the same key in a row are one step (a drag). */
  onCheckpoint: (key?: string) => void;
  /** Replaces the whole preflop range. */
  onReplace: (weights: ComboWeights) => void;
  /** Adds these classes at the brush weight. */
  onAdd: (hands: readonly HandNotation[]) => void;
};

const GROUPS: { id: PreflopGroup; label: string; title: string }[] = [
  { id: 'all', label: 'All', title: 'Todas las manos' },
  { id: 'pocket', label: 'Pocket', title: 'Todos los pares' },
  { id: 'broadway', label: 'Broadway', title: 'Las dos cartas T o más (incluye TT+)' },
  { id: 'suited', label: 'Suited', title: 'Todas las suited' },
];

const pctText = (x: number) => `${(Math.round(x * 10) / 10).toFixed(1)}%`;

function sumOf(w: ComboWeights): number {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i] ?? 0;
  return s;
}

export function PreflopRangePanel({ weights, brush, onCheckpoint, onReplace, onAdd }: Props) {
  const combos = sumOf(weights);
  const share = (combos / COMBO_COUNT) * 100;
  // The bar remembers where the user left it; it starts at the range's size.
  const [bar, setBar] = useState(() => ({ lo: 0, hi: Math.round(share * 10) / 10 }));
  const text = exportRange(weights, 'flopzilla');
  const [draft, setDraft] = useState<string | null>(null);
  const [textError, setTextError] = useState(false);

  const applyBar = (lo: number, hi: number) => {
    setBar({ lo, hi });
    onCheckpoint('preflop-bar');
    onReplace(weightsOfHands(handsByPercent(lo, hi), brush));
  };

  const commitText = () => {
    if (draft === null || draft === text) {
      setDraft(null);
      return;
    }
    const parsed = parseRangeText(draft);
    if (parsed.errors.length > 0 && sumOf(parsed.weights) === 0) {
      setTextError(true);
      return;
    }
    onCheckpoint();
    onReplace(parsed.weights);
    setDraft(null);
    setTextError(false);
  };

  const btn =
    'rounded-md border border-emerald-600/60 bg-emerald-600/15 px-2 py-1 font-semibold text-content hover:bg-emerald-600/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light';

  return (
    <div className="mt-2 rounded-xl border border-border bg-surface/40 p-2.5 text-xs">
      <p className="mb-1 text-center text-content-muted">
        <span className="tabular-nums text-content">{combos.toFixed(combos % 1 ? 1 : 0)}</span>{' '}
        combos en el rango preflop · <span className="tabular-nums">{pctText(share)}</span>
      </p>

      <div className="flex items-center gap-2">
        <div className="sz-dual flex-1">
          <div
            aria-hidden
            className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-border"
          />
          <div
            aria-hidden
            className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-emerald-500"
            style={{ left: `${bar.lo}%`, width: `${Math.max(0, bar.hi - bar.lo)}%` }}
          />
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={bar.lo}
            aria-label="Desde (quita las mejores manos)"
            title="Desde: quita las mejores manos (ej.: lo que va a 3bet)"
            className="sz-dual-lo"
            onChange={(e) => applyBar(Math.min(Number(e.target.value), bar.hi), bar.hi)}
          />
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={bar.hi}
            aria-label="Hasta (llena desde la mejor equity)"
            title="Hasta: llena desde la mejor equity hacia abajo"
            className="sz-dual-hi"
            onChange={(e) => applyBar(bar.lo, Math.max(Number(e.target.value), bar.lo))}
          />
        </div>
        <label className="flex items-center gap-0.5 rounded-md border border-border px-1">
          <input
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={bar.hi}
            aria-label="Hasta (%)"
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) applyBar(bar.lo, Math.min(100, Math.max(v, bar.lo)));
            }}
            className="w-12 bg-transparent py-0.5 text-right tabular-nums text-content outline-none"
          />
          <span className="text-content-muted">%</span>
        </label>
      </div>
      <div className="relative mb-2 h-4 tabular-nums">
        <span
          className="absolute -translate-x-1/2 text-rose-400"
          style={{ left: `${Math.min(Math.max(bar.lo, 5), 90)}%` }}
        >
          {pctText(bar.lo)}
        </span>
        <span
          className="absolute -translate-x-1/2 text-sky-400"
          style={{ left: `${Math.min(Math.max(bar.hi, 10), 94)}%` }}
        >
          {bar.hi - bar.lo < 12 && bar.lo > 0 ? '' : pctText(bar.hi)}
        </span>
      </div>

      <div className="flex flex-wrap gap-1">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            title={`${g.title} (al ${brush} % del pincel)`}
            onClick={() => {
              onCheckpoint();
              onAdd(groupHands(g.id));
            }}
            className={btn}
          >
            {g.label}
          </button>
        ))}
        <button
          type="button"
          title="Vaciar el rango preflop"
          onClick={() => {
            onCheckpoint();
            setBar({ lo: 0, hi: 0 });
            onReplace(weightsOfHands([], 0));
          }}
          className={btn}
        >
          Clear
        </button>
      </div>

      <input
        type="text"
        spellCheck={false}
        value={draft ?? text}
        aria-label="Rango preflop en texto"
        title="El rango en texto. Puedes escribir o pegar uno y apretar Enter."
        onChange={(e) => {
          setDraft(e.target.value);
          setTextError(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitText();
          if (e.key === 'Escape') {
            setDraft(null);
            setTextError(false);
          }
        }}
        onBlur={commitText}
        className={cn(
          'mt-2 w-full rounded-md border bg-transparent px-2 py-1 font-mono text-[11px] text-content outline-none focus:border-accent-light',
          textError ? 'border-rose-500' : 'border-border',
        )}
      />
      {textError && <p className="mt-1 text-rose-400">No se pudo leer ese rango.</p>}
      <p className="mt-1 text-[11px] text-content-muted">
        Todo pinta al {brush} % (el peso del pincel, arriba). Clic en el grid suma o quita
        manos una por una.
      </p>
    </div>
  );
}
