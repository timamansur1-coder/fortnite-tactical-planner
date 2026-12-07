import { beforeEach, describe, expect, it } from 'vitest';
import { connectMapObjectsPersistence, mapObjectsKey, useMapObjectsStore, type KeyValueStorage } from './useMapObjectsStore';
import { MAP_ID } from '../config/mapConfig';

const st = () => useMapObjectsStore.getState();
const flush = () => new Promise((r) => setTimeout(r, 0));
const KEY = mapObjectsKey(MAP_ID);

const memStorage = (initial: Record<string, unknown> = {}) => {
  const data = new Map<string, unknown>(Object.entries(initial));
  const storage: KeyValueStorage = {
    get: (k) => Promise.resolve(data.get(k)),
    set: (k, v) => {
      data.set(k, v);
      return Promise.resolve();
    },
  };
  return { data, storage };
};

beforeEach(() => {
  useMapObjectsStore.setState({ objects: [], loaded: false, persistError: null });
});

describe('CRUD', () => {
  it('adds with clamped integer position and user source', () => {
    const o = st().addObject('chest', { x: 12000.4, y: -3 });
    expect(o.position).toEqual({ x: 10000, y: 0 });
    expect(o.source).toBe('user');
    expect(st().objects).toEqual([o]);
  });
  it('moves, updates and deletes by id only', () => {
    const a = st().addObject('chest', { x: 1, y: 1 });
    const b = st().addObject('npc', { x: 2, y: 2 });
    st().moveObject(a.id, { x: 5000.6, y: 20000 });
    st().updateObject(b.id, { type: 'vehicle', label: 'boat' });
    expect(st().objects[0]?.position).toEqual({ x: 5001, y: 10000 });
    expect(st().objects[1]).toMatchObject({ type: 'vehicle', label: 'boat', position: { x: 2, y: 2 } });
    st().deleteObject(a.id);
    expect(st().objects.map((o) => o.id)).toEqual([b.id]);
  });
  it('clears only MOCK_SAMPLE and replaces all', () => {
    useMapObjectsStore.setState({
      objects: [
        { id: 'm', type: 'chest', position: { x: 1, y: 1 }, source: 'MOCK_SAMPLE', createdAt: 0, updatedAt: 0 },
      ],
    });
    const u = st().addObject('ammo_box', { x: 3, y: 3 });
    st().clearMockSamples();
    expect(st().objects).toEqual([u]);
    st().replaceAllObjects([]);
    expect(st().objects).toEqual([]);
  });
});

describe('connectMapObjectsPersistence', () => {
  it('seeds MOCK_SAMPLE on first run and saves it', async () => {
    const { data, storage } = memStorage();
    const off = await connectMapObjectsPersistence(storage, 1);
    await flush();
    expect(st().loaded).toBe(true);
    expect(st().objects).toHaveLength(5);
    expect(data.get(KEY)).toEqual(st().objects);
    off();
  });
  it('keeps a stored empty base empty (no re-seeding)', async () => {
    const { storage } = memStorage({ [KEY]: [] });
    const off = await connectMapObjectsPersistence(storage);
    expect(st().objects).toEqual([]);
    off();
  });
  it('autosaves changes and stops after unsubscribe', async () => {
    const { data, storage } = memStorage({ [KEY]: [] });
    const off = await connectMapObjectsPersistence(storage);
    const o = st().addObject('npc', { x: 1, y: 2 });
    await flush();
    expect(data.get(KEY)).toEqual([o]);
    off();
    st().deleteObject(o.id);
    await flush();
    expect(data.get(KEY)).toEqual([o]);
  });
  it('backs up corrupt data instead of overwriting it', async () => {
    const junk = [{ id: 1 }];
    const { data, storage } = memStorage({ [KEY]: junk });
    const off = await connectMapObjectsPersistence(storage, 42);
    await flush();
    expect(data.get(`${KEY}:corrupt-42`)).toBe(junk);
    expect(st().objects).toEqual([]);
    expect(st().persistError).toMatch(/повреждена/);
    off();
  });
  it('does not overwrite corrupt data when the backup fails', async () => {
    const junk = [{ id: 1 }];
    const data = new Map<string, unknown>([[KEY, junk]]);
    const storage: KeyValueStorage = {
      get: (k) => Promise.resolve(data.get(k)),
      set: () => Promise.reject(new Error('quota')),
    };
    const off = await connectMapObjectsPersistence(storage, 42);
    st().addObject('chest', { x: 1, y: 1 });
    await flush();
    expect(data.get(KEY)).toBe(junk);
    expect(st().persistError).toMatch(/копию сделать не удалось/);
    off();
  });
  it('does not write when reading fails', async () => {
    let writes = 0;
    const storage: KeyValueStorage = {
      get: () => Promise.reject(new Error('blocked')),
      set: () => {
        writes++;
        return Promise.resolve();
      },
    };
    const off = await connectMapObjectsPersistence(storage);
    st().addObject('chest', { x: 1, y: 1 });
    await flush();
    expect(writes).toBe(0);
    expect(st().persistError).toMatch(/не сохраняются/);
    off();
  });
  it('reports failed saves', async () => {
    const storage: KeyValueStorage = { get: () => Promise.resolve([]), set: () => Promise.reject(new Error('quota')) };
    const off = await connectMapObjectsPersistence(storage);
    st().addObject('chest', { x: 1, y: 1 });
    await flush();
    expect(st().persistError).toMatch(/Не удалось сохранить/);
    off();
  });
});
