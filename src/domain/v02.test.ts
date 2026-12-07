import { describe, expect, it } from 'vitest';
import type { StormCircle, Strategy } from '../types';
import { createEmptyStrategy } from './strategy';
import {
  addRoute,
  addStorm,
  insertRoutePoint,
  moveRoutePoint,
  removeRoutePoint,
  removeStorm,
  segmentMidpoints,
  updateStorm,
} from './stageEdit';
import { copyWholePhaseFromPrevious, hasMapContent, phaseSummary } from './timeline';
import { cloneWithNewIds } from './strategyLibrary';
import { parseStrategyFile, serializeStrategy, validateStrategy } from './strategyIo';
import { MAX_ROUTE_POINTS } from './limits';
import { STAGES, STORM_PRESETS } from './constants';

/** Тесты v0.2: правка вершин маршрута, круги шторма, совместимость с файлами v0.1. */

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};
const storm = (over: Partial<StormCircle> = {}): StormCircle => ({
  id: 's1', center: { x: 5000, y: 5000 }, radius: 2200, phase: 1, label: 'Текущая зона', color: '#C084FC', ...over,
});
const withRoute = (): Strategy =>
  addRoute(createEmptyStrategy('duo', 0), 'landing', {
    id: 'r1', playerId: null, points: [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 0 }], kind: 'rotation', style: 'solid', smooth: false,
  }, 0);
const pts = (s: Strategy) => s.stages.landing.routes[0]?.points;

describe('вершины маршрута', () => {
  it('moveRoutePoint двигает одну вершину и зажимает в 0..10000 целыми', () => {
    const s = moveRoutePoint(withRoute(), 'landing', 'r1', 1, { x: 12000.6, y: -5 }, 1);
    expect(pts(s)).toEqual([{ x: 0, y: 0 }, { x: 10000, y: 0 }, { x: 200, y: 0 }]);
    expect(moveRoutePoint(withRoute(), 'landing', 'r1', 7, { x: 1, y: 1 }).stages.landing.routes[0]?.points).toEqual(pts(withRoute()));
  });

  it('insertRoutePoint вставляет вершину внутрь отрезка; на концах и сверх лимита — нет', () => {
    const s = insertRoutePoint(withRoute(), 'landing', 'r1', 1, { x: 50, y: 50 }, 1);
    expect(pts(s)).toEqual([{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 100 }, { x: 200, y: 0 }]);
    expect(pts(insertRoutePoint(withRoute(), 'landing', 'r1', 0, { x: 1, y: 1 }))).toHaveLength(3);
    expect(pts(insertRoutePoint(withRoute(), 'landing', 'r1', 3, { x: 1, y: 1 }))).toHaveLength(3);
    const full = addRoute(createEmptyStrategy('solo', 0), 'landing', {
      id: 'big', playerId: null, points: Array.from({ length: MAX_ROUTE_POINTS }, (_, i) => ({ x: i, y: i })), kind: 'loot', style: 'solid', smooth: false,
    });
    expect(insertRoutePoint(full, 'landing', 'big', 1, { x: 0, y: 1 }).stages.landing.routes[0]?.points).toHaveLength(MAX_ROUTE_POINTS);
  });

  it('removeRoutePoint удаляет вершину, но оставляет минимум 2 точки', () => {
    let s = removeRoutePoint(withRoute(), 'landing', 'r1', 1, 1);
    expect(pts(s)).toEqual([{ x: 0, y: 0 }, { x: 200, y: 0 }]);
    s = removeRoutePoint(s, 'landing', 'r1', 0, 2);
    expect(pts(s)).toHaveLength(2);
  });

  it('segmentMidpoints — целые середины отрезков', () => {
    expect(segmentMidpoints([{ x: 0, y: 0 }, { x: 101, y: 100 }, { x: 201, y: 0 }])).toEqual([{ x: 51, y: 50 }, { x: 151, y: 50 }]);
    expect(segmentMidpoints([{ x: 1, y: 1 }])).toEqual([]);
  });
});

