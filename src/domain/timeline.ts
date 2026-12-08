import type { NormalizedPoint, PlayerPlacement, StageId, StageSnapshot, Strategy } from '../types';
import { STAGES } from './constants';

/** Чистые функции Operation Timeline: порядок этапов, копирование между этапами, план этапа, сводки. */

const ORDER: StageId[] = STAGES.map((s) => s.id);

export const stageIndex = (stage: StageId): number => ORDER.indexOf(stage);

export function previousStage(stage: StageId): StageId | null {
  return ORDER[stageIndex(stage) - 1] ?? null;
}

export function nextStage(stage: StageId): StageId | null {
  return ORDER[stageIndex(stage) + 1] ?? null;
}

/** Копировать с предыдущего можно со всех этапов, кроме первого (Landing). */
export const canCopyFromPrevious = (stage: StageId): boolean => previousStage(stage) !== null;

const clonePlacement = (p: PlayerPlacement): PlayerPlacement => ({
  playerId: p.playerId,
  position: { x: p.position.x, y: p.position.y },
  ...(p.actionLabel !== undefined ? { actionLabel: p.actionLabel } : {}),
});

const withStage = (s: Strategy, stage: StageId, snap: StageSnapshot, now: number): Strategy => ({
  ...s,
  stages: { ...s.stages, [stage]: snap },
  updatedAt: now,
});

/**
 * Заменяет позиции игроков текущего этапа копией позиций предыдущего (новые объекты, без общих ссылок).
 * Остальное содержимое этапа не трогает. На первом этапе возвращает стратегию без изменений.
 */
export function copyPlacementsFromPreviousPhase(s: Strategy, stage: StageId, now: number = Date.now()): Strategy {
  const prev = previousStage(stage);
  if (!prev) return s;
  const placements = s.stages[prev].placements.map(clonePlacement);
  return withStage(s, stage, { ...s.stages[stage], placements }, now);
}

/**
 * Заменяет позиции, маршруты, зоны и заметки на карте текущего этапа копией предыдущего
 * с новыми id. «План этапа» (notes) текущего этапа сохраняется.
 */
export function copyWholePhaseFromPrevious(
  s: Strategy,
  stage: StageId,
  newId: () => string,
  now: number = Date.now(),
): Strategy {
  const prev = previousStage(stage);
  if (!prev) return s;
  const src = s.stages[prev];
  const pt = (p: NormalizedPoint): NormalizedPoint => ({ x: p.x, y: p.y });
  const snap: StageSnapshot = {
    placements: src.placements.map(clonePlacement),
    routes: src.routes.map((r) => ({ ...r, id: newId(), points: r.points.map(pt) })),
    zones: src.zones.map((z) => ({ ...z, id: newId(), center: pt(z.center) })),
    annotations: src.annotations.map((a) => ({ ...a, id: newId(), position: pt(a.position) })),
    stormCircles: src.stormCircles.map((c) => ({ ...c, id: newId(), center: pt(c.center) })),
    busPath: src.busPath && { ...src.busPath, start: pt(src.busPath.start), end: pt(src.busPath.end) },
    notes: s.stages[stage].notes,
  };
  return withStage(s, stage, snap, now);
}

export const setPhaseNotes = (s: Strategy, stage: StageId, notes: string, now: number = Date.now()): Strategy =>
  withStage(s, stage, { ...s.stages[stage], notes }, now);

/** Есть ли на этапе что-то на карте (для подтверждения перед заменой). */
export const hasMapContent = (snap: StageSnapshot): boolean =>
  snap.placements.length + snap.routes.length + snap.zones.length + snap.annotations.length + snap.stormCircles.length > 0 || snap.busPath !== null;

export interface PhaseSummary {
  placed: number;
  players: number;
  routes: number;
  zones: number;
  annotations: number;
  storms: number;
  hasBus: boolean;
  hasNotes: boolean;
}

/** Счётчики для карточки этапа. Позиции игроков, которых нет в составе, не считаются. */
export function phaseSummary(s: Strategy, stage: StageId): PhaseSummary {
  const snap = s.stages[stage];
  const ids = new Set(s.players.map((p) => p.id));
  return {
    placed: snap.placements.filter((p) => ids.has(p.playerId)).length,
    players: s.players.length,
    routes: snap.routes.length,
    zones: snap.zones.length,
    annotations: snap.annotations.length,
    storms: snap.stormCircles.length,
    hasBus: snap.busPath !== null,
    hasNotes: snap.notes.trim().length > 0,
  };
}

export interface GhostTrail {
  playerId: string;
  from: NormalizedPoint;
  to: NormalizedPoint;
}

/** Переходы игроков с предыдущего этапа: только для стоящих на обоих этапах и сдвинутых. */
export function ghostTrails(s: Strategy, stage: StageId): GhostTrail[] {
  const prev = previousStage(stage);
  if (!prev) return [];
  const before = new Map(s.stages[prev].placements.map((p) => [p.playerId, p.position]));
  const trails: GhostTrail[] = [];
  for (const p of s.stages[stage].placements) {
    const from = before.get(p.playerId);
    if (from && (from.x !== p.position.x || from.y !== p.position.y)) {
      trails.push({ playerId: p.playerId, from, to: p.position });
    }
  }
  return trails;
}
