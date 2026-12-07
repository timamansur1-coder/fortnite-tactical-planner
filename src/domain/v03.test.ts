import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiPoi, MapObject, MapObjectsDataset } from '../types';
import { cullToRect, visibleGridRect, worldToNormalized } from '../utils/coordinates';
import { mapSignature } from './mapSignature';
import { checkPoiCalibration } from './pois';
import { hasRealObjects, isDatasetStale, parseDataset, shouldApplyDataset } from './objectsDataset';
import { buildDataset, classFilterPattern, classToType, extractSpawns, spawnsToObjects } from './spawnParser';
import { POI_CALIBRATION } from '../config/mapConfig';
import {
  connectMapObjectsPersistence,
  mapObjectsKey,
  mapObjectsMetaKey,
  syncObjectsDataset,
  useMapObjectsStore,
  type KeyValueStorage,
} from '../store/useMapObjectsStore';

/** Тесты v0.3 (часть 1): culling, сигнатура карты и калибровка, датасет объектов, парсер спавнеров. */

const obj = (id: string, x: number, y: number, over: Partial<MapObject> = {}): MapObject => ({
  id, type: 'chest', position: { x, y }, source: 'import', createdAt: 0, updatedAt: 0, ...over,
});

describe('viewport culling', () => {
  it('visibleGridRect: видимая область в единицах сетки с запасом', () => {
    // карта 2048, масштаб 2, сдвиг −1024: на экране 1000 px видна полоса холста 512..1012
    const r = visibleGridRect({ scale: 2, x: -1024, y: -1024 }, { width: 1000, height: 600 }, 2048);
    expect(r.minX).toBeCloseTo(2500);
    expect(r.maxX).toBeCloseTo((1012 * 10000) / 2048);
    expect(r.maxY).toBeCloseTo((812 * 10000) / 2048);
    const m = visibleGridRect({ scale: 2, x: -1024, y: -1024 }, { width: 1000, height: 600 }, 2048, 20);
    expect(m.minX).toBeCloseTo(((512 - 10) * 10000) / 2048); // 20 px экрана = 10 px холста при масштабе 2
  });

  it('cullToRect оставляет только объекты в прямоугольнике (границы включительно)', () => {
    const list = [obj('in', 3000, 3000), obj('edge', 2500, 2500), obj('left', 2499, 3000), obj('below', 3000, 9000)];
    const r = { minX: 2500, minY: 2500, maxX: 5000, maxY: 4000 };
    expect(cullToRect(list, r).map((o) => o.id)).toEqual(['in', 'edge']);
  });

  it('3000 объектов: при приближении на холст идёт малая часть', () => {
    const many = Array.from({ length: 3000 }, (_, i) => obj(`o${i}`, (i * 37) % 10001, (i * 91) % 10001));
    const fit = visibleGridRect({ scale: 0.4, x: 0, y: 0 }, { width: 1000, height: 1000 }, 2048);
    expect(cullToRect(many, fit)).toHaveLength(3000);
    const zoomed = visibleGridRect({ scale: 4, x: -4096, y: -4096 }, { width: 1000, height: 1000 }, 2048);
    expect(cullToRect(many, zoomed).length).toBeLessThan(300);
  });
});

const pois: ApiPoi[] = [
  { id: 'Athena.Location.POI.A', name: 'North', world: { x: 1017, y: -113174, z: 0 } },
  { id: 'Athena.Location.POI.B', name: 'West', world: { x: -117376, y: 10339, z: 0 } },
  { id: 'Athena.Location.POI.C', name: 'East', world: { x: 76610, y: -13642, z: 0 } },
  { id: 'Athena.Location.POI.D', name: 'South', world: { x: -42382, y: 86776, z: 0 } },
];
const map = { imageUrl: 'https://fortnite-api.com/images/map.png', pois };
const ref = {
  calibration: POI_CALIBRATION!,
  signature: mapSignature(map),
  worldBounds: { minX: -117376, maxX: 76610, minY: -113174, maxY: 86776 },
};

