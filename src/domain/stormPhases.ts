// Фазы шторма из игровых данных (CurveTable AthenaGameData / композит плейлиста): разбор кривых, перевод радиусов, проверка файла.
// Числа сюда не вписываются руками — файл public/data/storm-phases.json собирает `npm run sync:game`.
import { MIN_ZONE_RADIUS } from './constants';

export const STORM_PHASE_COUNT = 12;
export const STORM_PROFILE_IDS = ['br', 'competitive'] as const;
export type StormProfileId = (typeof STORM_PROFILE_IDS)[number];

export interface StormPhase {
  phase: number;
  /** Радиус зоны к концу сужения, см UE (0 — зона схлопывается полностью). */
  radiusCm: number;
  radiusMeters: number;
  /** Радиус в единицах сетки 0..10000 (по масштабу `gridPerCm` файла). */
  radiusGrid: number;
  /** Ожидание перед сужением, с. */
  waitSec: number;
  /** Время сужения, с. */
  shrinkSec: number;
  /** Значение Damage из игры (доля от максимума за тик). */
  damage: number;
  /** damage × 100 — совпадает с известным уроном шторма 1/2/5/8/10 в секунду. */
  damagePerSecond: number;
  /** Сдвиг центра при переходе В эту зону, см UE (`ForceDistanceMin/Max`); 0 — принудительного сдвига нет. */
  shiftMinCm: number;
  shiftMaxCm: number;
}

export interface StormProfile {
  id: StormProfileId;
  label: string;
  /** Плейлист, из которого взят GameData (для проверки происхождения). */
  playlist: string;
  gameData: string;
  phases: StormPhase[];
}

export interface StormPhasesFile {
  schemaVersion: 1;
  build: string;
  /** Единиц сетки на 1 см UE: среднее ax и by калибровки POI. */
  gridPerCm: number;
  profiles: StormProfile[];
}

/** Ключ кривой UE: время (номер зоны) → значение. */
export interface CurveKey {
  Time: number;
  Value: number;
}
export interface CurveRow {
  InterpMode: string;
  Keys: CurveKey[];
}

/** Значение кривой при t: Constant — последний ключ с Time ≤ t; Linear — линейно между соседними ключами. */
export function evalCurve(row: CurveRow, t: number): number {
  const keys = [...row.Keys].sort((a, b) => a.Time - b.Time);
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) throw new Error('кривая без ключей');
  if (t <= first.Time) return first.Value;
  if (t >= last.Time) return last.Value;
  const i = keys.findIndex((k) => k.Time > t);
  const lo = keys[i - 1]!;
  const hi = keys[i]!;
  if (row.InterpMode.endsWith('RCIM_Constant')) return lo.Value;
  if (row.InterpMode.endsWith('RCIM_Linear')) return lo.Value + ((hi.Value - lo.Value) * (t - lo.Time)) / (hi.Time - lo.Time);
  throw new Error(`режим интерполяции ${row.InterpMode} не поддержан`);
}

export const cmToGrid = (cm: number, gridPerCm: number): number => Math.round(cm * gridPerCm);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function readRow(rows: Record<string, unknown>, name: string): CurveRow {
  const r = rows[name];
  if (!isObj(r) || typeof r.InterpMode !== 'string' || !Array.isArray(r.Keys)) throw new Error(`в таблице нет строки ${name}`);
  const keys = r.Keys.map((k): CurveKey => {
    if (!isObj(k) || typeof k.Time !== 'number' || typeof k.Value !== 'number') throw new Error(`строка ${name}: неверный ключ кривой`);
    return { Time: k.Time, Value: k.Value };
  });
  return { InterpMode: r.InterpMode, Keys: keys };
}

