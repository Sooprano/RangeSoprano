// The user's color for each table row (D150), persisted. Only the rows that
// differ from the default are stored; the value is a palette key (or null =
// «sin color»), validated with Zod on load — never a hex.

import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import { z } from 'zod';
import { createSafeJSONStorage } from '@/store/persist';
import { DEFAULT_ROW_COLORS, ROW_COLOR_KEYS, rowKey, type RowColorKey } from '../ui/rowColors';
import type { RowTarget } from './analyzerStore';

export const ROW_COLORS_STORE_KEY = 'range-soprano/sopranozilla-colors';

type Persisted = { colors: Record<string, RowColorKey | null> };

type RowColorsStore = Persisted & {
  /** Sets the row's color (null = sin color); the default color clears the override. */
  setColor: (target: RowTarget, color: RowColorKey | null) => void;
  /** Every row back to its default color. */
  resetColors: () => void;
};

const zPersisted = z
  .object({
    colors: z.record(z.string().max(120), z.enum(ROW_COLOR_KEYS).nullable()),
  })
  .strict();

export const useRowColorsStore = create<RowColorsStore>()(
  persist(
    (set, get) => ({
      colors: {},
      setColor: (target, color) => {
        const key = rowKey(target);
        const fallback = target.kind === 'cat' ? (DEFAULT_ROW_COLORS[target.id] ?? null) : null;
        const colors = { ...get().colors };
        if (color === fallback) delete colors[key];
        else colors[key] = color;
        set({ colors });
      },
      resetColors: () => set({ colors: {} }),
    }),
    {
      name: ROW_COLORS_STORE_KEY,
      version: 1,
      storage: createSafeJSONStorage() as PersistStorage<Persisted>,
      partialize: (s) => ({ colors: s.colors }),
      merge: (persisted, current) => {
        const parsed = zPersisted.safeParse(persisted);
        return parsed.success ? { ...current, colors: parsed.data.colors } : current;
      },
    },
  ),
);
