import { get, set } from 'idb-keyval';
import type { ApiPoi, MapData, MapDataSource } from '../types';

export const MAP_API_URL = 'https://fortnite-api.com/v1/map';
export const MAP_CACHE_KEY = 'ftp:map-cache';

export interface MapCache {
  get: () => Promise<unknown>;
  set: (data: MapData) => Promise<void>;
}

const idbCache: MapCache = {
  get: () => get<unknown>(MAP_CACHE_KEY),
  set: (data) => set(MAP_CACHE_KEY, data),
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parsePoi(v: unknown): ApiPoi | null {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.name !== 'string' || !isObj(v.location)) return null;
  const { x, y, z } = v.location;
  if (!isNum(x) || !isNum(y)) return null;
  return { id: v.id, name: v.name, world: { x, y, z: isNum(z) ? z : 0 } };
}

/** Проверяет ответ /v1/map. Бросает ошибку, если формат не тот; битые POI пропускает. */
export function parseMapResponse(json: unknown, now: number = Date.now()): MapData {
  if (!isObj(json) || json.status !== 200 || !isObj(json.data)) throw new Error('Unexpected map response');
  const { images, pois } = json.data;
  if (!isObj(images) || typeof images.blank !== 'string' || typeof images.pois !== 'string') {
    throw new Error('Map response has no images');
  }
  const parsed = Array.isArray(pois) ? pois.map(parsePoi).filter((p): p is ApiPoi => p !== null) : [];
  return { imageUrl: images.blank, imageWithPoisUrl: images.pois, pois: parsed, fetchedAt: now };
}

/** Проверка кэша: в IndexedDB мог остаться мусор от старой версии. */
function isMapData(v: unknown): v is MapData {
  return isObj(v) && typeof v.imageUrl === 'string' && typeof v.imageWithPoisUrl === 'string' &&
    Array.isArray(v.pois) && isNum(v.fetchedAt);
}

export interface LoadedMap {
  data: MapData | null;
  source: MapDataSource;
}

/** Сеть → кэш → fallback. Никогда не бросает. */
export async function loadMapData(
  fetchFn: typeof fetch = fetch,
  cache: MapCache = idbCache,
): Promise<LoadedMap> {
  try {
    const res = await fetchFn(MAP_API_URL, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = parseMapResponse(await res.json());
    await cache.set(data).catch(() => undefined); // кэш не критичен
    return { data, source: 'network' };
  } catch {
    const cached = await cache.get().catch(() => undefined);
    return isMapData(cached) ? { data: cached, source: 'cache' } : { data: null, source: 'fallback' };
  }
}