describe('mapSignature и проверка калибровки', () => {
  it('сигнатура не зависит от порядка POI и дробного шума, но меняется от новых данных', () => {
    const sig = mapSignature(map);
    expect(sig).toMatch(/^[0-9a-f]{8}$/);
    expect(mapSignature({ ...map, pois: [...pois].reverse() })).toBe(sig);
    expect(mapSignature({ ...map, pois: pois.map((p) => ({ ...p, world: { ...p.world, x: p.world.x + 0.2 } })) })).toBe(sig);
    expect(mapSignature({ ...map, imageUrl: 'https://x/map2.png' })).not.toBe(sig);
    expect(mapSignature({ ...map, pois: pois.slice(1) })).not.toBe(sig);
  });

  it('та же карта → exact; новые POI того же острова → kept; другой масштаб или выход за карту → off', () => {
    expect(checkPoiCalibration(map, ref)).toEqual({ signature: ref.signature, mode: 'exact', calibration: POI_CALIBRATION });
    const renamed = { ...map, pois: [...pois, { id: 'Athena.Location.POI.E', name: 'New', world: { x: 0, y: 0, z: 0 } }] };
    expect(checkPoiCalibration(renamed, ref)).toMatchObject({ mode: 'kept', calibration: POI_CALIBRATION });
    expect(checkPoiCalibration(renamed, ref).signature).not.toBe(ref.signature);
    const scaled = { ...map, pois: pois.map((p) => ({ ...p, world: { x: p.world.x * 1.2, y: p.world.y * 1.2, z: 0 } })) };
    expect(checkPoiCalibration(scaled, ref)).toMatchObject({ mode: 'off', calibration: null });
    // сдвиг на 80 000: все POI ещё внутри сетки (остров занимает ~63% её ширины), но границы ушли — off
    const shifted = { ...map, pois: pois.map((p) => ({ ...p, world: { x: p.world.x + 80000, y: p.world.y, z: 0 } })) };
    expect(checkPoiCalibration(shifted, ref).mode).toBe('off');
    const far = { ...map, pois: pois.map((p) => ({ ...p, world: { x: p.world.x * 2.5, y: p.world.y, z: 0 } })) };
    expect(checkPoiCalibration(far, ref).mode).toBe('off');
    expect(checkPoiCalibration(null, ref)).toEqual({ signature: null, mode: 'off', calibration: null });
    expect(checkPoiCalibration(map, null)).toMatchObject({ mode: 'off', signature: ref.signature });
  });
});

const dataset = (over: Partial<MapObjectsDataset> = {}): MapObjectsDataset => ({
  schemaVersion: 1, mapSignature: 'aaaa1111', updatedAt: '2026-12-01T00:00:00.000Z', source: 'CUE4Parse / FModel',
  objects: [obj('d1', 100, 100, { updatedAt: Date.parse('2026-12-01') })], ...over,
});

describe('датасет объектов', () => {
  it('parseDataset проверяет метаданные и объекты', () => {
    expect(parseDataset(dataset())).toMatchObject({ ok: true });
    expect(parseDataset({ ...dataset(), schemaVersion: 2 })).toMatchObject({ ok: false });
    expect(parseDataset({ ...dataset(), updatedAt: 'вчера' })).toMatchObject({ ok: false });
    expect(parseDataset({ ...dataset(), mapSignature: '' })).toMatchObject({ ok: false });
    expect(parseDataset({ ...dataset(), objects: [obj('x', 10001, 0)] })).toMatchObject({ ok: false });
    expect(parseDataset('<!doctype html>')).toMatchObject({ ok: false });
  });

  it('shouldApplyDataset: пустая/MOCK база — да; своя правка новее — нет; датасет новее — да; MOCK-датасет — нет', () => {
    const mock = obj('m', 1, 1, { source: 'MOCK_SAMPLE' });
    expect(hasRealObjects([mock])).toBe(false);
    expect(shouldApplyDataset([], null, dataset())).toBe(true);
    expect(shouldApplyDataset([mock], null, dataset())).toBe(true);
    expect(shouldApplyDataset([], null, dataset({ objects: [mock] }))).toBe(false);
    expect(shouldApplyDataset([], null, dataset({ objects: [] }))).toBe(false);
    const userNewer = obj('u', 5, 5, { source: 'user', updatedAt: Date.parse('2026-12-05') });
    expect(shouldApplyDataset([userNewer], null, dataset())).toBe(false);
    const userOlder = obj('u', 5, 5, { source: 'user', updatedAt: Date.parse('2026-11-01') });
    expect(shouldApplyDataset([userOlder], null, dataset())).toBe(true);
    // тот же датасет уже применён — повторно не грузится
    const applied = dataset().objects;
    expect(shouldApplyDataset(applied, { mapSignature: 'aaaa1111', updatedAt: dataset().updatedAt, source: 'x' }, dataset())).toBe(false);
  });

  it('isDatasetStale: только когда обе сигнатуры известны и различаются', () => {
    const meta = { mapSignature: 'aaaa1111', updatedAt: '2026-12-01T00:00:00.000Z', source: 'x' };
    expect(isDatasetStale(meta, 'bbbb2222')).toBe(true);
    expect(isDatasetStale(meta, 'aaaa1111')).toBe(false);
    expect(isDatasetStale(meta, null)).toBe(false);
    expect(isDatasetStale(null, 'bbbb2222')).toBe(false);
  });
});

