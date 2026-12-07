import type { MapObject, MapObjectType, MapObjectsDataset } from '../types';
import { clampNormalized, worldToGridRaw, type AffineCalibration, type Point } from '../utils/coordinates';
import { isObj } from './mapObjects';

/**
 * Разбор экспортов FModel / CUE4Parse (JSON) для `npm run sync:spawns`.
 * Ищет акторы-спавнеры по имени класса и их мировые координаты UE, переводит в сетку 0..10000 общей калибровкой.
 */

/**
 * Класс актора → наш тип. Порядок важен: первое совпадение.
 * Имена сверены с картой Fortnite 44.00 (Vega_Terrain, 2026-12-07), см. docs/DATA_SYNC.md:
 * сундуки Tiered_Chest_Athena_C (+ FactionChest_NoLocks), AlwaysSpawn_NormalChest_C, AlwaysSpawn_RareChest_C;
 * патроны Tiered_Ammo_Athena_C; транспорт LW_*Spawner_C (BasicSUV), Valet_*LWSpawner_C (SportsCar).
 * Напольный лут Tiered_Athena_FloorLoot_Warmup_C — весь на острове разминки, не берём.
 * Торговых автоматов и NPC на острове этого сезона нет; правила оставлены на случай их возвращения.
 */
export const CLASS_RULES: { type: MapObjectType; test: RegExp; label?: string }[] = [
  { type: 'chest', test: /^AlwaysSpawn_RareChest_C$/i, label: 'Редкий сундук' },
  { type: 'chest', test: /^(Tiered_Chest_Athena(_FactionChest_NoLocks)?|AlwaysSpawn_NormalChest)_C$/i },
  { type: 'ammo_box', test: /^Tiered_Ammo_Athena_C$/i },
  { type: 'floor_loot', test: /^Tiered_Athena_FloorLoot_(?!Warmup)\w+_C$/i },
  { type: 'vehicle', test: /^(LW_\w+Spawner|Valet_\w+LWSpawner)_C$/i },
  { type: 'vending_machine', test: /VendingMachine/i },
  { type: 'npc', test: /NPC\w*Spawner|AISpawner/i },
];

/** Декоративные пропы (газировка, морозильники…) лежат в папках Props — это не игровые объекты. */
const PROP_PATH = /\/Props\//i;

/** Правило для класса; classPath (путь блюпринта из экспорта) отсекает пропы с похожими именами. */
export function classRule(className: string, classPath?: string): (typeof CLASS_RULES)[number] | null {
  if (classPath && PROP_PATH.test(classPath)) return null;
  return CLASS_RULES.find((r) => r.test.test(className)) ?? null;
}

export const classToType = (className: string, classPath?: string): MapObjectType | null =>
  classRule(className, classPath)?.type ?? null;

/** Один regex для предварительного отбора в CUE4Parse-утилите (меньше акторов в выгрузке). */
export const classFilterPattern = (): string => CLASS_RULES.map((r) => `(?:${r.test.source})`).join('|');

export interface SpawnRecord {
  type: MapObjectType;
  label?: string;
  className: string;
  world: Point;
  /** Откуда взят: файл и путь внутри JSON — для сообщений. */
  ref: string;
}

const CLASS_KEYS = ['Type', 'Class', 'ActorClass', 'ClassName', 'Template'] as const;
const LOCATION_KEYS = ['Translation', 'RelativeLocation', 'Location', 'Position'] as const;
const NESTED_KEYS = ['Properties', 'Transform', 'ActorTransform', 'RootTransform'] as const;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function readVector(v: unknown): Point | null {
  if (!isObj(v)) return null;
  const x = v.X ?? v.x;
  const y = v.Y ?? v.y;
  return num(x) && num(y) ? { x, y } : null;
}

/** Класс записи: явное поле класса, а если его нет — имя (FModel часто пишет класс только в Name). */
function classOf(o: Record<string, unknown>): string | null {
  for (const k of CLASS_KEYS) if (typeof o[k] === 'string') return o[k];
  return typeof o.Name === 'string' ? o.Name : null;
}

