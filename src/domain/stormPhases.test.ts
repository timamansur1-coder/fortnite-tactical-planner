import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { POI_CALIBRATION } from '../config/mapConfig';
import { buildStormPhases, cmToGrid, evalCurve, findPhase, parseStormPhases, phaseCircleRadius, type CurveRow } from './stormPhases';

const constant = (pairs: [number, number][]): CurveRow => ({ InterpMode: 'ERichCurveInterpMode::RCIM_Constant', Keys: pairs.map(([Time, Value]) => ({ Time, Value })) });
const linear = (pairs: [number, number][]): CurveRow => ({ ...constant(pairs), InterpMode: 'ERichCurveInterpMode::RCIM_Linear' });

describe('кривые UE', () => {
  it('Constant держит значение последнего ключа ≤ t, Linear интерполирует', () => {
    const c = constant([[0, 0], [5, 40], [7, 45]]);
    expect([evalCurve(c, 5), evalCurve(c, 6), evalCurve(c, 7), evalCurve(c, 99)]).toEqual([40, 40, 45, 45]);
    const l = linear([[1, 120000], [3, 70000]]);
    expect(evalCurve(l, 2)).toBe(95000);
    expect(evalCurve(l, 0)).toBe(120000);
  });
  it('неизвестный режим и пустая кривая — ошибка, а не догадка', () => {
    expect(() => evalCurve({ InterpMode: 'ERichCurveInterpMode::RCIM_Cubic', Keys: [{ Time: 0, Value: 1 }, { Time: 2, Value: 2 }] }, 1)).toThrow();
    expect(() => evalCurve(constant([]), 1)).toThrow();
  });
});

describe('конвертация радиусов', () => {
  it('см → единицы сетки по масштабу калибровки', () => {
    expect(cmToGrid(95000, 0.0322391)).toBe(3063);
    expect(cmToGrid(0, 0.0322391)).toBe(0);
  });
  it('круг на карте не меньше минимального радиуса', () => {
    const f = { phase: 12, radiusCm: 0, radiusMeters: 0, radiusGrid: 0, waitSec: 0, shrinkSec: 80, damage: 0.1, damagePerSecond: 10, shiftMinCm: 10000, shiftMaxCm: 10000 };
    expect(phaseCircleRadius(f)).toBe(20);
    expect(phaseCircleRadius({ ...f, radiusGrid: 645 })).toBe(645);
  });
});

describe('buildStormPhases', () => {
  const rows = {
    'Default.SafeZone.Radius': linear([[0, 150000], [1, 120000], [3, 70000], [12, 0]]),
    'Default.SafeZone.WaitTime': linear([[0, 0], [1, 120], [2, 90], [10, 0]]),
    'Default.SafeZone.ShrinkTime': linear([[0, 0], [1, 90], [13, 0]]),
    'Default.SafeZone.Damage': constant([[0, 0.01], [6, 0.02], [7, 0.05]]),
    'Default.SafeZone.ForceDistanceMin': linear([[0, 0], [5, 0], [6, 20000], [7, 10000], [13, 0]]),
    'Default.SafeZone.ForceDistanceMax': linear([[0, 0], [5, 0], [6, 20000], [7, 15000], [13, 0]]),
  };
  it('12 фаз; фаза 2 — интерполяция, урон ×100', () => {
    const ph = buildStormPhases(rows, 0.03);
    expect(ph).toHaveLength(12);
    expect(ph[1]).toMatchObject({ phase: 2, radiusCm: 95000, radiusMeters: 950, radiusGrid: 2850, waitSec: 90 });
    expect(ph[5]).toMatchObject({ damage: 0.02, damagePerSecond: 2 });
    expect(ph[6]).toMatchObject({ damagePerSecond: 5 });
    expect(ph[4]).toMatchObject({ phase: 5, shiftMinCm: 0, shiftMaxCm: 0 });
    expect(ph[5]).toMatchObject({ phase: 6, shiftMinCm: 20000, shiftMaxCm: 20000 });
    expect(ph[6]).toMatchObject({ phase: 7, shiftMinCm: 10000, shiftMaxCm: 15000 });
  });
  it('нет нужной строки — понятная ошибка', () => {
    expect(() => buildStormPhases({}, 0.03)).toThrow(/Default.SafeZone.Radius/);
    expect(() => buildStormPhases({ ...rows, 'Default.SafeZone.ForceDistanceMin': undefined }, 0.03)).toThrow(/ForceDistanceMin/);
  });
});

describe('public/data/storm-phases.json', () => {
  const raw: unknown = JSON.parse(readFileSync('public/data/storm-phases.json', 'utf8'));
  const file = parseStormPhases(raw);
  it('проходит строгую проверку; профили BR и Competitive по 12 фаз', () => {
    expect(file.profiles.map((p) => p.id)).toEqual(['br', 'competitive']);
    for (const p of file.profiles) {
      expect(p.phases.map((f) => f.phase)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      for (let i = 1; i < 12; i++) expect(p.phases[i]!.radiusCm).toBeLessThan(p.phases[i - 1]!.radiusCm);
    }
  });
  it('radiusGrid согласован с radiusCm и калибровкой карты', () => {
    expect(POI_CALIBRATION).not.toBeNull();
    const expected = ((POI_CALIBRATION?.ax ?? 0) + (POI_CALIBRATION?.by ?? 0)) / 2;
    expect(file.gridPerCm).toBeCloseTo(expected, 6);
    for (const p of file.profiles) for (const f of p.phases) expect(f.radiusGrid).toBe(cmToGrid(f.radiusCm, file.gridPerCm));
  });
  it('фаза 1 соревновательного профиля: 1200 м, ожидание 120 с, сужение 90 с', () => {
    expect(findPhase(file.profiles.find((p) => p.id === 'competitive'), 1)).toMatchObject({ radiusMeters: 1200, waitSec: 120, shrinkSec: 90 });
  });
  it('сдвиги из игры (44.10): до фазы 5 — ноль, дальше как в таблицах', () => {
    const shifts = (id: string) => file.profiles.find((p) => p.id === id)!.phases.map((f) => [f.shiftMinCm, f.shiftMaxCm]);
    const same = (v: number[]) => v.map((n) => [n, n]);
    expect(shifts('br')).toEqual(same([0, 0, 0, 0, 0, 32500, 20000, 15000, 12000, 10000, 7350, 10000]));
    expect(shifts('competitive')).toEqual(same([0, 0, 0, 0, 0, 20000, 10000, 7500, 7500, 10000, 7350, 10000]));
  });
  it('мусор отклоняется', () => {
    expect(() => parseStormPhases(null)).toThrow();
    expect(() => parseStormPhases({ ...file, schemaVersion: 2 })).toThrow(/schemaVersion/);
    expect(() => parseStormPhases({ ...file, profiles: [{ ...file.profiles[0], phases: file.profiles[0]!.phases.slice(1) }] })).toThrow(/12 фаз/);
    expect(() => parseStormPhases({ ...file, profiles: [{ ...file.profiles[0], id: 'x' }] })).toThrow(/id/);
  });
});
