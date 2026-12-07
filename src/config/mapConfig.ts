import type { AffineCalibration, CalibrationRef } from '../utils/coordinates';

/** Размер карты в единицах холста Konva (карта — квадрат mapSize × mapSize). */
export const MAP_SIZE = 2048;

/**
 * Калибровка мировых координат POI (UE) → сетка [0..10000] для карты fortnite-api.com на 2026-12-07
 * (42 POI, текстура 2048×2048). Оси не повёрнуты: мир X → экран X (запад→восток), мир Y → экран Y (север→юг).
 * Подобрана МНК по центрам подписей на images.pois для 7 POI (Signal Summit, Flaming Fields, Wallside Watch,
 * Bluebell Bluffs, Burdies, Ripe Retreat, Slurp Station) и проверена на 7 других (Biters Bay, Ruins Reef,
 * Peely's Point, Weeping Waters, Rifted Relics, Hungry Heights, Pitcher's Pit): ошибка ≤ 2 px из 2048 (≤ 10 ед. сетки).
 * Новый сезон (другая карта) — перепроверить; при сдвиге вернуть null, тогда POI берутся только с картинки API.
 */
export const POI_CALIBRATION: AffineCalibration | null = {
  ax: 0.0322744,
  bx: 0,
  cx: 4770.34,
  ay: 0,
  by: 0.0322038,
  cy: 4965.16,
};

/**
 * Карта, на которой подбиралась калибровка: сигнатура (`mapSignature`: URL текстуры + список POI)
 * и границы POI в мировых единицах. По ним `checkPoiCalibration` решает, годится ли формула для карты из API.
 */
export const POI_CALIBRATION_REF: CalibrationRef | null = POI_CALIBRATION && {
  calibration: POI_CALIBRATION,
  signature: '3040b782',
  worldBounds: { minX: -117376, maxX: 76610, minY: -113174, maxY: 86776 },
};

/** Идентификатор карты для базы объектов: ключ IndexedDB и поле файла экспорта. */
export const MAP_ID = 'br-current';