describe('круги шторма', () => {
  it('add/update/remove; центр, радиус и номер зоны зажимаются', () => {
    let s = addStorm(createEmptyStrategy('duo', 0), 'landing', storm({ center: { x: -10, y: 20000 }, radius: 5, phase: 99 }), 1);
    expect(s.stages.landing.stormCircles[0]).toMatchObject({ center: { x: 0, y: 10000 }, radius: 20, phase: 12 });
    s = updateStorm(s, 'landing', 's1', { center: { x: 4000.4, y: 4000 }, radius: 600.7, phase: 0 }, 2);
    expect(s.stages.landing.stormCircles[0]).toMatchObject({ center: { x: 4000, y: 4000 }, radius: 601, phase: 1 });
    expect(hasMapContent(s.stages.landing)).toBe(true);
    expect(phaseSummary(s, 'landing').storms).toBe(1);
    s = removeStorm(s, 'landing', 's1', 3);
    expect(s.stages.landing.stormCircles).toEqual([]);
    expect(hasMapContent(s.stages.landing)).toBe(false);
  });

  it('пресеты: 8 зон, радиусы убывают и укладываются в сетку', () => {
    expect(STORM_PRESETS.map((z) => z.phase)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (let i = 1; i < STORM_PRESETS.length; i++) expect(STORM_PRESETS[i]!.radius).toBeLessThan(STORM_PRESETS[i - 1]!.radius);
  });

  it('копирование этапа и клонирование стратегии дают кругам новые id и отдельные точки', () => {
    const s = addStorm(createEmptyStrategy('duo', 0), 'landing', storm(), 1);
    const copied = copyWholePhaseFromPrevious(s, 'looting', counter(), 2);
    const c = copied.stages.looting.stormCircles[0];
    expect(c).toMatchObject({ id: 'id-1', radius: 2200, phase: 1 });
    expect(c?.center).not.toBe(s.stages.landing.stormCircles[0]?.center);
    const cloned = cloneWithNewIds(s, counter());
    expect(cloned.stages.landing.stormCircles[0]?.id).not.toBe('s1');
  });

  it('экспорт → импорт сохраняет круги шторма (с новыми id)', () => {
    const s = addStorm(createEmptyStrategy('duo', 0), 'midGame', storm({ phase: 5, radius: 600 }), 1);
    const r = parseStrategyFile(serializeStrategy(s), counter(), 9);
    if (!r.ok) throw new Error(r.error);
    expect(r.strategy.stages.midGame.stormCircles).toEqual([{ ...storm({ phase: 5, radius: 600 }), id: expect.stringMatching(/^id-/) as unknown as string }]);
  });

  it('проверка отклоняет битые круги и повтор id с другими элементами', () => {
    const bad = (patch: Record<string, unknown>) => {
      const s = JSON.parse(serializeStrategy(addStorm(createEmptyStrategy('duo', 0), 'landing', storm(), 1))) as { strategy: { stages: { landing: { stormCircles: Record<string, unknown>[] } } } };
      Object.assign(s.strategy.stages.landing.stormCircles[0]!, patch);
      return validateStrategy(s.strategy);
    };
    expect(bad({ radius: 10 })).toMatchObject({ ok: false });
    expect(bad({ phase: 1.5 })).toMatchObject({ ok: false });
    expect(bad({ color: 'red' })).toMatchObject({ ok: false });
    expect(bad({ center: { x: 10001, y: 0 } })).toMatchObject({ ok: false });
    expect(bad({ label: 'x'.repeat(41) })).toMatchObject({ ok: false });
    const dup = addRoute(addStorm(createEmptyStrategy('duo', 0), 'landing', storm({ id: 'same' }), 1), 'looting', {
      id: 'same', playerId: null, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], kind: 'loot', style: 'solid', smooth: false,
    });
    expect(validateStrategy(dup)).toMatchObject({ ok: false });
  });
});

describe('обратная совместимость с v0.1', () => {
  it('стратегия без stormCircles (файл и IndexedDB) читается с пустыми списками на всех этапах', () => {
    const v01 = JSON.parse(serializeStrategy(createEmptyStrategy('trio', 0))) as { strategy: { stages: Record<string, Record<string, unknown>> } };
    for (const st of Object.values(v01.strategy.stages)) delete st.stormCircles;
    expect(JSON.stringify(v01)).not.toContain('stormCircles');
    const fromDb = validateStrategy(v01.strategy);
    if (!fromDb.ok) throw new Error(fromDb.error);
    const fromFile = parseStrategyFile(JSON.stringify(v01), counter(), 1);
    if (!fromFile.ok) throw new Error(fromFile.error);
    for (const st of STAGES) {
      expect(fromDb.strategy.stages[st.id].stormCircles).toEqual([]);
      expect(fromFile.strategy.stages[st.id].stormCircles).toEqual([]);
    }
  });
});
