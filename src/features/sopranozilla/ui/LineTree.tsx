// «Árbol de líneas» (D171), drawn like a solver's tree viewer: left to right,
// a circle per decision (H = Hero, V = villain), an edge per action with its
// number (Hero: EV from that street playing the best after it, ★ the best;
// villain: how often he folds / calls). The line on screen is violet; a click
// on any edge or street puts you on that line and street. Branches off the
// line start folded (+).

import { useMemo, useState, type KeyboardEvent } from 'react';
import { GitBranch, Star } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { LinePath } from '../engine/chain';
import type { Street } from '../engine/equity';
import {
  pathKey,
  villainAnswer,
  type LineTreeEdge,
  type LineTreeEv,
  type LineTreeNode,
} from '../engine/lines';
import { pct } from './format';

const STREET_LABEL: Record<Street, string> = { flop: 'Flop', turn: 'Turn', river: 'River' };

type GEdge = {
  key: string;
  label: string;
  value: string;
  tone: 'muted' | 'good' | 'bad' | 'plain';
  best: boolean;
  onPath: boolean;
  /** Text under the edge (the street it leads to: combos · pot). */
  caption: string | null;
  to: GNode | null;
  go: (() => void) | null;
};

type GNode = {
  key: string;
  who: 'H' | 'V';
  onPath: boolean;
  /** Folded branch (+) or unfolded off the line (−); null: always open. */
  fold: 'closed' | 'open' | null;
  edges: GEdge[];
  title: string;
};

const COL = 160;
const ROW = 36;
const R = 9;
const PAD_X = 12;
const PAD_Y = 24;

function signed(x: number, digits: number): string {
  const s = x.toFixed(digits);
  return x > 0 ? `+${s}` : s;
}

type Props = {
  root: LineTreeNode;
  ev: LineTreeEv;
  current: LinePath;
  /** EV of the line on screen from the first street (its own rows, not the best after). */
  currentEv: number;
  onAnalyze: (path: LinePath, focus: Street) => void;
};

