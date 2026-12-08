import { beforeEach, describe, expect, it } from 'vitest';
import type { BusPath } from '../types';
import { createEmptyStrategy } from './strategy';
import { moveBusPoint, reverseBusPath, setBusCorridor, setBusPath } from './stageEdit';
import { BUS_CORRIDOR_HALF_WIDTH, busArrows, busCorridor, busDirection, busLength, reverseBus } from './busPath';
import { copyWholePhaseFromPrevious, hasMapContent, phaseSummary } from './timeline';
import { cloneWithNewIds } from './strategyLibrary';
import { parseStrategyFile, serializeStrategy, validateStrategy } from './strategyIo';
import { STAGES } from './constants';
import { useEditorStore } from '../store/useEditorStore';

const bus = (over: Partial<BusPath> = {}): BusPath => ({ start: { x: 1000, y: 2000 }, end: { x: 9000, y: 2000 }, showCorridor: true, ...over });
const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

describe('геометрия пути автобуса', () => {
  it('длина, направление, разворот', () => {
    expect(busLength(bus())).toBe(8000);
    expect(busDirection(bus())).toEqual({ x: 1, y: 0 });
    expect(busDirection(bus({ end: { x: 1000, y: 2000 } }))).toBeNull();
    const r = reverseBus(bus());
    expect(r.start).toEqual({ x: 9000, y: 2000 });
    expect(r.end).toEqual({ x: 1000, y: 2000 });
    expect(reverseBus(r)).toEqual(bus());
  });

  it('стрелки: столько, сколько влезает, середины отрезков, угол по направлению полёта', () => {
    const a = busArrows(bus(), 2000);
    expect(a).toHaveLength(4);
    expect(a[0]).toMatchObject({ x: 2000, y: 2000, angle: 0 });
    expect(a[3]).toMatchObject({ x: 8000 });
    expect(busArrows(bus({ end: { x: 1100, y: 2000 } }))).toHaveLength(1); // короткая линия — всё равно одна стрелка
    expect(busArrows(bus({ end: { x: 1000, y: 2000 } }))).toEqual([]);
    expect(busArrows(bus({ end: { x: 1000, y: 5000 } }))[0]?.angle).toBe(90);
  });

  it('коридор: прямоугольник шириной 2 × полуширина вокруг линии', () => {
    const c = busCorridor(bus());
    expect(c).toHaveLength(4);
    expect(c.map((p) => p.y)).toEqual([2000 + BUS_CORRIDOR_HALF_WIDTH, 2000 + BUS_CORRIDOR_HALF_WIDTH, 2000 - BUS_CORRIDOR_HALF_WIDTH, 2000 - BUS_CORRIDOR_HALF_WIDTH]);
    expect(c.map((p) => p.x)).toEqual([1000, 9000, 9000, 1000]);
    expect(busCorridor(bus({ end: { x: 1000, y: 2000 } }))).toEqual([]);
  });
});

describe('правки пути автобуса', () => {
  it('задать, сдвинуть, развернуть, коридор, убрать; точки зажимаются в 0..10000', () => {
    let s = setBusPath(createEmptyStrategy('duo', 0), 'landing', bus({ end: { x: 20000, y: -5 } }), 1);
    expect(s.stages.landing.busPath?.end).toEqual({ x: 10000, y: 0 });
    s = moveBusPoint(s, 'landing', 'start', { x: 500, y: 600 }, 2);
    expect(s.stages.landing.busPath?.start).toEqual({ x: 500, y: 600 });
    s = reverseBusPath(s, 'landing', 3);
    expect(s.stages.landing.busPath).toMatchObject({ start: { x: 10000, y: 0 }, end: { x: 500, y: 600 } });
    s = setBusCorridor(s, 'landing', false, 4);
    expect(s.stages.landing.busPath?.showCorridor).toBe(false);
    expect(hasMapContent(s.stages.landing)).toBe(true);
    expect(phaseSummary(s, 'landing').hasBus).toBe(true);
    s = setBusPath(s, 'landing', null, 5);
    expect(s.stages.landing.busPath).toBeNull();
    expect(hasMapContent(s.stages.landing)).toBe(false);
  });

  it('нулевая длина не принимается; правки без пути ничего не меняют; этапы изолированы', () => {
    const empty = createEmptyStrategy('duo', 0);
    expect(setBusPath(empty, 'landing', bus({ end: { x: 1000, y: 2000 } }), 1)).toBe(empty);
    expect(reverseBusPath(empty, 'landing', 1)).toBe(empty);
    const s = setBusPath(empty, 'landing', bus(), 1);
    expect(moveBusPoint(s, 'landing', 'end', { x: 1000, y: 2000 }, 2)).toBe(s); // конец = начало
    expect(s.stages.looting.busPath).toBeNull();
  });

  it('копирование этапа и клонирование стратегии дают независимые точки', () => {
    const s = setBusPath(createEmptyStrategy('duo', 0), 'landing', bus(), 1);
    const copied = copyWholePhaseFromPrevious(s, 'looting', counter(), 2);
    expect(copied.stages.looting.busPath).toEqual(bus());
    expect(copied.stages.looting.busPath?.start).not.toBe(s.stages.landing.busPath?.start);
    const cloned = cloneWithNewIds(s, counter());
    expect(cloned.stages.landing.busPath).toEqual(bus());
    expect(cloned.stages.landing.busPath?.end).not.toBe(s.stages.landing.busPath?.end);
  });
});

