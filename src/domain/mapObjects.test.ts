import { describe, expect, it } from 'vitest';
import type { MapObject } from '../types';
import { MAX_OBJECTS, countByType, createMockSamples, parseMapObjectsFile, serializeMapObjects, validateObjectList } from './mapObjects';

const obj = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'a',
  type: 'chest',
  position: { x: 0, y: 10000 },
  source: 'user',
  createdAt: 1,
  updatedAt: 2,
  ...over,
});
const file = (objects: unknown, over: Record<string, unknown> = {}) =>
  JSON.stringify({ kind: 'ftp-map-objects', mapId: 'm', schemaVersion: 1, exportedAt: 1, objects, ...over });
const err = (text: string) => {
  const r = parseMapObjectsFile(text, 'm');
  return r.ok ? 'OK' : r.error;
};

describe('createMockSamples', () => {
  it('creates 5 flagged samples of distinct types', () => {
    const m = createMockSamples(7);
    expect(m).toHaveLength(5);
    expect(m.every((o) => o.source === 'MOCK_SAMPLE')).toBe(true);
    expect(new Set(m.map((o) => o.type)).size).toBe(5);
    expect(validateObjectList(m).ok).toBe(true);
  });
});

describe('serialize → parse', () => {
  it('round-trips objects', () => {
    const objects = createMockSamples(1) as MapObject[];
    const r = parseMapObjectsFile(serializeMapObjects('m', objects, 5), 'm');
    expect(r).toEqual({ ok: true, objects });
  });
  it('keeps optional label only when present', () => {
    const r = validateObjectList([obj(), obj({ id: 'b', label: 'x' })]);
    expect(r.ok && r.objects[0]).not.toHaveProperty('label');
    expect(r.ok && r.objects[1]?.label).toBe('x');
  });
  it('drops unknown extra fields', () => {
    const r = validateObjectList([obj({ evil: '<script>' })]);
    expect(r.ok && r.objects[0]).not.toHaveProperty('evil');
  });
});

describe('parseMapObjectsFile errors', () => {
  it('rejects broken JSON and wrong containers', () => {
    expect(err('{oops')).toMatch(/JSON/);
    expect(err('[]')).toMatch(/kind/);
    expect(err(JSON.stringify({ kind: 'ftp-strategy' }))).toMatch(/kind/);
    expect(err(file([], { schemaVersion: 2 }))).toMatch(/верси/);
    expect(err(file([], { mapId: 'other' }))).toMatch(/другой карты/);
    expect(err(file({}))).toMatch(/массивом/);
  });
  it('accepts empty base', () => {
    expect(err(file([]))).toBe('OK');
  });
  it('checks coordinate bounds and integers', () => {
    expect(err(file([obj({ position: { x: 10001, y: 0 } })]))).toMatch(/0\.\.10000/);
    expect(err(file([obj({ position: { x: -1, y: 0 } })]))).toMatch(/0\.\.10000/);
    expect(err(file([obj({ position: { x: 1.5, y: 0 } })]))).toMatch(/0\.\.10000/);
    expect(err(file([obj({ position: { x: '5', y: 0 } })]))).toMatch(/0\.\.10000/);
    expect(err(file([obj({ position: null })]))).toMatch(/position/);
  });
  it('checks fields with object number in message', () => {
    expect(err(file([obj(), 'x']))).toMatch(/#2: не объект/);
    expect(err(file([obj({ id: '' })]))).toMatch(/id/);
    expect(err(file([obj({ type: 'ammo' })]))).toMatch(/неизвестный тип «ammo»/);
    expect(err(file([obj({ label: 5 })]))).toMatch(/подпись/);
    expect(err(file([obj({ label: 'x'.repeat(101) })]))).toMatch(/подпись/);
    expect(err(file([obj({ source: 'api' })]))).toMatch(/source/);
    expect(err(file([obj({ createdAt: -1 })]))).toMatch(/createdAt/);
    expect(err(file([obj({ updatedAt: 'now' })]))).toMatch(/createdAt/);
    expect(err(file([obj(), obj()]))).toMatch(/повторяющийся id/);
  });
  it('limits object count', () => {
    expect(validateObjectList(new Array(MAX_OBJECTS + 1).fill(0))).toMatchObject({ ok: false });
  });
});

describe('countByType', () => {
  it('counts every type including zeros', () => {
    expect(countByType(createMockSamples(1))).toEqual({
      chest: 1, ammo_box: 1, floor_loot: 1, npc: 1, vending_machine: 1, vehicle: 0,
    });
  });
});
