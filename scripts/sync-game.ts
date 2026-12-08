/**
 * npm run sync:game [-- --paks <папка Paks>] [--map <корень карты>] [--dry-run] [--out public/data/objects.json] [--only objects|storm]
 *
 * Полный цикл без FModel: локальные паки Fortnite → public/data/objects.json.
 *  1) .NET SDK в .tools/dotnet (если нет — официальный zip Microsoft, проверка SHA-512);
 *  2) CUE4Parse из исходников (закреплённый коммит) в .tools/src и сборка scripts/cue4parse-cli в .tools/;
 *  3) AES-ключи (fortnite-api.com/v2/aes) — каждый раз; маппинги .usmap (uedb.dev) — кэш по версии сборки;
 *  4) поиск острова: карта World Partition, у которой сундуки стоят у крупных POI из /v1/map (кэш по сборке);
 *  5) выгрузка спавнеров с мировыми координатами → разбор и калибровка (scripts/lib/writeDataset.ts).
 *  6) фазы шторма 1–12 (Battle Royale и Competitive/Showdown): GameData плейлиста → CurveTable → public/data/storm-phases.json.
 * Без установленной игры скрипт оставляет уже лежащие в репозитории файлы (они и есть запасной вариант) и завершается с кодом 0.
 * Инструкция — docs/DATA_SYNC.md.
 * shortcut: только Windows (dotnet.exe, tar.exe из System32, путь Epic Games) — для другой ОС поправить пути.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classFilterPattern, classRule } from '../src/domain/spawnParser';
import { POI_CALIBRATION } from '../src/config/mapConfig';
import { buildStormPhases, parseStormPhases, type StormPhasesFile, type StormProfile, type StormProfileId } from '../src/domain/stormPhases';
import type { ApiPoi } from '../src/types';
import { fetchMap, writeDatasetFromFiles } from './lib/writeDataset';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = join(ROOT, '.tools');
const CACHE = join(TOOLS, 'cache');
const DOTNET = join(TOOLS, 'dotnet', 'dotnet.exe');
const CUE4PARSE_DIR = join(TOOLS, 'src', 'CUE4Parse');
const CUE4PARSE_REPO = 'https://github.com/FabianFG/CUE4Parse.git';
/** Первый коммит, который читает заголовки контейнеров Fortnite 44.00 (NuGet 1.2.2.202612 — ещё нет). */
const CUE4PARSE_COMMIT = '0bf1d0d6495e9c110e872cf5de4fc7887f0b9ffe';
const CLI_PROJECT = join(ROOT, 'scripts', 'cue4parse-cli');
const CLI_EXE = join(TOOLS, 'cue4parse-cli', 'bin', 'Release', 'net10.0', 'MapSpawns.exe');
const OODLE = join(TOOLS, 'natives', 'oodle-data-shared.dll');
const DEFAULT_PAKS = 'C:\\Program Files\\Epic Games\\Fortnite\\FortniteGame\\Content\\Paks';
const AES_URL = 'https://fortnite-api.com/v2/aes';
const MAPPINGS_URL = 'https://uedb.dev/svc/api/v1/fortnite/mappings';
/** Отбор сундуков для поиска острова (быстрее полной выгрузки). */
const CLASS_FILTER_CHEST = String.raw`^(Tiered_Chest_Athena|AlwaysSpawn_\w*Chest)`;

type Only = 'all' | 'objects' | 'storm';

interface Args {
  paks: string;
  map: string | null;
  out: string;
  stormOut: string;
  dryRun: boolean;
  only: Only;
}

function parseArgs(argv: string[]): Args {
  const a: Args = { paks: process.env.FORTNITE_PAKS ?? DEFAULT_PAKS, map: null, out: 'public/data/objects.json', stormOut: 'public/data/storm-phases.json', dryRun: false, only: 'all' };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i]!;
    if (v === '--dry-run') a.dryRun = true;
    else if (v === '--paks' || v === '--map' || v === '--out' || v === '--only') {
      const next = argv[++i];
      if (!next) throw new Error(`после ${v} нужно значение`);
      if (v === '--paks') a.paks = next;
      else if (v === '--map') a.map = next;
      else if (v === '--only') {
        if (next !== 'objects' && next !== 'storm') throw new Error('--only: objects или storm');
        a.only = next;
      } else a.out = next;
    } else throw new Error(`неизвестный параметр ${v}. Использование: npm run sync:game -- [--paks путь] [--map корень карты] [--out путь] [--only objects|storm] [--dry-run]`);
  }
  return a;
}

