// Above the grid: WHAT the grid edits (the continuation of the edited EV row,
// or the range the street starts with), the brush weight, import / export and
// the mouse legend. Building the range (①) the grid always paints; filtering
// (②) it is for looking and paints only with «Pintar» on (D163, supersedes
// D112 there). The grid paints whole hands; a category's combos are edited in
// its window (D160).

import {
  ArrowLeftRight,
  CircleHelp,
  Download,
  Grid3x3,
  Paintbrush,
  Scale,
  Undo2,
  Upload,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Street } from '../engine/equity';
import type { GridTarget } from '../store/analyzerStore';
import { Tip } from './Tip';

const CHIPS = [0, 25, 50, 75, 100] as const;
const STREET_LABEL: Record<Street, string> = { flop: 'flop', turn: 'turn', river: 'river' };

type Props = {
  street: Street;
  target: GridTarget;
  onTarget: (t: GridTarget) => void;
  /** The EV row being edited ("Bet 33%"). */
  rowLabel: string;
  brush: number;
  onBrush: (w: number) => void;
  /** D163: in ② the grid paints only with this on. */
  paintOn: boolean;
  onPaintOn: (on: boolean) => void;
  /** Turn / river start range fixed by hand (no longer follows the previous street). */
  startFixed: boolean;
  onUnfix: () => void;
  onImport: () => void;
  onExport: () => void;
  /** The selected table row ("Top pair"): the brush is limited to it. */
  canUndo: boolean;
  onUndo: () => void;
  /** «Inv» (D132): the grid shows what does NOT pass the row. */
  inverted: boolean;
  onToggleInverse: () => void;
  /** Weighted combos of the inverse, and whether it chains (the row is the played one). */
  inverseCombos: number;
  rowIsPlayed: boolean;
  /** "turn" / "river"; null on the river (nothing comes after). */
  nextStreet: string | null;
  /** D135: what the colors mean when the row filters another row's range. */
  baseHint: string | null;
  /** «Valor / Farol» (D140): the grid colors the range by what it does vs Hero. */
  vb: boolean;
  onToggleVb: () => void;
  /** «Equity matrix» (D145): each hand colored by its equity vs Hero's hand. */
  eqMatrix: boolean;
  onToggleEqMatrix: () => void;
  /** D159: a ✓ / ✗ just switched the grid from the start range to the filter. */
  switchedNote?: boolean;
};

