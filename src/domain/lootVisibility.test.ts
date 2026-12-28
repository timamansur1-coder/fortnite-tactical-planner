import { describe, expect, it } from 'vitest';
import { POI_FOCUS_ZOOM } from './liveFocus';
import { DEFAULT_LOOT_MODES, LOOT_AUTO_ZOOM, LOOT_ICON_ZOOM, isLootVisible, nextLootMode, parseLootModes } from './lootVisibility';

describe('isLootVisible', () => {
  it('авто: на общем плане скрыт, с порога виден', () => {
    expect(isLootVisible('auto', 100, false)).toBe(false);
    expect(isLootVisible('auto', LOOT_AUTO_ZOOM - 1, false)).toBe(false);
    expect(isLootVisible('auto', LOOT_AUTO_ZOOM, false)).toBe(true);
  });

  it('всегда / скрыт не зависят от зума', () => {
    for (const zoom of [50, LOOT_AUTO_ZOOM, 1600]) {
      expect(isLootVisible('always', zoom, false)).toBe(true);
      expect(isLootVisible('hidden', zoom, false)).toBe(false);
    }
  });

  it('разметка: при любом зуме видно всё, кроме скрытого', () => {
    expect(isLootVisible('auto', 50, true)).toBe(true);
    expect(isLootVisible('always', 50, true)).toBe(true);
    expect(isLootVisible('hidden', 1600, true)).toBe(false);
  });

  it('после перехода к POI лут виден, и сразу значками', () => {
    const zoom = Math.min(...Object.values(POI_FOCUS_ZOOM)) * 100;
    expect(isLootVisible('auto', zoom, false)).toBe(true);
    expect(zoom).toBeGreaterThanOrEqual(LOOT_ICON_ZOOM);
  });
});

describe('nextLootMode', () => {
  it('авто → всегда → скрыт → авто', () => {
    expect(nextLootMode('auto')).toBe('always');
    expect(nextLootMode('always')).toBe('hidden');
    expect(nextLootMode('hidden')).toBe('auto');
  });
});

describe('parseLootModes', () => {
  it('читает сохранённый выбор', () => {
    const saved = { ...DEFAULT_LOOT_MODES, chest: 'always', vehicle: 'hidden' };
    expect(parseLootModes(JSON.stringify(saved))).toEqual(saved);
  });

  it.each([null, '', '{oops', 'null', '42', '[]', '"always"'])('нет данных или мусор (%s) → всё «авто»', (raw) => {
    expect(parseLootModes(raw)).toEqual(DEFAULT_LOOT_MODES);
  });

  it('испорчено одно поле → «авто» только у него, лишние ключи отброшены', () => {
    expect(parseLootModes('{"chest":"always","ammo_box":7,"poi":"hidden"}')).toEqual({ ...DEFAULT_LOOT_MODES, chest: 'always' });
  });
});
