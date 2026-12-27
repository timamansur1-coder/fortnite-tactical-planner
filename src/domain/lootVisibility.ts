import type { LayerId, LootMode, LootModes, MapObjectType } from '../types';

/** «Авто»: лут виден с этого зума, % от «вписать в экран». */
export const LOOT_AUTO_ZOOM = 220;
/** Переход к POI: 250% от «вписать в экран» — не меньше LOOT_AUTO_ZOOM, чтобы лут рядом был виден. */
export const POI_FOCUS_ZOOM = 2.5;

export const DEFAULT_LOOT_MODES: LootModes = {
  chest: 'auto',
  ammo_box: 'auto',
  floor_loot: 'auto',
  npc: 'auto',
  vending_machine: 'auto',
  vehicle: 'auto',
};

export const isLootLayer = (id: LayerId): id is MapObjectType => id in DEFAULT_LOOT_MODES;

const NEXT: Record<LootMode, LootMode> = { auto: 'always', always: 'hidden', hidden: 'auto' };
export const nextLootMode = (mode: LootMode): LootMode => NEXT[mode];

/** В разметке зум не важен: видно всё, кроме скрытого. */
export function isLootVisible(mode: LootMode, zoomPct: number, authoring: boolean): boolean {
  if (mode === 'auto') return authoring || zoomPct >= LOOT_AUTO_ZOOM;
  return mode === 'always';
}

/** Сохранённый выбор; всё, что не удалось прочитать, — «авто». */
export function parseLootModes(raw: string | null): LootModes {
  const modes = { ...DEFAULT_LOOT_MODES };
  let saved: unknown;
  try {
    saved = JSON.parse(raw ?? 'null');
  } catch {
    return modes;
  }
  if (typeof saved !== 'object' || saved === null) return modes;
  const values = new Map<string, unknown>(Object.entries(saved));
  for (const type of Object.keys(modes) as (keyof LootModes)[]) {
    const v = values.get(type);
    if (v === 'always' || v === 'hidden') modes[type] = v;
  }
  return modes;
}
