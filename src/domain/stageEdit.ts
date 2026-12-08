import {
  NORMALIZED_MAX,
  type BusPath,
  type ControlZone,
  type MapAnnotation,
  type NormalizedPoint,
  type Route,
  type StageId,
  type StageSnapshot,
  type StormCircle,
  type Strategy,
} from '../types';
import { clampNormalized } from '../utils/coordinates';
import { MIN_ZONE_RADIUS, STORM_PHASE_MAX } from './constants';
import { MAX_ROUTE_POINTS } from './limits';
import { reverseBus } from './busPath';

/**
 * Чистые операции над тактическими элементами одного этапа стратегии.
 * Все позиции приводятся к целым [0..10000], радиус — к целому [MIN_ZONE_RADIUS..10000].
 */

type Patch<T> = Partial<Omit<T, 'id'>>;

function withStage(s: Strategy, stage: StageId, fn: (snap: StageSnapshot) => StageSnapshot, now: number): Strategy {
  return { ...s, stages: { ...s.stages, [stage]: fn(s.stages[stage]) }, updatedAt: now };
}

const patchById = <T extends { id: string }>(list: T[], id: string, fn: (item: T) => T): T[] =>
  list.map((item) => (item.id === id ? fn(item) : item));

export const clampRadius = (r: number): number => Math.min(NORMALIZED_MAX, Math.max(MIN_ZONE_RADIUS, Math.round(r)));

const normRoute = (r: Route): Route => ({ ...r, points: r.points.map(clampNormalized) });
const normZone = (z: ControlZone): ControlZone => ({ ...z, center: clampNormalized(z.center), radius: clampRadius(z.radius) });
const normStorm = (c: StormCircle): StormCircle => ({
  ...c,
  center: clampNormalized(c.center),
  radius: clampRadius(c.radius),
  phase: Math.min(STORM_PHASE_MAX, Math.max(1, Math.round(c.phase))),
});
const normNote = (a: MapAnnotation): MapAnnotation => ({ ...a, position: clampNormalized(a.position) });

// ── Игроки ───────────────────────────────────────────────
/** Ставит игрока на этап или переносит, если он уже стоит. */
export function placePlayer(s: Strategy, stage: StageId, playerId: string, position: NormalizedPoint, now = Date.now()): Strategy {
  const pos = clampNormalized(position);
  return withStage(s, stage, (snap) => {
    const exists = snap.placements.some((p) => p.playerId === playerId);
    const placements = exists
      ? snap.placements.map((p) => (p.playerId === playerId ? { ...p, position: pos } : p))
      : [...snap.placements, { playerId, position: pos }];
    return { ...snap, placements };
  }, now);
}

/** Задача игрока на этапе; пустая строка убирает подпись. */
export const setPlacementAction = (s: Strategy, stage: StageId, playerId: string, actionLabel: string, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({
    ...snap,
    placements: snap.placements.map((p) => {
      if (p.playerId !== playerId) return p;
      if (actionLabel) return { ...p, actionLabel };
      return { playerId: p.playerId, position: p.position };
    }),
  }), now);

export const removePlacement =(s: Strategy, stage: StageId, playerId: string, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, placements: snap.placements.filter((p) => p.playerId !== playerId) }), now);

// ── Маршруты ─────────────────────────────────────────────
export const addRoute = (s: Strategy, stage: StageId, route: Route, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, routes: [...snap.routes, normRoute(route)] }), now);

export const updateRoute = (s: Strategy, stage: StageId, id: string, patch: Patch<Route>, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, routes: patchById(snap.routes, id, (r) => normRoute({ ...r, ...patch })) }), now);

export const removeRoute = (s: Strategy, stage: StageId, id: string, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, routes: snap.routes.filter((r) => r.id !== id) }), now);

/** Сдвинуть вершину маршрута (позиция зажимается в 0..10000). */
export const moveRoutePoint = (s: Strategy, stage: StageId, id: string, index: number, p: NormalizedPoint, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({
    ...snap,
    routes: patchById(snap.routes, id, (r) =>
      index >= 0 && index < r.points.length ? { ...r, points: r.points.map((q, i) => (i === index ? clampNormalized(p) : q)) } : r,
    ),
  }), now);

/** Вставить вершину перед index (1..длина-1 — внутрь отрезка). Не больше MAX_ROUTE_POINTS точек. */
export const insertRoutePoint = (s: Strategy, stage: StageId, id: string, index: number, p: NormalizedPoint, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({
    ...snap,
    routes: patchById(snap.routes, id, (r) =>
      index > 0 && index < r.points.length && r.points.length < MAX_ROUTE_POINTS
        ? { ...r, points: [...r.points.slice(0, index), clampNormalized(p), ...r.points.slice(index)] }
        : r,
    ),
  }), now);

/** Удалить вершину; маршрут из 2 точек не укорачивается. */
export const removeRoutePoint = (s: Strategy, stage: StageId, id: string, index: number, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({
    ...snap,
    routes: patchById(snap.routes, id, (r) =>
      r.points.length > 2 && index >= 0 && index < r.points.length ? { ...r, points: r.points.filter((_, i) => i !== index) } : r,
    ),
  }), now);

