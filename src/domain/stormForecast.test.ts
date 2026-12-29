import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StormCircle } from '../types';
import { forecastProbability, forecastSource, stormForecast, type StormForecast } from './stormForecast';
import { parseStormPhases, type StormProfile, type StormProfileId } from './stormPhases';

const file = parseStormPhases(JSON.parse(readFileSync('public/data/storm-phases.json', 'utf8')));
const profile = (id: StormProfileId): StormProfile => file.profiles.find((p) => p.id === id)!;
const forecast = (id: StormProfileId, zone: number): StormForecast => stormForecast(profile(id), zone)!;

/** Повторяемые «случайные» числа: тест не должен мигать. */
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/** Доля бросков, при которых точка на расстоянии x от текущего центра попала в следующую зону. */
function simulate(f: StormForecast, x: number, n = 40_000) {
  const rnd = random(12345);
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const angle = 2 * Math.PI * rnd();
    const d = f.kind === 'ring' ? f.shift : f.spread * Math.sqrt(rnd());
    if (Math.hypot(d * Math.cos(angle) - x, d * Math.sin(angle)) <= f.radius) hits++;
  }
  return hits / n;
}

describe('какая фаза куда относится (нет сдвига на одну)', () => {
  it('прогноз зоны N: R — радиус зоны N−1, r и сдвиг — из строки N', () => {
    // у каждой фазы свои числа: ошибка на единицу сразу видна
    const p: StormProfile = {
      ...profile('br'),
      phases: profile('br').phases.map((f) => ({ ...f, radiusCm: 100_000 - f.phase * 1000, shiftMinCm: f.phase >= 6 ? f.phase * 10 : 0, shiftMaxCm: f.phase >= 6 ? f.phase * 10 : 0 })),
    };
    expect(stormForecast(p, 5)).toMatchObject({ zone: 5, kind: 'inside', from: 96_000, radius: 95_000, spread: 1000, safe: 94_000 });
    expect(stormForecast(p, 6)).toMatchObject({ zone: 6, kind: 'ring', from: 95_000, radius: 94_000, shift: 60 });
    expect(stormForecast(p, 7)).toMatchObject({ zone: 7, kind: 'ring', from: 94_000, radius: 93_000, shift: 70 });
  });

  it('данные игры 44.10: от круга зоны 5 — прогноз зоны 6 с её сдвигом', () => {
    expect(forecast('br', 6)).toMatchObject({ kind: 'ring', from: 25_000, radius: 12_000, shift: 32_500 });
    expect(forecast('competitive', 6)).toMatchObject({ kind: 'ring', from: 32_500, radius: 20_000, shift: 20_000 });
    expect(forecast('competitive', 12)).toMatchObject({ kind: 'ring', from: 1090, radius: 0, shift: 10_000 });
  });

  it.each(['br', 'competitive'] as const)('%s: зоны 2–5 внутри текущей, 6–12 кольцом', (id) => {
    expect([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => forecast(id, n).kind)).toEqual([...Array(4).fill('inside'), ...Array(7).fill('ring')]);
  });

  it('нет круга-основы или следующей зоны — прогноза нет', () => {
    expect(stormForecast(profile('br'), 1)).toBeNull(); // зоны 0 на карте не бывает
    expect(stormForecast(profile('br'), 13)).toBeNull();
    expect(stormForecast(undefined, 3)).toBeNull();
  });

  it('правило не подходит (сдвиг — диапазон или зона больше текущей) — прогноза нет, а не догадка', () => {
    const change = (n: number, patch: object): StormProfile => ({ ...profile('br'), phases: profile('br').phases.map((f) => (f.phase === n ? { ...f, ...patch } : f)) });
    expect(stormForecast(change(7, { shiftMinCm: 100 }), 7)).toBeNull();
    expect(stormForecast(change(3, { radiusCm: 80_000 }), 3)).toBeNull();
  });
});

