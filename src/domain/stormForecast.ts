// Прогноз следующей зоны по размерам зон из игры. Это расчёт, а не точное предсказание:
// алгоритм выбора центра в таблицах игры не записан (подробнее — docs/SPEC.md, «Прогноз шторма»).
import type { StormCircle, TacticalSelection } from '../types';
import { findPhase, type StormProfile } from './stormPhases';

/** Прогноз зоны N по кругу зоны N−1. Длины в см UE. */
export type StormForecast = {
  zone: number;
  /** Радиус зоны N−1 (R). */
  from: number;
  /** Радиус зоны N (r). */
  radius: number;
} & (
  | {
      /** Сдвиг 0: следующая зона внутри текущей (допущение), центр равновероятен в круге `spread` = R − r. */
      kind: 'inside';
      spread: number;
      /** 2r − R: сюда следующая зона попадает при любом центре; null — такой области нет. */
      safe: number | null;
    }
  | {
      /** Фиксированный сдвиг: центр на расстоянии `shift`, направление равновероятно (допущение). */
      kind: 'ring';
      shift: number;
      /** Куда зона вообще может попасть: кольцо от `inner` до `outer` вокруг текущего центра. */
      inner: number;
      outer: number;
    }
);

/** null — правила для этой зоны нет: нет данных, сдвиг задан диапазоном или зона внутри не помещается. */
export function stormForecast(profile: StormProfile | undefined, zone: number): StormForecast | null {
  const cur = findPhase(profile, zone - 1);
  const next = findPhase(profile, zone);
  if (!cur || !next || next.shiftMinCm !== next.shiftMaxCm) return null;
  const base = { zone, from: cur.radiusCm, radius: next.radiusCm };
  const shift = next.shiftMinCm;
  if (shift > 0) return { ...base, kind: 'ring', shift, inner: Math.max(0, shift - base.radius), outer: shift + base.radius };
  const spread = base.from - base.radius;
  if (spread < 0) return null;
  const safe = base.radius - spread;
  return { ...base, kind: 'inside', spread, safe: safe > 0 ? safe : null };
}

/** Площадь пересечения двух кругов с центрами на расстоянии d. */
function overlapArea(d: number, a: number, b: number): number {
  if (d >= a + b) return 0;
  if (d <= Math.abs(a - b)) return Math.PI * Math.min(a, b) ** 2;
  const angle = (x: number, y: number) => Math.acos(Math.min(1, Math.max(-1, (d * d + x * x - y * y) / (2 * d * x))));
  const t = (-d + a + b) * (d + a - b) * (d - a + b) * (d + a + b);
  return a * a * angle(a, b) + b * b * angle(b, a) - Math.sqrt(Math.max(0, t)) / 2;
}

/** Вероятность, что точка на расстоянии `dist` от текущего центра окажется в следующей зоне (доля возможных центров). */
export function forecastProbability(f: StormForecast, dist: number): number {
  if (f.kind === 'inside') {
    if (f.spread === 0) return dist <= f.radius ? 1 : 0;
    if (f.safe !== null && dist <= f.safe) return 1;
    return Math.min(1, overlapArea(dist, f.spread, f.radius) / (Math.PI * f.spread ** 2));
  }
  // предел формулы в центре: при сдвиге, равном радиусу, — половина направлений
  if (dist === 0) return f.shift < f.radius ? 1 : f.shift === f.radius ? 0.5 : 0;
  const cos = (f.shift ** 2 + dist ** 2 - f.radius ** 2) / (2 * f.shift * dist);
  return Math.acos(Math.min(1, Math.max(-1, cos))) / Math.PI;
}

/** От какого круга считать: выделенный, иначе самой поздней фазы на этапе (из равных — последний поставленный). */
export function forecastSource(circles: StormCircle[], selection: TacticalSelection | null): StormCircle | null {
  const selected = selection?.kind === 'storm' ? circles.find((c) => c.id === selection.id) : undefined;
  return selected ?? circles.reduce<StormCircle | null>((best, c) => (!best || c.phase >= best.phase ? c : best), null);
}
