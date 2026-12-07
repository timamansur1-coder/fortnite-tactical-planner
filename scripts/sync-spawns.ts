/**
 * npm run sync:spawns -- <файл.json | папка> [ещё пути…] [--out public/data/objects.json] [--source "CUE4Parse / FModel"] [--dry-run]
 *
 * 1) Читает экспорты FModel / CUE4Parse (JSON; папки — рекурсивно), находит спавнеры (src/domain/spawnParser.ts).
 * 2) Берёт актуальную карту с fortnite-api.com/v1/map: сигнатура + проверка, что калибровка к ней подходит.
 * 3) Переводит координаты общей калибровкой (src/config/mapConfig.ts) и пишет датасет для приложения.
 * Инструкция — docs/DATA_SYNC.md.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { writeDatasetFromFiles } from './lib/writeDataset';

interface Args {
  paths: string[];
  out: string;
  source: string;
  dryRun: boolean;
}

const USAGE = 'Использование: npm run sync:spawns -- <файл.json | папка экспорта FModel> [--out путь] [--source текст] [--dry-run]';

function parseArgs(argv: string[]): Args {
  const a: Args = { paths: [], out: 'public/data/objects.json', source: 'CUE4Parse / FModel', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i]!;
    if (v === '--dry-run') a.dryRun = true;
    else if (v === '--out' || v === '--source') {
      const next = argv[++i];
      if (!next) throw new Error(`после ${v} нужно значение`);
      if (v === '--out') a.out = next;
      else a.source = next;
    } else if (v === '--help' || v === '-h') throw new Error(USAGE);
    else a.paths.push(v);
  }
  if (a.paths.length === 0) throw new Error(USAGE);
  return a;
}

function jsonFiles(path: string): string[] {
  const st = statSync(path);
  if (st.isFile()) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((d) => {
    const p = join(path, d.name);
    if (d.isDirectory()) return jsonFiles(p);
    return d.name.toLowerCase().endsWith('.json') ? [p] : [];
  });
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  await writeDatasetFromFiles(args.paths.flatMap((p) => jsonFiles(resolve(p))), args);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