describe('внутри текущей зоны', () => {
  it('безопасный радиус 2r − R; если он не больше нуля — области нет', () => {
    const safe = (id: StormProfileId) => [2, 3, 4, 5].map((n) => {
      const f = forecast(id, n);
      return f.kind === 'inside' ? f.safe : 'ring';
    });
    expect(safe('br')).toEqual([55_000, 35_000, 33_000, 6000]);
    expect(safe('competitive')).toEqual([70_000, 45_000, 40_000, 10_000]);
    const p = profile('br');
    const small = { ...p, phases: p.phases.map((f) => (f.phase === 3 ? { ...f, radiusCm: 37_500 } : f)) };
    expect(stormForecast(small, 3)).toMatchObject({ kind: 'inside', safe: null });
  });

  it('в безопасной области ровно 1, на краю текущей зоны 0, между ними только убывает', () => {
    const f = forecast('competitive', 5);
    expect(forecastProbability(f, 0)).toBe(1);
    expect(forecastProbability(f, 9_999)).toBe(1);
    expect(forecastProbability(f, 10_100)).toBeLessThan(1);
    expect(forecastProbability(f, 55_000)).toBeCloseTo(0, 6);
    expect(forecastProbability(f, 60_000)).toBe(0);
    const v = Array.from({ length: 50 }, (_, i) => forecastProbability(f, 10_000 + i * 900));
    for (let i = 1; i < v.length; i++) expect(v[i]!).toBeLessThanOrEqual(v[i - 1]!);
  });

  it('зона того же размера: центр не сдвигается', () => {
    const f: StormForecast = { zone: 3, kind: 'inside', from: 100, radius: 100, spread: 0, safe: 100 };
    expect([0, 99, 101].map((x) => forecastProbability(f, x))).toEqual([1, 1, 0]);
  });
});

describe('кольцо', () => {
  it('вне досягаемости 0; центр текущей зоны достижим, только если сдвиг не больше радиуса', () => {
    const f = forecast('br', 7); // сдвиг 200 м, радиус 60 м
    expect(f).toMatchObject({ inner: 14_000, outer: 26_000 });
    expect([0, 13_900, 26_100].map((x) => forecastProbability(f, x))).toEqual([0, 0, 0]);
    expect(forecastProbability(f, 20_000)).toBeGreaterThan(0.09);
    expect(forecast('competitive', 7)).toMatchObject({ inner: 0, outer: 20_000 }); // сдвиг = радиусу
  });
  it.each([6, 7])('сдвиг равен радиусу (competitive, зона %i): в центре половина, без скачка до единицы', (n) => {
    const f = forecast('competitive', n);
    expect(forecastProbability(f, 0)).toBe(0.5);
    expect(forecastProbability(f, 1)).toBeCloseTo(0.5, 3);
  });
  it('зона 12 схлопывается в точку: вероятность накрыть место нулевая, кольцо центров остаётся', () => {
    const f = forecast('br', 12);
    expect(f).toMatchObject({ inner: 10_000, outer: 10_000 });
    expect(forecastProbability(f, 5000)).toBe(0);
  });
});

describe('формула против случайной симуляции', () => {
  it.each((['br', 'competitive'] as const).flatMap((id) => [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => [id, n] as const)))('%s, зона %i', (id, n) => {
    const f = forecast(id, n);
    const outer = f.kind === 'ring' ? f.outer : f.from;
    for (const share of [0.03, 0.2, 0.4, 0.6, 0.75, 0.9, 0.97]) {
      expect(Math.abs(forecastProbability(f, outer * share) - simulate(f, outer * share))).toBeLessThan(0.012);
    }
  });
});

describe('от какого круга считать', () => {
  const circle = (id: string, phase: number): StormCircle => ({ id, phase, center: { x: 1, y: 1 }, radius: 100, label: '', color: '#FFFFFF' });
  const circles = [circle('a', 2), circle('b', 5), circle('c', 5), circle('d', 3)];
  it('выделенный круг; иначе — самой поздней фазы (из равных — последний поставленный); нет кругов — null', () => {
    expect(forecastSource(circles, { kind: 'storm', id: 'a' })?.id).toBe('a');
    expect(forecastSource(circles, null)?.id).toBe('c');
    expect(forecastSource(circles, { kind: 'zone', id: 'a' })?.id).toBe('c');
    expect(forecastSource([], null)).toBeNull();
  });
});
