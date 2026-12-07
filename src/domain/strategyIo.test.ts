import { describe, expect, it } from 'vitest';
import type { Strategy } from '../types';
import { createEmptyStrategy } from './strategy';
import { addAnnotation, addRoute, addZone, placePlayer, setPlacementAction } from './stageEdit';
import { setPhaseNotes } from './timeline';
import { parseStrategyFile, pngFileName, serializeStrategy, slugify, strategyFileName, validateStrategy } from './strategyIo';

const counter = () => {
  let n = 0;
  return () => `id-${++n}`;
};

function sample(): Strategy {
  let s = { ...createEmptyStrategy('duo', 100), name: 'Северный дроп' };
  const [a, b] = s.players.map((p) => p.id);
  if (!a || !b) throw new Error('no players');
  s = placePlayer(s, 'landing', a, { x: 1200, y: 800 }, 1);
  s = setPlacementAction(s, 'landing', a, 'лутает север', 1);
  s = placePlayer(s, 'looting', b, { x: 4000, y: 4000 }, 1);
  s = addRoute(s, 'landing', { id: 'r1', playerId: a, points: [{ x: 0, y: 0 }, { x: 10000, y: 10000 }], kind: 'landing', style: 'dashed', smooth: true }, 1);
  s = addRoute(s, 'looting', { id: 'r2', playerId: null, points: [{ x: 5, y: 5 }, { x: 6, y: 6 }], kind: 'rotation', style: 'solid', smooth: false }, 1);
  s = addZone(s, 'midGame', { id: 'z1', center: { x: 5000, y: 5000 }, radius: 400, label: 'Hold', color: '#A855F7', style: 'dashed' }, 1);
  s = addAnnotation(s, 'endgame', { id: 'a1', position: { x: 9, y: 9 }, text: 'third party', category: 'danger' }, 1);
  s = setPhaseNotes(s, 'landing', 'Забираем 4 сундука', 1);
  return s;
}

/** Файл экспорта как объект — чтобы портить отдельные поля в тестах. */
const fileOf = (s: Strategy) => JSON.parse(serializeStrategy(s, 7)) as { strategy: Record<string, unknown> } & Record<string, unknown>;
const parseObj = (o: unknown) => parseStrategyFile(JSON.stringify(o), counter(), 50);

describe('serializeStrategy', () => {
  it('writes kind, schemaVersion, exportedAt and the full strategy', () => {
    const s = sample();
    const file = JSON.parse(serializeStrategy(s, 7)) as unknown;
    expect(file).toEqual({ kind: 'ftp-strategy', schemaVersion: 1, exportedAt: 7, strategy: s });
  });
});

describe('parseStrategyFile — valid', () => {
  it('round-trips content and regenerates every id with consistent player links', () => {
    const s = sample();
    const r = parseStrategyFile(serializeStrategy(s), counter(), 50);
    if (!r.ok) throw new Error(r.error);
    const out = r.strategy;
    expect(out.id).not.toBe(s.id);
    expect(out.updatedAt).toBe(50);
    expect(out.createdAt).toBe(s.createdAt);
    expect(out.name).toBe('Северный дроп');
    const [a, b] = out.players.map((p) => p.id);
    expect([a, b]).not.toContain(s.players[0]?.id);
    expect(out.stages.landing.placements[0]).toEqual({ playerId: a, position: { x: 1200, y: 800 }, actionLabel: 'лутает север' });
    expect(out.stages.looting.placements[0]?.playerId).toBe(b);
    expect(out.stages.landing.routes[0]).toMatchObject({ playerId: a, kind: 'landing', style: 'dashed', smooth: true });
    expect(out.stages.landing.routes[0]?.id).not.toBe('r1');
    expect(out.stages.looting.routes[0]?.playerId).toBeNull();
    expect(out.stages.midGame.zones[0]).toMatchObject({ radius: 400, label: 'Hold' });
    expect(out.stages.midGame.zones[0]?.id).not.toBe('z1');
    expect(out.stages.endgame.annotations[0]).toMatchObject({ text: 'third party', category: 'danger' });
    expect(out.stages.landing.notes).toBe('Забираем 4 сундука');
  });
  it('defaults a missing status to draft', () => {
    const f = fileOf(sample());
    delete f.strategy.status;
    const r = parseObj(f);
    expect(r.ok && r.strategy.status).toBe('draft');
  });
});

