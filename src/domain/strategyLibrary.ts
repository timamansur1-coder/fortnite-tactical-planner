import type { GameMode, NormalizedPoint, StageId, StageSnapshot, Strategy } from '../types';
import { STAGES } from './constants';
import { createEmptyStrategy } from './strategy';
import { hasMapContent } from './timeline';

/** Чистые операции библиотеки стратегий (менеджер стратегий). */

export const DEFAULT_STRATEGY_NAME = 'Новая стратегия';

export type ModeFilter = GameMode | 'all';

const pt = (p: NormalizedPoint): NormalizedPoint => ({ x: p.x, y: p.y });

/**
 * Глубокая копия с новыми id у стратегии, игроков, маршрутов, зон и заметок.
 * Ссылки playerId в позициях и маршрутах переводятся на новые id игроков.
 */
export function cloneWithNewIds(s: Strategy, newId: () => string): Strategy {
  const ids = new Map(s.players.map((p) => [p.id, newId()]));
  const pid = (id: string): string => ids.get(id) ?? id;
  const stage = (snap: StageSnapshot): StageSnapshot => ({
    placements: snap.placements.map((p) => ({ ...p, playerId: pid(p.playerId), position: pt(p.position) })),
    routes: snap.routes.map((r) => ({
      ...r,
      id: newId(),
      playerId: r.playerId === null ? null : pid(r.playerId),
      points: r.points.map(pt),
    })),
    zones: snap.zones.map((z) => ({ ...z, id: newId(), center: pt(z.center) })),
    annotations: snap.annotations.map((a) => ({ ...a, id: newId(), position: pt(a.position) })),
    stormCircles: snap.stormCircles.map((c) => ({ ...c, id: newId(), center: pt(c.center) })),
    busPath: snap.busPath && { ...snap.busPath, start: pt(snap.busPath.start), end: pt(snap.busPath.end) },
    notes: snap.notes,
  });
  return {
    ...s,
    id: newId(),
    players: s.players.map((p) => ({ ...p, id: pid(p.id) })),
    stages: Object.fromEntries(STAGES.map((st) => [st.id, stage(s.stages[st.id])])) as Record<StageId, StageSnapshot>,
  };
}

export function createStrategy(name: string, mode: GameMode, now: number = Date.now()): Strategy {
  return { ...createEmptyStrategy(mode, now), name: name.trim() || DEFAULT_STRATEGY_NAME };
}

export function duplicateStrategy(s: Strategy, newId: () => string, now: number = Date.now()): Strategy {
  return { ...cloneWithNewIds(s, newId), name: `${s.name} (копия)`, status: 'draft', createdAt: now, updatedAt: now };
}

/** Добавляет или заменяет стратегию по id. Тот же объект — тот же список (без лишних сохранений). */
export function upsertStrategy(list: Strategy[], s: Strategy): Strategy[] {
  const i = list.findIndex((x) => x.id === s.id);
  if (i < 0) return [...list, s];
  if (list[i] === s) return list;
  const next = list.slice();
  next[i] = s;
  return next;
}

export const mostRecent = (list: Strategy[]): Strategy | undefined =>
  list.reduce<Strategy | undefined>((best, s) => (!best || s.updatedAt > best.updatedAt ? s : best), undefined);

/**
 * Удаляет стратегию. Если удалена открытая — открывается самая свежая из оставшихся;
 * если не осталось ни одной — создаётся чистая стратегия по умолчанию.
 */
export function deleteStrategy(
  list: Strategy[],
  id: string,
  activeId: string,
  createDefault: () => Strategy,
): { strategies: Strategy[]; activeId: string } {
  const rest = list.filter((s) => s.id !== id);
  const fresh = mostRecent(rest);
  if (!fresh) {
    const d = createDefault();
    return { strategies: [d], activeId: d.id };
  }
  return { strategies: rest, activeId: id === activeId ? fresh.id : activeId };
}

/** Поиск по названию (без учёта регистра) и фильтр по режиму; свежие сверху. */
export function filterStrategies(list: Strategy[], query: string, mode: ModeFilter): Strategy[] {
  const q = query.trim().toLocaleLowerCase();
  return list
    .filter((s) => (mode === 'all' || s.mode === mode) && (!q || s.name.toLocaleLowerCase().includes(q)))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Сколько этапов заполнено: есть что-то на карте или план этапа. */
export const filledStageCount = (s: Strategy): number =>
  STAGES.filter(({ id }) => hasMapContent(s.stages[id]) || s.stages[id].notes.trim() !== '').length;
