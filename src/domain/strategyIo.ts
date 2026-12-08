import type {
  BusPath,
  ControlZone,
  MapAnnotation,
  NormalizedPoint,
  Player,
  PlayerPlacement,
  Route,
  StageId,
  StageSnapshot,
  StormCircle,
  Strategy,
  StrategyFile,
} from '../types';
import {
  ANNOTATION_CATEGORIES,
  GAME_MODES,
  MIN_ZONE_RADIUS,
  PLAYER_ROLES,
  ROUTE_KINDS,
  STAGES,
  STORM_PHASE_MAX,
  TEXT_LIMITS,
  playerCountForMode,
} from './constants';
import { isCoord, isObj, isTime } from './mapObjects';
import { cloneWithNewIds } from './strategyLibrary';
import { MAX_ROUTE_POINTS, MAX_STAGE_ITEMS } from './limits';

/** Экспорт/импорт стратегии (.json) и строгая проверка структуры (файлы и данные из IndexedDB). */

export { MAX_ROUTE_POINTS, MAX_STAGE_ITEMS };

export function serializeStrategy(strategy: Strategy, now: number = Date.now()): string {
  const file: StrategyFile = { kind: 'ftp-strategy', schemaVersion: 1, exportedAt: now, strategy };
  return JSON.stringify(file, null, 2);
}

export type StrategyParse = { ok: true; strategy: Strategy } | { ok: false; error: string };

class Invalid extends Error {}
function need(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Invalid(msg);
}

const oneOf = <T extends string>(ids: readonly T[], v: unknown): v is T => typeof v === 'string' && (ids as readonly string[]).includes(v);
const MODES = GAME_MODES.map((m) => m.id);
const KINDS = ROUTE_KINDS.map((k) => k.id);
const CATEGORIES = ANNOTATION_CATEGORIES.map((c) => c.id);
const STYLES = ['solid', 'dashed'] as const;
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v);
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100;

function point(v: unknown, at: string): NormalizedPoint {
  need(isObj(v), `${at}: нет координат`);
  need(isCoord(v.x) && isCoord(v.y), `${at}: координаты должны быть целыми 0..10000 (получено x=${String(v.x)}, y=${String(v.y)})`);
  return { x: v.x, y: v.y };
}

function list(v: unknown, at: string, max = MAX_STAGE_ITEMS): unknown[] {
  need(Array.isArray(v), `${at}: должен быть массивом`);
  need(v.length <= max, `${at}: слишком много элементов (${v.length}, максимум ${max})`);
  return v;
}

function player(v: unknown, at: string): Player {
  need(isObj(v), `${at}: не объект`);
  need(isId(v.id), `${at}: нет корректного id`);
  need(isText(v.name, TEXT_LIMITS.playerName), `${at}: имя должно быть строкой до ${TEXT_LIMITS.playerName} символов`);
  need(isColor(v.color), `${at}: цвет должен быть в формате #RRGGBB`);
  need(oneOf(PLAYER_ROLES, v.role), `${at}: неизвестная роль «${String(v.role)}»`);
  return { id: v.id, name: v.name, color: v.color, role: v.role };
}

