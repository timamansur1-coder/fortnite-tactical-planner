import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { KeyValueStorage } from './useMapObjectsStore';
import { useEditorStore } from './useEditorStore';
import {
  ACTIVE_STRATEGY_KEY,
  STRATEGIES_KEY,
  connectStrategyPersistence,
  useStrategyLibraryStore,
} from './useStrategyLibraryStore';
import { createStrategy } from '../domain/strategyLibrary';

const lib = () => useStrategyLibraryStore.getState();
const ed = () => useEditorStore.getState();
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const DEBOUNCE = 20;

const memStorage = (initial: Record<string, unknown> = {}) => {
  const data = new Map<string, unknown>(Object.entries(initial));
  let writes = 0;
  const storage: KeyValueStorage = {
    get: (k) => Promise.resolve(data.get(k)),
    set: (k, v) => {
      writes++;
      data.set(k, v);
      return Promise.resolve();
    },
  };
  return { data, storage, writes: () => writes };
};

let off: () => void = () => undefined;
beforeEach(() => {
  const s = createStrategy('Init', 'squad', 0);
  ed().loadStrategy(s);
  useStrategyLibraryStore.setState({ strategies: [s], activeId: s.id, saveStatus: 'loading', persistError: null });
});
afterEach(() => off());

describe('connectStrategyPersistence', () => {
  it('first run: creates one default strategy and saves it under separate keys', async () => {
    const m = memStorage();
    off = await connectStrategyPersistence(m.storage, 1, DEBOUNCE);
    expect(lib().strategies).toHaveLength(1);
    expect(ed().strategy.name).toBe('Новая стратегия');
    await wait(DEBOUNCE + 10);
    expect(m.data.get(STRATEGIES_KEY)).toEqual(lib().strategies);
    expect(m.data.get(ACTIVE_STRATEGY_KEY)).toBe(ed().strategy.id);
    expect(lib().saveStatus).toBe('saved');
  });

  it('restores the last opened strategy', async () => {
    const a = createStrategy('A', 'duo', 1);
    const b = { ...createStrategy('B', 'solo', 2), updatedAt: 99 };
    const m = memStorage({ [STRATEGIES_KEY]: [a, b], [ACTIVE_STRATEGY_KEY]: a.id });
    off = await connectStrategyPersistence(m.storage, 5, DEBOUNCE);
    expect(ed().strategy).toEqual(a);
    expect(lib().activeId).toBe(a.id);
    expect(lib().strategies.map((s) => s.name)).toEqual(['A', 'B']);
  });

  it('falls back to the most recent strategy when the active id is unknown', async () => {
    const a = createStrategy('A', 'duo', 1);
    const b = { ...createStrategy('B', 'solo', 2), updatedAt: 99 };
    off = await connectStrategyPersistence(memStorage({ [STRATEGIES_KEY]: [a, b], [ACTIVE_STRATEGY_KEY]: 'gone' }).storage, 5, DEBOUNCE);
    expect(ed().strategy.name).toBe('B');
  });

  it('debounces edits into one write and syncs the open strategy into the library', async () => {
    const m = memStorage();
    off = await connectStrategyPersistence(m.storage, 1, DEBOUNCE);
    await wait(DEBOUNCE + 10);
    const before = m.writes();
    for (let i = 0; i < 10; i++) ed().setName(`Name ${i}`);
    expect(lib().saveStatus).toBe('saving');
    expect(lib().strategies[0]?.name).toBe('Name 9');
    await wait(DEBOUNCE + 10);
    expect(m.writes() - before).toBe(2); // список + активный id, один раз
    expect((m.data.get(STRATEGIES_KEY) as { name: string }[])[0]?.name).toBe('Name 9');
    expect(lib().saveStatus).toBe('saved');
  });

  it('corrupt data: backs up the raw value first, then starts clean', async () => {
    const raw = [{ id: 'x', schemaVersion: 1, mode: 'quad' }];
    const m = memStorage({ [STRATEGIES_KEY]: raw });
    off = await connectStrategyPersistence(m.storage, 77, DEBOUNCE);
    expect(m.data.get(`${STRATEGIES_KEY}:corrupt-77`)).toBe(raw);
    expect(lib().persistError).toMatch(/повреждены.*corrupt-77/);
    expect(lib().strategies).toHaveLength(1);
    await wait(DEBOUNCE + 10);
    expect(m.data.get(STRATEGIES_KEY)).toEqual(lib().strategies);
  });

  it('corrupt data and failed backup: never overwrites', async () => {
    const raw = 'garbage';
    const data = new Map<string, unknown>([[STRATEGIES_KEY, raw]]);
    const storage: KeyValueStorage = {
      get: (k) => Promise.resolve(data.get(k)),
      set: () => Promise.reject(new Error('quota')),
    };
    off = await connectStrategyPersistence(storage, 1, DEBOUNCE);
    expect(lib().saveStatus).toBe('error');
    ed().setName('changed');
    await wait(DEBOUNCE + 10);
    expect(data.get(STRATEGIES_KEY)).toBe(raw);
    expect(lib().strategies[0]?.name).toBe('changed'); // в памяти работа продолжается
  });

  it('read failure: safe mode without writes', async () => {
    let writes = 0;
    const storage: KeyValueStorage = {
      get: () => Promise.reject(new Error('blocked')),
      set: () => {
        writes++;
        return Promise.resolve();
      },
    };
    off = await connectStrategyPersistence(storage, 1, DEBOUNCE);
    expect(lib().saveStatus).toBe('error');
    expect(lib().persistError).toMatch(/Не удалось прочитать/);
    ed().setName('x');
    await wait(DEBOUNCE + 10);
    expect(writes).toBe(0);
  });

  it('write failure shows a storage error', async () => {
    const data = new Map<string, unknown>();
    const storage: KeyValueStorage = {
      get: (k) => Promise.resolve(data.get(k)),
      set: () => Promise.reject(new Error('quota')),
    };
    off = await connectStrategyPersistence(storage, 1, DEBOUNCE);
    await wait(DEBOUNCE + 10);
    expect(lib().saveStatus).toBe('error');
  });
});

describe('library actions', () => {
  it('create opens the new strategy; duplicate adds a copy without opening it', () => {
    lib().create('Новая FNCS', 'trio');
    expect(ed().strategy).toMatchObject({ name: 'Новая FNCS', mode: 'trio' });
    expect(lib().activeId).toBe(ed().strategy.id);
    lib().duplicate(ed().strategy.id);
    expect(lib().strategies.map((s) => s.name)).toEqual(['Init', 'Новая FNCS', 'Новая FNCS (копия)']);
    expect(ed().strategy.name).toBe('Новая FNCS');
  });

  it('remove of the open strategy opens another; removing the last creates a clean one', () => {
    const first = lib().activeId;
    lib().create('Second', 'duo');
    lib().remove(lib().activeId);
    expect(lib().activeId).toBe(first);
    expect(ed().strategy.id).toBe(first);
    lib().remove(first);
    expect(lib().strategies).toHaveLength(1);
    expect(ed().strategy.name).toBe('Новая стратегия');
    expect(ed().strategy.id).not.toBe(first);
  });

  it('open switches the editor and resets stage and selection', () => {
    const first = lib().activeId;
    lib().create('Other', 'solo');
    ed().setActiveStage('endgame');
    lib().open(first);
    expect(ed().strategy.id).toBe(first);
    expect(ed().activeStage).toBe('landing');
    expect(ed().selection).toBeNull();
  });
});