describe('автозагрузка /data/objects.json', () => {
  const KEY = mapObjectsKey('br-current');
  const META = mapObjectsMetaKey('br-current');
  const mem = (initial: Record<string, unknown> = {}, failSet = false) => {
    const data = new Map<string, unknown>(Object.entries(initial));
    const storage: KeyValueStorage = {
      get: (k) => Promise.resolve(data.get(k)),
      set: (k, v) => {
        if (failSet) return Promise.reject(new Error('quota'));
        data.set(k, v);
        return Promise.resolve();
      },
    };
    return { data, storage };
  };
  const serve = (body: string) => () => Promise.resolve(new Response(body, { status: 200 }));
  const flush = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    useMapObjectsStore.setState({ objects: [], loaded: false, persistError: null, datasetMeta: null, datasetNotice: null });
  });

  it('первый запуск: MOCK заменяются датасетом, метаданные сохраняются и читаются при следующем запуске', async () => {
    const { data, storage } = mem();
    const off = await connectMapObjectsPersistence(storage, 1);
    await syncObjectsDataset(serve(JSON.stringify(dataset())), storage, 2);
    await flush();
    expect(useMapObjectsStore.getState().objects.map((o) => o.id)).toEqual(['d1']);
    expect(data.get(META)).toMatchObject({ mapSignature: 'aaaa1111' });
    expect([...data.keys()].some((k) => k.includes(':backup-'))).toBe(false);
    off();
    useMapObjectsStore.setState({ objects: [], datasetMeta: null });
    const off2 = await connectMapObjectsPersistence(storage, 3);
    expect(useMapObjectsStore.getState().datasetMeta).toMatchObject({ mapSignature: 'aaaa1111' });
    off2();
  });

  it('своя база старше датасета: копия в отдельный ключ, потом замена и сообщение', async () => {
    const mine = obj('u', 5, 5, { source: 'user', updatedAt: Date.parse('2026-11-01') });
    const { data, storage } = mem({ [KEY]: [mine] });
    const off = await connectMapObjectsPersistence(storage, 1);
    await syncObjectsDataset(serve(JSON.stringify(dataset())), storage, 7);
    expect(data.get(`${KEY}:backup-7`)).toEqual([mine]);
    expect(useMapObjectsStore.getState().objects.map((o) => o.id)).toEqual(['d1']);
    expect(useMapObjectsStore.getState().datasetNotice).toContain(`${KEY}:backup-7`);
    off();
  });

  it('копия не удалась → база не меняется; не JSON → молча; битый датасет → сообщение', async () => {
    const mine = obj('u', 5, 5, { source: 'user', updatedAt: Date.parse('2026-11-01') });
    useMapObjectsStore.setState({ objects: [mine] });
    await syncObjectsDataset(serve(JSON.stringify(dataset())), mem({}, true).storage, 1);
    expect(useMapObjectsStore.getState().objects).toEqual([mine]);
    expect(useMapObjectsStore.getState().datasetNotice).toMatch(/не заменена/);

    useMapObjectsStore.setState({ datasetNotice: null });
    await syncObjectsDataset(serve('<!doctype html><html></html>'), mem().storage, 1);
    await syncObjectsDataset(() => Promise.resolve(new Response('', { status: 404 })), mem().storage, 1);
    await syncObjectsDataset(() => Promise.reject(new Error('offline')), mem().storage, 1);
    expect(useMapObjectsStore.getState().datasetNotice).toBeNull();

    await syncObjectsDataset(serve(JSON.stringify({ ...dataset(), objects: [{ id: 1 }] })), mem().storage, 1);
    expect(useMapObjectsStore.getState().datasetNotice).toMatch(/не прошёл проверку/);
    expect(useMapObjectsStore.getState().objects).toEqual([mine]);
  });

  it('импорт своего файла снимает отметку «база из датасета»', () => {
    useMapObjectsStore.setState({ datasetMeta: { mapSignature: 'a', updatedAt: '2026-12-01T00:00:00Z', source: 'x' } });
    useMapObjectsStore.getState().replaceAllObjects([]);
    expect(useMapObjectsStore.getState().datasetMeta).toBeNull();
  });
});