/** Середины отрезков маршрута (точки для вставки новой вершины). */
export const segmentMidpoints = (points: NormalizedPoint[]): NormalizedPoint[] =>
  points.slice(1).map((b, i) => {
    const a = points[i] ?? b;
    return { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) };
  });

// ── Зоны шторма ──────────────────────────────────────────
export const addStorm = (s: Strategy, stage: StageId, c: StormCircle, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, stormCircles: [...snap.stormCircles, normStorm(c)] }), now);

export const updateStorm = (s: Strategy, stage: StageId, id: string, patch: Patch<StormCircle>, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, stormCircles: patchById(snap.stormCircles, id, (c) => normStorm({ ...c, ...patch })) }), now);

export const removeStorm = (s: Strategy, stage: StageId, id: string, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, stormCircles: snap.stormCircles.filter((c) => c.id !== id) }), now);

// ── Зоны ─────────────────────────────────────────────────
export const addZone = (s: Strategy, stage: StageId, zone: ControlZone, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, zones: [...snap.zones, normZone(zone)] }), now);

export const updateZone = (s: Strategy, stage: StageId, id: string, patch: Patch<ControlZone>, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, zones: patchById(snap.zones, id, (z) => normZone({ ...z, ...patch })) }), now);

export const removeZone = (s: Strategy, stage: StageId, id: string, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, zones: snap.zones.filter((z) => z.id !== id) }), now);

// ── Заметки ──────────────────────────────────────────────
export const addAnnotation = (s: Strategy, stage: StageId, note: MapAnnotation, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, annotations: [...snap.annotations, normNote(note)] }), now);

export const updateAnnotation = (
  s: Strategy,
  stage: StageId,
  id: string,
  patch: Patch<MapAnnotation>,
  now = Date.now(),
): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, annotations: patchById(snap.annotations, id, (a) => normNote({ ...a, ...patch })) }), now);

export const removeAnnotation = (s: Strategy, stage: StageId, id: string, now = Date.now()): Strategy =>
  withStage(s, stage, (snap) => ({ ...snap, annotations: snap.annotations.filter((a) => a.id !== id) }), now);

// ── Прочее ───────────────────────────────────────────────
/**
 * После уменьшения состава: убирает позиции исчезнувших игроков на всех этапах,
 * их маршруты становятся командными (линии не теряются).
 */
export function pruneMissingPlayers(s: Strategy): Strategy {
  const ids = new Set(s.players.map((p) => p.id));
  const stages = { ...s.stages };
  for (const key of Object.keys(stages) as StageId[]) {
    const snap = stages[key];
    stages[key] = {
      ...snap,
      placements: snap.placements.filter((p) => ids.has(p.playerId)),
      routes: snap.routes.map((r) => (r.playerId !== null && !ids.has(r.playerId) ? { ...r, playerId: null } : r)),
    };
  }
  return { ...s, stages };
}

/**
 * Чистит точки черновика маршрута: убирает соседние точки ближе minDist
 * (двойной клик добавляет лишнюю точку). Возвращает null, если осталось меньше 2 точек.
 */
export function finalizeRoutePoints(points: NormalizedPoint[], minDist: number): NormalizedPoint[] | null {
  const out: NormalizedPoint[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > minDist) out.push(p);
  }
  return out.length >= 2 ? out : null;
}

// ── Путь боевого автобуса ────────────────────────────────
const sameBusEnds = (b: BusPath): boolean => b.start.x === b.end.x && b.start.y === b.end.y;

/** Задать/заменить путь автобуса; null — убрать. Нулевая длина (начало = конец) не принимается — стратегия не меняется. */
export function setBusPath(s: Strategy, stage: StageId, path: BusPath | null, now = Date.now()): Strategy {
  const next = path && { ...path, start: clampNormalized(path.start), end: clampNormalized(path.end) };
  if (next && sameBusEnds(next)) return s;
  return withStage(s, stage, (snap) => ({ ...snap, busPath: next }), now);
}

const withBus = (s: Strategy, stage: StageId, fn: (b: BusPath) => BusPath, now: number): Strategy => {
  const b = s.stages[stage].busPath;
  return b ? setBusPath(s, stage, fn(b), now) : s;
};

/** Сдвинуть начало или конец линии автобуса. */
export const moveBusPoint = (s: Strategy, stage: StageId, which: 'start' | 'end', p: NormalizedPoint, now = Date.now()): Strategy =>
  withBus(s, stage, (b) => ({ ...b, [which]: p }), now);

/** Развернуть направление полёта. */
export const reverseBusPath = (s: Strategy, stage: StageId, now = Date.now()): Strategy => withBus(s, stage, reverseBus, now);

export const setBusCorridor = (s: Strategy, stage: StageId, showCorridor: boolean, now = Date.now()): Strategy =>
  withBus(s, stage, (b) => ({ ...b, showCorridor }), now);
