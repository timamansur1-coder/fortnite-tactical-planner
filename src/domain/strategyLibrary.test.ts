import { describe, expect, it } from 'vitest';
import type { Strategy } from '../types';
import { placePlayer, addRoute } from './stageEdit';
import { setPhaseNotes } from './timeline';
import {
  createStrategy,
  deleteStrategy,
  duplicateStrategy,
  filledStageCount,
  filterStrategies,
  mostRecent,
  upsertStrategy,
} from './strategyLibrary';

const counter = () => {
  let n = 0;
  return () => `new-${++n}`;
};

const named = (name: string, mode: Strategy['mode'], updatedAt: number): Strategy => ({ ...createStrategy(name, mode, 0), updatedAt });

describe('createStrategy', () => {
  it('uses the given name and mode, trims and falls back to the default name', () => {
    const s = createStrategy('  FNCS Day 1 ', 'trio', 5);
    expect(s).toMatchObject({ name: 'FNCS Day 1', mode: 'trio', status: 'draft', createdAt: 5, updatedAt: 5 });
    expect(s.players).toHaveLength(3);
    expect(createStrategy('   ', 'solo').name).toBe('Новая стратегия');
  });
});

describe('duplicateStrategy', () => {
  it('deep-clones with new ids, remapped player links, "(копия)" and draft status', () => {
    let s: Strategy = { ...createStrategy('Base', 'duo', 1), status: 'saved' };
    const a = s.players[0]?.id ?? '';
    s = placePlayer(s, 'landing', a, { x: 10, y: 20 }, 2);
    s = addRoute(s, 'looting', { id: 'r1', playerId: a, points: [{ x: 1, y: 1 }, { x: 2, y: 2 }], kind: 'loot', style: 'solid', smooth: false }, 2);
    const d = duplicateStrategy(s, counter(), 9);
    expect(d.name).toBe('Base (копия)');
    expect(d.status).toBe('draft');
    expect(d.createdAt).toBe(9);
    expect(d.id).not.toBe(s.id);
    const newA = d.players[0]?.id;
    expect(newA).not.toBe(a);
    expect(d.stages.landing.placements[0]).toEqual({ playerId: newA, position: { x: 10, y: 20 } });
    expect(d.stages.landing.placements[0]?.position).not.toBe(s.stages.landing.placements[0]?.position);
    expect(d.stages.looting.routes[0]).toMatchObject({ playerId: newA, kind: 'loot' });
    expect(d.stages.looting.routes[0]?.id).not.toBe('r1');
    // оригинал не тронут
    expect(s.stages.looting.routes[0]?.playerId).toBe(a);
  });
});

describe('upsertStrategy', () => {
  it('adds, replaces by id and keeps the same list for the same object', () => {
    const a = named('A', 'solo', 1);
    const list = upsertStrategy([], a);
    expect(list).toEqual([a]);
    expect(upsertStrategy(list, a)).toBe(list);
    const a2 = { ...a, name: 'A2' };
    expect(upsertStrategy(list, a2)).toEqual([a2]);
  });
});

describe('deleteStrategy', () => {
  const a = named('A', 'solo', 1);
  const b = named('B', 'duo', 3);
  const c = named('C', 'squad', 2);
  const def = () => named('Default', 'squad', 0);

  it('keeps the active strategy when deleting another one', () => {
    expect(deleteStrategy([a, b, c], c.id, a.id, def)).toEqual({ strategies: [a, b], activeId: a.id });
  });
  it('opens the most recent remaining one when deleting the active strategy', () => {
    expect(deleteStrategy([a, b, c], a.id, a.id, def)).toEqual({ strategies: [b, c], activeId: b.id });
  });
  it('creates a clean default strategy after deleting the last one', () => {
    const r = deleteStrategy([a], a.id, a.id, def);
    expect(r.strategies).toHaveLength(1);
    expect(r.strategies[0]?.name).toBe('Default');
    expect(r.activeId).toBe(r.strategies[0]?.id);
  });
  it('mostRecent is undefined for an empty list', () => {
    expect(mostRecent([])).toBeUndefined();
  });
});

describe('filterStrategies', () => {
  const list = [named('Северный дроп', 'squad', 1), named('South rotate', 'duo', 5), named('Дроп юг', 'duo', 3)];
  it('filters by mode and sorts by last update', () => {
    expect(filterStrategies(list, '', 'all').map((s) => s.name)).toEqual(['South rotate', 'Дроп юг', 'Северный дроп']);
    expect(filterStrategies(list, '', 'duo').map((s) => s.name)).toEqual(['South rotate', 'Дроп юг']);
    expect(filterStrategies(list, '', 'trio')).toEqual([]);
  });
  it('searches by name case-insensitively and combines with the mode', () => {
    expect(filterStrategies(list, '  ДРОП ', 'all').map((s) => s.name)).toEqual(['Дроп юг', 'Северный дроп']);
    expect(filterStrategies(list, 'дроп', 'squad').map((s) => s.name)).toEqual(['Северный дроп']);
  });
  it('does not mutate the input list', () => {
    const copy = list.slice();
    filterStrategies(list, '', 'all');
    expect(list).toEqual(copy);
  });
});

describe('filledStageCount', () => {
  it('counts stages with map content or a phase plan', () => {
    let s = createStrategy('X', 'solo', 0);
    expect(filledStageCount(s)).toBe(0);
    s = placePlayer(s, 'landing', s.players[0]?.id ?? '', { x: 1, y: 1 });
    s = setPhaseNotes(s, 'endgame', 'финал');
    s = setPhaseNotes(s, 'midGame', '   ');
    expect(filledStageCount(s)).toBe(2);
  });
});
