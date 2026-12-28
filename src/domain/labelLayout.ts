export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Название у точки карты. Размеры на экране (px) одинаковы при любом зуме. */
export interface MapLabel {
  /** Точка на холсте (не зависит от зума). */
  x: number;
  y: number;
  /** Размер названия с зазором. */
  w: number;
  h: number;
  /** Радиус точки с зазором: название встаёт вплотную к нему. */
  dot: number;
  /** Раньше этого масштаба камеры название не показывается. */
  from: number;
  /** Крупная локация: место занимает раньше мелких, а её точка видна всегда. */
  major: boolean;
}

export const LABEL_SIDES = ['bottom', 'top', 'right', 'left'] as const;
export type LabelSide = (typeof LABEL_SIDES)[number];

export interface LabelPlace {
  side: LabelSide;
  /** Масштаб камеры, с которого название видно. */
  from: number;
}

export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Прямоугольник названия относительно точки, px экрана. */
export function labelBox({ w, h, dot }: Pick<MapLabel, 'w' | 'h' | 'dot'>, side: LabelSide): Rect {
  switch (side) {
    case 'bottom': return { x: -w / 2, y: dot, w, h };
    case 'top': return { x: -w / 2, y: -dot - h, w, h };
    case 'right': return { x: dot, y: -h / 2, w, h };
    case 'left': return { x: -dot - w, y: -h / 2, w, h };
  }
}

const dotBox = ({ dot }: MapLabel): Rect => ({ x: -dot, y: -dot, w: 2 * dot, h: 2 * dot });

/** При каких масштабах отрезки двух точек пересекаются по одной оси: d — разница точек на холсте, lo < d·s < hi. */
function axisOverlap(d: number, lo: number, hi: number): [number, number] {
  if (d === 0) return lo < 0 && hi > 0 ? [0, Infinity] : [0, 0];
  const a = lo / d;
  const b = hi / d;
  return [Math.max(0, Math.min(a, b)), Math.max(a, b)];
}

/** Масштаб, после которого прямоугольники a (у точки p) и b (у точки q) больше не пересекаются; 0 — не пересекаются никогда. */
function clearFrom(p: MapLabel, a: Rect, q: MapLabel, b: Rect): number {
  const [x0, x1] = axisOverlap(p.x - q.x, b.x - a.x - a.w, b.x + b.w - a.x);
  const [y0, y1] = axisOverlap(p.y - q.y, b.y - a.y - a.h, b.y + b.h - a.y);
  const end = Math.min(x1, y1);
  return end > Math.max(x0, y0) ? end : 0;
}

/** Масштаб, с которого прямоугольник у точки помещается внутри карты. */
const insideFrom = (l: MapLabel, r: Rect, mapSize: number): number =>
  Math.max(-r.x / l.x, -r.y / l.y, (r.x + r.w) / (mapSize - l.x), (r.y + r.h) / (mapSize - l.y));

/**
 * Где и с какого масштаба показывать каждое название, чтобы видимые не пересекались ни при каком зуме:
 * ни друг с другом, ни с точками. Сторона выбирается один раз: при зуме и пане название не прыгает и не исчезает.
 * Сначала крупные, потом мелкие; среди равных первым встаёт то, что помещается раньше, — так на общем плане
 * (масштаб overview) названий больше.
 */
export function placeLabels(labels: MapLabel[], mapSize: number, overview = 0): LabelPlace[] {
  // точка мелкого ориентира видна только вместе с названием, поэтому входит в занимаемое место
  const rects = (l: MapLabel, side: LabelSide) => (l.major ? [labelBox(l, side)] : [labelBox(l, side), dotBox(l)]);
  const options = labels.map((l, i) =>
    LABEL_SIDES.map((side) => {
      const own = rects(l, side);
      const dots = labels.flatMap((q, j) => (q.major && j !== i ? own.map((r) => clearFrom(l, r, q, dotBox(q))) : []));
      return { side, from: Math.max(l.from, insideFrom(l, labelBox(l, side), mapSize), ...dots) };
    }),
  );
  const best = (i: number): LabelPlace => options[i]!.reduce((a, b) => (Math.max(b.from, overview) < Math.max(a.from, overview) ? b : a));
  const placed: LabelPlace[] = [];
  const left = new Set(labels.keys());
  while (left.size > 0) {
    const rank = (i: number) => [labels[i]!.major ? 0 : 1, Math.max(best(i).from, overview)] as const;
    const next = [...left].reduce((a, b) => {
      const [ta, sa] = rank(a);
      const [tb, sb] = rank(b);
      return tb < ta || (tb === ta && sb < sa) ? b : a;
    });
    left.delete(next);
    const place = best(next);
    placed[next] = place;
    const taken = rects(labels[next]!, place.side);
    for (const i of left) {
      for (const o of options[i]!) {
        const l = labels[i]!;
        const clear = Math.max(...rects(l, o.side).flatMap((a) => taken.map((b) => clearFrom(l, a, labels[next]!, b))));
        if (clear > place.from) o.from = Math.max(o.from, clear); // иначе они расходятся раньше, чем появится важное
      }
    }
  }
  return placed;
}

/** Цель нажатия на экране: точка и, если название видно, его прямоугольник. */
export interface LabelTarget {
  x: number;
  y: number;
  box: Rect | null;
}

/** Куда попало нажатие: название под пальцем, иначе ближайшая точка в пределах radius; −1 — мимо. */
export function pickLabel(p: { x: number; y: number }, targets: LabelTarget[], radius: number): number {
  const onText = targets.findIndex(({ box: b }) => b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (onText >= 0) return onText;
  let found = -1;
  let min = radius;
  targets.forEach((t, i) => {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d <= min) [found, min] = [i, d];
  });
  return found;
}

const overlapArea = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Лучшее место для подписи (номер в options, раньше — желательнее): где меньше закрыто; важное дороже остального. */
export function freeSpot(options: Rect[], important: Rect[], other: Rect[]): number {
  const covered = (r: Rect, taken: Rect[]) => taken.reduce((sum, t) => sum + overlapArea(r, t), 0);
  const costs = options.map((r) => 1000 * covered(r, important) + covered(r, other));
  return costs.indexOf(Math.min(...costs));
}

/** Направления от кружка: сначала снизу, сверху и по бокам, потом между ними. */
const SPOT_ANGLES = [90, 270, 0, 180, 45, 135, 315, 225, 67, 113, 293, 247, 22, 158, 338, 202].map((a) => (a * Math.PI) / 180);

/** Места для подписи w×h вокруг кружка радиуса gap: вплотную, потом дальше. */
export function spotsAround({ x, y }: { x: number; y: number }, w: number, h: number, gap: number): Rect[] {
  return [0, 0.5, 1, 1.5, 2].flatMap((ring) =>
    SPOT_ANGLES.map((a) => {
      const d = gap + ring * h;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      return { x: x - w / 2 + dx * (d + w / 2), y: y - h / 2 + dy * (d + h / 2), w, h };
    }),
  );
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
