/** Чистый стек истории (Undo/Redo) с лимитом и объединением быстрых однотипных правок. */

export const HISTORY_LIMIT = 30;
/** Правки с одинаковым ключом чаще этого интервала — один шаг (набор текста, перетаскивание, ползунок). */
export const COALESCE_MS = 1000;

export interface History<T> {
  past: T[];
  future: T[];
  /** Ключ последней записанной правки (null — не объединять). */
  lastKey: string | null;
  lastAt: number;
}

export const emptyHistory = <T>(): History<T> => ({ past: [], future: [], lastKey: null, lastAt: 0 });

/**
 * Записывает состояние до правки. Повтор той же правки (тот же key) в пределах COALESCE_MS
 * не создаёт новый шаг: в past остаётся состояние до начала серии. Любая правка очищает future.
 */
export function record<T>(h: History<T>, before: T, key: string | null, now: number, limit = HISTORY_LIMIT): History<T> {
  if (key !== null && key === h.lastKey && now - h.lastAt <= COALESCE_MS && h.past.length > 0) {
    return { ...h, future: [], lastAt: now };
  }
  return { past: [...h.past, before].slice(-limit), future: [], lastKey: key, lastAt: now };
}

/** Шаг назад: null, если отменять нечего. present — текущее состояние, уходит в future. */
export function undo<T>(h: History<T>, present: T): { history: History<T>; value: T } | null {
  const value = h.past[h.past.length - 1];
  if (value === undefined) return null;
  return { value, history: { past: h.past.slice(0, -1), future: [present, ...h.future], lastKey: null, lastAt: 0 } };
}

/** Шаг вперёд: null, если возвращать нечего. present уходит в past. */
export function redo<T>(h: History<T>, present: T, limit = HISTORY_LIMIT): { history: History<T>; value: T } | null {
  const [value, ...future] = h.future;
  if (value === undefined) return null;
  return { value, history: { past: [...h.past, present].slice(-limit), future, lastKey: null, lastAt: 0 } };
}