const step = (text: string) => console.log(`\n▶ ${text}`);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${url} ответил HTTP ${res.status}`);
  return res.json();
}

async function download(url: string, file: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15 * 60000) });
  if (!res.ok) throw new Error(`${url} ответил HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, buf);
  return buf;
}

const dotnetEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  DOTNET_CLI_HOME: join(TOOLS, 'dotnet-home'),
  NUGET_PACKAGES: join(TOOLS, 'nuget'),
  DOTNET_CLI_TELEMETRY_OPTOUT: '1',
  DOTNET_NOLOGO: '1',
  CUE4PARSE_SKIP_NATIVE: '1', // нативная часть CUE4Parse (cmake) не нужна: Oodle берём готовый
});

/** .NET SDK 10 локально в .tools/dotnet. Официальный dotnet-install.ps1 на этой машине не смог распаковать архив — делаем то же вручную. */
async function ensureSdk(): Promise<void> {
  if (existsSync(join(TOOLS, 'dotnet', 'sdk'))) return;
  step('Установка .NET SDK 10 в .tools/dotnet');
  const rel = await getJson('https://builds.dotnet.microsoft.com/dotnet/release-metadata/10.0/releases.json');
  const releases = isObj(rel) && Array.isArray(rel.releases) ? rel.releases : [];
  const sdk = isObj(releases[0]) && isObj(releases[0].sdk) ? releases[0].sdk : null;
  const files = sdk && Array.isArray(sdk.files) ? sdk.files : [];
  const zip = files.find((f): f is Record<string, string> => isObj(f) && f.rid === 'win-x64' && typeof f.url === 'string' && f.url.endsWith('.zip'));
  if (!zip) throw new Error('не нашёл архив SDK win-x64 в releases.json');
  const file = join(TOOLS, 'dotnet-sdk.zip');
  const buf = await download(zip.url!, file);
  if (createHash('sha512').update(buf).digest('hex') !== zip.hash) throw new Error('SHA-512 архива SDK не совпал — установка прервана');
  mkdirSync(join(TOOLS, 'dotnet'), { recursive: true });
  execFileSync('C:\\Windows\\System32\\tar.exe', ['-xf', file, '-C', join(TOOLS, 'dotnet')], { stdio: 'inherit' });
  rmSync(file);
}

function git(args: string[], cwd = CUE4PARSE_DIR): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** Исходники CUE4Parse ровно на CUE4PARSE_COMMIT (без подмодулей — натив не собираем). */
function ensureCue4Parse(): void {
  if (!existsSync(join(CUE4PARSE_DIR, '.git'))) {
    step(`CUE4Parse ${CUE4PARSE_COMMIT.slice(0, 7)} → .tools/src/CUE4Parse`);
    mkdirSync(CUE4PARSE_DIR, { recursive: true });
    git(['init', '-q']);
    git(['remote', 'add', 'origin', CUE4PARSE_REPO]);
  }
  let head = '';
  try {
    head = git(['rev-parse', 'HEAD']);
  } catch {
    // свежий git init без коммитов — HEAD ещё нет
  }
  if (head.startsWith(CUE4PARSE_COMMIT)) return;
  git(['fetch', '-q', '--depth', '1', 'origin', CUE4PARSE_COMMIT]);
  git(['checkout', '-q', CUE4PARSE_COMMIT]);
}

function buildCli(): void {
  step('Сборка scripts/cue4parse-cli');
  execFileSync(DOTNET, ['build', '-c', 'Release', '-v', 'q', '-nologo', CLI_PROJECT], { stdio: 'inherit', env: dotnetEnv() });
}

/** Версия установленной игры (Cloud/cloudcontent.json рядом с FortniteGame), если файл есть. */
function localBuild(paks: string): string | null {
  const f = resolve(paks, '..', '..', '..', 'Cloud', 'cloudcontent.json');
  if (!existsSync(f)) return null;
  const j: unknown = JSON.parse(readFileSync(f, 'utf8'));
  return isObj(j) && typeof j.BuildVersion === 'string' ? j.BuildVersion : null;
}

