/** Название у точки карты: точка — середина верхнего края прямоугольника w × h. */
export interface MapLabel {
  /** Точка на холсте (не зависит от зума). */
  x: number;
  y: number;
  /** Размер на экране, px — одинаков при любом зуме. */
  w: number;
  h: number;
  /** Раньше этого масштаба камеры название не показывается. */
  from: number;
  /** Крупная локация: место занимает раньше мелких. */
  major: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Масштаб, с которого два названия перестают пересекаться (хотя бы по одной оси). */
function separationScale(a: MapLabel, b: MapLabel): number {
  const upper = a.y <= b.y ? a : b;
  return Math.min((a.w + b.w) / 2 / Math.abs(a.x - b.x), upper.h / Math.abs(a.y - b.y));
}

/**
 * С какого масштаба показывать каждое название, чтобы видимые не пересекались ни при каком зуме.
 * Сначала крупные, потом мелкие; среди равных первым встаёт то, что помещается раньше, — так на общем плане
 * (масштаб overview) названий больше. От пана не зависит, при приближении название не исчезает.
 */
export function labelScales(labels: MapLabel[], overview = 0): number[] {
  const scales = labels.map((l) => l.from);
  const left = new Set(labels.keys());
  while (left.size > 0) {
    const rank = (i: number) => [labels[i]!.major ? 0 : 1, Math.max(scales[i]!, overview)] as const;
    const next = [...left].reduce((a, b) => {
      const [ta, sa] = rank(a);
      const [tb, sb] = rank(b);
      return tb < ta || (tb === ta && sb < sa) ? b : a;
    });
    left.delete(next);
    for (const i of left) {
      const apart = separationScale(labels[i]!, labels[next]!);
      if (apart > scales[next]!) scales[i] = Math.max(scales[i]!, apart); // иначе они расходятся раньше, чем появится важное
    }
  }
  return scales;
}

/** Какие подписи поместятся: не задевают препятствия и уже принятые подписи (кто раньше — тот важнее). */
export function freeRects(rects: Rect[], obstacles: Rect[]): boolean[] {
  const taken = [...obstacles];
  return rects.map((r) => {
    const free = !taken.some((t) => overlaps(r, t));
    if (free) taken.push(r);
    return free;
  });
}
