// «Historial» (D168): the hand as it was played next to the line analyzed.
// The analyzed column copies the original until the first action that differs;
// from there its actions are marked (amber) and the street says what happened
// in the hand.

import { ScrollText } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { HistStreet } from './lineHistory';

const ROLE_TEXT = {
  hero: 'text-accent-light font-medium',
  villain: 'text-rose-600 dark:text-rose-300 font-medium',
  other: 'text-content-muted',
} as const;

function Column({
  title,
  streets,
  empty,
}: {
  title: string;
  streets: HistStreet[] | null;
  empty: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border p-2">
      <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-content-muted">
        {title}
      </h3>
      {!streets || streets.length === 0 ? (
        <p className="text-content-muted">{empty}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {streets.map((s) => (
            <li key={s.street}>
              <p
                className={cn(
                  'font-semibold',
                  s.changed ? 'text-amber-700 dark:text-amber-300' : 'text-content',
                )}
              >
                {s.title}
                {s.pot && (
                  <span className="ml-1.5 font-normal text-content-muted">· bote {s.pot}</span>
                )}
              </p>
              <ul className="mt-0.5 flex flex-col">
                {s.actions.map((a, i) => (
                  <li
                    key={i}
                    className={cn(
                      'rounded px-1 tabular-nums',
                      a.changed && 'bg-amber-500/15 ring-1 ring-inset ring-amber-500/40',
                    )}
                  >
                    <span className={ROLE_TEXT[a.role]}>{a.who}</span>{' '}
                    <span className={a.role === 'other' ? 'text-content-muted' : 'text-content'}>
                      {a.text}
                    </span>
                  </li>
                ))}
              </ul>
              {s.note && (
                <p className="mt-0.5 px-1 text-[11px] text-amber-700 dark:text-amber-300">
                  ({s.note})
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function HistoryPanel({
  original,
  analyzed,
}: {
  original: HistStreet[] | null;
  analyzed: HistStreet[];
}) {
  const same = analyzed.every((s) => !s.changed);
  return (
    <section
      aria-label="Historial de la mano"
      className="mb-3 rounded-xl border border-border bg-surface/40 p-3 text-xs"
    >
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-light">
          <ScrollText className="h-3.5 w-3.5" /> Historial
        </h2>
        <p className="text-content-muted">
          {original === null
            ? 'Mano de prueba: no hay historial original, solo la línea analizada.'
            : same
              ? 'La línea analizada es la que se jugó.'
              : 'En ámbar, lo que cambia la línea analizada desde la primera acción distinta.'}
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Column title="Original" streets={original} empty="Sin historial: es una mano de prueba." />
        <Column title="Línea analizada" streets={analyzed} empty="Sin calles." />
      </div>
      <p className="mt-2 text-[11px] text-content-muted">
        Desde la primera acción distinta, la línea supone que el villano paga tus apuestas y pasa
        detrás si pasas.
      </p>
    </section>
  );
}