async function prepareKeys(paks: string): Promise<{ build: string; aes: string; usmap: string }> {
  step('AES-ключи и маппинги');
  const aes = await getJson(AES_URL);
  const data = isObj(aes) && isObj(aes.data) ? aes.data : null;
  const build = data && typeof data.build === 'string' ? data.build : null;
  if (!build) throw new Error('fortnite-api.com/v2/aes: неожиданный ответ');
  const local = localBuild(paks);
  if (local && local !== build) {
    throw new Error(`ключи для сборки ${build}, а установлена ${local}: обновите игру в Epic Games Launcher (или дождитесь ключей)`);
  }
  const aesFile = join(CACHE, 'aes.json');
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(aesFile, JSON.stringify(aes));

  const usmap = join(CACHE, 'mappings', `${build.replace(/[^\w.-]+/g, '_')}.usmap`);
  if (!existsSync(usmap)) {
    const m = await getJson(MAPPINGS_URL);
    const urls = isObj(m) && isObj(m.mappings) ? m.mappings : null;
    if (!isObj(m) || m.version !== build || !urls || typeof urls.Brotli !== 'string') {
      throw new Error(`маппинги uedb.dev для ${build} не найдены (там: ${isObj(m) ? String(m.version) : '?'})`);
    }
    await download(urls.Brotli, usmap);
  }
  console.log(`  сборка ${build}${local ? ' (совпадает с установленной)' : ''}`);
  return { build, aes: aesFile, usmap };
}

function runCli(keys: { aes: string; usmap: string }, paks: string, extra: string[]): string {
  return execFileSync(CLI_EXE, ['--paks', paks, '--aes', keys.aes, '--usmap', keys.usmap, '--oodle', OODLE, ...extra], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  });
}

interface Actor {
  Type: string;
  ClassPath?: string;
  Translation: { X: number; Y: number };
}

function readActors(file: string): Actor[] {
  const j: unknown = JSON.parse(readFileSync(file, 'utf8'));
  return isObj(j) && Array.isArray(j.actors) ? (j.actors as Actor[]) : [];
}

/** Сколько крупных POI из API имеют ≥ 5 сундуков в радиусе 50 м (5000 ед. UE). */
function poiChestScore(actors: Actor[], pois: ApiPoi[]): number {
  const chests = actors.filter((a) => classRule(a.Type, a.ClassPath)?.type === 'chest');
  return pois
    .filter((p) => p.id.includes('.POI.'))
    .filter((p) => chests.filter((c) => Math.hypot(c.Translation.X - p.world.x, c.Translation.Y - p.world.y) < 5000).length >= 5).length;
}

/** Остров текущего сезона: среди карт World Partition — та, у которой сундуки у крупных POI из /v1/map. */
async function detectMap(keys: { build: string; aes: string; usmap: string }, paks: string): Promise<string> {
  const cacheFile = join(CACHE, 'map-root.json');
  if (existsSync(cacheFile)) {
    const c: unknown = JSON.parse(readFileSync(cacheFile, 'utf8'));
    if (isObj(c) && c.build === keys.build && typeof c.root === 'string') return c.root;
  }
  step('Поиск острова текущего сезона (сундуки у POI из /v1/map)');
  const map = await fetchMap();
  const majors = map.pois.filter((p) => p.id.includes('.POI.')).length;
  const out: unknown = JSON.parse(runCli(keys, paks, ['--mode', 'maps', '--min-cells', '500']));
  const roots = Array.isArray(out) ? out.filter(isObj).map((m) => String(m.root)) : [];
  let best = { root: '', score: -1 };
  for (const root of roots) {
    const tmp = join(CACHE, 'detect.json');
    runCli(keys, paks, ['--mode', 'extract', '--root', root, '--classes', CLASS_FILTER_CHEST, '--out', tmp]);
    const score = poiChestScore(readActors(tmp), map.pois);
    console.log(`  ${score}/${majors}  ${root}`);
    if (score > best.score) best = { root, score };
  }
  if (best.score < Math.ceil(majors * 0.7)) {
    throw new Error(`ни одна карта не совпала с POI из API (лучшая ${best.root}: ${best.score}/${majors}). Укажите --map вручную.`);
  }
  writeFileSync(cacheFile, JSON.stringify({ build: keys.build, root: best.root, score: best.score }));
  return best.root;
}

