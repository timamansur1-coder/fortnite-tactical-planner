import { describe, expect, it } from 'vitest';
import { loadMapData, parseMapResponse, type MapCache } from './fortniteApi';
import type { MapData } from '../types';

// Урезанный реальный ответ /v1/map (структура проверена запросом 2026-12-07).
const sample = {
  status: 200,
  data: {
    images: { blank: 'https://fortnite-api.com/images/map.png', pois: 'https://fortnite-api.com/images/map_en.png' },
    pois: [
      { id: 'Athena.Location.POI.A', name: 'Burdies', location: { x: 62337.1, y: 35507.2, z: 100 } },
      { id: 'broken', name: 'No location' },
      { id: 'Athena.Location.POI.B', name: 'No z', location: { x: 1, y: 2 } },
    ],
  },
};

const memCache = (initial?: unknown): MapCache & { stored: MapData | undefined } => {
  const c = {
    stored: undefined as MapData | undefined,
    get: () => Promise.resolve(initial),
    set: (d: MapData) => {
      c.stored = d;
      return Promise.resolve();
    },
  };
  return c;
};

const okFetch = (body: unknown, ok = true) =>
  (() => Promise.resolve({ ok, status: ok ? 200 : 503, json: () => Promise.resolve(body) })) as unknown as typeof fetch;

describe('parseMapResponse', () => {
  it('extracts images and valid POIs', () => {
    const d = parseMapResponse(sample, 5);
    expect(d.imageUrl).toBe('https://fortnite-api.com/images/map.png');
    expect(d.imageWithPoisUrl).toBe('https://fortnite-api.com/images/map_en.png');
    expect(d.pois).toEqual([
      { id: 'Athena.Location.POI.A', name: 'Burdies', world: { x: 62337.1, y: 35507.2, z: 100 } },
      { id: 'Athena.Location.POI.B', name: 'No z', world: { x: 1, y: 2, z: 0 } },
    ]);
    expect(d.fetchedAt).toBe(5);
  });
  it('rejects bad payloads', () => {
    expect(() => parseMapResponse(null)).toThrow();
    expect(() => parseMapResponse({ status: 404, data: {} })).toThrow();
    expect(() => parseMapResponse({ status: 200, data: { images: {} } })).toThrow();
  });
  it('treats missing pois as empty', () => {
    expect(parseMapResponse({ status: 200, data: { images: sample.data.images } }).pois).toEqual([]);
  });
});

describe('loadMapData', () => {
  it('uses network and writes cache', async () => {
    const cache = memCache();
    const r = await loadMapData(okFetch(sample), cache);
    expect(r.source).toBe('network');
    expect(cache.stored).toEqual(r.data);
  });
  it('falls back to valid cache when network fails', async () => {
    const cached = parseMapResponse(sample, 1);
    const r = await loadMapData(okFetch(null, false), memCache(cached));
    expect(r).toEqual({ data: cached, source: 'cache' });
  });
  it('returns fallback when network fails and cache is empty or junk', async () => {
    const fail = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    expect(await loadMapData(fail, memCache())).toEqual({ data: null, source: 'fallback' });
    expect(await loadMapData(fail, memCache({ junk: true }))).toEqual({ data: null, source: 'fallback' });
  });
  it('still returns network data when cache write fails', async () => {
    const cache: MapCache = { get: () => Promise.resolve(undefined), set: () => Promise.reject(new Error('quota')) };
    expect((await loadMapData(okFetch(sample), cache)).source).toBe('network');
  });
});
