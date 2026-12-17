// «Tu línea» (D172): the line on screen in one row, as a tree viewer shows
// the path to the node: per street the combos, pot and effective stack it starts with,
// Hero's action (H) and how the villain answers (V). A click on a street
// goes to it.

import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Street } from '../engine/equity';
import { villainAnswer, type LineStreet } from '../engine/lines';
import { combos, pct } from './format';

const STREET_LABEL: Record<Street, string> = { flop: 'Flop', turn: 'Turn', river: 'River' };

/** Hero / villain marker, the same as the tree's nodes. */
export function Who({ who }: { who: 'H' | 'V' }) {
  return (
    <span
      aria-label={who === 'H' ? 'Hero' : 'Villano'}
      className={cn(
        'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white',
        who === 'H' ? 'bg-accent' : 'bg-rose-600',
      )}
    >
      {who}
    </span>
  );
}

function Step({ who, children }: { who: 'H' | 'V'; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <Who who={who} />
      {children}
    </span>
  );
}

/** What happens on one street of the line, in order. */
function streetSteps(s: LineStreet, villainBetPct: number | undefined) {
  const row = s.row;
  const steps: { who: 'H' | 'V'; text: string }[] = [];
  if (!row) return [{ who: 'H' as const, text: 'fila quitada' }];
  if (row.mode === 'villain') steps.push({ who: 'V', text: `Bet ${villainBetPct ?? '?'}%` });
  steps.push({ who: 'H', text: row.label });
  const answer = villainAnswer(s);
  if (row.kind === 'check') steps.push({ who: 'V', text: 'Check' });
  else if (answer) steps.push({ who: 'V', text: `paga ${pct(answer.goOn, 0)}` });
  return steps;
}

type Props = {
  line: readonly LineStreet[];
  street: Street;
  villainBetPcts: Partial<Record<Street, number>>;
  onStreet: (street: Street) => void;
};

export function LineBar(p: Props) {
  if (p.line.length === 0) return null;
  return (
    <nav
      aria-label="Tu línea"
      className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-border pt-2 text-xs"
    >
      <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-light">
        Tu línea
      </span>
      {p.line.map((s, i) => (
        <span key={s.street} className="inline-flex items-center gap-1">
          {i > 0 && <ChevronRight aria-hidden className="h-3.5 w-3.5 text-content-disabled" />}
          <button
            type="button"
            onClick={() => p.onStreet(s.street)}
            aria-current={s.street === p.street ? 'step' : undefined}
            title={`Ir al ${STREET_LABEL[s.street].toLowerCase()}`}
            className={cn(
              'inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border px-2 py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-light',
              s.street === p.street
                ? 'border-accent bg-accent/15'
                : 'border-border hover:bg-surface-hover',
            )}
          >
            <span className="font-semibold">{STREET_LABEL[s.street]}</span>
            <span className="tabular-nums text-content-muted">
              {combos(s.total)} c
              {s.pot !== undefined && (
                <>
                  {' · bote '}
                  <span className="text-content">
                    {s.pot.toFixed(1)} bb{s.potFromLine && '*'}
                  </span>
                </>
              )}
              {s.stack !== null && (
                <span title="Stack efectivo detrás al empezar la calle (el más corto de los dos)">
                  {' · stack '}
                  <span className="text-content">{s.stack.toFixed(1)} bb</span>
                </span>
              )}
            </span>
            {streetSteps(s, p.villainBetPcts[s.street]).map((st, j) => (
              <Step key={j} who={st.who}>
                <span className="text-content">{st.text}</span>
              </Step>
            ))}
          </button>
        </span>
      ))}
    </nav>
  );
}