describe('Undo/Redo автобуса (стор)', () => {
  const ed = () => useEditorStore.getState();
  beforeEach(() => ed().loadStrategy(createEmptyStrategy('duo', 0)));

  it('два клика задают путь одним шагом; undo убирает, redo возвращает', () => {
    expect(ed().clickBus({ x: 1000, y: 1000 }, 10)).toBe(false);
    expect(ed().busDraft).toEqual({ x: 1000, y: 1000 });
    expect(ed().clickBus({ x: 1003, y: 1002 }, 10)).toBe(false); // второй клик слишком близко — путь не задан
    expect(ed().strategy.stages.landing.busPath).toBeNull();
    expect(ed().clickBus({ x: 8000, y: 8000 }, 10)).toBe(true);
    expect(ed().busDraft).toBeNull();
    expect(ed().strategy.stages.landing.busPath).toMatchObject({ start: { x: 1000, y: 1000 }, end: { x: 8000, y: 8000 }, showCorridor: true });
    expect(ed().selection).toEqual({ kind: 'bus', id: 'bus' });
    ed().undo();
    expect(ed().strategy.stages.landing.busPath).toBeNull();
    ed().redo();
    expect(ed().strategy.stages.landing.busPath?.end).toEqual({ x: 8000, y: 8000 });
  });

  it('перетаскивание конца объединяется в один шаг; инверсия и сброс отменяются', () => {
    ed().clickBus({ x: 1000, y: 1000 }, 1);
    ed().clickBus({ x: 8000, y: 8000 }, 1);
    for (const x of [8100, 8200, 8300]) ed().moveBusPoint('end', { x, y: 8000 });
    ed().undo(); // все три сдвига — один шаг
    expect(ed().strategy.stages.landing.busPath?.end).toEqual({ x: 8000, y: 8000 });
    ed().reverseBus();
    expect(ed().strategy.stages.landing.busPath?.start).toEqual({ x: 8000, y: 8000 });
    ed().undo();
    ed().clearBus();
    expect(ed().strategy.stages.landing.busPath).toBeNull();
    ed().undo();
    expect(ed().strategy.stages.landing.busPath).not.toBeNull();
  });

  it('Delete выделенного пути убирает его; смена инструмента отменяет черновик', () => {
    ed().clickBus({ x: 1000, y: 1000 }, 1);
    ed().setActiveTool('select');
    expect(ed().busDraft).toBeNull();
    ed().clickBus({ x: 1000, y: 1000 }, 1);
    ed().clickBus({ x: 5000, y: 5000 }, 1);
    ed().deleteSelection();
    expect(ed().strategy.stages.landing.busPath).toBeNull();
  });
});

describe('сериализация и совместимость', () => {
  it('экспорт → импорт сохраняет путь автобуса', () => {
    const s = setBusPath(createEmptyStrategy('squad', 0), 'landing', bus({ showCorridor: false }), 1);
    const r = parseStrategyFile(serializeStrategy(s), counter(), 9);
    if (!r.ok) throw new Error(r.error);
    expect(r.strategy.stages.landing.busPath).toEqual(bus({ showCorridor: false }));
    expect(r.strategy.stages.midGame.busPath).toBeNull();
  });

  it('старый JSON v0.3 (без busPath, со stormCircles) и v0.1 (без обоих полей) импортируются', () => {
    const base = JSON.parse(serializeStrategy(createEmptyStrategy('trio', 0))) as { strategy: { stages: Record<string, Record<string, unknown>> } };
    for (const st of Object.values(base.strategy.stages)) delete st.busPath;
    expect(JSON.stringify(base)).not.toContain('busPath');
    const v03 = parseStrategyFile(JSON.stringify(base), counter(), 1);
    if (!v03.ok) throw new Error(v03.error);
    for (const st of STAGES) expect(v03.strategy.stages[st.id].busPath).toBeNull();
    for (const st of Object.values(base.strategy.stages)) delete st.stormCircles;
    const v01 = validateStrategy(base.strategy);
    if (!v01.ok) throw new Error(v01.error);
    for (const st of STAGES) expect(v01.strategy.stages[st.id]).toMatchObject({ busPath: null, stormCircles: [] });
  });

  it('битый busPath отклоняется с понятным сообщением', () => {
    const bad = (busPath: unknown) => {
      const s = JSON.parse(serializeStrategy(createEmptyStrategy('duo', 0))) as { strategy: { stages: { landing: Record<string, unknown> } } };
      s.strategy.stages.landing.busPath = busPath;
      return validateStrategy(s.strategy);
    };
    expect(bad({ ...bus(), start: { x: 1.5, y: 0 } })).toMatchObject({ ok: false });
    expect(bad({ ...bus(), end: { x: 10001, y: 0 } })).toMatchObject({ ok: false });
    expect(bad({ ...bus(), showCorridor: 'yes' })).toMatchObject({ ok: false });
    expect(bad({ ...bus(), end: bus().start })).toMatchObject({ ok: false, error: expect.stringContaining('совпадают') as unknown as string });
    expect(bad('bus')).toMatchObject({ ok: false });
    expect(bad(null)).toMatchObject({ ok: true });
  });
});