/** Плейлисты, из чьего GameData берутся фазы. Competitive — Showdown (Arena), build-режим; Ranked/FNCS-плейлистов с отдельной таблицей в паках не проверялось. */
const STORM_PLAYLISTS: { id: StormProfileId; label: string; playlist: string }[] = [
  { id: 'br', label: 'Battle Royale', playlist: '/BRPlaylists/Athena/Playlists/Playlist_DefaultSolo' },
  { id: 'competitive', label: 'Competitive (Showdown)', playlist: '/BRPlaylists/Athena/Playlists/Showdown/Playlist_ShowdownAlt_Solo' },
];

function dump(keys: { aes: string; usmap: string }, paks: string, asset: string, name: string): unknown {
  const file = join(CACHE, `dump-${name}.json`);
  runCli(keys, paks, ['--mode', 'dump', '--asset', asset, '--out', file]);
  return JSON.parse(readFileSync(file, 'utf8'));
}

async function syncStorm(keys: { build: string; aes: string; usmap: string }, paks: string, out: string, dryRun: boolean): Promise<void> {
  step('Фазы шторма');
  if (!POI_CALIBRATION) throw new Error('нет калибровки POI — нечем перевести см UE в сетку');
  const gridPerCm = Math.round(((POI_CALIBRATION.ax + POI_CALIBRATION.by) / 2) * 1e7) / 1e7;
  const profiles: StormProfile[] = STORM_PLAYLISTS.map((p) => {
    const pl = dump(keys, paks, p.playlist, `playlist-${p.id}`);
    const props = Array.isArray(pl) && isObj(pl[0]) && isObj(pl[0].Properties) ? pl[0].Properties : null;
    const gd = props && isObj(props.GameData) ? props.GameData.AssetPathName : null;
    if (typeof gd !== 'string') throw new Error(`в плейлисте ${p.playlist} нет GameData`);
    const gameData = gd.replace(/\.[^./]+$/, ''); // /Game/Path/Name.Name → /Game/Path/Name
    const table = dump(keys, paks, gameData, `gamedata-${p.id}`);
    const rows = Array.isArray(table) && isObj(table[0]) && isObj(table[0].Rows) ? table[0].Rows : null;
    if (!rows) throw new Error(`${gameData}: нет Rows`);
    console.log(`  ${p.label}: ${gameData}`);
    return { id: p.id, label: p.label, playlist: p.playlist, gameData, phases: buildStormPhases(rows, gridPerCm) };
  });
  const file: StormPhasesFile = { schemaVersion: 1, build: keys.build, gridPerCm, profiles };
  parseStormPhases(file); // та же проверка, что в приложении
  if (dryRun) return console.log('  --dry-run: storm-phases.json не записан');
  const target = resolve(ROOT, out);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(`${target}.tmp`, JSON.stringify(file, null, 1).replace(/\n\s{3,}/g, ' ').replace(/\n\s*([\]}])/g, ' $1') + '\n');
  renameSync(`${target}.tmp`, target);
  console.log(`  → ${out}`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const wantObjects = args.only !== 'storm';
  const wantStorm = args.only !== 'objects';
  if (!existsSync(args.paks)) {
    // запасной вариант: файлы, уже лежащие в репозитории
    const missing = [wantObjects ? args.out : null, wantStorm ? args.stormOut : null].filter((f): f is string => f !== null && !existsSync(resolve(ROOT, f)));
    if (missing.length) throw new Error(`нет папки ${args.paks} и нет файлов: ${missing.join(', ')}. Укажите --paks или переменную FORTNITE_PAKS`);
    console.log(`Игра не найдена (${args.paks}) — оставляю файлы из репозитория (запасной вариант), ничего не меняю.`);
    return;
  }
  await ensureSdk();
  ensureCue4Parse();
  buildCli();
  const keys = await prepareKeys(args.paks);
  if (wantStorm) await syncStorm(keys, args.paks, args.stormOut, args.dryRun);
  if (!wantObjects) return;
  const root = args.map ?? (await detectMap(keys, args.paks));
  step(`Выгрузка спавнеров: ${root}`);
  const spawnsFile = join(CACHE, 'spawns.json');
  runCli(keys, args.paks, ['--mode', 'extract', '--root', root, '--classes', classFilterPattern(), '--out', spawnsFile]);
  step('Разбор, калибровка и запись');
  await writeDatasetFromFiles([spawnsFile], {
    out: args.out,
    source: `Fortnite ${keys.build.replace(/^\+\+Fortnite\+/, '')} · ${root.split('/').pop() ?? root} · CUE4Parse`,
    dryRun: args.dryRun,
  });
}

main().catch((e: unknown) => {
  console.error(`\n✖ ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});
