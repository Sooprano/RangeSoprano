// «Árbol de líneas» (D167): the lines kept to compare, drawn as a tree —
// one column per street, a branch where two lines take different rows. Each
// node: the combos that reach the street, the pot and that street's EV; each
// line: its EV from the start of the street where the lines split. A click on
// a line (or a node) makes it the line on screen (D166).

import { useState } from 'react';
import { Flag, GitBranch, Plus, Star, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { ActionRow, LinePath } from '../engine/chain';
import type { Street } from '../engine/equity';
import type { LineEv, LineStreet } from '../engine/lines';
import { combos } from './format';
import { TONE_TEXT } from './tone';

const STREET_LABEL: Record<Street, string> = { flop: 'Flop', turn: 'Turn', river: 'River' };

export type TreeLine = {
  key: string;
  path: LinePath;
  /** Index in the kept lines; null for the line on screen when it is not kept. */
  savedIndex: number | null;
  current: boolean;
  streets: LineStreet[];
  ev: LineEv;
  /** A row of the line was removed («✕» on a size). */
  broken: boolean;
};

type Props = {
  lines: TreeLine[];
  /** First street where the lines differ: the EV of each line counts from there. */
  split: Street;
  streets: readonly Street[];
  /** Hero's rows (check + bets) per street, for «Nueva línea». */
  heroRows: Record<Street, readonly ActionRow[]>;
  current: LinePath;
  /** «Villano apuesta»: his bet (% of the pot) per street. */
  villainBetPcts: Partial<Record<Street, number>>;
  max: number;
  canAdd: boolean;
  onAnalyze: (path: LinePath, focus?: Street) => void;
  onAdd: (path: LinePath) => void;
  onRemove: (index: number) => void;
};

function signed(x: number, digits = 2): string {
  if (!Number.isFinite(x)) return '…';
  const s = x.toFixed(digits);
  return x > 0 ? `+${s}` : s;
}

/** EV in bb, or in % of the flop pot when the hand has no pot. */
function evText(x: number, unit: LineEv['unit']): string {
  if (!Number.isFinite(x)) return '…';
  return unit === 'bb' ? `${signed(x)} bb` : `${signed(x * 100, 1)}%`;
}

function evTone(x: number): string {
  if (!Number.isFinite(x)) return 'text-content-muted';
  return x < 0 ? TONE_TEXT.bad : TONE_TEXT.neutral;
}

/** «Bet 33%», or for «Villano apuesta» «Villano 66% → Call». */
function rowName(s: LineStreet, villainBetPct: number | undefined): string {
  const r = s.row;
  if (!r) return 'quitada';
  if (r.mode === 'villain') return `Villano ${villainBetPct ?? ''}% → ${r.label}`;
  return r.label;
}

function samePrefix(
  a: TreeLine | undefined,
  b: TreeLine,
  upTo: number,
  streets: readonly Street[],
) {
  if (!a) return false;
  return streets.slice(0, upTo + 1).every((s) => a.path[s] === b.path[s]);
}

export function LinesPanel(p: Props) {
  const evAt = (l: TreeLine) => {
    const i = l.ev.nodes.findIndex((n) => n.street === p.split);
    return i >= 0 ? (l.ev.nodes[i]?.restEv ?? Number.NaN) : Number.NaN;
  };
  let bestKey: string | null = null;
  let best = Number.NEGATIVE_INFINITY;
  if (p.lines.length > 1) {
    for (const l of p.lines) {
      const v = evAt(l);
      if (!l.broken && Number.isFinite(v) && v > best + 1e-9) {
        best = v;
        bestKey = l.key;
      }
    }
  }
  const cols = p.streets.length;

  return (
    <section
      aria-label="Árbol de líneas"
      className="mb-3 rounded-xl border border-border bg-surface/40 p-3 text-xs"
    >
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-light">
          <GitBranch className="h-3.5 w-3.5" /> Árbol de líneas
        </h2>
        <p className="text-content-muted">
          Compara hasta {p.max} líneas. El EV de cada una cuenta desde el inicio del{' '}
          <b className="text-content">{STREET_LABEL[p.split].toLowerCase()}</b>, donde se separan.
          Clic en una línea para analizarla.
        </p>
      </div>

      <div className="overflow-x-auto">
        <div
          role="table"
          aria-label="Líneas"
          className="grid min-w-max gap-x-2 gap-y-1"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(9.5rem, 1fr)) minmax(11rem, auto)`,
          }}
        >
          <div role="row" className="contents">
            {p.streets.map((s) => (
              <div
                key={s}
                role="columnheader"
                className="px-1 text-[10px] uppercase tracking-wide text-content-muted"
              >
                {STREET_LABEL[s]}
              </div>
            ))}
            <div
              role="columnheader"
              className="px-1 text-[10px] uppercase tracking-wide text-content-muted"
            >
              EV desde el {STREET_LABEL[p.split].toLowerCase()}
            </div>
          </div>

          {p.lines.map((l, i) => {
            const prev = p.lines[i - 1];
            const total = evAt(l);
            const isBest = l.key === bestKey;
            return (
              <div key={l.key} role="row" className="contents">
                {p.streets.map((s, j) => {
                  const node = l.streets.find((x) => x.street === s);
                  const nodeEv = l.ev.nodes.find((n) => n.street === s);
                  if (samePrefix(prev, l, j, p.streets)) {
                    // Same rows as the line above up to here: the branch goes on.
                    return (
                      <div
                        key={s}
                        role="cell"
                        aria-hidden
                        className="ml-3 border-l-2 border-border/70"
                      />
                    );
                  }
                  if (!node) {
                    return (
                      <div key={s} role="cell" className="self-center px-1 text-content-disabled">
                        {j > 0 && l.streets.length > 0 ? 'termina' : '—'}
                      </div>
                    );
                  }
                  const branch = j > 0 && samePrefix(prev, l, j - 1, p.streets);
                  const pot = l.ev.unit === 'bb' ? node.pot : undefined;
                  return (
                    <div key={s} role="cell" className="flex min-w-0 items-stretch">
                      {branch && (
                        <span aria-hidden className="mr-1 self-start pt-1 text-content-disabled">
                          └
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => p.onAnalyze(l.path, s)}
                        disabled={l.broken}
                        title={`Analizar esta línea y ver el ${STREET_LABEL[s].toLowerCase()}`}
                        className={cn(
                          'min-w-0 flex-1 rounded-md border px-2 py-1 text-left hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light disabled:opacity-50',
                          l.current ? 'border-sky-500/70 bg-sky-500/10' : 'border-border',
                        )}
                      >
                        <span className="block truncate font-semibold text-content">
                          {rowName(node, p.villainBetPcts[s])}
                        </span>
                        <span className="block tabular-nums text-content-muted">
                          {combos(node.total)} c · bote{' '}
                          {pot !== undefined ? `${pot.toFixed(1)} bb` : 'sin dato'}
                          {node.potFromLine && (
                            <span title="Calculado por la línea: no es el bote de la mano"> *</span>
                          )}
                        </span>
                        <span
                          className={cn(
                            'block tabular-nums',
                            evTone(nodeEv?.streetEv ?? Number.NaN),
                          )}
                        >
                          EV calle {evText(nodeEv?.streetEv ?? Number.NaN, l.ev.unit)}
                        </span>
                      </button>
                    </div>
                  );
                })}
                <div
                  role="cell"
                  className={cn(
                    'flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-1',
                    isBest ? 'border-emerald-500/70 ring-1 ring-emerald-500/50' : 'border-border',
                  )}
                >
                  <span className={cn('text-sm font-semibold tabular-nums', evTone(total))}>
                    {l.broken ? '—' : evText(total, l.ev.unit)}
                  </span>
                  {isBest && (
                    <span className="flex items-center gap-0.5 rounded bg-emerald-600/20 px-1 py-px text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                      <Star className="h-3 w-3 fill-current" /> Mejor
                    </span>
                  )}
                  {l.current ? (
                    <span className="flex items-center gap-0.5 rounded bg-sky-600/20 px-1 py-px text-[10px] font-medium text-sky-700 dark:text-sky-300">
                      <Flag className="h-3 w-3" /> Analizando
                    </span>
                  ) : (
                    !l.broken && (
                      <button
                        type="button"
                        onClick={() => p.onAnalyze(l.path)}
                        className="rounded border border-border px-1.5 py-px text-[10px] text-content-muted hover:bg-surface-hover hover:text-content"
                      >
                        Analizar
                      </button>
                    )
                  )}
                  {l.savedIndex === null ? (
                    <button
                      type="button"
                      disabled={!p.canAdd}
                      onClick={() => p.onAdd(l.path)}
                      title={p.canAdd ? 'Guardar para compararla' : `Ya hay ${p.max} líneas`}
                      className="rounded border border-border px-1.5 py-px text-[10px] text-content-muted hover:bg-surface-hover hover:text-content disabled:opacity-40"
                    >
                      Guardar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => p.onRemove(l.savedIndex!)}
                      aria-label="Quitar esta línea"
                      title="Quitar esta línea del árbol"
                      className="rounded p-0.5 text-content-disabled hover:bg-surface-hover hover:text-content"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {l.broken && <span className="text-content-muted">un tamaño se quitó</span>}
                  {l.ev.pending && !l.broken && (
                    <span className="text-content-muted">calculando…</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <NewLine {...p} />

      <p className="mt-2 border-t border-border pt-2 text-[11px] text-content-muted">
        Supuestos: si pasas, el villano pasa detrás (su apuesta todavía no se modela); el villano no
        sube tus apuestas: foldea o paga. Cada calle usa sus mismos filtros en todas las líneas; lo
        que cambia es el rango que llega y el bote. Sin realización de equity. EV de la línea = fold
        eq. × bote + (1 − fold eq.) × (EV del resto con el bote nuevo − lo apostado).{' '}
        <span className="text-content">*</span> = bote calculado por la línea (no el de la mano).
      </p>
    </section>
  );
}

/** «Nueva línea»: one of Hero's rows per street. */
function NewLine(p: Props) {
  const initial = (s: Street) => {
    const rows = p.heroRows[s];
    const cur = p.current[s];
    return rows.some((r) => r.id === cur) ? cur! : (rows[0]?.id ?? '');
  };
  const [draft, setDraft] = useState<LinePath>(() =>
    Object.fromEntries(p.streets.map((s) => [s, initial(s)])),
  );
  const value = (s: Street) => {
    const v = draft[s];
    return v && p.heroRows[s].some((r) => r.id === v) ? v : initial(s);
  };
  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        p.onAdd(Object.fromEntries(p.streets.map((s) => [s, value(s)])));
      }}
    >
      <span className="text-content-muted">Nueva línea:</span>
      {p.streets.map((s, i) => (
        <label key={s} className="flex items-center gap-1">
          {i > 0 && (
            <span aria-hidden className="text-content-disabled">
              →
            </span>
          )}
          <span className="sr-only">{STREET_LABEL[s]}</span>
          <span className="text-content-muted">{STREET_LABEL[s]}</span>
          <select
            value={value(s)}
            onChange={(e) => setDraft((d) => ({ ...d, [s]: e.target.value }))}
            className="rounded-md border border-border bg-bg px-1.5 py-0.5 text-xs"
          >
            {p.heroRows[s].map((r) => (
              <option key={r.id} value={r.id}>
                {r.kind === 'check' ? 'Check (X)' : r.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button
        type="submit"
        disabled={!p.canAdd}
        title={p.canAdd ? undefined : `Ya hay ${p.max} líneas: quita una para agregar otra`}
        className="flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-content-muted hover:bg-surface-hover hover:text-content disabled:opacity-40"
      >
        <Plus className="h-3.5 w-3.5" /> Agregar línea
      </button>
    </form>
  );
}