export function LineTree(p: Props) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (key: string) =>
    setOpened((o) => {
      const next = new Set(o);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const onLine = (path: LinePath) =>
    (Object.keys(path) as Street[]).every((s) => p.current[s] === path[s]);
  const evText = (x: number | undefined) => {
    if (x === undefined || !Number.isFinite(x)) return p.ev.pending ? '…' : '—';
    return p.ev.unit === 'bb' ? signed(x, 2) : `${signed(x * 100, 1)}%`;
  };
  const evUnit = p.ev.unit === 'bb' ? 'bb' : '% del bote del flop';

  const graph = useMemo(() => {
    const streetCaption = (n: LineTreeNode) => {
      const pot = n.edges[0]?.here.pot;
      const fromLine = n.edges[0]?.here.potFromLine ?? false;
      let total = 0;
      for (let i = 0; i < n.view.start.length; i++) total += n.view.start[i] ?? 0;
      return `${STREET_LABEL[n.street]} ${total.toFixed(1)}c${pot !== undefined ? ` · ${pot.toFixed(1)}bb${fromLine ? '*' : ''}` : ''}`;
    };

    const heroEdge = (n: LineTreeNode, e: LineTreeEdge): GEdge => {
      const key = pathKey(e.path);
      const onPath = onLine(e.path);
      const row = e.here.row;
      const go =
        row && row.kind !== 'fold'
          ? () => p.onAnalyze({ ...p.current, ...e.path }, n.street)
          : null;
      const next = e.child ? streetNode(e.child) : null;
      const caption = e.child ? streetCaption(e.child) : null;
      let to: GNode | null = null;
      if (row?.kind === 'check') {
        to = {
          key: `${key}:v`,
          who: 'V',
          onPath,
          fold: null,
          title: 'Villano: pasa detrás (supuesto)',
          edges: [
            {
              key: `${key}:vx`,
              label: 'Check',
              value: '',
              tone: 'muted',
              best: false,
              onPath,
              caption,
              to: next,
              go,
            },
          ],
        };
      } else if (row?.kind === 'bet' || row?.kind === 'raise') {
        const a = villainAnswer(e.here);
        to = {
          key: `${key}:v`,
          who: 'V',
          onPath,
          fold: null,
          title: 'Villano: foldea o paga (no sube)',
          edges: [
            {
              key: `${key}:vf`,
              label: 'Fold',
              value: a ? pct(a.fold, 0) : '—',
              tone: 'muted',
              best: false,
              onPath: false,
              caption: null,
              to: null,
              go,
            },
            {
              key: `${key}:vc`,
              label: 'Call',
              value: a ? pct(a.goOn, 0) : '—',
              tone: 'muted',
              best: false,
              onPath,
              caption,
              to: next,
              go,
            },
          ],
        };
      } else if (row?.kind === 'call') {
        to = next;
      }
      const v = p.ev.ev.get(key);
      return {
        key,
        label: row?.label ?? 'quitada',
        value: evText(v),
        tone: v !== undefined && Number.isFinite(v) && v < 0 ? 'bad' : 'plain',
        best: p.ev.best.get(pathKey(n.prefix)) === e.here.rowId,
        onPath,
        // A call goes straight to the next street: its edge carries the caption.
        caption: row?.kind === 'call' ? caption : null,
        to,
        go,
      };
    };

    function streetNode(n: LineTreeNode): GNode {
      const key = `s:${pathKey(n.prefix)}`;
      const root = Object.keys(n.prefix).length === 0;
      const onPath = onLine(n.prefix);
      const open = root || onPath || opened.has(key);
      const fold: GNode['fold'] = root || onPath ? null : open ? 'open' : 'closed';
      const title = `${STREET_LABEL[n.street]}: clic para analizar esta línea`;
      if (n.mode === 'villain') {
        // «Villano apuesta»: he bets first, Hero answers.
        const go = () => p.onAnalyze({ ...p.current, ...n.prefix }, n.street);
        const hero: GNode = {
          key: `${key}:h`,
          who: 'H',
          onPath,
          fold: null,
          title,
          edges: n.edges.map((e) => heroEdge(n, e)),
        };
        return {
          key,
          who: 'V',
          onPath,
          fold,
          title: `${STREET_LABEL[n.street]}: el villano apuesta`,
          edges: open
            ? [
                {
                  key: `${key}:vb`,
                  label: `Bet ${n.villainBetPct}%`,
                  value: '',
                  tone: 'muted',
                  best: false,
                  onPath,
                  caption: null,
                  to: hero,
                  go,
                },
              ]
            : [],
        };
      }
      return {
        key,
        who: 'H',
        onPath,
        fold,
        title,
        edges: open ? n.edges.map((e) => heroEdge(n, e)) : [],
      };
    }

    // Layout: a node sits on the row of its first edge; a leaf takes a row.
    const nodes: { g: GNode; x: number; y: number }[] = [];
    const edges: { e: GEdge; x1: number; y1: number; x2: number; y2: number; end: boolean }[] = [];
    let row = 0;
    let maxX = 0;
    const place = (g: GNode, depth: number): { x: number; y: number } => {
      const x = PAD_X + R + depth * COL;
      const y = PAD_Y + row * ROW;
      maxX = Math.max(maxX, x);
      nodes.push({ g, x, y });
      if (g.edges.length === 0) {
        row++;
        return { x, y };
      }
      for (const e of g.edges) {
        const ey = PAD_Y + row * ROW;
        if (e.to) {
          const c = place(e.to, depth + 1);
          edges.push({ e, x1: x, y1: y, x2: c.x, y2: c.y, end: false });
        } else {
          edges.push({ e, x1: x, y1: y, x2: x + COL - 14, y2: ey, end: true });
          maxX = Math.max(maxX, x + COL);
          row++;
        }
      }
      return { x, y };
    };
    place(streetNode(p.root), 0);
    return { nodes, edges, width: maxX + COL, height: PAD_Y + row * ROW };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.root, p.ev, p.current, opened]);

  const press = (fn: (() => void) | null) => (e: KeyboardEvent) => {
    if (fn && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      fn();
    }
  };

  const currentEv = p.currentEv;
  const rootBest = p.ev.bestPath[p.root.street];
  const bestEv = rootBest ? p.ev.ev.get(pathKey({ [p.root.street]: rootBest })) : undefined;
  const onBest = (Object.keys(p.ev.bestPath) as Street[]).every(
    (s) => p.current[s] === p.ev.bestPath[s],
  );

  return (
    <section
      aria-label="Árbol de líneas"
      className="mb-3 rounded-xl border border-border bg-surface/40 p-3 text-xs"
    >
      <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent-light">
          <GitBranch className="h-3.5 w-3.5" /> Árbol de líneas
        </h2>
        <p className="text-content-muted">
          Clic en una rama para ponerte en esa línea. EV en {evUnit} desde esa calle, si después
          juegas lo mejor (<Star className="inline h-3 w-3 fill-current text-emerald-500" />
          ).
        </p>
        <p className="ml-auto flex flex-wrap items-center gap-2">
          <span>
            Tu línea:{' '}
            <b className="tabular-nums text-content">
              {evText(currentEv)}
              {p.ev.unit === 'bb' && Number.isFinite(currentEv) && ' bb'}
            </b>
          </span>
          {!onBest && Number.isFinite(bestEv ?? Number.NaN) && (
            <button
              type="button"
              onClick={() => {
                const first = p.root.street;
                p.onAnalyze({ ...p.current, ...p.ev.bestPath }, first);
              }}
              className="flex items-center gap-1 rounded-md border border-emerald-500/50 px-2 py-0.5 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
            >
              <Star className="h-3 w-3 fill-current" /> Ir a la mejor ({evText(bestEv)}
              {p.ev.unit === 'bb' ? ' bb' : ''})
            </button>
          )}
        </p>
      </div>

      <div className="sz-scroll overflow-x-auto">
        <svg
          width={graph.width}
          height={graph.height}
          role="tree"
          aria-label="Líneas"
          className="block select-none"
        >
          <defs>
            <marker
              id="sz-tree-end"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M0,0 L10,5 L0,10 z" className="fill-emerald-500" />
            </marker>
          </defs>

          {graph.edges.map(({ e, x1, y1, x2, y2, end }) => {
            const bend = x1 + R + 8;
            const d = `M ${x1 + R} ${y1} H ${bend} V ${y2} H ${end ? x2 : x2 - R - 2}`;
            const lx = bend + 6;
            return (
              <g
                key={e.key}
                role={e.go ? 'treeitem' : undefined}
                tabIndex={e.go ? 0 : undefined}
                aria-label={`${e.label} ${e.value}`}
                onClick={e.go ?? undefined}
                onKeyDown={press(e.go)}
                className={cn(e.go && 'cursor-pointer', 'group/edge outline-none')}
              >
                {/* Wide transparent band: an easy target for the click. */}
                <rect
                  x={bend}
                  y={y2 - ROW / 2 - 2}
                  width={Math.max(0, x2 - bend - R)}
                  height={ROW - 4}
                  className={cn(
                    'fill-transparent',
                    e.go &&
                      'group-hover/edge:fill-surface-hover group-focus-visible/edge:fill-surface-hover',
                  )}
                  rx={4}
                />
                <path
                  d={d}
                  fill="none"
                  strokeWidth={e.onPath ? 2.5 : 1.5}
                  className={e.onPath ? 'stroke-accent' : 'stroke-border-strong'}
                  {...(end && { markerEnd: 'url(#sz-tree-end)' })}
                />
                <text x={lx} y={y2 - 5} className="text-[11px]">
                  <tspan
                    className={cn(e.onPath ? 'fill-content font-semibold' : 'fill-content-muted')}
                  >
                    {e.label}
                  </tspan>
                  {e.value && (
                    <tspan
                      dx={6}
                      className={cn(
                        'tabular-nums',
                        e.tone === 'bad'
                          ? 'fill-rose-500'
                          : e.tone === 'plain'
                            ? 'fill-content'
                            : 'fill-content-muted',
                      )}
                    >
                      {e.value}
                    </tspan>
                  )}
                  {e.best && (
                    <tspan dx={4} className="fill-emerald-500">
                      ★
                    </tspan>
                  )}
                </text>
                {e.caption && (
                  <text x={lx} y={y2 + 12} className="fill-content-muted text-[10px] tabular-nums">
                    {e.caption}
                  </text>
                )}
              </g>
            );
          })}

          {graph.nodes.map(({ g, x, y }) => {
            const toggleFold = g.fold ? () => toggle(g.key) : null;
            return (
              <g
                key={g.key}
                {...(toggleFold && {
                  role: 'button',
                  tabIndex: 0,
                  'aria-expanded': g.fold === 'open',
                  'aria-label': g.fold === 'open' ? 'Plegar esta rama' : 'Abrir esta rama',
                  onClick: toggleFold,
                  onKeyDown: press(toggleFold),
                })}
                className={cn(toggleFold && 'cursor-pointer', 'outline-none')}
              >
                <title>{g.fold === 'closed' ? `${g.title} · clic para abrir` : g.title}</title>
                <circle
                  cx={x}
                  cy={y}
                  r={R}
                  className={cn(
                    g.who === 'H' ? 'fill-accent' : 'fill-rose-600',
                    !g.onPath && 'opacity-60',
                  )}
                />
                <text
                  x={x}
                  y={y + 3.5}
                  textAnchor="middle"
                  className="pointer-events-none fill-white text-[10px] font-bold"
                >
                  {g.who}
                </text>
                {g.fold && (
                  <text
                    x={x + R + 3}
                    y={y - 6}
                    className="fill-content-muted text-[11px] font-bold"
                  >
                    {g.fold === 'closed' ? '+' : '−'}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <p className="mt-2 text-[11px] text-content-muted">
        Supuestos: si pasas, el villano pasa detrás (su apuesta todavía no se modela); el villano no
        sube tus apuestas: foldea o paga. Cada calle usa sus mismos filtros en todas las ramas; lo
        que cambia es el rango que llega y el bote. Sin realización de equity. * = bote calculado
        por la línea (no el de la mano).
      </p>
    </section>
  );
}
