import { describe, expect, it } from 'vitest';
import { freeRects, freeSpot, labelBox, overlaps, pickLabel, placeLabels, spotsAround, type LabelPlace, type MapLabel, type Rect } from './labelLayout';

const MAP = 2048;
const label = (x: number, y: number, over: Partial<MapLabel> = {}): MapLabel => ({ x, y, w: 100, h: 20, dot: 6, from: 0, major: true, ...over });
const at = (l: MapLabel, r: Rect, s: number): Rect => ({ x: l.x * s + r.x, y: l.y * s + r.y, w: r.w, h: r.h });

/** Всё, что видно на экране при масштабе s: названия и точки (точки крупных — всегда). */
function visible(labels: MapLabel[], places: LabelPlace[], s: number) {
  const texts: { i: number; r: Rect }[] = [];
  const dots: { i: number; r: Rect }[] = [];
  labels.forEach((l, i) => {
    const shown = s >= places[i]!.from;
    if (shown) texts.push({ i, r: at(l, labelBox(l, places[i]!.side), s) });
    if (shown || l.major) dots.push({ i, r: at(l, { x: -l.dot, y: -l.dot, w: 2 * l.dot, h: 2 * l.dot }, s) });
  });
  return { texts, dots };
}

describe('placeLabels', () => {
  it('свободное название встаёт под точкой и видно сразу', () => {
    expect(placeLabels([label(500, 500, { from: 1 }), label(1500, 500, { from: 1 })], MAP, 1)).toEqual([
      { side: 'bottom', from: 1 },
      { side: 'bottom', from: 1 },
    ]);
  });

  it('тесно снизу — название уходит на другую сторону, а не прячется', () => {
    const [a, b] = placeLabels([label(500, 500), label(500, 515)], MAP, 1);
    expect(a!.from).toBeLessThanOrEqual(1);
    expect(b!.from).toBeLessThanOrEqual(1);
    expect(a!.side).not.toBe(b!.side);
  });

  it('не выходит за край карты: у левого края название справа от точки', () => {
    expect(placeLabels([label(10, 500)], MAP, 1)[0]).toMatchObject({ side: 'right' });
  });

  it('крупное важнее мелкого, даже если мелкое раньше в списке', () => {
    const [minor, major] = placeLabels([label(500, 500, { major: false }), label(504, 500)], MAP, 1);
    expect(major!.from).toBeLessThanOrEqual(1);
    expect(minor!.from).toBeGreaterThan(1); // точка мелкого под точкой крупной
  });

  it('мелкое появляется не раньше своего порога', () => {
    expect(placeLabels([label(1000, 500, { from: 1.4, major: false })], MAP, 1)[0]!.from).toBe(1.4);
  });

  it('при любом масштабе видимые названия не задевают ни друг друга, ни чужие точки', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const labels = Array.from({ length: 60 }, (_, i) =>
      label(rnd() * MAP, rnd() * MAP, { w: 60 + rnd() * 100, h: i < 20 ? 24 : 20, dot: 5 + rnd() * 3, from: i < 20 ? 0.1 : 0.4, major: i < 20 }),
    );
    const places = placeLabels(labels, MAP, 0.3);
    for (let s = 0.1; s < 12; s *= 1.03) {
      const { texts, dots } = visible(labels, places, s * 1.0001);
      texts.forEach((a, k) => {
        texts.slice(k + 1).forEach((b) => expect(overlaps(a.r, b.r)).toBe(false));
        dots.forEach((d) => d.i !== a.i && expect(overlaps(a.r, d.r)).toBe(false));
      });
    }
  });
});

describe('pickLabel', () => {
  const targets = [
    { x: 100, y: 100, box: { x: 50, y: 106, w: 100, h: 20 } },
    { x: 130, y: 100, box: null },
  ];
  it('зоны пересекаются — ближайшая точка', () => {
    expect(pickLabel({ x: 112, y: 95 }, targets, 22)).toBe(0);
    expect(pickLabel({ x: 118, y: 95 }, targets, 22)).toBe(1);
  });
  it('палец на видимом названии — его локация, даже если чужая точка рядом', () => {
    expect(pickLabel({ x: 130, y: 110 }, targets, 22)).toBe(0);
  });
  it('дальше радиуса — мимо', () => {
    expect(pickLabel({ x: 130, y: 77 }, targets, 22)).toBe(-1);
    expect(pickLabel({ x: 130, y: 78 }, targets, 22)).toBe(1);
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

describe('freeSpot', () => {
  const spots = spotsAround({ x: 100, y: 100 }, 40, 16, 14);

  it('первое место — под кружком; занятый кружок подпись не закрывает', () => {
    expect(spots[0]!.x).toBeCloseTo(80);
    expect(spots[0]!.y).toBeCloseTo(114);
    const disc = { x: 86, y: 86, w: 28, h: 28 };
    const below = { x: 60, y: 114, w: 80, h: 16 };
    expect(overlaps(spots[freeSpot(spots, [below], [disc])]!, disc)).toBe(false);
  });
  it('обходит занятое; важное обходит, даже если свободного от всего места нет', () => {
    const name = { x: 60, y: 110, w: 80, h: 16 };
    expect(freeSpot(spots, [], [])).toBe(0);
    expect(overlaps(spots[freeSpot(spots, [name], [])]!, name)).toBe(false);
    const everywhere = { x: 0, y: 0, w: 300, h: 300 };
    expect(overlaps(spots[freeSpot(spots, [name], [everywhere])]!, name)).toBe(false);
  });
  it('если важное закрыто везде — берёт место, где закрыто меньше', () => {
    const r = (x: number) => ({ x, y: 0, w: 10, h: 10 });
    expect(freeSpot([r(0), r(6)], [{ x: -50, y: 0, w: 58, h: 10 }, { x: 15, y: 0, w: 50, h: 10 }], [])).toBe(1);
  });
});