function snapshot(v: unknown, at: string, players: Set<string>, ids: Set<string>): StageSnapshot {
  need(isObj(v), `${at}: нет данных этапа`);
  const unique = (id: string, where: string) => {
    need(!ids.has(id), `${where}: повторяющийся id «${id}»`);
    ids.add(id);
  };
  const placed = new Set<string>();
  const placements = list(v.placements, `${at}.placements`).map((p, i): PlayerPlacement => {
    const w = `${at}, позиция #${i + 1}`;
    need(isObj(p), `${w}: не объект`);
    need(typeof p.playerId === 'string' && players.has(p.playerId), `${w}: ссылка на несуществующего игрока «${String(p.playerId)}»`);
    need(!placed.has(p.playerId), `${w}: игрок поставлен на этап дважды`);
    placed.add(p.playerId);
    const position = point(p.position, w);
    if (p.actionLabel === undefined) return { playerId: p.playerId, position };
    need(isText(p.actionLabel, TEXT_LIMITS.actionLabel), `${w}: действие — строка до ${TEXT_LIMITS.actionLabel} символов`);
    return { playerId: p.playerId, position, actionLabel: p.actionLabel };
  });
  const routes = list(v.routes, `${at}.routes`).map((r, i): Route => {
    const w = `${at}, маршрут #${i + 1}`;
    need(isObj(r), `${w}: не объект`);
    need(isId(r.id), `${w}: нет корректного id`);
    unique(r.id, w);
    need(r.playerId === null || (typeof r.playerId === 'string' && players.has(r.playerId)), `${w}: ссылка на несуществующего игрока «${String(r.playerId)}»`);
    const points = list(r.points, `${w}: points`, MAX_ROUTE_POINTS).map((p, j) => point(p, `${w}, точка #${j + 1}`));
    need(points.length >= 2, `${w}: нужно не меньше 2 точек`);
    need(oneOf(KINDS, r.kind), `${w}: неизвестный тип «${String(r.kind)}»`);
    need(oneOf(STYLES, r.style), `${w}: неизвестный стиль линии «${String(r.style)}»`);
    need(typeof r.smooth === 'boolean', `${w}: smooth должен быть true/false`);
    return { id: r.id, playerId: r.playerId, points, kind: r.kind, style: r.style, smooth: r.smooth };
  });
  const zones = list(v.zones, `${at}.zones`).map((z, i): ControlZone => {
    const w = `${at}, зона #${i + 1}`;
    need(isObj(z), `${w}: не объект`);
    need(isId(z.id), `${w}: нет корректного id`);
    unique(z.id, w);
    const center = point(z.center, w);
    need(Number.isInteger(z.radius) && (z.radius as number) >= MIN_ZONE_RADIUS && (z.radius as number) <= 10000, `${w}: радиус должен быть целым ${MIN_ZONE_RADIUS}..10000`);
    need(isText(z.label, TEXT_LIMITS.zoneLabel), `${w}: подпись — строка до ${TEXT_LIMITS.zoneLabel} символов`);
    need(isColor(z.color), `${w}: цвет должен быть в формате #RRGGBB`);
    need(oneOf(STYLES, z.style), `${w}: неизвестный стиль границы «${String(z.style)}»`);
    return { id: z.id, center, radius: z.radius as number, label: z.label, color: z.color, style: z.style };
  });
  const annotations = list(v.annotations, `${at}.annotations`).map((a, i): MapAnnotation => {
    const w = `${at}, заметка #${i + 1}`;
    need(isObj(a), `${w}: не объект`);
    need(isId(a.id), `${w}: нет корректного id`);
    unique(a.id, w);
    const position = point(a.position, w);
    need(isText(a.text, TEXT_LIMITS.annotationText), `${w}: текст — строка до ${TEXT_LIMITS.annotationText} символов`);
    need(oneOf(CATEGORIES, a.category), `${w}: неизвестная категория «${String(a.category)}»`);
    return { id: a.id, position, text: a.text, category: a.category };
  });
  // v0.1: поля stormCircles нет — пустой список (обратная совместимость файлов и IndexedDB)
  const stormCircles = (v.stormCircles === undefined ? [] : list(v.stormCircles, `${at}.stormCircles`)).map((c, i): StormCircle => {
    const w = `${at}, круг шторма #${i + 1}`;
    need(isObj(c), `${w}: не объект`);
    need(isId(c.id), `${w}: нет корректного id`);
    unique(c.id, w);
    const center = point(c.center, w);
    need(Number.isInteger(c.radius) && (c.radius as number) >= MIN_ZONE_RADIUS && (c.radius as number) <= 10000, `${w}: радиус должен быть целым ${MIN_ZONE_RADIUS}..10000`);
    need(Number.isInteger(c.phase) && (c.phase as number) >= 1 && (c.phase as number) <= STORM_PHASE_MAX, `${w}: номер зоны должен быть целым 1..${STORM_PHASE_MAX}`);
    need(isText(c.label, TEXT_LIMITS.stormLabel), `${w}: подпись — строка до ${TEXT_LIMITS.stormLabel} символов`);
    need(isColor(c.color), `${w}: цвет должен быть в формате #RRGGBB`);
    return { id: c.id, center, radius: c.radius as number, phase: c.phase as number, label: c.label, color: c.color };
  });
  // до v0.4 поля busPath нет — null (обратная совместимость файлов и IndexedDB)
  let busPath: BusPath | null = null;
  if (v.busPath !== undefined && v.busPath !== null) {
    const w = `${at}, путь автобуса`;
    need(isObj(v.busPath), `${w}: не объект`);
    const start = point(v.busPath.start, `${w}, начало`);
    const end = point(v.busPath.end, `${w}, конец`);
    need(start.x !== end.x || start.y !== end.y, `${w}: начало и конец совпадают`);
    need(typeof v.busPath.showCorridor === 'boolean', `${w}: showCorridor должен быть true/false`);
    busPath = { start, end, showCorridor: v.busPath.showCorridor };
  }
  need(isText(v.notes, TEXT_LIMITS.phaseNotes), `${at}: план этапа — строка до ${TEXT_LIMITS.phaseNotes} символов`);
  return { placements, routes, zones, annotations, stormCircles, busPath, notes: v.notes };
}

