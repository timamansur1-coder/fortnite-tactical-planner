import { describe, expect, it } from 'vitest';
import type { ControlZone, MapAnnotation, Route, Strategy } from '../types';
import { createEmptyStrategy, resizePlayers } from './strategy';
import {
  addAnnotation,
  addRoute,
  addZone,
  clampRadius,
  finalizeRoutePoints,
  placePlayer,
  pruneMissingPlayers,
  removeAnnotation,
  removePlacement,
  removeRoute,
  removeZone,
  updateAnnotation,
  updateRoute,
  updateZone,
} from './stageEdit';
import { MIN_ZONE_RADIUS } from './constants';

const base = (): Strategy => createEmptyStrategy('squad', 0);
const pid = (s: Strategy, i = 0): string => {
  const p = s.players[i];
  if (!p) throw new Error('no player');
  return p.id;
};
const route = (over: Partial<Route> = {}): Route => ({
  id: 'r1', playerId: null, points: [{ x: 0, y: 0 }, { x: 100, y: 100 }], kind: 'rotation', style: 'solid', smooth: false, ...over,
});
const zone = (over: Partial<ControlZone> = {}): ControlZone => ({
  id: 'z1', center: { x: 5000, y: 5000 }, radius: 400, label: 'Hold', color: '#3B82F6', style: 'dashed', ...over,
});
const note = (over: Partial<MapAnnotation> = {}): MapAnnotation => ({
  id: 'a1', position: { x: 10, y: 10 }, text: 'push', category: 'danger', ...over,
});

describe('placements', () => {
  it('places, moves (upsert) and removes a player only on the given stage', () => {
    let s = base();
    const p = pid(s);
    s = placePlayer(s, 'landing', p, { x: 100.6, y: 12000 }, 5);
    expect(s.stages.landing.placements).toEqual([{ playerId: p, position: { x: 101, y: 10000 } }]);
    expect(s.updatedAt).toBe(5);
    s = placePlayer(s, 'landing', p, { x: 200, y: 300 });
    expect(s.stages.landing.placements).toEqual([{ playerId: p, position: { x: 200, y: 300 } }]);
    expect(s.stages.looting.placements).toEqual([]);
    s = removePlacement(s, 'landing', p);
    expect(s.stages.landing.placements).toEqual([]);
  });
  it('does not mutate the input strategy', () => {
    const s = base();
    placePlayer(s, 'landing', pid(s), { x: 1, y: 1 });
    expect(s.stages.landing.placements).toEqual([]);
  });
});

describe('routes', () => {
  it('adds with clamped points, updates and removes by id', () => {
    let s = addRoute(base(), 'midGame', route({ points: [{ x: -5, y: 1.4 }, { x: 20000, y: 50 }] }));
    expect(s.stages.midGame.routes[0]?.points).toEqual([{ x: 0, y: 1 }, { x: 10000, y: 50 }]);
    s = addRoute(s, 'midGame', route({ id: 'r2' }));
    s = updateRoute(s, 'midGame', 'r1', { style: 'dashed', kind: 'landing', points: [{ x: 1, y: 1 }, { x: -1, y: 2 }] });
    expect(s.stages.midGame.routes[0]).toMatchObject({ id: 'r1', style: 'dashed', kind: 'landing', points: [{ x: 1, y: 1 }, { x: 0, y: 2 }] });
    expect(s.stages.midGame.routes[1]).toEqual(route({ id: 'r2' }));
    s = removeRoute(s, 'midGame', 'r1');
    expect(s.stages.midGame.routes.map((r) => r.id)).toEqual(['r2']);
  });
});

describe('zones', () => {
  it('clamps center and radius, moves center, removes', () => {
    let s = addZone(base(), 'endgame', zone({ radius: 3 }));
    expect(s.stages.endgame.zones[0]?.radius).toBe(MIN_ZONE_RADIUS);
    s = updateZone(s, 'endgame', 'z1', { center: { x: 10500, y: -1 }, radius: 812.7, label: 'Ridge' });
    expect(s.stages.endgame.zones[0]).toMatchObject({ center: { x: 10000, y: 0 }, radius: 813, label: 'Ridge', style: 'dashed' });
    s = removeZone(s, 'endgame', 'z1');
    expect(s.stages.endgame.zones).toEqual([]);
  });
  it('clampRadius limits to [MIN, 10000]', () => {
    expect(clampRadius(0)).toBe(MIN_ZONE_RADIUS);
    expect(clampRadius(99999)).toBe(10000);
  });
});

describe('annotations', () => {
  it('adds, edits text/category/position and removes', () => {
    let s = addAnnotation(base(), 'looting', note());
    s = updateAnnotation(s, 'looting', 'a1', { text: 'regroup here', category: 'regroup', position: { x: 9999.6, y: 3 } });
    expect(s.stages.looting.annotations[0]).toEqual({ id: 'a1', text: 'regroup here', category: 'regroup', position: { x: 10000, y: 3 } });
    s = removeAnnotation(s, 'looting', 'a1');
    expect(s.stages.looting.annotations).toEqual([]);
  });
  it('ignores unknown ids', () => {
    const s = addAnnotation(base(), 'looting', note());
    expect(updateAnnotation(s, 'looting', 'nope', { text: 'x' }).stages.looting.annotations).toEqual(s.stages.looting.annotations);
  });
});

describe('pruneMissingPlayers', () => {
  it('drops placements of removed players and turns their routes into team routes', () => {
    let s = base();
    const keep = pid(s, 0);
    const gone = pid(s, 3);
    s = placePlayer(s, 'landing', keep, { x: 1, y: 1 });
    s = placePlayer(s, 'engagement', gone, { x: 2, y: 2 });
    s = addRoute(s, 'engagement', route({ playerId: gone }));
    s = addRoute(s, 'engagement', route({ id: 'r2', playerId: keep }));
    s = pruneMissingPlayers({ ...s, players: resizePlayers(s.players, 'duo') });
    expect(s.stages.landing.placements.map((p) => p.playerId)).toEqual([keep]);
    expect(s.stages.engagement.placements).toEqual([]);
    expect(s.stages.engagement.routes.map((r) => r.playerId)).toEqual([null, keep]);
  });
});

describe('finalizeRoutePoints', () => {
  it('drops near-duplicate consecutive points (double click)', () => {
    expect(finalizeRoutePoints([{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 503, y: 1 }], 10)).toEqual([{ x: 0, y: 0 }, { x: 500, y: 0 }]);
  });
  it('returns null when fewer than 2 distinct points remain', () => {
    expect(finalizeRoutePoints([{ x: 0, y: 0 }, { x: 2, y: 2 }], 10)).toBeNull();
    expect(finalizeRoutePoints([], 10)).toBeNull();
  });
});