/** Пример в форме экспорта FModel (массив записей; координаты актора — в его RootComponent). Имена классов — реальные. */
const FMODEL_SAMPLE = [
  {
    Type: 'Tiered_Chest_Athena_C', Name: 'Tiered_Chest_Athena_C_1', Outer: 'PersistentLevel',
    Properties: { RootComponent: { ObjectName: "BaseBuildingStaticMeshComponent'Tiered_Chest_Athena_C_1.StaticMeshComponent0'", ObjectPath: 'Game/Maps/Sample.1' } },
  },
  { Type: 'BaseBuildingStaticMeshComponent', Name: 'StaticMeshComponent0', Outer: 'Tiered_Chest_Athena_C_1', Properties: { RelativeLocation: { X: 0, Y: 0, Z: 120 } } },
  {
    Type: 'Tiered_Ammo_Athena_C', Name: 'Tiered_Ammo_Athena_C_3', Outer: 'PersistentLevel',
    Properties: { RootComponent: { ObjectName: "SceneComponent'Tiered_Ammo_Athena_C_3.DefaultSceneRoot'" } },
  },
  { Type: 'SceneComponent', Name: 'DefaultSceneRoot', Outer: 'Tiered_Ammo_Athena_C_3', Properties: { RelativeLocation: { X: 1017, Y: -113174, Z: 0 } } },
  // компонент с «сундучным» именем, но классом компонента — не объект
  { Type: 'StaticMeshComponent', Name: 'Tiered_Chest_Athena_C', Outer: 'Tiered_Chest_Athena_C_1', Properties: { RelativeLocation: { X: 500, Y: 500 } } },
  { Type: 'Valet_SportsCar_LWSpawner_C', Name: 'Car_1', X: 20981, Y: 43212 },
  { Type: 'Tiered_Chest_Athena_C', Name: 'Far', Properties: { RelativeLocation: { X: 900000, Y: 0 } } },
  { Type: 'Tiered_Chest_Athena_C', Name: 'Dup', RelativeLocation: { X: 1, Y: 1 } },
  { Type: 'AlwaysSpawn_NormalChest_C', Name: 'NoLocation' },
  { Wrapper: { Exports: [{ Template: 'LW_BasicSUV_Spawner_C', Transform: { Translation: { X: -85578, Y: -72993 } } }] } },
  { Type: 'BP_Tree_C', Name: 'Tree', Properties: { RelativeLocation: { X: 1, Y: 2 } } },
];

/**
 * Настоящие записи выгрузки scripts/cue4parse-cli (Fortnite 44.00, Vega_Terrain, 2026-12-07), по одной на класс.
 * Translation — мировые координаты UE, уже собранные по цепочке AttachParent.
 */
