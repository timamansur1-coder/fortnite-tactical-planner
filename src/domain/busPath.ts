import type { BusPath, NormalizedPoint } from '../types';

/**
 * Полуширина коридора планирования высадки (единицы сетки). Это НЕ игровые данные: разброс высадки
 * зависит от высоты, скорости и планера, поэтому ширина — просто ориентир для планирования.
 */
export const BUS_CORRIDOR_HALF_WIDTH = 500;
/** Расстояние между стрелками направления вдоль линии полёта (единицы сетки). */
export const BUS_ARROW_SPACING = 1500;

export const busLength = (b: BusPath): number => Math.hypot(b.end.x - b.start.x, b.end.y - b.start.y);

/** Единичный вектор полёта; null, если начало и конец совпадают. */
export function busDirection(b: BusPath): NormalizedPoint | null {
  const len = busLength(b);
  return len === 0 ? null : { x: (b.end.x - b.start.x) / len, y: (b.end.y - b.start.y) / len };
}

/** Поменять направление полёта: вход ↔ выход. */
export const reverseBus = (b: BusPath): BusPath => ({ ...b, start: { ...b.end }, end: { ...b.start } });

/** Стрелки направления: середины равных отрезков (не меньше одной), угол — куда летит автобус (градусы, 0 = вправо, y вниз). */
export function busArrows(b: BusPath, spacing = BUS_ARROW_SPACING): { x: number; y: number; angle: number }[] {
  const len = busLength(b);
  if (len === 0) return [];
  const n = Math.max(1, Math.round(len / spacing));
  const angle = (Math.atan2(b.end.y - b.start.y, b.end.x - b.start.x) * 180) / Math.PI;
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n;
    return { x: b.start.x + (b.end.x - b.start.x) * t, y: b.start.y + (b.end.y - b.start.y) * t, angle };
  });
}

/** Прямоугольник коридора по обе стороны линии: 4 угла по кругу (числа без округления — только для рисования). */
export function busCorridor(b: BusPath, halfWidth = BUS_CORRIDOR_HALF_WIDTH): NormalizedPoint[] {
  const d = busDirection(b);
  if (!d) return [];
  const nx = -d.y * halfWidth;
  const ny = d.x * halfWidth;
  return [
    { x: b.start.x + nx, y: b.start.y + ny },
    { x: b.end.x + nx, y: b.end.y + ny },
    { x: b.end.x - nx, y: b.end.y - ny },
    { x: b.start.x - nx, y: b.start.y - ny },
  ];
}
