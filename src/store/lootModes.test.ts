import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOT_MODES } from '../domain/lootVisibility';

/** Свежая загрузка стора — как после F5. */
async function reload() {
  vi.resetModules();
  return (await import('./useEditorStore')).useEditorStore;
}

afterEach(() => vi.unstubAllGlobals());

describe('useEditorStore: режимы лута', () => {
  it('выбор переживает перезагрузку', async () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
    const first = await reload();
    first.getState().cycleLootMode('chest');
    first.getState().cycleLootMode('vehicle');
    first.getState().cycleLootMode('vehicle');
    expect((await reload()).getState().lootModes).toEqual({ ...DEFAULT_LOOT_MODES, chest: 'always', vehicle: 'hidden' });
  });

  it('хранилище недоступно: старт в «авто», переключение работает', async () => {
    const deny = () => {
      throw new Error('denied');
    };
    vi.stubGlobal('localStorage', { getItem: deny, setItem: deny });
    const store = await reload();
    expect(store.getState().lootModes).toEqual(DEFAULT_LOOT_MODES);
    store.getState().cycleLootMode('chest');
    expect(store.getState().lootModes.chest).toBe('always');
  });
});