const REAL_EXTRACT = {
  build: '++Fortnite+Release-44.00-CL-61084164',
  root: 'FortniteGame/Plugins/GameFeatures/Vega_Map/Content/Maps/Vega_Terrain',
  actors: [
    { Type: 'Tiered_Chest_Athena_C', ClassPath: '/Game/Building/ActorBlueprints/Containers/Tiered_Chest_Athena.Tiered_Chest_Athena_C', Name: 'Tiered_Chest_Athena_C_UAID_FC4CEACEDA33380F03_3ef6c36e011ef8e3_1462995602', Package: 'FortniteGame/Plugins/GameFeatures/MowerSeemEnv/Content/EDL/8613E9E9/Vega_Map/Maps/Vega_Terrain/_Generated_/4SD6HAW19W5WGUA2HNFCS9LI4.umap', Translation: { X: -109384, Y: -45080, Z: 32 } },
    { Type: 'AlwaysSpawn_RareChest_C', ClassPath: '/Game/Building/ActorBlueprints/Containers/AlwaysSpawn_RareChest.AlwaysSpawn_RareChest_C', Name: 'AlwaysSpawn_RareChest_C_UAID_387C76498DCE661603_2132816365', Package: 'FortniteGame/Plugins/GameFeatures/Vega_Map/Content/Maps/Vega_Terrain/_Generated_/17MKOVZAEM0NVD84VLJP9XTMX.umap', Translation: { X: 10100.1, Y: -39566.2, Z: 776.7 } },
    { Type: 'Tiered_Ammo_Athena_C', Name: 'Tiered_Ammo_Athena_C_UAID_387C76498DCEB41603_3ef6c36e011ef8e3_1110001044', Package: 'FortniteGame/Plugins/GameFeatures/MowerSeemEnv/Content/EDL/8613E9E9/Vega_Map/Maps/Vega_Terrain/_Generated_/4SD6HAW19W5WGUA2HNFCS9LI4.umap', Translation: { X: -110465.4, Y: -39833, Z: 48 } },
    { Type: 'LW_BasicSUV_Spawner_C', ClassPath: '/BasicSUV/LWSpawner/LW_BasicSUV_Spawner.LW_BasicSUV_Spawner_C', Name: 'LW_BasicSUV_Spawner_C_UAID_387C76492BFDE50803_1254456861', Package: 'FortniteGame/Plugins/GameFeatures/BasicSUV/Content/EDL/15F64997/Vega_Map/Maps/Vega_Terrain/_Generated_/04KPH2BC54MG8J0V4FZAXBQEI.umap', Translation: { X: -92507.1, Y: 12560.9, Z: 1920.3 } },
    { Type: 'Valet_SportsCar_LWSpawner_C', ClassPath: '/Valet/LWSpawner/SportsCar/Valet_SportsCar_LWSpawner.Valet_SportsCar_LWSpawner_C', Name: 'Valet_SportsCar_LWSpawner_C_UAID_387C76492BFDD8F902_1326999906', Package: 'FortniteGame/Plugins/GameFeatures/Valet/Content/EDL/5044FD1F/Vega_Map/Maps/Vega_Terrain/_Generated_/09BZ7XU9F1VTPWXQ9DN0O3WI8.umap', Translation: { X: 13173, Y: 52870.1, Z: -3837.2 } },
    // напольный лут разминки — за пределами острова
    { Type: 'Tiered_Athena_FloorLoot_Warmup_C', Name: 'Tiered_Athena_FloorLoot_Warmup_C_UAID_387C764925DD061603_e655182e0489aea2_1285061142', Package: 'FortniteGame/Plugins/GameFeatures/Vega_Map/Content/Maps/Vega_Terrain/_Generated_/0AA846QH65RRAAF60P2YZ5GLE.umap', Translation: { X: -241662.8, Y: 178649.2, Z: 687.3 } },
    // декоративный автомат с газировкой (папка Props) — не игровой объект
    { Type: 'BP_Commerce_VendingMachine_A_C', ClassPath: '/Game/Environments/Helios/Props/Commerce/Commerce_VendingMachine_A/Blueprints/BP_Commerce_VendingMachine_A.BP_Commerce_VendingMachine_A_C', Name: 'BP_Commerce_VendingMachine_A_C_UAID_387C764993F8A51303_c4e1e7713e31b3c4_1222820254', Package: 'FortniteGame/Plugins/GameFeatures/Vega_Map/Content/Maps/Vega_Terrain/_Generated_/13UORGL2G33UEMFNBY6P3JPNL.umap', Translation: { X: 29173.8, Y: -18106.2, Z: 2312 } },
    // сундук события с замком — класс не из правил
    { Type: 'B_BrightCalm_LockedChest_Container_C', ClassPath: '/BrightCalm/Gameplay/LockedChests/B_BrightCalm_LockedChest_Container.B_BrightCalm_LockedChest_Container_C', Name: 'B_BrightCalm_LockedChest_Container_C_UAID_387C76498DCE021603_1299714220', Package: 'FortniteGame/Plugins/GameFeatures/BrightCalm/Content/EDL/C05EEB65/Vega_Map/Maps/Vega_Terrain/_Generated_/0ED84SJUFRIP7C15JVTE5QJ7J.umap', Translation: { X: 3098.6, Y: 8300.9, Z: 3468 } },
  ],
};

