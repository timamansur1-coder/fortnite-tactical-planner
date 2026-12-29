import { beforeEach, describe, expect, it } from 'vitest';
import type { TacticalSelection } from '../types';
import { useEditorStore } from './useEditorStore';
import { createEmptyStrategy } from '../domain/strategy';
import { COALESCE_MS, HISTORY_LIMIT } from '../domain/history';

const ed = () => useEditorStore.getState();

describe('useEditorStore: undo/redo', () => {
  beforeEach(() => {
    ed().loadStrategy(createEmptyStrategy('duo'));
  });

  it('отменяет и возвращает правку позиции игрока', () => {
    const id = ed().strategy.players[0]!.id;
    ed().placePlayer(id, { x: 100, y: 200 });
    expect(ed().strategy.stages.landing.placements).toHaveLength(1);
    ed().undo();
    expect(ed().strategy.stages.landing.placements).toHaveLength(0);
    ed().redo();
    expect(ed().strategy.stages.landing.placements[0]?.position).toEqual({ x: 100, y: 200 });
  });

  it('undo переключает на этап, где была правка, и снимает выделение', () => {
    ed().setActiveStage('midGame');
    const zoneId = ed().addZone({ x: 5000, y: 5000 }, 300);
    ed().setActiveStage('landing');
    ed().select({ kind: 'player', id: 'x' });
    ed().undo();
    expect(ed().activeStage).toBe('midGame');
    expect(ed().selection).toBeNull();
    expect(ed().strategy.stages.midGame.zones).toHaveLength(0);
    ed().setActiveStage('landing');
    ed().redo();
    expect(ed().activeStage).toBe('midGame');
    expect(ed().strategy.stages.midGame.zones[0]?.id).toBe(zoneId);
  });

  it('набор текста подряд — один шаг; открытие другой стратегии очищает историю', () => {
    ed().setName('A');
    ed().setName('AB');
    ed().setName('ABC');
    expect(ed().history.past).toHaveLength(1);
    ed().undo();
    expect(ed().strategy.name).toBe('Новая стратегия');
    ed().setPhaseNotes('план');
    ed().loadStrategy(createEmptyStrategy('solo'));
    expect(ed().history.past).toHaveLength(0);
    expect(ed().history.future).toHaveLength(0);
  });

  it(`не больше ${HISTORY_LIMIT} шагов; правка без изменений историю не трогает`, () => {
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) ed().addAnnotation({ x: i, y: i });
    expect(ed().history.past).toHaveLength(HISTORY_LIMIT);
    ed().copyPlacementsFromPrevious(); // Landing: копировать неоткуда, стратегия та же
    expect(ed().history.past).toHaveLength(HISTORY_LIMIT);
    expect(COALESCE_MS).toBeGreaterThan(0);
  });

  it('после undo/redo смены режима владелец нового маршрута не ссылается на исчезнувшего игрока', () => {
    ed().setMode('squad');
    ed().setMode('duo');
    ed().undo(); // снова squad
    const p4 = ed().strategy.players[3]!.id;
    ed().setRouteSettings({ playerId: p4 });
    ed().redo(); // duo: игрока 4 нет
    expect(ed().routeSettings.playerId).toBeNull();
    ed().appendRoutePoint({ x: 0, y: 0 });
    ed().appendRoutePoint({ x: 500, y: 500 });
    const id = ed().finishRoute(0);
    expect(ed().strategy.stages.landing.routes.find((r) => r.id === id)?.playerId).toBeNull();
  });
});

describe('useEditorStore: удаление выделенного в Live', () => {
  const at = { x: 5000, y: 5000 };
  const add: Record<TacticalSelection['kind'], () => string> = {
    player: () => {
      const id = ed().strategy.players[0]!.id;
      ed().placePlayer(id, at);
      return id;
    },
    route: () => {
      ed().appendRoutePoint(at);
      ed().appendRoutePoint({ x: 6000, y: 5000 });
      return ed().finishRoute(1)!;
    },
    zone: () => ed().addZone(at, 300),
    storm: () => ed().addStorm(at),
    annotation: () => ed().addAnnotation(at),
    bus: () => {
      ed().clickBus(at, 1);
      ed().clickBus({ x: 8000, y: 5000 }, 1);
      return 'bus';
    },
  };

  it.each(Object.keys(add) as TacticalSelection['kind'][])('%s: удаляется и возвращается отменой', (kind) => {
    ed().loadStrategy(createEmptyStrategy('duo'));
    ed().setLiveMode(true);
    const empty = ed().strategy.stages.landing;
    const id = add[kind]();
    const full = ed().strategy.stages.landing;
    expect(full).not.toEqual(empty);
    ed().select({ kind, id });
    ed().deleteSelection();
    expect(ed().strategy.stages.landing).toEqual(empty);
    expect(ed().selection).toBeNull();
    ed().undo();
    expect(ed().strategy.stages.landing).toEqual(full);
    ed().setLiveMode(false);
  });
});
