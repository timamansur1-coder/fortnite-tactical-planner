/**
 * Точка в нормализованной сетке карты.
 * x, y — целые числа в диапазоне [0, 10000]. (0,0) — левый верхний угол карты.
 * Перевод в пиксели — только через src/utils/coordinates.ts (Этап 2).
 */
export interface NormalizedPoint {
  x: number;
  y: number;
}

export const NORMALIZED_MAX = 10000;

/** Категории игровых объектов, которые размечает пользователь. */
export type MapObjectType = 'chest' | 'ammo_box' | 'floor_loot' | 'npc' | 'vending_machine' | 'vehicle';

/**
 * Откуда взялся объект.
 * MOCK_SAMPLE — тестовая точка для проверки рендера, НЕ реальные данные игры.
 */
export type MapObjectSource = 'user' | 'import' | 'MOCK_SAMPLE';

/** Игровой объект карты. Хранится отдельно от стратегий. */
export interface MapObject {
  id: string;
  type: MapObjectType;
  position: NormalizedPoint;
  label?: string;
  source: MapObjectSource;
  createdAt: number;
  updatedAt: number;
}

/** Формат файла экспорта/импорта базы объектов (.json). */
export interface MapObjectDatabaseFile {
  kind: 'ftp-map-objects';
  /** Карта, к которой относится база (см. MAP_ID в src/config/mapConfig.ts). */
  mapId: string;
  schemaVersion: 1;
  exportedAt: number;
  objects: MapObject[];
}

/** Готовая база объектов, которую приложение подгружает само: public/data/objects.json (собирает `npm run sync:spawns`). */
export interface MapObjectsDataset {
  schemaVersion: 1;
  /** Сигнатура карты (`mapSignature`), для которой собраны объекты. */
  mapSignature: string;
  /** ISO-время сборки. */
  updatedAt: string;
  /** Откуда данные, например «CUE4Parse / FModel» или «Manual». */
  source: string;
  objects: MapObject[];
}

/** Что известно о загруженной из датасета базе (хранится рядом с базой в IndexedDB). */
export type MapObjectsDatasetMeta = Omit<MapObjectsDataset, 'objects' | 'schemaVersion'>;

/** POI, переведённая в нормализованную сетку (только при наличии калибровки). */
export interface Poi {
  id: string;
  name: string;
  /** Уникальная подпись для поиска (у повторяющихся названий — номер). */
  label: string;
  /** Крупная именованная локация (а не ориентир). */
  major: boolean;
  position: NormalizedPoint;
}

/** POI в мировых координатах UE, как их отдаёт fortnite-api.com. */
export interface ApiPoi {
  id: string;
  name: string;
  world: { x: number; y: number; z: number };
}

/** Конфиг карты из fortnite-api.com (кэшируется в IndexedDB). */
export interface MapData {
  imageUrl: string;
  imageWithPoisUrl: string;
  pois: ApiPoi[];
  fetchedAt: number;
}

/** Откуда взят конфиг: сеть, кэш, или его нет вовсе (рисуем сетку). */
export type MapDataSource = 'network' | 'cache' | 'fallback';