/** Координаты прямо в записи: Translation / RelativeLocation / Location / Position, вложенные Properties / Transform, или плоские X, Y. */
function ownLocation(o: Record<string, unknown>, depth = 0): Point | null {
  for (const k of LOCATION_KEYS) {
    const v = readVector(o[k]);
    if (v) return v;
  }
  if (depth < 2) {
    for (const k of NESTED_KEYS) {
      const inner = o[k];
      if (isObj(inner)) {
        const v = ownLocation(inner, depth + 1);
        if (v) return v;
      }
    }
  }
  return readVector(o);
}

/**
 * В экспорте карты FModel у актора обычно нет координат: они в его RootComponent (отдельная запись массива)
 * в RelativeLocation. Ссылка — `ObjectPath` с индексом записи (`…Map.12`) или `ObjectName` вида `Class'Actor.Root'`.
 */
function rootComponentLocation(actor: Record<string, unknown>, exports: unknown[]): Point | null {
  const props = isObj(actor.Properties) ? actor.Properties : actor;
  const ref = props.RootComponent;
  if (!isObj(ref)) return null;
  const candidates: unknown[] = [];
  if (typeof ref.ObjectPath === 'string') {
    const idx = /\.(\d+)$/.exec(ref.ObjectPath);
    if (idx) candidates.push(exports[Number(idx[1])]);
  }
  if (typeof ref.ObjectName === 'string') {
    const inner = /'([^']+)'/.exec(ref.ObjectName)?.[1] ?? ref.ObjectName;
    const name = inner.split(/[.:]/).pop();
    const owner = typeof actor.Name === 'string' ? actor.Name : null;
    candidates.push(
      ...exports.filter((e) => isObj(e) && e.Name === name && (owner === null || (typeof e.Outer === 'string' && e.Outer.endsWith(owner)))),
    );
  }
  for (const c of candidates) {
    if (!isObj(c)) continue;
    const v = ownLocation(c);
    if (v) return v;
  }
  return null;
}

/** Все спавнеры из одного JSON. Внутрь найденного актора не спускается (его компоненты — не отдельные объекты). */
export function extractSpawns(json: unknown, file: string): { spawns: SpawnRecord[]; noLocation: number } {
  const exports = Array.isArray(json) ? json : [];
  const spawns: SpawnRecord[] = [];
  let noLocation = 0;
  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      node.forEach((v, i) => walk(v, `${path}[${i}]`));
      return;
    }
    if (!isObj(node)) return;
    const className = classOf(node);
    const rule = className ? classRule(className, typeof node.ClassPath === 'string' ? node.ClassPath : undefined) : null;
    if (className && rule) {
      const world = ownLocation(node) ?? rootComponentLocation(node, exports);
      const label = rule.label ? { label: rule.label } : {};
      if (world) spawns.push({ type: rule.type, ...label, className, world, ref: `${file}${path}` });
      else noLocation += 1;
      return;
    }
    for (const [k, v] of Object.entries(node)) if (typeof v === 'object' && v !== null) walk(v, `${path}.${k}`);
  };
  walk(json, '');
  return { spawns, noLocation };
}

export interface ConvertResult {
  objects: MapObject[];
  /** По калибровке за пределами карты — пропущены, а не прижаты к краю. */
  outside: number;
  /** Тот же тип в той же клетке сетки — оставлен один. */
  duplicates: number;
}

/** Мировые координаты → сетка; id детерминированы (тип + клетка), чтобы повторный запуск давал тот же файл. */
export function spawnsToObjects(spawns: SpawnRecord[], cal: AffineCalibration, now: number): ConvertResult {
  const objects: MapObject[] = [];
  const seen = new Set<string>();
  let outside = 0;
  let duplicates = 0;
  for (const s of spawns) {
    const g = worldToGridRaw(s.world, cal);
    if (!(g.x >= 0 && g.x <= 10000 && g.y >= 0 && g.y <= 10000)) {
      outside += 1;
      continue;
    }
    const position = clampNormalized(g);
    const id = `spawn-${s.type}-${position.x}-${position.y}`;
    if (seen.has(id)) {
      duplicates += 1;
      continue;
    }
    seen.add(id);
    objects.push({ id, type: s.type, position, ...(s.label ? { label: s.label } : {}), source: 'import', createdAt: now, updatedAt: now });
  }
  return { objects, outside, duplicates };
}

export function buildDataset(objects: MapObject[], mapSignature: string, source: string, now: number): MapObjectsDataset {
  return { schemaVersion: 1, mapSignature, updatedAt: new Date(now).toISOString(), source, objects };
}