export function GridEditBar(p: Props) {
  const startLabel =
    p.street === 'flop' ? 'Rango preflop' : `Rango al empezar el ${STREET_LABEL[p.street]}`;
  // D159: the two jobs read as steps — first the range, then the filter.
  const options: { value: GridTarget; label: string; title: string }[] = [
    {
      value: 'start',
      label: `① ${startLabel}`,
      title:
        p.street === 'flop'
          ? 'Paso 1: arma el rango con el que el villano llega al flop (barra de %, botones o pintando).'
          : `Paso 1: agrega o quita manos del rango con el que el villano llega al ${STREET_LABEL[p.street]}.`,
    },
    {
      value: 'row',
      label: `② Filtrar «${p.rowLabel}»`,
      title: `Paso 2: qué parte del rango sigue después de «${p.rowLabel}» (lo que marcas ✓ en la tabla). No agrega manos. Marcar un ✓ te trae aquí solo.`,
    },
  ];

  return (
    <div className="mb-2 rounded-xl border border-border bg-surface/40 p-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-content-muted">El grid edita</span>
        <div role="radiogroup" aria-label="Qué edita el grid" className="flex flex-wrap gap-1">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={p.target === o.value}
              title={o.title}
              onClick={() => p.onTarget(o.value)}
              className={cn(
                'rounded-md border px-2 py-1 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light',
                p.target === o.value
                  ? 'border-sky-500 bg-sky-500/15 text-content'
                  : 'border-border text-content-muted hover:bg-surface-hover hover:text-content',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        {p.target === 'row' && (
          <button
            type="button"
            aria-pressed={p.inverted}
            onClick={p.onToggleInverse}
            title={`Inverso (como «Inv» en Flopzilla): muestra lo que NO sigue en «${p.rowLabel}». Si está en la línea, eso es lo que pasa a la siguiente calle (ej. el rango con el que el villano checkea).`}
            className={cn(
              'flex items-center gap-1 rounded-md border px-2 py-1 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light',
              p.inverted
                ? 'border-rose-500 bg-rose-500 text-white'
                : 'border-border text-content-muted hover:bg-surface-hover hover:text-content',
            )}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" /> Inv
          </button>
        )}
        <button
          type="button"
          aria-pressed={p.vb}
          onClick={p.onToggleVb}
          title={
            p.street === 'river'
              ? 'Rojo = te gana, verde = le ganas, gris = empate. Si el villano apuesta: valor / farol; si apuestas tú: lo que te paga y te gana / te paga y pierde. El grid no se edita mientras está activo.'
              : 'Por tu equity contra cada combo: rojo = te va ganando, verde = vas ganando, gris = disputada. El grid no se edita mientras está activo.'
          }
          className={cn(
            'flex items-center gap-1 rounded-md border px-2 py-1 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light',
            p.vb
              ? 'border-emerald-500/70 bg-emerald-500/15 text-content'
              : 'border-border text-content-muted hover:bg-surface-hover hover:text-content',
          )}
        >
          <Scale className="h-3.5 w-3.5" /> Valor / Farol
        </button>
        <button
          type="button"
          aria-pressed={p.eqMatrix}
          onClick={p.onToggleEqMatrix}
          title="Equity matrix: cada mano del rango con su equity contra tu mano, en colores (rojo = poca, amarillo = 50 %, verde = mucha). El grid no se edita mientras está activo."
          className={cn(
            'flex items-center gap-1 rounded-md border px-2 py-1 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light',
            p.eqMatrix
              ? 'border-amber-500/70 bg-amber-500/15 text-content'
              : 'border-border text-content-muted hover:bg-surface-hover hover:text-content',
          )}
        >
          <Grid3x3 className="h-3.5 w-3.5" /> Equity matrix
        </button>
        <span className="ml-auto flex gap-1">
          <button
            type="button"
            onClick={p.onUndo}
            disabled={!p.canUndo}
            title="Deshacer la última edición (Ctrl+Z)"
            aria-label="Deshacer"
            className="flex items-center gap-1 rounded-md border border-border p-1 text-content-muted hover:bg-surface-hover hover:text-content disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={p.onImport}
            title={`Importar: pegar un rango para el ${STREET_LABEL[p.street]}`}
            aria-label="Importar"
            className="flex items-center gap-1 rounded-md border border-border p-1 text-content-muted hover:bg-surface-hover hover:text-content"
          >
            <Upload className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={p.onExport}
            title={`Exportar el rango del ${STREET_LABEL[p.street]}`}
            aria-label="Exportar"
            className="flex items-center gap-1 rounded-md border border-border p-1 text-content-muted hover:bg-surface-hover hover:text-content"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>

      {p.switchedNote && (
        <p role="status" className="mt-2 rounded-md bg-sky-500/10 px-2 py-1 text-sky-700 dark:text-sky-300">
          Marcaste en la tabla: el grid pasó a <b>② Filtrar «{p.rowLabel}»</b>. Tu rango quedó
          guardado; vuelve a ① para cambiarlo.
        </p>
      )}
      {p.target === 'row' && p.inverted && (
        <p
          role="note"
          className="mt-2 rounded-md bg-rose-500/10 px-2 py-1 text-rose-700 dark:text-rose-300"
        >
          <b>Inverso:</b> el grid muestra lo que <b>no</b> sigue en «{p.rowLabel}» (
          <span className="tabular-nums">{p.inverseCombos.toFixed(2)}</span> combos).{' '}
          {p.nextStreet === null
            ? null
            : p.rowIsPlayed
              ? `Esto es lo que pasa al ${p.nextStreet}.`
              : `Para que pase al ${p.nextStreet}, toca «Usar en la línea» en «${p.rowLabel}».`}{' '}
          Lo que pintas es lo que ves; la tabla sigue marcando lo que sí sigue.
        </p>
      )}
      {p.target === 'start' && p.startFixed && (
        <p role="note" className="mt-2 text-sky-700 dark:text-sky-300">
          El rango del {STREET_LABEL[p.street]} está fijado a mano: ya no sigue lo que filtres en la
          calle anterior.{' '}
          <button type="button" onClick={p.onUnfix} className="underline hover:no-underline">
            Volver al encadenado
          </button>
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {p.target === 'row' ? (
          <button
            type="button"
            aria-pressed={p.paintOn}
            onClick={() => p.onPaintOn(!p.paintOn)}
            title={
              p.paintOn
                ? 'Pincel activo: clic o arrastre en el grid pinta. Clic aquí para volver a solo mirar.'
                : 'El grid solo se mira (clic = ver los palos de la mano). Activa el pincel para pintar.'
            }
            className={cn(
              'flex items-center gap-1 rounded-md border px-1.5 py-0.5',
              p.paintOn
                ? 'border-sky-500 bg-sky-500/15 text-content'
                : 'border-border text-content-muted hover:bg-surface-hover',
            )}
          >
            <Paintbrush className="h-3.5 w-3.5 text-sky-500" />
            {p.paintOn ? 'Pintando: qué % de la mano sigue' : 'Pintar'}
          </button>
        ) : (
          <span className="flex items-center gap-1 text-content-muted">
            <Paintbrush className="h-3.5 w-3.5 text-sky-500" />
            Pincel (peso de la mano)
          </span>
        )}
        <span className="flex items-center gap-1 text-content-muted">
          <Tip
            text={
              p.target === 'row' && !p.paintOn
                ? 'Clic en una mano: ver y editar sus palos · Activa «Pintar» para pintar manos enteras'
                : `Clic o arrastre: pintar · Clic derecho: quitar${p.target === 'row' ? ' · Alt+clic: restaurar' : ''} · Shift+clic: ver palos`
            }
          >
            {(describedBy) => (
              <span
                tabIndex={0}
                aria-describedby={describedBy}
                aria-label="Cómo se usa el pincel"
                className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light"
              >
                <CircleHelp className="h-3.5 w-3.5" />
              </span>
            )}
          </Tip>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={p.brush}
          onChange={(e) => p.onBrush(Number(e.target.value))}
          aria-label="Peso del pincel"
          className="min-w-[6rem] flex-1 accent-sky-500"
        />
        <span className="w-8 text-right tabular-nums text-content">{p.brush}%</span>
        <div className="flex gap-1">
          {CHIPS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={p.brush === c}
              onClick={() => p.onBrush(c)}
              className={cn(
                'rounded-md border px-1.5 py-0.5 tabular-nums',
                p.brush === c
                  ? 'border-sky-500 bg-sky-500/15 text-content'
                  : 'border-border text-content-muted hover:bg-surface-hover',
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      {p.target === 'row' && p.baseHint && (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-content-muted">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-slate-400/60" /> gris
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-amber-500" /> ámbar
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-rose-500" /> rojo
          </span>
          <span className="basis-full">{p.baseHint}</span>
        </p>
      )}
    </div>
  );
}
