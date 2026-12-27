import { describe, expect, it } from 'vitest';
import { freeRects, labelScales, overlaps, type MapLabel } from './labelLayout';

const label = (x: number, y: number, from = 0, w = 100, h = 20, major = true): MapLabel => ({ x, y, w, h, from, major });
/** Прямоугольник названия на экране при масштабе s (точка — середина верхнего края). */
const at = (l: MapLabel, s: number) => ({ x: l.x * s - l.w / 2, y: l.y * s, w: l.w, h: l.h });

describe('labelScales', () => {
  it('далёкие названия видны сразу', () => {
    expect(labelScales([label(0, 0, 1), label(500, 0, 1)])).toEqual([1, 1]);
  });

  it('тесно: первое (важнее) остаётся, второе появляется, когда расходятся', () => {
    expect(labelScales([label(0, 0, 1), label(50, 5, 1)])).toEqual([1, 2]); // 100 / 50 по ширине раньше, чем 20 / 5 по высоте
  });

  it('мелкое не вытесняет крупное и появляется не раньше своего порога', () => {
    expect(labelScales([label(0, 0, 1), label(1000, 0, 1.4)])).toEqual([1, 1.4]);
  });

  it('на общем плане помещается как можно больше: средний из трёх уступает крайним', () => {
    // 1-й задевает 2-й, 2-й задевает 3-й, 1-й и 3-й свободны
    const row = [label(0, 0), label(90, 0), label(180, 0)];
    const scales = labelScales(row, 1);
    expect(scales.map((s) => s <= 1)).toEqual([true, false, true]);
  });

  it('крупное важнее мелкого, даже если мелкое раньше в списке', () => {
    const [minor, major] = labelScales([label(0, 0, 1, 100, 20, false), label(50, 0, 1)], 1);
    expect(major).toBe(1);
    expect(minor).toBe(2);
  });

  it('высота берётся у верхнего названия', () => {
    expect(labelScales([label(0, 0, 1, 100, 30), label(0, 10, 1, 100, 20)])[1]).toBe(3);
    expect(labelScales([label(0, 10, 1, 100, 30), label(0, 0, 1, 100, 20)])[1]).toBe(2);
  });

  it('при любом масштабе видимые не пересекаются', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const labels = Array.from({ length: 60 }, (_, i) => label(rnd() * 2048, rnd() * 2048, i < 20 ? 0.1 : 0.4, 60 + rnd() * 100, i < 20 ? 24 : 20, i < 20));
    const from = labelScales(labels, 0.3);
    for (let s = 0.1; s < 8; s *= 1.07) {
      const shown = labels.filter((_, i) => s >= from[i]!).map((l) => at(l, s));
      shown.forEach((a, i) => shown.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)));
    }
  });
});

describe('freeRects', () => {
  const r = (x: number, y: number) => ({ x, y, w: 10, h: 10 });
  it('пропускает то, что ложится на препятствие или на уже принятую подпись', () => {
    expect(freeRects([r(0, 0), r(5, 5), r(40, 0), r(80, 0)], [r(85, 5)])).toEqual([true, false, true, false]);
  });
  it('касание краями — не перекрытие', () => {
    expect(freeRects([r(0, 0), r(10, 0)], [])).toEqual([true, true]);
  });
});