describe('парсер спавнеров (sync-spawns / sync:game)', () => {
  it('classToType: реальные классы 44.00, пропы по пути класса и разминка отсекаются', () => {
    expect(classToType('Tiered_Chest_Athena_C')).toBe('chest');
    expect(classToType('Tiered_Chest_Athena_FactionChest_NoLocks_C')).toBe('chest');
    expect(classToType('AlwaysSpawn_NormalChest_C')).toBe('chest');
    expect(classToType('AlwaysSpawn_RareChest_C')).toBe('chest');
    expect(classToType('Tiered_Ammo_Athena_C')).toBe('ammo_box');
    expect(classToType('LW_BasicSUV_AlwaysSpawner_C')).toBe('vehicle');
    expect(classToType('Valet_SportsCar_AlwaysSpawn_LWSpawner_C')).toBe('vehicle');
    expect(classToType('Tiered_Athena_FloorLoot_Warmup_C')).toBeNull();
    expect(classToType('Tiered_Athena_FloorLoot_01_C')).toBe('floor_loot');
    expect(classToType('BP_Commerce_VendingMachine_A_C', '/Game/Environments/Helios/Props/Commerce/X.X_C')).toBeNull();
    expect(classToType('Tiered_Chest_Apollo_IceBox_C')).toBeNull();
    expect(classToType('BP_Tree_C')).toBeNull();
    // один regex для отбора в C#: тот же набор правил
    const re = new RegExp(classFilterPattern(), 'i');
    expect(re.test('Tiered_Ammo_Athena_C') && re.test('Valet_SportsCar_LWSpawner_C') && !re.test('BP_Tree_C')).toBe(true);
  });

  it('форма FModel: RootComponent по индексу и по имени, плоские X/Y, вложенные записи', () => {
    const { spawns, noLocation } = extractSpawns(FMODEL_SAMPLE, 'sample.json');
    expect(spawns.map((s) => [s.type, s.world.x, s.world.y])).toEqual([
      ['chest', 0, 0],
      ['ammo_box', 1017, -113174],
      ['vehicle', 20981, 43212],
      ['chest', 900000, 0],
      ['chest', 1, 1],
      ['vehicle', -85578, -72993],
    ]);
    expect(noLocation).toBe(1);
    expect(spawns[0]?.ref).toBe('sample.json[0]');
    const r = spawnsToObjects(spawns, POI_CALIBRATION!, 5);
    expect([r.outside, r.duplicates, r.objects.length]).toEqual([1, 1, 4]);
    expect(r.objects[1]).toEqual({
      id: `spawn-ammo_box-${worldToNormalized({ x: 1017, y: -113174 }, POI_CALIBRATION!).x}-${worldToNormalized({ x: 1017, y: -113174 }, POI_CALIBRATION!).y}`,
      type: 'ammo_box',
      position: worldToNormalized({ x: 1017, y: -113174 }, POI_CALIBRATION!),
      source: 'import',
      createdAt: 5,
      updatedAt: 5,
    });
  });

  it('настоящая выгрузка Vega: 5 объектов, разминка вне карты, редкий сундук подписан', () => {
    const { spawns } = extractSpawns(REAL_EXTRACT, 'spawns.json');
    expect(spawns.map((s) => s.type)).toEqual(['chest', 'chest', 'ammo_box', 'vehicle', 'vehicle']);
    const r = spawnsToObjects(spawns, POI_CALIBRATION!, 7);
    expect(r.outside).toBe(0);
    expect(r.objects.map((o) => [o.type, o.label ?? null])).toEqual([
      ['chest', null], ['chest', 'Редкий сундук'], ['ammo_box', null], ['vehicle', null], ['vehicle', null],
    ]);
    // сундук и патроны в одной постройке на западе острова: рядом и в пределах сетки
    const [chest, , ammo] = r.objects;
    expect(chest!.position).toEqual(worldToNormalized({ x: -109384, y: -45080 }, POI_CALIBRATION!));
    expect(Math.hypot(chest!.position.x - ammo!.position.x, chest!.position.y - ammo!.position.y)).toBeLessThan(200);
    for (const o of r.objects) expect(o.position.x > 0 && o.position.x < 10000 && o.position.y > 0 && o.position.y < 10000).toBe(true);
    // разминка: по калибровке за пределами сетки — пропускается, а не прижимается к краю
    const warm = extractSpawns({ actors: [{ Type: 'Tiered_Athena_FloorLoot_01_C', Translation: { X: -241662.8, Y: 178649.2 } }] }, 'w');
    expect(spawnsToObjects(warm.spawns, POI_CALIBRATION!, 1)).toMatchObject({ outside: 1, objects: [] });
    const ds = buildDataset(r.objects, 'cafe0001', 'Fortnite 44.00', Date.parse('2026-12-07T10:00:00Z'));
    expect(parseDataset(JSON.parse(JSON.stringify(ds)))).toMatchObject({ ok: true });
  });
});
