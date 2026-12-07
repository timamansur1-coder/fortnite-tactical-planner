import { useEffect, useMemo, useState } from 'react';
import { loadMapData, type LoadedMap } from '../services/fortniteApi';
import type { Poi } from '../types';
import { POI_CALIBRATION_REF } from '../config/mapConfig';
import { calibratePois, checkPoiCalibration, type PoiCalibrationCheck } from '../domain/pois';

// Один запрос на всё приложение: карта и панель слоёв (поиск POI) берут один и тот же результат.
let pending: Promise<LoadedMap> | null = null;
const loadOnce = (): Promise<LoadedMap> =>
  (pending ??= loadMapData().catch((): LoadedMap => ({ data: null, source: 'fallback' })));

/** Карта + проверка калибровки (сигнатура, режим) + POI в сетке (пусто, если калибровка не подходит). */
export function useMapPois(): { map: LoadedMap | null; check: PoiCalibrationCheck; pois: Poi[] } {
  const map = useMapData();
  return useMemo(() => {
    const check = checkPoiCalibration(map?.data ?? null, POI_CALIBRATION_REF);
    const pois = check.calibration && map?.data ? calibratePois(map.data.pois, check.calibration) : [];
    return { map, check, pois };
  }, [map]);
}

/** null — ещё грузится. */
export function useMapData(): LoadedMap | null {
  const [map, setMap] = useState<LoadedMap | null>(null);
  useEffect(() => {
    let alive = true;
    void loadOnce().then((r) => {
      if (alive) setMap(r);
    });
    return () => {
      alive = false;
    };
  }, []);
  return map;
}
