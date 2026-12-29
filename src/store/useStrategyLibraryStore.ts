import { create } from 'zustand';
import type { GameMode, Strategy } from '../types';
import {
  createStrategy,
  deleteStrategy,
  duplicateStrategy,
  mostRecent,
  upsertStrategy,
  DEFAULT_STRATEGY_NAME,
} from '../domain/strategyLibrary';
import { validateStrategy } from '../domain/strategyIo';
import { useEditorStore } from './useEditorStore';
import { idbStorage, type KeyValueStorage } from './useMapObjectsStore';
import { newId } from '../utils/newId';

export const STRATEGIES_KEY = 'ftp:strategies';
export const ACTIVE_STRATEGY_KEY = 'ftp:active-strategy-id';
export const SAVE_DEBOUNCE_MS = 400;

export type SaveStatus = 'loading' | 'saving' | 'saved' | 'error';

interface StrategyLibraryState {
  /** Все стратегии; открытая хранится и в редакторе, сюда попадает при каждом изменении. */
  strategies: Strategy[];
  activeId: string;
  saveStatus: SaveStatus;
  persistError: string | null;
  open: (id: string) => void;
  create: (name: string, mode: GameMode) => void;
  duplicate: (id: string) => void;
  remove: (id: string) => void;
  /** Добавить (уже с новыми id) и сразу открыть. */
  addAndOpen: (s: Strategy) => void;
}

const initial = useEditorStore.getState().strategy;
const load = (s: Strategy) => useEditorStore.getState().loadStrategy(s);

export const useStrategyLibraryStore = create<StrategyLibraryState>()((set, get) => ({
  strategies: [initial],
  activeId: initial.id,
  saveStatus: 'loading',
  persistError: null,
  open: (id) => {
    const s = get().strategies.find((x) => x.id === id);
    if (!s || id === get().activeId) return;
    set({ activeId: id });
    load(s);
  },
  create: (name, mode) => get().addAndOpen(createStrategy(name, mode)),
  duplicate: (id) => {
    const s = get().strategies.find((x) => x.id === id);
    if (s) set((st) => ({ strategies: [...st.strategies, duplicateStrategy(s, newId)] }));
  },
  remove: (id) => {
    const st = get();
    const r = deleteStrategy(st.strategies, id, st.activeId, () => createStrategy(DEFAULT_STRATEGY_NAME, 'squad'));
    set(r);
    const next = r.strategies.find((x) => x.id === r.activeId);
    if (r.activeId !== st.activeId && next) load(next);
  },
  addAndOpen: (s) => {
    set((st) => ({ strategies: upsertStrategy(st.strategies, s), activeId: s.id }));
    load(s);
  },
}));

function validateLibrary(v: unknown): { ok: true; strategies: Strategy[] } | { ok: false; error: string } {
  if (!Array.isArray(v)) return { ok: false, error: 'список стратегий не массив' };
  const strategies: Strategy[] = [];
  for (let i = 0; i < v.length; i++) {
    const r = validateStrategy(v[i]);
    if (!r.ok) return { ok: false, error: `стратегия #${i + 1}: ${r.error}` };
    strategies.push(r.strategy);
  }
  return { ok: true, strategies };
}

/**
 * Читает библиотеку из IndexedDB, открывает последнюю стратегию и включает автосохранение с задержкой.
 * - данных нет или список пуст → одна новая стратегия;
 * - битые данные → копия сырых данных в отдельный ключ, затем чистая библиотека;
 * - чтение не удалось или копию сделать нельзя → работаем в памяти и НИЧЕГО не пишем.
 * Возвращает функцию отписки.
 */
export async function connectStrategyPersistence(
  storage: KeyValueStorage = idbStorage,
  now: number = Date.now(),
  debounceMs: number = SAVE_DEBOUNCE_MS,
): Promise<() => void> {
  const lib = useStrategyLibraryStore;
  const fresh = () => createStrategy(DEFAULT_STRATEGY_NAME, 'squad', now);

  // открытая стратегия попадает в библиотеку при каждом изменении — и в режиме без записи тоже
  const offEditor = useEditorStore.subscribe((st, prev) => {
    if (st.strategy !== prev.strategy) {
      lib.setState((l) => ({ strategies: upsertStrategy(l.strategies, st.strategy) }));
    }
  });
  const readOnly = (persistError: string) => {
    lib.setState({ saveStatus: 'error', persistError });
    return offEditor;
  };

  let stored: unknown;
  let storedActive: unknown;
  try {
    stored = await storage.get(STRATEGIES_KEY);
    storedActive = await storage.get(ACTIVE_STRATEGY_KEY);
  } catch {
    return readOnly('Не удалось прочитать стратегии из IndexedDB: изменения не сохраняются');
  }

  let strategies: Strategy[] = [];
  let persistError: string | null = null;
  if (stored !== undefined) {
    const r = validateLibrary(stored);
    if (r.ok) {
      strategies = r.strategies;
    } else {
      const backupKey = `${STRATEGIES_KEY}:corrupt-${now}`;
      const backedUp = await storage.set(backupKey, stored).then(
        () => true,
        () => false,
      );
      if (!backedUp) return readOnly(`Стратегии в хранилище повреждены (${r.error}), копию сделать не удалось: изменения не сохраняются`);
      persistError = `Стратегии в хранилище повреждены (${r.error}). Копия сохранена в ключ ${backupKey}`;
    }
  }
  if (strategies.length === 0) strategies = [fresh()];
  const active = strategies.find((s) => s.id === storedActive) ?? mostRecent(strategies) ?? fresh();

  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;
  const write = async () => {
    timer = null;
    const mine = ++seq;
    const { strategies: list, activeId } = lib.getState();
    try {
      await storage.set(STRATEGIES_KEY, list);
      await storage.set(ACTIVE_STRATEGY_KEY, activeId);
      // пока писали, могли прийти новые правки — их статус выставит следующая запись
      if (mine === seq && timer === null) lib.setState({ saveStatus: 'saved' });
    } catch {
      lib.setState({ saveStatus: 'error', persistError: 'Не удалось сохранить стратегии в IndexedDB' });
    }
  };
  const schedule = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => void write(), debounceMs);
    if (lib.getState().saveStatus !== 'saving') lib.setState({ saveStatus: 'saving' });
  };
  // shortcut: при закрытии вкладки запись запускается, но IndexedDB может не успеть; правки последних ~0,4 с могут потеряться.
  const flush = () => {
    if (timer === null) return;
    clearTimeout(timer);
    void write();
  };

  // подписка до setState: сама загрузка тоже записывается (новая стратегия, сброс после порчи)
  const offLib = lib.subscribe((st, prev) => {
    if (st.strategies !== prev.strategies || st.activeId !== prev.activeId) schedule();
  });
  const hasWindow = typeof window !== 'undefined';
  if (hasWindow) window.addEventListener('pagehide', flush);

  lib.setState({ strategies, activeId: active.id, persistError, saveStatus: 'saved' });
  useEditorStore.getState().loadStrategy(active);

  return () => {
    offEditor();
    offLib();
    if (hasWindow) window.removeEventListener('pagehide', flush);
    if (timer !== null) clearTimeout(timer);
  };
}