/** Строгая проверка стратегии. Возвращает новый объект только с известными полями. Никогда не бросает. */
export function validateStrategy(v: unknown): StrategyParse {
  try {
    need(isObj(v), 'Стратегия: не объект');
    need(v.schemaVersion === 1, `Неподдерживаемая версия схемы стратегии: ${String(v.schemaVersion)}`);
    need(isId(v.id), 'Стратегия: нет корректного id');
    need(typeof v.name === 'string' && v.name.length <= TEXT_LIMITS.strategyName, `Название должно быть строкой до ${TEXT_LIMITS.strategyName} символов`);
    need(oneOf(MODES, v.mode), `Неизвестный режим «${String(v.mode)}» (ожидается solo, duo, trio или squad)`);
    need(v.status === undefined || v.status === 'draft' || v.status === 'saved', `Неизвестный статус «${String(v.status)}»`);
    need(isTime(v.createdAt) && isTime(v.updatedAt), 'Стратегия: некорректные createdAt/updatedAt');
    const players = list(v.players, 'players', 4).map((p, i) => player(p, `Игрок #${i + 1}`));
    need(players.length === playerCountForMode(v.mode), `Режим ${v.mode} требует игроков: ${playerCountForMode(v.mode)}, в файле: ${players.length}`);
    const playerIds = new Set(players.map((p) => p.id));
    need(playerIds.size === players.length, 'Повторяющиеся id игроков');
    need(isObj(v.stages), 'Нет этапов (stages)');
    const stagesObj = v.stages;
    const ids = new Set<string>();
    const stages = Object.fromEntries(
      STAGES.map((st) => [st.id, snapshot(stagesObj[st.id], `Этап ${st.label}`, playerIds, ids)]),
    ) as Record<StageId, StageSnapshot>;
    return {
      ok: true,
      strategy: {
        id: v.id,
        schemaVersion: 1,
        name: v.name,
        status: v.status ?? 'draft',
        mode: v.mode,
        players,
        stages,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
      },
    };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    throw e;
  }
}

/**
 * Разбор файла экспорта. При успехе у стратегии и всех её элементов новые id
 * (импорт никогда не затирает существующую стратегию), updatedAt = now.
 */
export function parseStrategyFile(text: string, newId: () => string, now: number = Date.now()): StrategyParse {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Файл не является корректным JSON' };
  }
  if (!isObj(json) || json.kind !== 'ftp-strategy') {
    return { ok: false, error: 'Это не файл стратегии (ожидается kind: "ftp-strategy")' };
  }
  if (json.schemaVersion !== 1) return { ok: false, error: `Неподдерживаемая версия файла: ${String(json.schemaVersion)}` };
  const r = validateStrategy(json.strategy);
  if (!r.ok) return r;
  return { ok: true, strategy: { ...cloneWithNewIds(r.strategy, newId), updatedAt: now } };
}

/** Часть имени файла: буквы любого алфавита и цифры, остальное — дефис. */
export function slugify(text: string, fallback: string): string {
  const slug = text
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || fallback;
}

export const strategyFileName = (s: Strategy): string => `${slugify(s.name, 'strategy')}.json`;

export function pngFileName(s: Strategy, stage: StageId): string {
  const label = STAGES.find((x) => x.id === stage)?.label ?? stage;
  return `${slugify(s.name, 'strategy')}-${slugify(label, stage)}.png`;
}
