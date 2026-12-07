/** Общая часть sync:spawns и sync:game: JSON-выгрузки спавнеров → проверка калибровки → public/data/objects.json. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { MAP_API_URL, parseMapResponse } from '../../src/services/fortniteApi';
import type { MapData, MapObjectsDataset } from '../../src/types';
import { POI_CALIBRATION_REF } from '../../src/config/mapConfig';
import { checkPoiCalibration } from '../../src/domain/pois';
import { buildDataset, extractSpawns, spawnsToObjects, type SpawnRecord } from '../../src/domain/spawnParser';
import { countByType } from '../../src/domain/mapObjects';

export async function fetchMap(): Promise<MapData> {
  // API иногда отвечает долго — одна повторная попытка
  const get = () => fetch(MAP_API_URL, { signal: AbortSignal.timeout(30000) });
  const res = await get().catch(get);
  if (!res.ok) throw new Error(`fortnite-api.com ответил HTTP ${res.status}`);
  return parseMapResponse(await res.json());
}

/** Один объект на строку: файл читается глазами и даёт короткие diff между патчами. */
export function datasetToText(ds: MapObjectsDataset): string {
  const { objects, ...meta } = ds;
  const head = JSON.stringify(meta, null, 2).slice(0, -2);
  return `${head},\n  "objects": [\n${objects.map((o) => `    ${JSON.stringify(o)}`).join(',\n')}\n  ]\n}\n`;
}

export interface WriteOptions {
  out: string;
  source: string;
  dryRun: boolean;
}

/** Никогда не пишет файл при 0 объектов или неподходящей калибровке; запись — через временный файл. */
export async function writeDatasetFromFiles(files: string[], opts: WriteOptions): Promise<MapObjectsDataset | null> {
  const spawns: SpawnRecord[] = [];
  let noLocation = 0;
  let read = 0;
  for (const file of files) {
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      console.warn(`пропущен (не JSON): ${file}`);
      continue;
    }
    const r = extractSpawns(json, file);
    spawns.push(...r.spawns);
    noLocation += r.noLocation;
    read += 1;
  }
  console.log(`Файлов JSON: ${read}; спавнеров найдено: ${spawns.length}; без координат: ${noLocation}`);

  const check = checkPoiCalibration(await fetchMap(), POI_CALIBRATION_REF);
  if (!check.calibration || !check.signature) {
    throw new Error('Калибровка POI не подходит к текущей карте — координаты перевести нельзя. Сначала перекалибровать (docs/SPEC.md §8).');
  }
  if (check.mode === 'kept') console.warn(`Внимание: карта изменилась после калибровки (сигнатура ${check.signature}), формула оставлена — проверьте результат на карте.`);

  const now = Date.now();
  const { objects, outside, duplicates } = spawnsToObjects(spawns, check.calibration, now);
  console.log(`Карта ${check.signature}: объектов ${objects.length} (вне карты: ${outside}, повторов: ${duplicates})`);
  console.log(Object.entries(countByType(objects)).map(([t, n]) => `  ${t}: ${n}`).join('\n'));

  if (objects.length === 0) throw new Error('Ни одного объекта — файл не записан (проверьте путь и формат выгрузки).');
  const ds = buildDataset(objects, check.signature, opts.source, now);
  if (opts.dryRun) {
    console.log('--dry-run: файл не записан.');
    return ds;
  }
  const out = resolve(opts.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(`${out}.tmp`, datasetToText(ds));
  renameSync(`${out}.tmp`, out);
  console.log(`Записано: ${out}`);
  return ds;
}
