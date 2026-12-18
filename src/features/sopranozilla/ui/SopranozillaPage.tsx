// /sopranozilla — dev-only hand analyzer (registered only when
// import.meta.env.DEV). Opens the last loaded hand (a real one from /analisis
// or the test hand); the first visit starts with the default test hand.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import {
  RotateCcw,
  CheckCheck,
  ClipboardPaste,
  Eraser,
  FilterX,
  FlaskConical,
  GitBranch,
  Library,
  ScrollText,
} from 'lucide-react';
import { useRangeStore } from '@/store/rangeStore';
import { SAMPLE_RANGES } from '@/data/sampleRanges';
import { PageHeader } from '@/components/ui/PageHeader';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import type { HandNotation, Range } from '@/types/poker';
import { repickSaved, SOURCE_LABEL, spinsRangeLabel, type OpenOptions } from '../adapters/openHand';
import { PRESETS_ENABLED } from '../presets';
import type { RangeSource } from '../adapters/villainRange';
import { CATEGORY_INFO, isCategoryId } from '../engine/categories';
import {
  availableStreets,
  STREETS,
  type AnalyzerHandInput,
  type ChainInput,
} from '../engine/chain';
import {
  flopStacksOf,
  lineEv,
  lineStreets,
  playerStacksAt,
  lineTree,
  lineTreeEv,
  maxWeights,
  treeNodes,
  type LineStreetRef,
} from '../engine/lines';
import type { Street } from '../engine/equity';
import { LineTree } from './LineTree';
import { LineBar } from './LineBar';
import { HistoryPanel } from './HistoryPanel';
import { analyzedColumn, originalColumn, type HistoryInput } from './lineHistory';
import { formatCard, type CardId } from '../engine/cards';
import { combosOfClass, type ComboId, type ComboWeights } from '../engine/combos';
import { rangeToSavedText } from '../engine/rangeExport';
import { parseFiltersExport, exportFilters } from '../schemas/filters';
import { describeExpr, type CustomFilter, type FilterExpr } from '../engine/filterExpr';
import { useFiltersStore } from '../store/filtersStore';
import { pushToast } from '@/store/toastStore';
import { FilterBuilder } from './FilterBuilder';
import { useAnalyzerShortcuts } from './shortcuts';
import {
  CALL_ROW_ID,
  currentLine,
  isAllMarkedRow,
  isUnfilteredRow,
  potRefRow,
  raiseRowId as raiseRowIdOf,
  reraiseRowId,
  useAnalyzerStore,
  visibleRows,
  type AnalyzerStreetState,
  type RowTarget,
} from '../store/analyzerStore';
import {
  fromSavedHand,
  readLastHand,
  readRangeSource,
  toSavedHand,
  writeLastHand,
  writeRangeSource,
  type SavedHand,
} from '../store/lastHand';
import { handKey, readSavedStreets, writeSavedStreets } from '../store/savedStreets';
import type { OpenInSopranozillaState } from './OpenInSopranozillaButton';
import { RangeLibraryDialog } from './RangeLibraryDialog';
import { SpinsBar } from './SpinsBar';
import { ValueBluffBar } from './ValueBluffBar';
import {
  equityMatrix,
  valueBluffCells,
  valueBluffSummary,
  vbKindOf,
  vbLabels,
  type VbContext,
} from './valueBluff';
import { CashBar } from './CashBar';
import { cashRangeLabel, loadCashCatalog, type CashRange } from '../ranges/cashCatalog';
import { loadSpinsCatalog, type SpinsRange } from '../ranges/spinsCatalog';
import { selectStreetView, useStreetView } from '../store/selectors';
import {
  bluffThreshold,
  calledBreakEven,
  evTable,
  potOddsNeeded,
  raiseThreshold,
  villainEvTable,
  type EvRowInput,
  type VillainRowInput,
} from '../engine/ev';
import { EvPanel, type EvRowView } from './EvPanel';
import type { StreetEquityRow } from './StreetEquityTable';
import { CategoryTable } from './CategoryTable';
import { GridLegend, SzGrid, TypeLegend, type PaintStroke } from './SzGrid';
import { PreflopRangePanel } from './PreflopRangePanel';
import { GridEditBar } from './GridEditBar';
import { ExportRangeDialog, ImportRangeDialog } from './RangeIODialog';
import { buildTestHand, DEFAULT_TEST_HAND, type TestHandValues } from './testHand';
import { TestHandForm } from './TestHandForm';
import { EditCardsDialog } from './EditCardsDialog';
import { ConfirmDeleteFilter } from './ConfirmDeleteFilter';
import { preflopWeights } from '../store/selectors';
import { PasteHandForm } from './PasteHandForm';
import { TopBar, type StreetTab } from './TopBar';
import { BoardStrip, type StripStacks } from './BoardStrip';
import { TableSeats } from './TableSeats';
import { useEquity, useStreetTables } from './useEquity';
import {
  classCombos,
  equityOf,
  gridCells,
  rowSuitEntries,
  startCategoryEntries,
  tableModel,
  targetCombos,
  categoryWeightCells,
  startRef,
  type SuitRule,
} from './viewModel';
import { HoverCombos } from './HoverCombos';
import { FloatingPanel } from './FloatingPanel';
import { RangePieChart } from './RangePieChart';
import { rangePie, sliceHex, type PieSliceKey } from './rangePie';
import { NO_COLOR_HEX, ROW_COLORS, rowColorOf } from './rowColors';
import { useRowColorsStore } from '../store/rowColorsStore';
import { SuitPicker } from './SuitPicker';
import { CategoryWeightPanel } from './CategoryWeightPanel';
import { useElementWidth } from './useElementWidth';

/**
 * The violet control's last edit of a whole table row (D124). `applied` is
 * what it left (the start range or the EV row): if something else changed it
 * since (a stroke, an undo), the next edit starts over from what is on screen.
 * `base` (start range only): the row's combo weights when the edit began, so
 * 0 and back to 100, or a suit turned off and on, restores them.
 */
type CategoryEdit = {
  key: string;
  w: number;
  rule: SuitRule;
  base: Map<ComboId, number> | null;
  applied: unknown;
};

/** A table row from the id a weight resolution gives (D178). */
function rowRefOf(id: string): RowTarget {
  return isCategoryId(id) ? { kind: 'cat', id } : { kind: 'custom', id };
}

/** Id of the filter being built: highlighted in the grid, never saved. */
const DRAFT_ID = '__draft__';
const noop = () => {};

/**
 * Columns by the width the content really has (D95): from WIDE_MIN the
 * calculator gets its own column next to the table, as on big screens; from
 * MEDIUM_MIN the grid sits next to the table and the calculator goes below.
 */
const WIDE_MIN = 1050;
/** From here the range circle gets its own column, left of everything (D169, D174). */
const XWIDE_MIN = 1480;
const MEDIUM_MIN = 720;
/** Grid and calculator stay in view while scrolling the table. */
const STICKY_COLUMN =
  'sz-scroll sticky top-4 max-h-[calc(100vh-2rem)] self-start overflow-y-auto [scrollbar-gutter:stable]';

function sum(w: ComboWeights): number {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i] ?? 0;
  return s;
}

function loadDefaultTestHand(load: (h: AnalyzerHandInput, v: ComboWeights) => void): void {
  const built = buildTestHand(DEFAULT_TEST_HAND);
  if (built.ok) load(built.hand, built.villain);
}

/** Preset band: where the selected row's initial state came from. */
function presetText(st: AnalyzerStreetState, unfiltered: boolean, allMarked: boolean): string {
  // A re-raise all-in row starts empty (D133).
  if (st.actionRows.find((r) => r.id === st.selectedRow)?.kind === 'reraise') {
    return 'empieza vacía: marca qué manos van all-in sobre tu raise';
  }
  // Presets off for now (not calibrated): every row starts unfiltered (D154).
  if (!PRESETS_ENABLED) {
    if (unfiltered) return 'sin filtro: sigue todo el rango. Marca ✓ lo que sigue.';
    if (allMarked) return 'todo ✓ 100: un clic en un ✓ saca esa categoría.';
    return 'filtrada a mano';
  }
  const ref = st.presetRefs[st.selectedRow];
  if (!ref) return 'sin preset para esta acción (Todo ✓ 100)';
  if (ref.kind === 'check') return 'preset «Check»: rango completo';
  if (ref.kind === 'preset') return `preset «${ref.label}»`;
  return ref.action === 'raise'
    ? 'sin preset de check-raise para este tamaño (Todo ✓ 100)'
    : 'sin preset para esta acción (Todo ✓ 100)';
}

const RESPONSE_TEXT = {
  hero: { call: 'el villano pagó', raise: 'el villano subió', fold: 'el villano foldeó' },
  villain: { call: 'pagaste', raise: 'subiste', fold: 'foldeaste' },
} as const;