describe('parseStrategyFile — rejects broken files', () => {
  const cases: [string, (f: ReturnType<typeof fileOf>) => void, RegExp][] = [
    ['wrong mode', (f) => (f.strategy.mode = 'quad'), /Неизвестный режим «quad»/],
    ['player count not matching mode', (f) => (f.strategy.mode = 'squad'), /требует игроков: 4/],
    ['coordinate above 10000', (f) => setPath(f, ['stages', 'landing', 'placements', 0, 'position', 'x'], 10001), /целыми 0\.\.10000/],
    ['negative coordinate', (f) => setPath(f, ['stages', 'midGame', 'zones', 0, 'center', 'y'], -1), /целыми 0\.\.10000/],
    ['fractional coordinate', (f) => setPath(f, ['stages', 'landing', 'routes', 0, 'points', 1, 'x'], 12.5), /целыми 0\.\.10000/],
    ['broken playerId in placement', (f) => setPath(f, ['stages', 'landing', 'placements', 0, 'playerId'], 'ghost'), /несуществующего игрока «ghost»/],
    ['broken playerId in route', (f) => setPath(f, ['stages', 'looting', 'routes', 0, 'playerId'], 'ghost'), /маршрут #1: ссылка на несуществующего игрока/],
    ['missing stage', (f) => setPath(f, ['stages', 'endgame'], undefined), /Этап Endgame: нет данных этапа/],
    ['route with one point', (f) => setPath(f, ['stages', 'landing', 'routes', 0, 'points'], [{ x: 1, y: 1 }]), /не меньше 2 точек/],
    ['bad zone radius', (f) => setPath(f, ['stages', 'midGame', 'zones', 0, 'radius'], 5), /радиус/],
    ['bad player color', (f) => setPath(f, ['players', 0, 'color'], 'blue'), /Игрок #1: цвет/],
    ['unknown annotation category', (f) => setPath(f, ['stages', 'endgame', 'annotations', 0, 'category'], 'loot'), /неизвестная категория/],
    ['duplicate element id', (f) => setPath(f, ['stages', 'endgame', 'annotations', 0, 'id'], getPath(f, ['stages', 'midGame', 'zones', 0, 'id'])), /повторяющийся id/],
    ['player placed twice', (f) => dupPlacement(f), /дважды/],
    ['name too long', (f) => (f.strategy.name = 'x'.repeat(101)), /Название/],
    ['empty name type', (f) => (f.strategy.name = 42), /Название/],
  ];
  it.each(cases)('%s', (_name, corrupt, error) => {
    const f = fileOf(sample());
    corrupt(f);
    const r = parseObj(f);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(error);
  });

  it('rejects non-JSON, foreign files and unknown versions', () => {
    expect(parseStrategyFile('{oops', counter())).toEqual({ ok: false, error: 'Файл не является корректным JSON' });
    expect(parseObj({ kind: 'ftp-map-objects' })).toMatchObject({ ok: false, error: expect.stringMatching(/не файл стратегии/) as unknown });
    expect(parseObj({ ...fileOf(sample()), schemaVersion: 2 })).toMatchObject({ ok: false });
    const f = fileOf(sample());
    f.strategy.schemaVersion = 3;
    expect(parseObj(f)).toMatchObject({ ok: false, error: expect.stringMatching(/версия схемы стратегии/) as unknown });
  });
});

describe('validateStrategy', () => {
  it('accepts a valid strategy and keeps its ids', () => {
    const s = sample();
    const r = validateStrategy(JSON.parse(JSON.stringify(s)));
    expect(r).toEqual({ ok: true, strategy: s });
  });
  it('drops unknown fields', () => {
    const r = validateStrategy({ ...sample(), extra: 1 });
    expect(r.ok && 'extra' in r.strategy).toBe(false);
  });
  it('rejects non-objects and broken players', () => {
    expect(validateStrategy(null)).toMatchObject({ ok: false });
    const s = JSON.parse(JSON.stringify(sample())) as { players: Record<string, unknown>[] };
    const p = s.players[1];
    if (p) p.role = 'Sniper';
    expect(validateStrategy(s)).toMatchObject({ ok: false, error: expect.stringMatching(/Игрок #2: неизвестная роль/) as unknown });
  });
});

describe('file names', () => {
  it('slugifies any alphabet and falls back when empty', () => {
    expect(slugify('Северный дроп: v2!', 'x')).toBe('северный-дроп-v2');
    expect(slugify('  ***  ', 'strategy')).toBe('strategy');
    const s = { ...sample(), name: 'FNCS Day 1' };
    expect(strategyFileName(s)).toBe('fncs-day-1.json');
    expect(pngFileName(s, 'firstRotation')).toBe('fncs-day-1-first-rotation.png');
  });
});

// ——— помощники для порчи файла ———

type Json = Record<string | number, unknown>;

function getPath(f: ReturnType<typeof fileOf>, path: (string | number)[]): unknown {
  let node: unknown = f.strategy;
  for (const key of path) node = (node as Json)[key];
  return node;
}

function setPath(f: ReturnType<typeof fileOf>, path: (string | number)[], value: unknown): void {
  const parent = getPath(f, path.slice(0, -1)) as Json;
  parent[path[path.length - 1] as string | number] = value;
}

function dupPlacement(f: ReturnType<typeof fileOf>): void {
  const placements = getPath(f, ['stages', 'landing', 'placements']) as unknown[];
  placements.push(placements[0]);
}
