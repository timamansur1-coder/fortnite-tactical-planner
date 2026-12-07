import { NORMALIZED_MAX, type MapObject, type MapObjectDatabaseFile, type MapObjectSource, type MapObjectType } from '../types';

export const MAP_OBJECT_TYPES: { id: MapObjectType; label: string; color: string }[] = [
  { id: 'chest', label: 'Сундук', color: '#F5C542' },
  { id: 'ammo_box', label: 'Ящик с патронами', color: '#4ADE80' },
  { id: 'floor_loot', label: 'Напольный лут', color: '#22D3EE' },
  { id: 'npc', label: 'NPC', color: '#E879F9' },
  { id: 'vending_machine', label: 'Торговый автомат', color: '#FB923C' },
  { id: 'vehicle', label: 'Транспорт', color: '#F87171' },
];

const TYPE_IDS = new Set<string>(MAP_OBJECT_TYPES.map((t) => t.id));
const SOURCES = new Set<string>(['user', 'import', 'MOCK_SAMPLE'] satisfies MapObjectSource[]);

export const MAX_OBJECTS = 20000;
export const MAX_LABEL = 100;

/**
 * Тестовые точки для проверки рендера. Это НЕ позиции из игры:
 * стоят в ровный ряд по центру карты, чтобы их нельзя было принять за реальные.
 */
export function createMockSamples(now: number): MapObject[] {
  const types: MapObjectType[] = ['chest', 'ammo_box', 'floor_loot', 'npc', 'vending_machine'];
  return types.map((type, i) => ({
    id: `mock-${type}`,
    type,
    position: { x: 4000 + i * 500, y: 5000 },
    label: 'MOCK_SAMPLE',
    source: 'MOCK_SAMPLE',
    createdAt: now,
    updatedAt: now,
  }));
}

export function serializeMapObjects(mapId: string, objects: MapObject[], now: number): string {
  const file: MapObjectDatabaseFile = { kind: 'ftp-map-objects', mapId, schemaVersion: 1, exportedAt: now, objects };
  return JSON.stringify(file, null, 2);
}

export type ParseResult = { ok: true; objects: MapObject[] } | { ok: false; error: string };

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isCoord = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= NORMALIZED_MAX;
export const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function validateObject(v: unknown, n: number): MapObject | string {
  const at = `Объект #${n}`;
  if (!isObj(v)) return `${at}: не объект`;
  const { id, type, position, label, source, createdAt, updatedAt } = v;
  if (typeof id !== 'string' || id.length === 0 || id.length > 100) return `${at}: нет корректного id`;
  if (typeof type !== 'string' || !TYPE_IDS.has(type)) return `${at}: неизвестный тип «${String(type)}»`;
  if (!isObj(position)) return `${at}: нет position`;
  if (!isCoord(position.x) || !isCoord(position.y)) {
    return `${at}: координаты должны быть целыми в диапазоне 0..10000 (получено x=${String(position.x)}, y=${String(position.y)})`;
  }
  if (label !== undefined && (typeof label !== 'string' || label.length > MAX_LABEL)) {
    return `${at}: подпись должна быть строкой до ${MAX_LABEL} символов`;
  }
  if (typeof source !== 'string' || !SOURCES.has(source)) return `${at}: неизвестный source «${String(source)}»`;
  if (!isTime(createdAt) || !isTime(updatedAt)) return `${at}: некорректные createdAt/updatedAt`;
  return {
    id,
    type: type as MapObjectType,
    position: { x: position.x, y: position.y },
    ...(label !== undefined ? { label } : {}),
    source: source as MapObjectSource,
    createdAt,
    updatedAt,
  };
}

/** Строгая проверка массива объектов (используется и для импорта, и для данных из IndexedDB). */
export function validateObjectList(list: unknown): ParseResult {
  if (!Array.isArray(list)) return { ok: false, error: 'objects должен быть массивом' };
  if (list.length > MAX_OBJECTS) return { ok: false, error: `Слишком много объектов: ${list.length} (максимум ${MAX_OBJECTS})` };
  const objects: MapObject[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    const r = validateObject(list[i], i + 1);
    if (typeof r === 'string') return { ok: false, error: r };
    if (ids.has(r.id)) return { ok: false, error: `Объект #${i + 1}: повторяющийся id «${r.id}»` };
    ids.add(r.id);
    objects.push(r);
  }
  return { ok: true, objects };
}

/** Разбор файла экспорта базы объектов. Никогда не бросает. */
export function parseMapObjectsFile(text: string, expectedMapId: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Файл не является корректным JSON' };
  }
  if (!isObj(json) || json.kind !== 'ftp-map-objects') {
    return { ok: false, error: 'Это не файл базы объектов (ожидается kind: "ftp-map-objects")' };
  }
  if (json.schemaVersion !== 1) return { ok: false, error: `Неподдерживаемая версия схемы: ${String(json.schemaVersion)}` };
  if (json.mapId !== expectedMapId) {
    return { ok: false, error: `База для другой карты: «${String(json.mapId)}», текущая «${expectedMapId}»` };
  }
  return validateObjectList(json.objects);
}

export function countByType(objects: MapObject[]): Record<MapObjectType, number> {
  const counts = Object.fromEntries(MAP_OBJECT_TYPES.map((t) => [t.id, 0])) as Record<MapObjectType, number>;
  for (const o of objects) counts[o.type] += 1;
  return counts;
}