/** Фазы 1..12 из строк `Default.SafeZone.{Radius,WaitTime,ShrinkTime,Damage,ForceDistanceMin,ForceDistanceMax}` таблицы (поле Rows дампа). */
export function buildStormPhases(rows: Record<string, unknown>, gridPerCm: number): StormPhase[] {
  const radius = readRow(rows, 'Default.SafeZone.Radius');
  const wait = readRow(rows, 'Default.SafeZone.WaitTime');
  const shrink = readRow(rows, 'Default.SafeZone.ShrinkTime');
  const damage = readRow(rows, 'Default.SafeZone.Damage');
  const shiftMin = readRow(rows, 'Default.SafeZone.ForceDistanceMin');
  const shiftMax = readRow(rows, 'Default.SafeZone.ForceDistanceMax');
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return Array.from({ length: STORM_PHASE_COUNT }, (_, i) => {
    const phase = i + 1;
    const radiusCm = Math.round(evalCurve(radius, phase));
    const dmg = round1(evalCurve(damage, phase) * 1000) / 1000;
    return {
      phase,
      radiusCm,
      radiusMeters: round1(radiusCm / 100),
      radiusGrid: cmToGrid(radiusCm, gridPerCm),
      waitSec: round1(evalCurve(wait, phase)),
      shrinkSec: round1(evalCurve(shrink, phase)),
      damage: dmg,
      damagePerSecond: Math.round(dmg * 100 * 100) / 100,
      shiftMinCm: Math.round(evalCurve(shiftMin, phase)),
      shiftMaxCm: Math.round(evalCurve(shiftMax, phase)),
    };
  });
}

const nonNegNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Строгая проверка storm-phases.json; первая ошибка → исключение с понятным текстом. */
export function parseStormPhases(raw: unknown): StormPhasesFile {
  if (!isObj(raw)) throw new Error('storm-phases: ожидался объект');
  if (raw.schemaVersion !== 1) throw new Error('storm-phases: schemaVersion должен быть 1');
  if (typeof raw.build !== 'string' || !raw.build) throw new Error('storm-phases: нет build');
  if (typeof raw.gridPerCm !== 'number' || !(raw.gridPerCm > 0)) throw new Error('storm-phases: gridPerCm должен быть > 0');
  if (!Array.isArray(raw.profiles) || raw.profiles.length === 0) throw new Error('storm-phases: нет профилей');
  const profiles = raw.profiles.map((p, pi): StormProfile => {
    const where = `профиль ${pi + 1}`;
    if (!isObj(p)) throw new Error(`storm-phases: ${where} не объект`);
    const id = STORM_PROFILE_IDS.find((x) => x === p.id);
    if (!id) throw new Error(`storm-phases: ${where}: неизвестный id`);
    if (typeof p.label !== 'string' || typeof p.playlist !== 'string' || typeof p.gameData !== 'string') throw new Error(`storm-phases: ${where}: нет label/playlist/gameData`);
    if (!Array.isArray(p.phases) || p.phases.length !== STORM_PHASE_COUNT) throw new Error(`storm-phases: ${where}: нужно ${STORM_PHASE_COUNT} фаз`);
    const phases = p.phases.map((f, i): StormPhase => {
      if (!isObj(f) || f.phase !== i + 1) throw new Error(`storm-phases: ${where}: фазы должны идти 1..${STORM_PHASE_COUNT}`);
      const num = (v: unknown): number => {
        if (!nonNegNum(v)) throw new Error(`storm-phases: ${where}, фаза ${i + 1}: числа должны быть неотрицательными`);
        return v;
      };
      const radiusGrid = num(f.radiusGrid);
      if (!Number.isInteger(radiusGrid) || radiusGrid > 10000) throw new Error(`storm-phases: ${where}, фаза ${i + 1}: radiusGrid должен быть целым 0..10000`);
      return {
        phase: i + 1,
        radiusCm: num(f.radiusCm),
        radiusMeters: num(f.radiusMeters),
        radiusGrid,
        waitSec: num(f.waitSec),
        shrinkSec: num(f.shrinkSec),
        damage: num(f.damage),
        damagePerSecond: num(f.damagePerSecond),
        shiftMinCm: num(f.shiftMinCm),
        shiftMaxCm: num(f.shiftMaxCm),
      };
    });
    return { id, label: p.label, playlist: p.playlist, gameData: p.gameData, phases };
  });
  return { schemaVersion: 1, build: raw.build, gridPerCm: raw.gridPerCm, profiles };
}

/** Радиус круга на карте для фазы: целое ≥ MIN_ZONE_RADIUS (фаза с нулевым радиусом — «схлопывание» — рисуется минимальным кругом). */
export const phaseCircleRadius = (phase: StormPhase): number => Math.max(MIN_ZONE_RADIUS, phase.radiusGrid);

export function findPhase(profile: StormProfile | undefined, n: number): StormPhase | undefined {
  return profile?.phases.find((p) => p.phase === n);
}