export default function SopranozillaPage() {
  useDocumentTitle('Sopranozilla · Analizador de manos · Range Soprano', {
    description:
      'Analizador de manos postflop: filtra el rango del villano por categorías con pesos, calle por calle, y mira tu equity exacta y el EV de cada acción. Abre las manos de Análisis o carga una de prueba. Sin login, sin tracking.',
    canonical: 'https://rangesoprano.com/sopranozilla/',
  });

  const { hand, activeStreet, streets, selectedCategory, brush, gridTarget, undoDepth } =
    useAnalyzerStore(
      useShallow((s) => ({
        hand: s.hand,
        activeStreet: s.activeStreet,
        streets: s.streets,
        selectedCategory: s.selectedCategory,
        brush: s.brush,
        gridTarget: s.gridTarget,
        undoDepth: s.undoDepth,
      })),
    );
  const editingStart = gridTarget === 'start';
  // D157: «Rango preflop» on the flop = the preflop range selector.
  const preflopMode = editingStart && activeStreet === 'flop';
  const villainPreflop = useAnalyzerStore((s) => s.villainPreflop);
  const preflopRange = preflopWeights(villainPreflop);
  const loadHand = useAnalyzerStore((s) => s.loadHand);
  const setActiveStreet = useAnalyzerStore((s) => s.setActiveStreet);
  const selectRow = useAnalyzerStore((s) => s.selectRow);
  const addBetSize = useAnalyzerStore((s) => s.addBetSize);
  const setMode = useAnalyzerStore((s) => s.setMode);
  const setVillainBet = useAnalyzerStore((s) => s.setVillainBet);
  const addRaiseSize = useAnalyzerStore((s) => s.addRaiseSize);
  const markRow = useAnalyzerStore((s) => s.markRow);
  const setClassOverride = useAnalyzerStore((s) => s.setClassOverride);
  const setComboOverrides = useAnalyzerStore((s) => s.setComboOverrides);
  const resetSelectedRow = useAnalyzerStore((s) => s.resetSelectedRow);
  const fillSelectedRow = useAnalyzerStore((s) => s.fillSelectedRow);
  const clearSelectedRow = useAnalyzerStore((s) => s.clearSelectedRow);
  const unfilterSelectedRow = useAnalyzerStore((s) => s.unfilterSelectedRow);
  const selectCategory = useAnalyzerStore((s) => s.selectCategory);
  const setBrush = useAnalyzerStore((s) => s.setBrush);
  const setGridTarget = useAnalyzerStore((s) => s.setGridTarget);
  const editStart = useAnalyzerStore((s) => s.editStart);
  const replaceStart = useAnalyzerStore((s) => s.replaceStart);
  const clearStartOverride = useAnalyzerStore((s) => s.clearStartOverride);
  const toggleInverse = useAnalyzerStore((s) => s.toggleInverse);
  const setEffStack = useAnalyzerStore((s) => s.setEffStack);
  const removeRow = useAnalyzerStore((s) => s.removeRow);
  const checkpoint = useAnalyzerStore((s) => s.checkpoint);
  const [io, setIo] = useState<'import' | 'export' | null>(null);
  // Painting a hand that is not in the range only filters: say how to add it.
  const [notice, setNotice] = useState<string | null>(null);
  // D159: a ✓ / ✗ while the grid edits the start range switches it to «Lo que
  // sigue»; a short note under the switch says so.
  const [switchedNote, setSwitchedNote] = useState(false);
  // D163: filtering (②) the grid is for looking; it paints with «Pintar» on.
  const [paintOn, setPaintOn] = useState(false);
  /** The range when the category window opened, editing it (D176). */
  const [openedStart, setOpenedStart] = useState<{ key: string | null; w: ComboWeights | null }>({
    key: null,
    w: null,
  });
  useEffect(() => {
    if (!switchedNote) return;
    const t = setTimeout(() => setSwitchedNote(false), 6000);
    return () => clearTimeout(t);
  }, [switchedNote]);

  // Grid / import edits of the preflop range are saved with the hand (the
  // street edits are not, like every other street edit). Debounced: a drag
  // paints many cells.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistPreflop = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const s = useAnalyzerStore.getState();
      if (!s.hand) return;
      const label = s.meta?.rangeLabel ?? null;
      const meta = s.meta
        ? {
            ...s.meta,
            rangeLabel:
              label === null
                ? 'editado a mano'
                : label.endsWith(' · editado')
                  ? label
                  : `${label} · editado`,
            rangeMissing: null,
          }
        : null;
      writeLastHand(
        toSavedHand(s.hand, rangeToSavedText(preflopWeights(s.villainPreflop)), s.recorded, meta),
      );
      if (meta) useAnalyzerStore.setState({ meta });
    }, 400);
  }, []);
  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    [],
  );
  /** «Deshacer» / Ctrl+Z; an undone preflop edit is saved with the hand too. */
  const undo = useCallback(() => {
    const before = useAnalyzerStore.getState().villainPreflop;
    if (!useAnalyzerStore.getState().undo()) return;
    if (useAnalyzerStore.getState().villainPreflop !== before) persistPreflop();
  }, [persistPreflop]);
  const filtersForEdit = useFiltersStore(useShallow((s) => s.filters));
  const [catEdit, setCatEdit] = useState<CategoryEdit | null>(null);
  /** The whole selected row: weight and / or suits, on what the grid shows. */
  const editCategory = useCallback(
    (patch: { w?: number; rule?: SuitRule }) => {
      const s = useAnalyzerStore.getState();
      const target = s.selectedCategory;
      if (!target || !s.hand) return;
      const street = s.activeStreet;
      const v = selectStreetView(s, street, filtersForEdit);
      const stt = s.streets[street];
      const row = stt.rows[stt.selectedRow];
      if (!v || !row) return;
      const start = s.gridTarget === 'start';
      const key = `${street}|${s.gridTarget}|${stt.selectedRow}|${target.kind}:${target.id}`;
      const fresh =
        catEdit && catEdit.key === key && catEdit.applied === (start ? v.start : row)
          ? catEdit
          : null;
      // D178: combos another row decides are left as they are.
      const ids = targetCombos(v, target, filtersForEdit, undefined, start ? null : row);
      const rowW = (target.kind === 'cat' ? row.cats[target.id] : row.custom[target.id])?.w ?? 100;
      const base =
        fresh?.base ??
        (start
          ? new Map(
              ids
                .filter((id) => (v.start[id] ?? 0) > 0)
                .map((id) => [id, v.start[id] ?? 0] as const),
            )
          : null);
      const w = patch.w ?? fresh?.w ?? (start ? 100 : rowW);
      const rule = patch.rule ?? fresh?.rule ?? { kind: 'all' };
      // A slider drag is one undo step; each suit button is its own.
      s.checkpoint(patch.w !== undefined ? `cat:${key}` : undefined);
      if (start && base) {
        s.editStart(street, startCategoryEntries(base, w, rule), v.start);
        if (street === 'flop') persistPreflop();
      } else {
        s.applyRowWeight(target, w, ids);
        if (rule.kind !== 'all')
          s.setComboOverrides(rowSuitEntries(v, target, filtersForEdit, rule, row));
      }
      const after = useAnalyzerStore.getState();
      const afterSt = after.streets[street];
      setCatEdit({
        key,
        w,
        rule,
        base,
        applied: start
          ? selectStreetView(after, street, filtersForEdit)?.start
          : afterSt.rows[afterSt.selectedRow],
      });
    },
    [catEdit, filtersForEdit, persistPreflop],
  );
  const meta = useAnalyzerStore((s) => s.meta);
  const [layoutRef, layoutWidth] = useElementWidth();
  const layout = layoutWidth >= WIDE_MIN ? 'wide' : layoutWidth >= MEDIUM_MIN ? 'medium' : 'narrow';
  const xwide = layoutWidth >= XWIDE_MIN;
  const location = useLocation();
  const navigate = useNavigate();
  const fromAnalysis =
    (location.state as Partial<OpenInSopranozillaState> | null)?.fromAnalysis === true;

  const [formOpen, setFormOpen] = useState(false);
  // «Mano de prueba» opens with the hand on screen (D102), not the example.
  const [formInitial, setFormInitial] = useState<TestHandValues>(DEFAULT_TEST_HAND);
  const [editCardsOpen, setEditCardsOpen] = useState(false);
  const [deleting, setDeleting] = useState<CustomFilter | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  // Library searched first for the villain's range (D97), remembered.
  const [rangeSource, setRangeSource] = useState<RangeSource>(readRangeSource);
  const [libraryOpen, setLibraryOpen] = useState(false);
  // Spins hands (D128, D137): the Regular + Fish catalog, loaded only when a spins hand is open.
  const [spinsCatalog, setSpinsCatalog] = useState<SpinsRange[] | null>(null);
  const hasSpins = useAnalyzerStore((s) => Boolean(s.meta?.opponents?.some((o) => o.spins)));
  useEffect(() => {
    if (!hasSpins || spinsCatalog) return;
    let alive = true;
    void loadSpinsCatalog().then((c) => {
      if (alive) setSpinsCatalog(c);
    });
    return () => {
      alive = false;
    };
  }, [hasSpins, spinsCatalog]);
  // Cash hands (D138): the GTO catalog, loaded only when a cash hand is open.
  const [cashCatalog, setCashCatalog] = useState<CashRange[] | null>(null);
  const hasCash = useAnalyzerStore((s) => Boolean(s.meta?.opponents?.some((o) => o.cash)));
  useEffect(() => {
    if (!hasCash || cashCatalog) return;
    let alive = true;
    void loadCashCatalog().then((c) => {
      if (alive) setCashCatalog(c);
    });
    return () => {
      alive = false;
    };
  }, [hasCash, cashCatalog]);
  const closeLibrary = useCallback(() => setLibraryOpen(false), []);

  // Saved custom filters (phase 7) and the filter builder.
  const filters = useFiltersStore(useShallow((s) => s.filters));
  const [builder, setBuilder] = useState<{ initial: CustomFilter | null; key: number } | null>(
    null,
  );
  const [draft, setDraft] = useState<FilterExpr | null>(null);
  const gridFilters = useMemo<readonly CustomFilter[]>(
    () =>
      builder && draft
        ? [...filters, { id: DRAFT_ID, name: 'Borrador', expr: draft, createdAt: '' }]
        : filters,
    [builder, draft, filters],
  );
  const [hovered, setHovered] = useState<HandNotation | null>(null);
  // The category weight window (D151): opened with a right click on a row.
  const [weightPanel, setWeightPanel] = useState<RowTarget | null>(null);
  const [openHand, setOpenHand] = useState<HandNotation | null>(null);
  // Hovering a table row previews it in the grid; a click keeps it (selectedCategory).
  const [hoverCategory, setHoverCategory] = useState<RowTarget | null>(null);
  const highlightTarget = useMemo<RowTarget | null>(
    () =>
      // With the builder open the grid shows only the draft (nothing while
      // it is empty), not the row that was selected before (D111).
      builder
        ? draft
          ? { kind: 'custom', id: DRAFT_ID }
          : null
        : (hoverCategory ?? selectedCategory),
    [builder, draft, hoverCategory, selectedCategory],
  );

  const loadSaved = useCallback(
    (saved: SavedHand): boolean => {
      const loaded = fromSavedHand(saved);
      if (!loaded) return false;
      loadHand(loaded.hand, loaded.villain, { recorded: loaded.recorded, meta: loaded.meta });
      return true;
    },
    [loadHand],
  );

  // Coming from /analisis: load the hand it just saved. Otherwise keep the
  // hand in memory, or reopen the last saved one, or the default test hand.
  useEffect(() => {
    if (!fromAnalysis && useAnalyzerStore.getState().hand) return;
    const saved = readLastHand();
    if (!saved || !loadSaved(saved)) loadDefaultTestHand(loadHand);
    else if (!fromAnalysis) {
      // A reload: each street's filtering as it was left (D148).
      const s = useAnalyzerStore.getState();
      const kept = s.hand ? readSavedStreets(handKey(s.hand, s.meta)) : null;
      if (kept) s.restoreStreets(kept.streets, kept.activeStreet);
    }
    // Clear the flag so going back and forth does not reload (and reset) the hand.
    if (fromAnalysis) void navigate('.', { replace: true, state: null });
  }, [fromAnalysis, loadHand, loadSaved, navigate]);

  // Saves each street's filtering with the hand (D148): a moment after every
  // change, and right away when the page goes (a reload right after an edit).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const save = () => {
      timer = null;
      const s = useAnalyzerStore.getState();
      if (s.hand) {
        writeSavedStreets({
          key: handKey(s.hand, s.meta),
          activeStreet: s.activeStreet,
          streets: s.streets,
        });
      }
    };
    const unsub = useAnalyzerStore.subscribe((s, prev) => {
      if (
        s.streets === prev.streets &&
        s.activeStreet === prev.activeStreet &&
        s.hand === prev.hand &&
        s.meta === prev.meta
      ) {
        return;
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(save, 300);
    });
    const flush = () => {
      if (!timer) return;
      clearTimeout(timer);
      save();
    };
    window.addEventListener('pagehide', flush);
    return () => {
      unsub();
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  const loadTestHand = (h: AnalyzerHandInput, v: ComboWeights, rangeText: string) => {
    loadHand(h, v);
    writeLastHand(toSavedHand(h, rangeText, {}, null));
  };

  // "Cambiar rango" on a real hand: same hand and recorded action, new range.
  const changeRange = (text: string, range: Range) => {
    const state = useAnalyzerStore.getState();
    if (!state.hand) return;
    const source = SAMPLE_RANGES.some((r) => r.id === range.id) ? 'gto' : 'mine';
    const saved = toSavedHand(state.hand, text, state.recorded, {
      ...(state.meta ?? { title: 'Mano', spot: null, warnings: [] }),
      rangeLabel: `${range.name} · ${SOURCE_LABEL[source]}`,
      rangeMissing: null,
    });
    writeLastHand(saved);
    loadSaved(saved);
  };

  // «Editar cartas» (D102, D141): same hand, range, pots and recorded action;
  // new cards. The filtering of every street is kept (the same line on
  // another card), not reset.
  const applyCards = (heroCards: [CardId, CardId], board: CardId[]) => {
    const state = useAnalyzerStore.getState();
    if (!state.hand) return;
    const next: AnalyzerHandInput = { ...state.hand, hero: heroCards, board };
    const note = 'Cartas editadas: la acción registrada es la de la mano original.';
    const meta =
      state.meta && !state.meta.warnings.includes(note)
        ? { ...state.meta, warnings: [...state.meta.warnings, note] }
        : state.meta;
    useAnalyzerStore.getState().replaceCards(heroCards, board, meta);
    writeLastHand(toSavedHand(next, readLastHand()?.range ?? '', state.recorded, meta));
    setEditCardsOpen(false);
  };

  const openTestForm = () => {
    const state = useAnalyzerStore.getState();
    const h = state.hand;
    const text = (ids: readonly CardId[]) => ids.map(formatCard).join(' ');
    const pot = (x: number | undefined) => (x === undefined ? '' : String(x));
    setFormInitial(
      h
        ? {
            hero: text(h.hero),
            board: text(h.board),
            range: readLastHand()?.range || DEFAULT_TEST_HAND.range,
            heroPosition: h.heroPosition ?? '',
            villainPosition: h.villainPosition ?? '',
            pots: { flop: pot(h.pots?.flop), turn: pot(h.pots?.turn), river: pot(h.pots?.river) },
          }
        : DEFAULT_TEST_HAND,
    );
    setFormOpen(true);
    setPasteOpen(false);
  };

  // Real hand from "Pegar mano".
  const loadPasted = (saved: SavedHand) => {
    writeLastHand(saved);
    loadSaved(saved);
    setPasteOpen(false);
  };

  // Another villain (multiway) or the other library first: same real hand,
  // rebuilt from the opponents it saved (D96, D97). Reloads from the presets.
  const repick = (options: OpenOptions) => {
    const state = useAnalyzerStore.getState();
    if (!state.hand) return;
    const current = toSavedHand(state.hand, '', state.recorded, state.meta);
    const next = repickSaved(
      current,
      { prefer: rangeSource, spins: spinsCatalog, cash: cashCatalog, ...options },
      useRangeStore.getState().ranges,
      SAMPLE_RANGES,
    );
    if (!next) return;
    writeLastHand(next);
    loadSaved(next);
  };

  // Another range of the spins catalog (other stack / size, or a spot without folder).
  const applySpinsRange = (r: SpinsRange) => {
    const state = useAnalyzerStore.getState();
    if (!state.hand) return;
    const saved = toSavedHand(state.hand, r.range, state.recorded, {
      ...(state.meta ?? { title: 'Mano', spot: null, warnings: [] }),
      rangeLabel: spinsRangeLabel(r, false),
      rangeMissing: null,
      spinsRangeId: r.id,
      spinsRival: r.rival,
    });
    writeLastHand(saved);
    loadSaved(saved);
  };

  // Another range of the cash GTO catalog (other size, or a spot without range).
  const applyCashRange = (r: CashRange) => {
    const state = useAnalyzerStore.getState();
    if (!state.hand) return;
    const saved = toSavedHand(state.hand, r.range, state.recorded, {
      ...(state.meta ?? { title: 'Mano', spot: null, warnings: [] }),
      rangeLabel: cashRangeLabel(r),
      rangeMissing: null,
      cashRangeId: r.id,
    });
    writeLastHand(saved);
    loadSaved(saved);
  };

  const changeSource = (source: RangeSource) => {
    setRangeSource(source);
    writeRangeSource(source);
    if (useAnalyzerStore.getState().meta?.opponents) repick({ prefer: source });
  };

  const view = useStreetView(activeStreet, filters);
  const st = streets[activeStreet];
  const editedRow = st.rows[st.selectedRow];
  const cont = view?.rows[st.selectedRow] ?? null;
  // «Inv» (D132): the grid shows what does NOT pass the row; edits are mirrored
  // (100 − weight) so what you paint is what you see.
  const inverted = !editingStart && (st.invertedRows?.includes(st.selectedRow) ?? false);
  const shown = (inverted ? view?.inverse[st.selectedRow] : cont) ?? cont;
  const mirror = (w: number | null) => (w === null || !inverted ? w : 100 - w);
  // D135: a raise row filters the villain's betting range and a re-raise row
  // what goes on vs the raise — that range is what the grid and the table show
  // as "in range", like a solver's action tree. The all-in part gets its color.
  const selRow = st.actionRows.find((r) => r.id === st.selectedRow);
  const baseRowId = editingStart ? undefined : selRow?.basedOn;
  const base = (baseRowId ? view?.rows[baseRowId] : undefined) ?? view?.start ?? null;
  const baseName =
    editingStart || !selRow
      ? null
      : selRow.kind === 'raise'
        ? 'su rango de apuesta'
        : selRow.kind === 'reraise'
          ? 'lo que sigue contra tu raise'
          : null;
  const shoveLayer =
    editingStart || inverted || !selRow
      ? undefined
      : selRow.kind === 'raise'
        ? view?.rows[reraiseRowId(selRow.size ?? 3)]
        : selRow.kind === 'reraise'
          ? (cont ?? undefined)
          : undefined;
  const eq = useEquity(hand?.hero ?? null, view?.board ?? null, view?.start ?? null);

  // «Valor / Farol» (D140): the grid colors what it shows by what each combo
  // does vs Hero; the summary sits above it (always on the river).
  // «Valor / Farol» (D140) or «Equity matrix» (D145): reading views of the
  // grid, one at a time.
  const [gridView, setGridView] = useState<'normal' | 'vb' | 'eq'>('normal');
  const vbOn = gridView === 'vb';
  const eqOn = gridView === 'eq';
  const vbWeights = view ? (editingStart ? view.start : (shown ?? null)) : null;
  const eqMatrixCells = useMemo(
    () => (eqOn && view && vbWeights ? equityMatrix(view, vbWeights, eq.table) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eqOn, view, vbWeights, eq.table, eq.version],
  );
  const vbCells = useMemo(
    () =>
      vbOn && view && vbWeights ? valueBluffCells(view, vbWeights, eq.table, activeStreet) : null,
    // eq.version: the table is mutable and fills while the worker runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vbOn, view, vbWeights, eq.table, eq.version, activeStreet],
  );
  // In «Villano apuesta» the summary is about his betting range (the Call
  // row): that is what the call is up against, whatever row the grid shows.
  const betRangeRow = st.mode === 'villain' ? view?.rows[CALL_ROW_ID] : undefined;
  const vbSummaryWeights = betRangeRow ?? vbWeights;
  // D146: who bets names the groups (the villain's bet → valor / farol; Hero's
  // bet → what calls him and wins / loses; otherwise who wins at showdown).
  const vbContext: VbContext = betRangeRow
    ? 'villain-bet'
    : st.mode !== 'villain' &&
        (selRow?.kind === 'bet' || selRow?.kind === 'raise') &&
        !editingStart &&
        !inverted
      ? 'hero-bet'
      : 'showdown';
  const vbSummary = useMemo(
    () =>
      view && vbSummaryWeights && (vbOn || activeStreet === 'river')
        ? valueBluffSummary(view, vbSummaryWeights, eq.table, activeStreet)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vbOn, view, vbSummaryWeights, eq.table, eq.version, activeStreet],
  );

  const cells = useMemo(
    () =>
      view && cont
        ? gridCells(
            view,
            editingStart ? view.start : shown!,
            editingStart ? undefined : editedRow,
            highlightTarget,
            gridFilters,
            base ?? view.start,
            shoveLayer,
          )
        : [],
    [view, cont, shown, editedRow, highlightTarget, gridFilters, editingStart, base, shoveLayer],
  );
  const model = useMemo(
    () =>
      view && cont
        ? tableModel(view, cont, editedRow, eq.table, filters, base ?? view.start, baseName)
        : null,
    // eq.version: the equity table is filled in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, cont, editedRow, eq.table, eq.version, filters, base, baseName],
  );
  // The range pie (D150): what continues by color + what folds; hovering a
  // slice lights its hands up in the grid in that color.
  const rowColors = useRowColorsStore((s) => s.colors);
  const [hoverSlice, setHoverSlice] = useState<PieSliceKey | null>(null);
  const pie = useMemo(
    () =>
      view && cont ? rangePie(view, cont, editedRow, base ?? view.start, filters, rowColors) : null,
    [view, cont, editedRow, base, filters, rowColors],
  );
  const activeSlice = hoverSlice && pie?.hands.has(hoverSlice) ? hoverSlice : null;
  const gridShown = useMemo(() => {
    if (!activeSlice || !pie) return cells;
    const shares = pie.hands.get(activeSlice);
    return cells.map((c) => {
      const share = shares?.get(c.hand) ?? 0;
      return { ...c, highlighted: share > 0, categoryShare: share };
    });
  }, [cells, pie, activeSlice]);
  const heroEq = useMemo(
    () => (view ? equityOf(view.start, eq.table) : Number.NaN),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, eq.table, eq.version],
  );
  // The line on screen (D166): each street's range, pot and stack follow it.
  const recorded = useAnalyzerStore((s) => s.recorded);
  const chainInput = useMemo<ChainInput | null>(
    () => (hand ? { hand, villainPreflop: preflopRange, streets, filters } : null),
    [hand, preflopRange, streets, filters],
  );
  const lineRefs = useMemo(
    () =>
      Object.fromEntries(
        STREETS.map((s): [Street, LineStreetRef] => [
          s,
          {
            refRow: potRefRow(streets[s], s, recorded),
            recordedResponse: streets[s].recordedResponse,
            effStackBb: streets[s].effStackBb,
          },
        ]),
      ) as Record<Street, LineStreetRef>,
    [streets, recorded],
  );
  const onScreenPath = useMemo(() => currentLine(streets), [streets]);
  const onScreen = useMemo(
    () => (chainInput ? lineStreets(chainInput, onScreenPath, lineRefs) : []),
    [chainInput, onScreenPath, lineRefs],
  );
  const lineHere = onScreen.find((x) => x.street === activeStreet);
  const pot = lineHere?.pot ?? hand?.pots?.[activeStreet];
  // Effective stack behind on this street: typed by hand, or from the hand /
  // the line (D133, D166).
  const stackFromHand = lineHere ? lineHere.stack : (hand?.stacks?.[activeStreet] ?? null);
  const effStackBb = st.effStackBb ?? stackFromHand;
  // Each player's stack when this street starts, along the line (D173).
  const stripStacks = useMemo<StripStacks>(() => {
    const seats = meta?.table?.seats;
    const flop = flopStacksOf(
      seats?.find((x) => x.role === 'hero')?.stackBb,
      seats?.find((x) => x.role === 'villain')?.stackBb,
      hand?.stacks?.flop,
    );
    const typed = STREETS.slice(0, STREETS.indexOf(activeStreet) + 1).some(
      (x) => streets[x].effStackBb !== null,
    );
    const i = onScreen.findIndex((x) => x.street === activeStreet);
    const each = typed || i < 0 ? null : playerStacksAt(onScreen, i, flop);
    return {
      hero: each?.hero ?? null,
      villain: each?.villain ?? null,
      effective: effStackBb,
      typed,
    };
  }, [meta, hand, streets, activeStreet, onScreen, effStackBb]);
  const ev = useMemo(() => {
    if (!view) return null;
    const total = sum(view.start);
    const shown = visibleRows(st);
    const call = view.rows[CALL_ROW_ID];
    const betRange = call ? sum(call) : 0;
    let table;
    if (st.mode === 'villain') {
      const inputs: VillainRowInput[] = shown.map((r) => {
        const w = view.rows[r.id];
        if (r.kind === 'fold') return { id: r.id, kind: 'fold' };
        if (r.kind === 'raise') {
          // Of what goes on vs the raise, the part that re-raises all-in (D133).
          const sw = view.rows[reraiseRowId(r.size ?? 3)];
          const shoveSum = sw ? sum(sw) : 0;
          const callOnly = w && sw ? w.map((x, i) => Math.max(0, x - (sw[i] ?? 0))) : null;
          return {
            id: r.id,
            kind: 'raise',
            multiple: r.size ?? 3,
            betRange,
            cont: w ? sum(w) : 0,
            eqCont: w ? equityOf(w, eq.table) : Number.NaN,
            shove:
              sw && callOnly && shoveSum > 0 && effStackBb !== null && pot !== undefined
                ? {
                    cont: shoveSum,
                    eq: equityOf(sw, eq.table),
                    eqCall: equityOf(callOnly, eq.table),
                    allInTo: effStackBb,
                  }
                : null,
          };
        }
        return { id: r.id, kind: 'call', betRange, eq: w ? equityOf(w, eq.table) : Number.NaN };
      });
      table = villainEvTable(inputs, { pot: pot ?? 1, betPct: st.villainBetPct });
    } else {
      const inputs: EvRowInput[] = shown.map((r) => {
        const w = view.rows[r.id];
        return r.kind === 'check' || r.size === undefined
          ? { id: r.id, kind: 'check' }
          : {
              id: r.id,
              kind: 'bet',
              sizePct: r.size,
              cont: w ? sum(w) : 0,
              eqCont: w ? equityOf(w, eq.table) : Number.NaN,
            };
      });
      table = evTable(inputs, { pot: pot ?? 1, total, heroEqFull: heroEq });
    }
    const rows: EvRowView[] = shown.map((r, i) => ({
      ...r,
      ...table.rows[i]!,
      edited: st.rows[r.id]?.edited ?? false,
    }));
    return { rows, bestId: table.bestId, betShare: total > 0 ? betRange / total : Number.NaN };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, st, pot, heroEq, eq.table, eq.version, effStackBb]);

  // Every street, for "Equity por calle" (the background worker fills them).
  const flopView = useStreetView('flop', filters);
  const turnView = useStreetView('turn', filters);
  const riverView = useStreetView('river', filters);
  // «Árbol de líneas» (D171): every line of the street rows, built only while
  // the tree is open; its ranges join the per-street equity tables.
  const [showLines, setShowLines] = useState(false);
  const tree = useMemo(
    () => (showLines && chainInput ? lineTree(chainInput, lineRefs) : null),
    [showLines, chainInput, lineRefs],
  );
  const treeCover = useMemo(() => {
    const nodes = treeNodes(tree);
    const per = (s: Street) =>
      maxWeights(nodes.filter((n) => n.street === s).map((n) => n.view.start));
    return { flop: per('flop'), turn: per('turn'), river: per('river') };
  }, [tree]);
  const streetTables = useStreetTables(
    hand?.hero ?? null,
    [flopView, turnView, riverView],
    treeCover,
  );
  const villainBetPcts = useMemo(
    () => ({
      flop: streets.flop.villainBetPct,
      turn: streets.turn.villainBetPct,
      river: streets.river.villainBetPct,
    }),
    [streets],
  );
  const treeEv = useMemo(
    () => (tree ? lineTreeEv(tree, villainBetPcts, streetTables.tables) : null),
    // streetTables.version: the tables fill in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tree, villainBetPcts, streetTables.tables, streetTables.version],
  );
  const onScreenEv = useMemo(
    () =>
      tree ? (lineEv(onScreen, villainBetPcts, streetTables.tables).nodes[0]?.restEv ?? NaN) : NaN,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tree, onScreen, villainBetPcts, streetTables.tables, streetTables.version],
  );
  const setLine = useAnalyzerStore((s) => s.setLine);
  // The history opens under the street tabs (D168).
  const [showHistory, setShowHistory] = useState(false);
  const history = useMemo(() => {
    if (!hand || !showHistory) return null;
    const input: HistoryInput = {
      log: meta?.log,
      villainName: meta?.villainName ?? null,
      heroLabel: hand.heroPosition ?? 'Hero',
      villainLabel: hand.villainPosition ?? 'Villano',
      board: hand.board,
      line: onScreen,
      pots: hand.pots ?? {},
      villainBetPcts,
      recorded: Object.fromEntries(
        STREETS.map((s) => {
          const st = streets[s];
          const rec = recorded[s];
          return [
            s,
            {
              row: st.actionRows.find((r) => r.id === st.recordedRow) ?? null,
              response: st.recordedResponse,
              villainBetPct: rec?.mode === 'villain' ? rec.betPct : st.villainBetPct,
            },
          ];
        }),
      ),
    };
    const original = originalColumn(input);
    return { original, analyzed: analyzedColumn(input, original) };
  }, [hand, showHistory, meta, onScreen, villainBetPcts, streets, recorded]);
  const streetEquity = useMemo<StreetEquityRow[]>(
    () =>
      [flopView, turnView, riverView]
        .filter((v) => v !== null)
        .map((v, i, all) => {
          // How much of the previous street continued after its played row.
          const prevView = i > 0 ? all[i - 1]! : null;
          const prevState = prevView ? streets[prevView.street] : null;
          // What went on to this street: the played row, or its inverse (D132).
          const passOf = (pv: typeof v, ps: AnalyzerStreetState) =>
            ps.invertedRows?.includes(ps.playedRow)
              ? pv.inverse[ps.playedRow]
              : pv.rows[ps.playedRow];
          const prevPlayed = prevView && prevState ? passOf(prevView, prevState) : undefined;
          const prevRow = prevState?.actionRows.find((r) => r.id === prevState.playedRow);
          const prevTotal = prevView ? sum(prevView.start) : 0;
          const kept =
            prevView && prevPlayed && prevTotal > 0
              ? {
                  share: sum(prevPlayed) / prevTotal,
                  // MDF = 1 − B/(P+B) = 1 / (1 + s).
                  // Only Hero's bets have an MDF; villain-mode rows stay neutral.
                  mdf:
                    prevRow?.kind === 'bet' && prevRow.size !== undefined
                      ? 1 / (1 + prevRow.size / 100)
                      : null,
                }
              : null;
          const table = streetTables.tables[v.street] ?? null;
          const s = streets[v.street];
          const played = passOf(v, s);
          const playedRow = s.actionRows.find((r) => r.id === s.playedRow);
          const total = sum(v.start);
          // Thresholds only depend on the sizes (pot = 1):
          // bet s → B/(P+B) = s/(1+s), B/(P+2B) = s/(1+2s);
          // raise m× a bet b → R/(P+V+R) and R/(P+2R) with V = b, R = m·b;
          // call → pot odds V/(P+2V).
          let playedInfo: StreetEquityRow['played'] = null;
          if (played && total > 0 && playedRow) {
            if (playedRow.kind === 'bet' && playedRow.size !== undefined) {
              const b = playedRow.size / 100;
              playedInfo = {
                foldEq: 1 - sum(played) / total,
                threshold: bluffThreshold(1, b),
                calledBreakEven: calledBreakEven(1, b),
              };
            } else if (playedRow.kind === 'raise' && playedRow.size !== undefined) {
              const callW = v.rows[CALL_ROW_ID];
              const betRange = callW ? sum(callW) : 0;
              const b = s.villainBetPct / 100;
              const r = b * playedRow.size;
              playedInfo = {
                foldEq: betRange > 0 ? 1 - sum(played) / betRange : Number.NaN,
                threshold: raiseThreshold(1, b, r),
                calledBreakEven: calledBreakEven(1, r),
              };
            } else if (playedRow.kind === 'call') {
              playedInfo = {
                foldEq: null,
                threshold: null,
                calledBreakEven: potOddsNeeded(1, s.villainBetPct / 100),
              };
            }
          }
          return {
            street: v.street,
            combos: total,
            heroEq: equityOf(v.start, table),
            playedLabel: playedRow?.label ?? '',
            playedEq: played ? equityOf(played, table) : Number.NaN,
            kept,
            played: playedInfo,
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flopView, turnView, riverView, streets, streetTables.tables, streetTables.version],
  );
  const openCombos = useMemo(
    () =>
      view && cont && openHand
        ? classCombos(
            view,
            editingStart ? view.start : shown!,
            editingStart ? undefined : editedRow,
            openHand,
            filters,
            editingStart ? view.start : (base ?? view.start),
          )
        : null,
    [view, cont, shown, editedRow, openHand, filters, editingStart, base],
  );
  const hoverCells = useMemo(
    () =>
      view && cont && hovered
        ? classCombos(
            view,
            editingStart ? view.start : shown!,
            editingStart ? undefined : editedRow,
            hovered,
            filters,
            editingStart ? view.start : (base ?? view.start),
          )
        : [],
    [view, cont, shown, editedRow, hovered, filters, editingStart, base],
  );
  const hoverTarget = useMemo<ReadonlySet<ComboId> | null>(
    () =>
      view && hovered && highlightTarget && !builder
        ? new Set(targetCombos(view, highlightTarget, gridFilters, hovered))
        : null,
    [view, hovered, highlightTarget, builder, gridFilters],
  );
  const rowTargets = useMemo(
    () => (model ? model.groups.flatMap((g) => g.rows.map((r) => r.target)) : []),
    [model],
  );
  const streetList = useMemo(() => (hand ? availableStreets(hand) : []), [hand]);
  const shortcutsOn =
    builder === null &&
    !libraryOpen &&
    !formOpen &&
    !pasteOpen &&
    !editCardsOpen &&
    io === null &&
    deleting === null;
  useEffect(() => {
    if (!shortcutsOn) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z')
        return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcutsOn, undo]);
  useAnalyzerShortcuts(
    builder === null &&
      !libraryOpen &&
      !formOpen &&
      !pasteOpen &&
      !editCardsOpen &&
      io === null &&
      deleting === null,
    rowTargets,
    streetList,
    (w) => editCategory({ w }),
  );

  if (!hand || !view || !editedRow || !model || !ev) {
    return (
      <p role="status" className="text-sm text-content-muted">
        Cargando…
      </p>
    );
  }

  const villainSpins = meta?.opponents?.find((o) => o.name === meta.villainName)?.spins ?? null;
  const villainCash = meta?.opponents?.find((o) => o.name === meta.villainName)?.cash ?? null;
  const available = availableStreets(hand);
  const tabs: StreetTab[] = STREETS.map((s, i) => {
    const prev = i > 0 ? streets[STREETS[i - 1]!] : null;
    return {
      street: s,
      available: available.includes(s),
      fedBy: prev ? (prev.actionRows.find((r) => r.id === prev.playedRow) ?? null) : null,
      fedInverse: prev?.invertedRows?.includes(prev.playedRow) ?? false,
    };
  });

  const selectedState =
    selectedCategory?.kind === 'cat'
      ? editedRow.cats[selectedCategory.id]
      : selectedCategory
        ? editedRow.custom[selectedCategory.id]
        : undefined;
  const targetLabel = (t: RowTarget | null): string | null =>
    t === null
      ? null
      : t.kind === 'cat'
        ? CATEGORY_INFO[t.id].label
        : t.id === DRAFT_ID
          ? 'filtro en construcción'
          : (filters.find((f) => f.id === t.id)?.name ?? 'Filtro');
  const selectedLabel = targetLabel(selectedCategory);
  const catKey = selectedCategory
    ? `${activeStreet}|${gridTarget}|${st.selectedRow}|${selectedCategory.kind}:${selectedCategory.id}`
    : '';
  const catFresh =
    catEdit && catEdit.key === catKey && catEdit.applied === (editingStart ? view.start : editedRow)
      ? catEdit
      : null;
  const catValue = catFresh?.w ?? (editingStart ? 100 : (selectedState?.w ?? 100));
  const catRule: SuitRule = catFresh?.rule ?? { kind: 'all' };
  const highlightLabel = targetLabel(highlightTarget);
  // D164: the hovered / selected row's definition, under the grid.
  const highlightDefinition = (() => {
    const t = highlightTarget;
    if (!t) return null;
    if (t.kind === 'cat') return CATEGORY_INFO[t.id].definition;
    const f = filters.find((x) => x.id === t.id);
    return f ? `Filtro personalizado: ${describeExpr(f.expr, filters)}.` : null;
  })();

  // The category window (D151) follows the selected row — ↑ / ↓ move it to
  // the next row (D160); deselecting the row (or the builder taking over the
  // grid) closes it.
  const panelTarget = weightPanel && !builder && selectedCategory ? selectedCategory : null;
  // D176: editing the range, the window shows only what was in it when it
  // opened (or is now) — taken once per window, hand and street.
  const openedKey = panelTarget && editingStart && view ? `${catKey}|${view.board.join('')}` : null;
  if (openedStart.key !== openedKey)
    setOpenedStart({ key: openedKey, w: openedKey && view ? Float64Array.from(view.start) : null });
  const panelCells =
    panelTarget && cont
      ? categoryWeightCells(
          view,
          shown ?? cont,
          base ?? view.start,
          panelTarget,
          filters,
          editingStart,
          openedStart.w,
          editingStart ? null : editedRow,
        )
      : null;
  const panelCombos = panelCells?.reduce((a, c) => a + c.combos, 0) ?? 0;
  const panelFollows = (() => {
    if (!panelCells || editingStart) return Number.NaN;
    let num = 0;
    for (const c of panelCells) if (!Number.isNaN(c.weight)) num += c.weight * c.combos;
    return panelCombos > 0 ? num / panelCombos : Number.NaN;
  })();
  const openWeights = (t: RowTarget) => {
    selectCategory(t);
    setWeightPanel(t);
    setOpenHand(null);
  };
  const closeWeights = () => {
    setWeightPanel(null);
    selectCategory(null);
  };
  /** D160: a click on a table row opens its window; on the open one, closes it. */
  const clickRow = (t: RowTarget) => {
    const same = panelTarget !== null && panelTarget.kind === t.kind && panelTarget.id === t.id;
    if (same) closeWeights();
    else openWeights(t);
  };

  const streetName = { flop: 'flop', turn: 'turn', river: 'river' }[activeStreet];
  const startLabel =
    activeStreet === 'flop' ? 'Rango preflop' : `Rango al empezar el ${streetName}`;

  /**
   * `w`: the weight to paint (default: the brush; the category window passes
   * its own). `only`: the category window paints only that row's combos of the
   * hand; the big grid always paints the whole hand (D160).
   */
  const paintCell = (
    h: HandNotation,
    stroke: PaintStroke,
    w: number = brush,
    only: RowTarget | null = null,
  ) => {
    // D178: a row's brush skips the combos a higher row decides.
    const limited = only
      ? targetCombos(view, only, filters, h, editingStart ? null : editedRow)
      : null;
    if (limited && limited.length === 0) return;
    if (editingStart) {
      // In the window, restore = back to how it was when it opened (D177).
      if (stroke === 'restore' && !limited) return;
      const weight = stroke === 'remove' ? 0 : stroke === 'restore' ? 1 : w / 100;
      // The category window (D176–D177): only combos in the range, and the
      // weight relative to it — 100 = como estaba, never more.
      const entries = limited
        ? limited.flatMap((combo) => {
            const ref = startRef(view.start[combo] ?? 0, openedStart.w?.[combo] ?? 0);
            return ref > 0 ? [{ combo, weight: ref * weight }] : [];
          })
        : combosOfClass(h).map((combo) => ({ combo, weight }));
      if (entries.length === 0) return;
      editStart(activeStreet, entries, view.start);
      if (activeStreet === 'flop') persistPreflop();
      setNotice(null);
      return;
    }
    const cell = cells.find((c) => c.hand === h);
    if (stroke === 'paint' && cell && cell.live > 0 && cell.inRange === 0) {
      const baseLabel = baseRowId
        ? st.actionRows.find((r) => r.id === baseRowId)?.label
        : undefined;
      setNotice(
        baseName && baseLabel
          ? `${h} no está en ${baseName}: márcala primero en la fila «${baseLabel}».`
          : `${h} no está en el rango del villano en el ${streetName}: aquí el pincel solo filtra lo que ya está. Para agregarla, elige «${startLabel}» arriba del grid.`,
      );
      return;
    }
    setNotice(null);
    const weight = mirror(stroke === 'restore' ? null : stroke === 'remove' ? 0 : w);
    if (limited) {
      // Only the row's combos of this hand, written per combo.
      setComboOverrides(limited.map((combo) => ({ combo, weight })));
      return;
    }
    setClassOverride(h, weight);
    // The whole hand follows the stroke: drop the per-suit tweaks on it.
    const own = combosOfClass(h).filter((id) => editedRow.comboOverrides[id] !== undefined);
    if (own.length > 0) setComboOverrides(own.map((combo) => ({ combo, weight: null })));
  };

  const setStartCombos = (entries: { combo: number; weight: number | null }[]) => {
    const picked = entries.flatMap((e) =>
      e.weight === null ? [] : [{ combo: e.combo, weight: e.weight / 100 }],
    );
    editStart(activeStreet, picked, view.start);
    if (activeStreet === 'flop') persistPreflop();
  };

  const importRange = (weights: ComboWeights) => {
    checkpoint();
    replaceStart(activeStreet, weights);
    if (activeStreet === 'flop') persistPreflop();
    setIo(null);
    pushToast({
      kind: 'success',
      message:
        activeStreet === 'flop'
          ? 'Rango preflop del villano reemplazado.'
          : `Rango del ${streetName} fijado con el rango importado.`,
    });
  };

  const deleteFilter = (id: string) => {
    setDeleting(null);
    const result = useFiltersStore.getState().deleteFilter(id);
    if (!result.ok) {
      pushToast({
        kind: 'error',
        message: `No se puede borrar: lo usa ${result.usedBy.map((n) => `«${n}»`).join(', ')}.`,
      });
    } else if (selectedCategory?.kind === 'custom' && selectedCategory.id === id) {
      selectCategory(null);
    }
  };

  const filterActions = {
    onNew: () => setBuilder({ initial: null, key: Date.now() }),
    onEdit: (id: string) => {
      const f = filters.find((x) => x.id === id);
      if (f) setBuilder({ initial: f, key: Date.now() });
    },
    onDuplicate: (id: string) => {
      const copy = useFiltersStore.getState().duplicateFilter(id);
      if (copy) pushToast({ kind: 'success', message: `Duplicado como «${copy.name}».` });
    },
    // Asks first in the app's own dialog (D103), not window.confirm.
    onDelete: (id: string) => {
      const f = filters.find((x) => x.id === id);
      if (f) setDeleting(f);
    },
    onExport: () => {
      const blob = new Blob([JSON.stringify(exportFilters(filters), null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sopranozilla-filtros.json';
      a.click();
      URL.revokeObjectURL(url);
    },
    onImport: (file: File) => {
      if (file.size > 1_000_000) {
        pushToast({ kind: 'error', message: 'El archivo es demasiado grande.' });
        return;
      }
      void file.text().then((text) => {
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          pushToast({ kind: 'error', message: 'El archivo no es un JSON válido.' });
          return;
        }
        const parsed = parseFiltersExport(raw);
        if (!parsed.ok) {
          pushToast({ kind: 'error', message: `No se pudo importar: ${parsed.error}.` });
          return;
        }
        const result = useFiltersStore.getState().importFilters(parsed.filters);
        pushToast(
          result.ok
            ? { kind: 'success', message: `Importados ${parsed.filters.length} filtros.` }
            : { kind: 'error', message: 'No se pudo importar: crearía una referencia circular.' },
        );
      });
    },
  };
  const actionLabel = st.actionRows.find((r) => r.id === st.selectedRow)?.label ?? '';
  const hoveredCell = hovered ? cells.find((c) => c.hand === hovered) : undefined;

  const unfiltered = editedRow ? isUnfilteredRow(editedRow) : false;
  const allMarked = editedRow ? isAllMarkedRow(editedRow) : false;
  const bandBtn =
    'flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] hover:bg-surface-hover';
  // What the table edits and its reset buttons (was a full-width band above the grid).
  const rowBand = (
    <div className="mb-2 flex flex-wrap items-center gap-1.5 border-b border-border pb-2 text-xs">
      <p className="min-w-0 flex-1 text-content-muted">
        <span className="font-medium text-content">«{actionLabel}»</span> ·{' '}
        {presetText(st, unfiltered, allMarked)}
        {st.recordedRow === st.selectedRow && (
          <span className="text-content">
            {' '}
            · detectado en la mano
            {st.recordedResponse && ` (${RESPONSE_TEXT[st.mode][st.recordedResponse]})`}
          </span>
        )}
        {PRESETS_ENABLED && editedRow?.edited && (
          <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-px text-[11px] font-medium text-amber-700 dark:text-amber-300">
            editado
          </span>
        )}
      </p>
      {PRESETS_ENABLED && (
        <button
          type="button"
          onClick={() => {
            checkpoint();
            resetSelectedRow();
          }}
          className={bandBtn}
        >
          <RotateCcw className="h-3 w-3" /> Restablecer preset
        </button>
      )}
      <button
        type="button"
        aria-pressed={unfiltered}
        title="Sin filtro: sigue todo el rango y el primer ✓ que marques deja solo esa categoría"
        onClick={() => {
          checkpoint();
          unfilterSelectedRow();
        }}
        className={cn(bandBtn, unfiltered && 'border-accent bg-accent/15 text-content')}
      >
        <FilterX className="h-3 w-3" /> Sin filtro
      </button>
      <button
        type="button"
        aria-pressed={allMarked}
        title="Marca todas las manos hechas al 100: un clic en un ✓ saca solo esa categoría"
        onClick={() => {
          checkpoint();
          fillSelectedRow();
        }}
        className={cn(bandBtn, allMarked && 'border-accent bg-accent/15 text-content')}
      >
        <CheckCheck className="h-3 w-3" /> Todo ✓ 100
      </button>
      <button
        type="button"
        title="Nada sigue: marca ✓ solo lo que quieras"
        onClick={() => {
          checkpoint();
          clearSelectedRow();
        }}
        className={bandBtn}
      >
        <Eraser className="h-3 w-3" /> Vaciar
      </button>
    </div>
  );

  const toggle = (target: RowTarget, mark: 'follow' | 'exclude') => {
    checkpoint();
    if (editingStart) setSwitchedNote(true);
    markRow(target, mark);
  };

  // The range circle (D150): under the grid, or with room its own column at
  // the far left, bigger (D169, D174).
  const pieNode =
    pie && !vbOn && !eqOn ? (
      <RangePieChart
        big={xwide}
        pie={pie}
        title={
          baseName
            ? `De ${baseName}, lo que sigue en «${actionLabel}»`
            : `Lo que sigue en «${actionLabel}»`
        }
        hovered={activeSlice}
        onHover={setHoverSlice}
      />
    ) : null;

  const evPanel = (
    <EvPanel
      mode={st.mode}
      onMode={setMode}
      villainBetPct={st.villainBetPct}
      onVillainBet={setVillainBet}
      betShare={ev.betShare}
      onAddRaise={addRaiseSize}
      rows={ev.rows}
      bestId={ev.bestId}
      pot={pot}
      pending={eq.table === null || eq.progress !== null}
      selectedRow={st.selectedRow}
      playedRow={st.playedRow}
      recordedRow={st.recordedRow}
      onSelect={selectRow}
      onAddSize={addBetSize}
      effStack={effStackBb}
      stackFromHand={stackFromHand}
      onEffStack={setEffStack}
      reraiseCombos={(m: number) => {
        const w = view.rows[reraiseRowId(m)];
        return w ? sum(w) : 0;
      }}
      raiseSplit={(m: number) => {
        // Shares of his betting range (the Call row) vs the raise of m×.
        const betW = view.rows[CALL_ROW_ID];
        const bet = betW ? sum(betW) : 0;
        if (!(bet > 0)) return null;
        const raiseW = view.rows[raiseRowIdOf(m)];
        const shoveW = view.rows[reraiseRowId(m)];
        const goOn = Math.min(raiseW ? sum(raiseW) : 0, bet);
        const allin = Math.min(shoveW ? sum(shoveW) : 0, goOn);
        return { fold: 1 - goOn / bet, call: (goOn - allin) / bet, allin: allin / bet };
      }}
      onRemove={(id: string) => {
        checkpoint();
        removeRow(id);
      }}
    />
  );

  return (
    <>
      <PageHeader
        eyebrow="Beta"
        title="Sopranozilla"
        description="Filtra el rango del villano por categorías, con pesos, y mira tu equity al instante."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setPasteOpen((o) => !o);
                setFormOpen(false);
              }}
              aria-expanded={pasteOpen}
              className="flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm text-content-muted hover:bg-surface-hover hover:text-content"
            >
              <ClipboardPaste className="h-4 w-4" /> Pegar mano
            </button>
            <button
              type="button"
              onClick={() => (formOpen ? setFormOpen(false) : openTestForm())}
              aria-expanded={formOpen}
              className="flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm text-content-muted hover:bg-surface-hover hover:text-content"
            >
              <FlaskConical className="h-4 w-4" /> Mano de prueba
            </button>
          </div>
        }
      />

      {pasteOpen && (
        <PasteHandForm
          prefer={rangeSource}
          onLoad={loadPasted}
          onClose={() => setPasteOpen(false)}
        />
      )}
      {formOpen && (
        <TestHandForm
          initial={formInitial}
          onLoad={loadTestHand}
          onClose={() => setFormOpen(false)}
        />
      )}
      {deleting && (
        <ConfirmDeleteFilter
          filter={deleting}
          filters={filters}
          onConfirm={() => deleteFilter(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
      {editCardsOpen && (
        <EditCardsDialog
          hero={hand.hero}
          board={hand.board}
          onApply={applyCards}
          onClose={() => setEditCardsOpen(false)}
        />
      )}

      {meta && (
        <section className="mb-3 rounded-xl border border-border bg-surface/40 px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{meta.title}</span>
            {meta.spot && <span className="text-content-muted">{meta.spot}</span>}
            <span className="text-content-muted">
              Rango del villano:{' '}
              <span className="text-content">{meta.rangeLabel ?? 'sin elegir'}</span>
            </span>
            {meta.opponents && !villainSpins && (
              <span
                role="group"
                aria-label="Buscar el rango primero en"
                className="ml-auto flex items-center gap-1 text-xs text-content-muted"
              >
                Buscar primero en
                {(['gto', 'mine'] as const).map((src) => (
                  <button
                    key={src}
                    type="button"
                    aria-pressed={rangeSource === src}
                    onClick={() => changeSource(src)}
                    className={cn(
                      'rounded-md border px-2 py-0.5',
                      rangeSource === src
                        ? 'border-accent bg-accent/15 text-content'
                        : 'border-border hover:bg-surface-hover',
                    )}
                  >
                    {SOURCE_LABEL[src]}
                  </button>
                ))}
              </span>
            )}
            <button
              type="button"
              onClick={() => setLibraryOpen(true)}
              className={cn(
                'flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-hover',
                (!meta.opponents || villainSpins) && 'ml-auto',
              )}
            >
              <Library className="h-3.5 w-3.5" />{' '}
              {meta.rangeLabel ? 'Cambiar rango' : 'Elegir rango'}
            </button>
          </div>
          {villainSpins && (
            <SpinsBar
              info={villainSpins}
              catalog={spinsCatalog}
              currentId={meta.spinsRangeId}
              rival={meta.spinsRival ?? 'regular'}
              onPick={applySpinsRange}
              onRival={(rival) => repick({ rival })}
            />
          )}
          {villainCash && (
            <CashBar
              info={villainCash}
              catalog={cashCatalog}
              currentId={meta.cashRangeId}
              onPick={applyCashRange}
            />
          )}
          {meta.table && (
            <TableSeats
              table={meta.table}
              pickable={
                meta.opponents && meta.opponents.length > 1 ? meta.opponents.map((o) => o.name) : []
              }
              onPickVillain={(name) => repick({ villain: name })}
            />
          )}
          {meta.opponents && meta.opponents.length > 1 && (
            <p className="mt-1 text-xs text-sky-700 dark:text-sky-300">
              Bote multiway: se analiza contra {meta.villainName}. Toca otro rival en la mesa (borde
              punteado) para analizar contra él.
            </p>
          )}
          {meta.rangeMissing && (
            <p role="alert" className="mt-1 text-xs text-amber-700 dark:text-amber-300">
              {meta.rangeMissing}
              {!villainSpins && !villainCash && ' Elige el rango del villano en la biblioteca.'}
            </p>
          )}
          {meta.warnings.map((w) => (
            <p key={w} className="mt-1 text-xs text-content-muted">
              {w}
            </p>
          ))}
        </section>
      )}
      {io === 'export' && cont && (
        <ExportRangeDialog
          street={activeStreet}
          rowLabel={actionLabel}
          start={view.start}
          row={cont}
          live={view.liveMask}
          onClose={() => setIo(null)}
        />
      )}
      {io === 'import' && (
        <ImportRangeDialog
          street={activeStreet}
          live={view.liveMask}
          onImport={importRange}
          onClose={() => setIo(null)}
        />
      )}
      {libraryOpen && (
        <RangeLibraryDialog
          onUse={(text, range) => {
            changeRange(text, range);
            setLibraryOpen(false);
          }}
          onClose={closeLibrary}
        />
      )}

      <TopBar
        hero={hand.hero}
        heroPosition={hand.heroPosition}
        villainPosition={hand.villainPosition}
        street={activeStreet}
        tabs={tabs}
        onStreet={setActiveStreet}
        rangeCombos={sum(view.start)}
        heroEq={heroEq}
        progress={eq.progress}
        streetEquity={streetEquity}
        onEditCards={() => setEditCardsOpen(true)}
        line={
          <LineBar
            line={onScreen}
            street={activeStreet}
            villainBetPcts={villainBetPcts}
            onStreet={setActiveStreet}
          />
        }
        tools={
          <div className="ml-auto flex items-start gap-1.5">
            <button
              type="button"
              aria-expanded={showLines}
              onClick={() => setShowLines((o) => !o)}
              title="Todas tus líneas en un árbol: clic en una rama para ponerte en ella"
              className={cn(
                'flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                showLines
                  ? 'border-accent bg-accent/15 text-content'
                  : 'border-border text-content-muted hover:bg-surface-hover hover:text-content',
              )}
            >
              <GitBranch className="h-3.5 w-3.5" /> Árbol
            </button>
            <button
              type="button"
              aria-expanded={showHistory}
              onClick={() => setShowHistory((o) => !o)}
              title="La mano como se jugó y la línea que estás analizando"
              className={cn(
                'flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                showHistory
                  ? 'border-accent bg-accent/15 text-content'
                  : 'border-border text-content-muted hover:bg-surface-hover hover:text-content',
              )}
            >
              <ScrollText className="h-3.5 w-3.5" /> Historial
            </button>
          </div>
        }
      />
      {showLines && tree && treeEv && (
        <LineTree
          root={tree}
          ev={treeEv}
          current={onScreenPath}
          currentEv={onScreenEv}
          onAnalyze={(path, focus) => setLine(path, focus)}
        />
      )}
      {showHistory && history && (
        <HistoryPanel original={history.original} analyzed={history.analyzed} />
      )}

      {builder && (
        <FilterBuilder
          key={builder.key}
          initial={builder.initial}
          filters={filters}
          view={view}
          onDraft={setDraft}
          onSaved={(f) => {
            setBuilder(null);
            selectCategory({ kind: 'custom', id: f.id });
            pushToast({ kind: 'success', message: `Filtro «${f.name}» guardado.` });
          }}
          onClose={() => setBuilder(null)}
          renderGrid={(onHover) => (
            <>
              <BoardStrip
                street={activeStreet}
                board={view.board}
                hero={hand.hero}
                pot={pot}
                stacks={stripStacks}
              />
              {/* Read-only here: it shows the draft, editing stays on the page. */}
              <SzGrid
                cells={cells}
                readOnly
                onPaint={noop}
                onHover={onHover}
                onOpen={noop}
                openHand={null}
              />
            </>
          )}
        />
      )}

      {eq.error && (
        <p role="alert" className="mb-3 text-sm text-danger">
          No se pudo calcular la equity: {eq.error}
        </p>
      )}

      <div ref={layoutRef}>
        <div
          className={cn(
            'grid gap-3',
            layout === 'wide' &&
              (xwide
                ? 'grid-cols-[minmax(18rem,22rem)_minmax(20rem,24rem)_minmax(26rem,1fr)_minmax(18rem,26rem)]'
                : 'grid-cols-[minmax(20rem,24rem)_minmax(26rem,1fr)_18rem]'),
            layout === 'medium' && 'grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]',
          )}
        >
          {/* With room the circle leads the row, as in the reference tool (D174). */}
          {xwide && <div className={cn('min-w-0', STICKY_COLUMN)}>{pieNode}</div>}
          {/* Sticky so the grid stays in view while scrolling the category table. */}
          <div className={cn('min-w-0', layout !== 'narrow' && STICKY_COLUMN)}>
            <BoardStrip
              street={activeStreet}
              board={view.board}
              hero={hand.hero}
              pot={pot}
              stacks={stripStacks}
              onEdit={() => setEditCardsOpen(true)}
            />
            <GridEditBar
              street={activeStreet}
              target={gridTarget}
              switchedNote={switchedNote && !editingStart}
              onTarget={(t) => {
                setSwitchedNote(false);
                setGridTarget(t);
                setNotice(null);
              }}
              rowLabel={actionLabel}
              brush={brush}
              onBrush={(w) => {
                setBrush(w);
                // Picking a brush weight means painting (D163).
                if (!editingStart) setPaintOn(true);
              }}
              paintOn={paintOn}
              onPaintOn={setPaintOn}
              startFixed={Boolean(st.startOverride)}
              onUnfix={() => {
                checkpoint();
                clearStartOverride(activeStreet);
              }}
              onImport={() => setIo('import')}
              onExport={() => setIo('export')}
              canUndo={undoDepth > 0}
              onUndo={undo}
              inverted={inverted}
              onToggleInverse={() => {
                checkpoint();
                toggleInverse(st.selectedRow);
              }}
              inverseCombos={inverted && shown ? sum(shown) : 0}
              rowIsPlayed={st.selectedRow === st.playedRow}
              baseHint={
                selRow?.kind === 'raise'
                  ? 'Gris = su rango de apuesta. De ahí, ámbar paga tu raise, rojo va all-in y lo que queda gris foldea (✗ en la tabla).'
                  : selRow?.kind === 'reraise'
                    ? 'Gris = lo que sigue contra tu raise. Marca lo que va all-in (rojo); el resto paga.'
                    : null
              }
              nextStreet={
                activeStreet === 'flop' ? 'turn' : activeStreet === 'turn' ? 'river' : null
              }
              vb={vbOn}
              eqMatrix={eqOn}
              onToggleEqMatrix={() => {
                setGridView((v) => (v === 'eq' ? 'normal' : 'eq'));
                setOpenHand(null);
              }}
              onToggleVb={() => {
                setGridView((v) => (v === 'vb' ? 'normal' : 'vb'));
                setOpenHand(null);
              }}
            />
            {vbSummary && (
              <ValueBluffBar
                street={activeStreet}
                summary={vbSummary}
                context={vbContext}
                title={
                  betRangeRow
                    ? 'Su rango de apuesta'
                    : vbContext === 'hero-bet'
                      ? `Lo que te paga «${actionLabel}»`
                      : editingStart
                        ? `Rango al empezar el ${activeStreet}`
                        : `Lo que sigue en «${actionLabel}»`
                }
                call={
                  betRangeRow && pot !== undefined && pot > 0
                    ? {
                        need: potOddsNeeded(pot, (pot * st.villainBetPct) / 100),
                        bet: (pot * st.villainBetPct) / 100,
                      }
                    : null
                }
              />
            )}
            <SzGrid
              cells={gridShown}
              highlightHex={activeSlice ? sliceHex(activeSlice) : null}
              readOnly={vbOn || eqOn}
              eqMatrix={eqMatrixCells}
              vb={vbCells}
              onPaint={paintCell}
              onStrokeStart={() => checkpoint()}
              onHover={setHovered}
              onOpen={(h) => setOpenHand((o) => (o === h ? null : h))}
              openHand={openHand}
              byType={preflopMode}
              viewOnly={!editingStart && !paintOn}
            />
            {!vbOn &&
              !eqOn &&
              (preflopMode ? (
                <TypeLegend />
              ) : (
                <GridLegend shove={!!shoveLayer && !editingStart} rowLabel={highlightLabel} />
              ))}
            {preflopMode && !vbOn && !eqOn && (
              <PreflopRangePanel
                key={`${hand.hero.join()}|${view.board.join()}`}
                weights={preflopRange}
                brush={brush}
                onCheckpoint={checkpoint}
                onReplace={(w) => {
                  replaceStart('flop', w);
                  persistPreflop();
                }}
                onAdd={(hands) => {
                  editStart(
                    'flop',
                    hands.flatMap((h) =>
                      combosOfClass(h).map((combo) => ({ combo, weight: brush / 100 })),
                    ),
                    view.start,
                  );
                  persistPreflop();
                }}
              />
            )}
            <HoverCombos
              hand={hoveredCell && hoveredCell.live > 0 ? hoveredCell.hand : null}
              cells={hoverCells}
              inTarget={hoverTarget}
              targetLabel={highlightLabel}
              mode={editingStart ? 'start' : 'row'}
              heroEq={(id) => eq.table?.[id] ?? Number.NaN}
              vb={
                vbOn
                  ? {
                      kindOf: (id) => vbKindOf(eq.table?.[id] ?? Number.NaN, activeStreet),
                      words: vbLabels(vbContext, activeStreet),
                    }
                  : null
              }
              hint={
                highlightLabel
                  ? `«${highlightLabel}»${highlightDefinition ? `: ${highlightDefinition}` : ''} Marco violeta: sus manos. Pasa el cursor por una mano para ver qué palos entran.`
                  : !editingStart && !paintOn
                    ? 'Pasa el cursor por una mano para ver sus combos por palo. Clic para editarlos.'
                    : 'Pasa el cursor por una mano para ver sus combos por palo. Shift+clic para editarlos.'
              }
            />
            {notice && (
              <p role="alert" className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                {notice}
              </p>
            )}
            {!xwide && pieNode}
            {openHand && openCombos && (
              <FloatingPanel
                hand={openHand}
                label={`Combos de ${openHand}`}
                onClose={() => setOpenHand(null)}
              >
                <SuitPicker
                  key={`${openHand}-${gridTarget}-${inverted ? 'inv' : ''}`}
                  hand={openHand}
                  cells={openCombos}
                  mode={editingStart ? 'start' : 'row'}
                  inverted={inverted}
                  className="p-3"
                  onSet={(entries) => {
                    checkpoint();
                    if (editingStart) setStartCombos(entries);
                    else
                      setComboOverrides(entries.map((e) => ({ ...e, weight: mirror(e.weight) })));
                  }}
                  onClose={() => setOpenHand(null)}
                />
              </FloatingPanel>
            )}
            {selectedLabel && !panelTarget && selectedCategory && (
              <button
                type="button"
                onClick={() => openWeights(selectedCategory)}
                className="mt-3 w-full rounded-xl border border-violet-400/60 bg-surface/40 px-3 py-2 text-left text-xs text-content-muted hover:bg-surface-hover"
              >
                <span className="text-content">«{selectedLabel}»</span>: peso, color y palos de toda
                la categoría → <span className="font-medium text-content">abrir</span> (o clic en la
                fila)
              </button>
            )}
            {panelTarget && panelCells && selectedLabel && (
              <FloatingPanel
                hand="AA"
                label={`Peso de «${selectedLabel}»`}
                onClose={closeWeights}
                className="w-[27rem]"
              >
                <CategoryWeightPanel
                  key={`${catKey}|${inverted ? 'inv' : ''}`}
                  label={selectedLabel}
                  meaning={
                    editingStart
                      ? `peso de sus combos en el ${activeStreet === 'flop' ? 'rango preflop' : `rango del ${streetName}`} (100 = como estaba)`
                      : `qué % sigue en «${actionLabel}»`
                  }
                  cells={panelCells}
                  combos={panelCombos}
                  total={model?.total ?? 0}
                  follows={panelFollows}
                  color={rowColorOf(panelTarget, rowColors)}
                  onColor={(c) => useRowColorsStore.getState().setColor(panelTarget, c)}
                  initialWeight={catValue}
                  onPaint={(h, stroke, w) => paintCell(h, stroke, w, panelTarget)}
                  onStrokeStart={() => checkpoint()}
                  onApplyAll={(w) => editCategory({ w })}
                  rule={catRule}
                  onRule={(rule) => editCategory({ rule })}
                  onClose={closeWeights}
                  ownerOf={(id) => {
                    const t = rowRefOf(id);
                    const key = rowColorOf(t, rowColors);
                    return {
                      label: targetLabel(t) ?? id,
                      hex: key ? ROW_COLORS[key].hex : NO_COLOR_HEX,
                    };
                  }}
                  onOpenOwner={(id) => openWeights(rowRefOf(id))}
                />
              </FloatingPanel>
            )}
          </div>
          <div className="min-w-0">
            <CategoryTable
              model={model}
              filters={filters}
              filterActions={filterActions}
              selected={selectedCategory}
              hovered={hoverCategory}
              onHover={setHoverCategory}
              onSelect={clickRow}
              onToggle={toggle}
              unfiltered={unfiltered}
              header={rowBand}
              equityPending={eq.progress !== null || eq.table === null}
              compact={layout !== 'narrow'}
              colorOf={(t) => rowColorOf(t, rowColors)}
              onOpenWeights={openWeights}
            />
          </div>
          {layout === 'wide' && <div className={cn('min-w-0', STICKY_COLUMN)}>{evPanel}</div>}
        </div>
        {layout !== 'wide' && <div className="mt-3">{evPanel}</div>}
      </div>
    </>
  );
}
