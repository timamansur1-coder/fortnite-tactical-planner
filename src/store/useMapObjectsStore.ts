import { create } from 'zustand';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import type { MapObject, MapObjectsDatasetMeta, MapObjectType, NormalizedPoint } from '../types';
import { MAP_ID } from '../config/mapConfig';
import { clampNormalized } from '../utils/coordinates';
import { createMockSamples, validateObjectList } from '../domain/mapObjects';
import { hasRealObjects, parseDataset, parseDatasetMeta, shouldApplyDataset } from '../domain/objectsDataset';
import { newId } from '../utils/newId';

interface MapObjectsState {
  mapId: string;
  objects: MapObject[];
  /** false, пока база не прочитана из IndexedDB. */
  loaded: boolean;
  persistError: string | null;
  /** База пришла из public/data/objects.json: для какой карты и когда собрана. null — база своя (разметка/импорт). */
  datasetMeta: MapObjectsDatasetMeta | null;
  /** Сообщение об автозагрузке датасета (резервная копия, ошибка файла). */
  datasetNotice: string | null;
  addObject: (type: MapObjectType, position: NormalizedPoint) => MapObject;
  moveObject: (id: string, position: NormalizedPoint) => void;
  updateObject: (id: string, patch: Partial<Pick<MapObject, 'type' | 'label'>>) => void;
  deleteObject: (id: string) => void;
  replaceAllObjects: (objects: MapObject[]) => void;
  clearMockSamples: () => void;
}

export const useMapObjectsStore = create<MapObjectsState>()((set) => ({
  mapId: MAP_ID,
  objects: [],
  loaded: false,
  persistError: null,
  datasetMeta: null,
  datasetNotice: null,
  addObject: (type, position) => {
    const now = Date.now();
    const obj: MapObject = {
      id: newId(),
      type,
      position: clampNormalized(position),
      source: 'user',
      createdAt: now,
      updatedAt: now,
    };
    set((s) => ({ objects: [...s.objects, obj] }));
    return obj;
  },
  moveObject: (id, position) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === id ? { ...o, position: clampNormalized(position), updatedAt: Date.now() } : o,
      ),
    })),
  updateObject: (id, patch) =>
    set((s) => ({ objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch, updatedAt: Date.now() } : o)) })),
  deleteObject: (id) => set((s) => ({ objects: s.objects.filter((o) => o.id !== id) })),
  // импорт своего файла: база больше не «из датасета»
  replaceAllObjects: (objects) => set({ objects, datasetMeta: null }),
  clearMockSamples: () => set((s) => ({ objects: s.objects.filter((o) => o.source !== 'MOCK_SAMPLE') })),
}));

export interface KeyValueStorage {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<void>;
}

export const idbStorage: KeyValueStorage = { get: (k) => idbGet<unknown>(k), set: (k, v) => idbSet(k, v) };

export const mapObjectsKey = (mapId: string): string => `ftp:map-objects:${mapId}`;
export const mapObjectsMetaKey = (mapId: string): string => `ftp:map-objects-meta:${mapId}`;

/**
 * Читает базу из IndexedDB и включает автосохранение. Возвращает функцию отписки.
 * - ключа нет (первый запуск) → кладём MOCK_SAMPLE;
 * - пустой массив → остаётся пустым (пользователь сам очистил базу);
 * - битые данные → копия в отдельный ключ, начинаем с пустой базы;
 * - чтение не удалось → работаем в памяти и НЕ пишем, чтобы не затереть данные.
 */
export async function connectMapObjectsPersistence(
  storage: KeyValueStorage = idbStorage,
  now: number = Date.now(),
): Promise<() => void> {
  const store = useMapObjectsStore;
  const key = mapObjectsKey(store.getState().mapId);
  const metaKey = mapObjectsMetaKey(store.getState().mapId);

  let stored: unknown;
  try {
    stored = await storage.get(key);
  } catch {
    store.setState({ loaded: true, persistError: 'Не удалось прочитать базу из IndexedDB: изменения не сохраняются' });
    return () => undefined;
  }

  let objects: MapObject[];
  let persistError: string | null = null;
  if (stored === undefined) {
    objects = createMockSamples(now);
  } else {
    const r = validateObjectList(stored);
    if (r.ok) {
      objects = r.objects;
    } else {
      const backupKey = `${key}:corrupt-${now}`;
      const backedUp = await storage.set(backupKey, stored).then(
        () => true,
        () => false,
      );
      if (!backedUp) {
        // без копии не перезаписываем: старые данные остаются в хранилище нетронутыми
        store.setState({
          loaded: true,
          persistError: `База в хранилище повреждена (${r.error}), копию сделать не удалось: изменения не сохраняются`,
        });
        return () => undefined;
      }
      objects = [];
      persistError = `База в хранилище повреждена (${r.error}). Копия сохранена в ключ ${backupKey}`;
    }
  }

  // метаданные датасета не критичны: не прочитались — считаем базу своей
  const datasetMeta = parseDatasetMeta(await storage.get(metaKey).catch(() => null));

  const fail = () => store.setState({ persistError: 'Не удалось сохранить базу в IndexedDB' });
  const save = (list: MapObject[]) => storage.set(key, list).catch(fail);

  // Подписка до setState: сама загрузка тоже сохраняется (MOCK_SAMPLE при первом запуске, пустая база после порчи).
  const unsubscribe = store.subscribe((s, prev) => {
    if (s.objects !== prev.objects) void save(s.objects);
    if (s.datasetMeta !== prev.datasetMeta) void storage.set(metaKey, s.datasetMeta).catch(fail);
  });
  store.setState({ objects, loaded: true, persistError, datasetMeta });
  return unsubscribe;
}

export const DATASET_URL = `${import.meta.env.BASE_URL}data/objects.json`;

/**
 * Автозагрузка public/data/objects.json после connectMapObjectsPersistence.
 * Нет файла или это не JSON (dev-сервер отдаёт index.html) — молча ничего. Файл не прошёл проверку — сообщение.
 * Подгружает по правилу shouldApplyDataset; своя непустая база перед заменой копируется в отдельный ключ,
 * а если копия не удалась — база не меняется.
 */
export async function syncObjectsDataset(
  fetchFn: typeof fetch = fetch,
  storage: KeyValueStorage = idbStorage,
  now: number = Date.now(),
  url: string = DATASET_URL,
): Promise<void> {
  const store = useMapObjectsStore;
  let json: unknown;
  try {
    const res = await fetchFn(url, { cache: 'no-cache' });
    if (!res.ok) return;
    json = await res.json();
  } catch {
    return;
  }
  const r = parseDataset(json);
  if (!r.ok) {
    store.setState({ datasetNotice: `Файл ${url} не прошёл проверку: ${r.error}` });
    return;
  }
  const { objects: local, datasetMeta } = store.getState();
  if (!shouldApplyDataset(local, datasetMeta, r.dataset)) return;
  const { objects, mapSignature, updatedAt, source } = r.dataset;
  const meta = { mapSignature, updatedAt, source };
  let notice: string | null = null;
  if (hasRealObjects(local)) {
    const backupKey = `${mapObjectsKey(store.getState().mapId)}:backup-${now}`;
    const ok = await storage.set(backupKey, local).then(() => true, () => false);
    if (!ok) {
      store.setState({ datasetNotice: 'Есть новая база объектов, но копию текущей сделать не удалось — база не заменена' });
      return;
    }
    notice = `Загружена база объектов от ${meta.updatedAt.slice(0, 10)}; прежняя сохранена в ключ ${backupKey}`;
  }
  store.setState({ objects, datasetMeta: meta, datasetNotice: notice });
}
