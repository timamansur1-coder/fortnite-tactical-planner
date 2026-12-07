import type { ApiPoi, Poi } from '../types';
import { worldToGridRaw, worldToNormalized, type AffineCalibration, type CalibrationRef } from '../utils/coordinates';
import { mapSignature } from './mapSignature';

/** exact — карта та же, что при калибровке; kept — POI изменились, но остров того же размера; off — формула не подходит. */
export type PoiCalibrationMode = 'exact' | 'kept' | 'off';

export interface PoiCalibrationCheck {
  /** Сигнатура карты из API (null — конфига карты нет). */
  signature: string | null;
  mode: PoiCalibrationMode;
  calibration: AffineCalibration | null;
}

/** Допуск на размах POI по каждой оси относительно карты калибровки. */
export const SPAN_TOLERANCE = 0.05;

/**
 * Годится ли зашитая калибровка для карты из API. Это проверка, а не пересчёт формулы:
 * новых опорных точек (подписей на картинке) у нас нет, а угадывать калибровку нельзя.
 * Сигнатура совпала → exact. Иначе формула остаётся (kept), если границы облака POI по каждой оси сдвинулись
 * не больше чем на 5% размаха и все POI по формуле ложатся внутрь карты; если нет — off (подписи только с картинки API).
 */
export function checkPoiCalibration(
  map: { imageUrl: string; pois: ApiPoi[] } | null,
  ref: CalibrationRef | null,
): PoiCalibrationCheck {
  if (!map) return { signature: null, mode: 'off', calibration: null };
  const signature = mapSignature(map);
  const off: PoiCalibrationCheck = { signature, mode: 'off', calibration: null };
  if (!ref) return off;
  if (signature === ref.signature) return { signature, mode: 'exact', calibration: ref.calibration };
  if (map.pois.length < 2) return off;
  const xs = map.pois.map((p) => p.world.x);
  const ys = map.pois.map((p) => p.world.y);
  const b = ref.worldBounds;
  // каждая граница облака POI — не дальше 5% размаха от карты калибровки: ловит и другой масштаб, и сдвиг острова
  const spanOk = (vals: number[], min: number, max: number) => {
    const tol = (max - min) * SPAN_TOLERANCE;
    return Math.abs(Math.min(...vals) - min) <= tol && Math.abs(Math.max(...vals) - max) <= tol;
  };
  const inside = map.pois.every((p) => {
    const g = worldToGridRaw(p.world, ref.calibration);
    return g.x >= 0 && g.x <= 10000 && g.y >= 0 && g.y <= 10000;
  });
  return spanOk(xs, b.minX, b.maxX) && spanOk(ys, b.minY, b.maxY) && inside
    ? { signature, mode: 'kept', calibration: ref.calibration }
    : off;
}

/**
 * POI из API → сетка 0..10000 по калибровке.
 * major — крупные именованные локации (id вида Athena.Location.POI.*), остальное — ориентиры (UnNamedPOI.Landmark).
 * Одинаковые названия (Infinity Vault, Infinite Ruins…) различаются номером в label: «Infinity Vault #2».
 * Порядок: сначала крупные, внутри — по алфавиту.
 */
export function calibratePois(pois: ApiPoi[], cal: AffineCalibration): Poi[] {
  const total = new Map<string, number>();
  for (const p of pois) total.set(p.name, (total.get(p.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  const out = pois.map((p): Poi => {
    const n = (seen.get(p.name) ?? 0) + 1;
    seen.set(p.name, n);
    return {
      id: p.id,
      name: p.name,
      label: (total.get(p.name) ?? 1) > 1 ? `${p.name} #${n}` : p.name,
      major: p.id.includes('.POI.'),
      position: worldToNormalized(p.world, cal),
    };
  });
  return out.sort((a, b) => Number(b.major) - Number(a.major) || a.label.localeCompare(b.label));
}
