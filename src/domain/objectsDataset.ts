import type { MapObject, MapObjectsDataset, MapObjectsDatasetMeta } from '../types';
import { isObj, validateObjectList } from './mapObjects';

const MAX_META_TEXT = 200;

/** Реальные объекты — всё, кроме тестовых MOCK_SAMPLE. */
export const hasRealObjects = (objects: MapObject[]): boolean => objects.some((o) => o.source !== 'MOCK_SAMPLE');

const isMetaText = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_META_TEXT;
const isIsoTime = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v));

/** Проверка метаданных (и из файла, и из IndexedDB). */
export function parseDatasetMeta(v: unknown): MapObjectsDatasetMeta | null {
  if (!isObj(v) || !isMetaText(v.mapSignature) || !isIsoTime(v.updatedAt) || !isMetaText(v.source)) return null;
  return { mapSignature: v.mapSignature, updatedAt: v.updatedAt, source: v.source };
}

export type DatasetParseResult = { ok: true; dataset: MapObjectsDataset } | { ok: false; error: string };

/** Строгая проверка public/data/objects.json. Объекты — те же правила, что у импорта базы. */
export function parseDataset(json: unknown): DatasetParseResult {
  if (!isObj(json)) return { ok: false, error: 'не объект' };
  if (json.schemaVersion !== 1) return { ok: false, error: `неподдерживаемая версия схемы: ${String(json.schemaVersion)}` };
  const meta = parseDatasetMeta(json);
  if (!meta) return { ok: false, error: 'нужны mapSignature, updatedAt (ISO-время) и source' };
  const r = validateObjectList(json.objects);
  if (!r.ok) return r;
  return { ok: true, dataset: { schemaVersion: 1, ...meta, objects: r.objects } };
}

/**
 * Подгружать ли датасет вместо локальной базы.
 * Да, если в датасете есть реальные объекты и: локальная база пуста (или только MOCK_SAMPLE),
 * или датасет новее последней локальной правки и последнего применённого датасета.
 */
export function shouldApplyDataset(
  local: MapObject[],
  appliedMeta: MapObjectsDatasetMeta | null,
  dataset: MapObjectsDataset,
): boolean {
  if (!hasRealObjects(dataset.objects)) return false;
  if (!hasRealObjects(local)) return true;
  const lastLocal = Math.max(appliedMeta ? Date.parse(appliedMeta.updatedAt) : 0, ...local.map((o) => o.updatedAt));
  return Date.parse(dataset.updatedAt) > lastLocal;
}

/** База собрана под другую карту, чем сейчас отдаёт fortnite-api.com. */
export const isDatasetStale = (meta: MapObjectsDatasetMeta | null, currentSignature: string | null): boolean =>
  meta !== null && currentSignature !== null && meta.mapSignature !== currentSignature;
