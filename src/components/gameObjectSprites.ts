import type { MapObject, MapObjectType } from '../types';
import { LOOT_ICON_ZOOM } from '../domain/lootVisibility';

/** Вид иконки: тип объекта + редкий сундук (определяется по подписи из CLASS_RULES). */
export type SpriteKind = MapObjectType | 'chest_rare';

export const SPRITE_PX = 64;
export const RARE_CHEST_LABEL = 'Редкий сундук';

export const spriteKind = (o: Pick<MapObject, 'type' | 'label'>): SpriteKind =>
  o.type === 'chest' && o.label === RARE_CHEST_LABEL ? 'chest_rare' : o.type;

/** Порядок рисования: больше — выше. */
export const drawRank = (o: Pick<MapObject, 'type' | 'label'>): number => ({ chest_rare: 2, chest: 1 } as Partial<Record<SpriteKind, number>>)[spriteKind(o)] ?? 0;

/** Цвет точки до LOOT_ICON_ZOOM. */
export const KIND_COLOR: Record<SpriteKind, string> = {
  chest: '#F5C542',
  chest_rare: '#38BDF8',
  ammo_box: '#84CC16',
  floor_loot: '#22D3EE',
  npc: '#E879F9',
  vending_machine: '#3B9EF2',
  vehicle: '#F87171',
};

/** Форма точки (многоугольник в единицах радиуса): вид узнаётся не только по цвету. */
export const DOT_SHAPE: Record<SpriteKind, 'circle' | [number, number][]> = {
  chest: [[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]], // квадрат
  chest_rare: [[0, -1.3], [1.3, 0], [0, 1.3], [-1.3, 0]], // ромб
  ammo_box: [[0, -1.15], [1.15, 0.9], [-1.15, 0.9]], // треугольник
  vehicle: 'circle',
  floor_loot: [[-1.15, -0.9], [1.15, -0.9], [0, 1.15]], // треугольник вниз
  vending_machine: [[-0.55, -1.2], [0.55, -1.2], [0.55, 1.2], [-0.55, 1.2]], // столбик
  npc: [[-0.4, -1.2], [0.4, -1.2], [0.4, -0.4], [1.2, -0.4], [1.2, 0.4], [0.4, 0.4], [0.4, 1.2], [-0.4, 1.2], [-0.4, 0.4], [-1.2, 0.4], [-1.2, -0.4], [-0.4, -0.4]], // плюс
};

/** Показ объекта от зума (% от «вписать»): точка 6–9 px → с LOOT_ICON_ZOOM значок 16–20 px. Размеры — в пикселях экрана. */
export function objectLod(zoomPct: number): { sprite: boolean; size: number } {
  const t = (a: number, b: number) => Math.min(1, Math.max(0, (zoomPct - a) / (b - a)));
  if (zoomPct < LOOT_ICON_ZOOM) return { sprite: false, size: 6 + 3 * t(100, LOOT_ICON_ZOOM) };
  return { sprite: true, size: 16 + 4 * t(LOOT_ICON_ZOOM, 1600) };
}

/** Радиус зоны попадания маркера в разметке, px экрана: сам маркер + запас, не меньше 8. */
export const hitRadiusPx = (size: number): number => Math.max(8, size / 2 + 3);

type Ctx = CanvasRenderingContext2D;
const INK = '#0D1117';

/** Силуэт: заливка цветом вида и тонкая тёмная обводка (4 из 64 ≈ 1,2 px на экране) — читается на снегу, траве и воде. */
function body(c: Ctx, path: Path2D, fill: string): void {
  c.lineJoin = 'round';
  c.lineWidth = 8; // половина уходит под заливку
  c.strokeStyle = INK;
  c.stroke(path);
  c.fillStyle = fill;
  c.fill(path);
}

function line(c: Ctx, d: string, width = 5): void {
  c.strokeStyle = INK;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.stroke(new Path2D(d));
}

const CHEST = 'M8 32 C8 18 18 14 32 14 C46 14 56 18 56 32 V52 H8 Z';
const CHEST_RARE = 'M8 40 C8 30 18 27 32 27 C46 27 56 30 56 40 V57 H8 Z';

const DRAW: Record<SpriteKind, (c: Ctx, color: string) => void> = {
  chest: (c, color) => {
    body(c, new Path2D(CHEST), color);
    line(c, 'M10 33 H54 M32 33 V41', 6);
  },
  // тот же сундук со звездой над крышкой
  chest_rare: (c, color) => {
    body(c, new Path2D(CHEST_RARE), color);
    line(c, 'M10 42 H54 M32 42 V48', 6);
    body(c, new Path2D('M32 4 L36 12 L44 14 L36 17 L32 25 L28 17 L20 14 L28 12 Z'), color);
  },
  // три патрона
  ammo_box: (c, color) => {
    for (const x of [6, 25, 44]) {
      body(c, new Path2D(`M${x} 56 V24 C${x} 14 ${x + 7} 8 ${x + 7} 8 C${x + 7} 8 ${x + 14} 14 ${x + 14} 24 V56 Z`), color);
      line(c, `M${x + 2} 44 H${x + 12}`);
    }
  },
  vehicle: (c, color) => {
    body(c, new Path2D('M5 46 V34 L15 31 L22 17 H42 L51 31 L59 34 V46 Z'), color);
    line(c, 'M21 30 H45');
    for (const x of [18, 46]) {
      const wheel = new Path2D();
      wheel.arc(x, 46, 7, 0, Math.PI * 2);
      body(c, wheel, color);
    }
  },
  // стрелка вниз: лежит на полу
  floor_loot: (c, color) => body(c, new Path2D('M22 8 H42 V30 H56 L32 56 L8 30 H22 Z'), color),
  vending_machine: (c, color) => {
    body(c, new Path2D('M15 5 H49 V59 H15 Z'), color);
    line(c, 'M24 16 H40 V32 H24 Z M24 46 H40');
  },
  npc: (c, color) => {
    body(c, new Path2D('M10 58 C10 42 20 36 32 36 C44 36 54 42 54 58 Z'), color);
    const head = new Path2D();
    head.arc(32, 20, 13, 0, Math.PI * 2);
    body(c, head, color);
  },
};

const cache = new Map<SpriteKind, HTMLCanvasElement>();

/** Спрайт 64×64 рисуется один раз программно (без картинок и сети: работает офлайн, canvas не «пачкается» для toDataURL). */
export function getSprite(kind: SpriteKind): HTMLCanvasElement {
  let s = cache.get(kind);
  if (!s) {
    s = document.createElement('canvas');
    s.width = s.height = SPRITE_PX;
    const c = s.getContext('2d');
    if (c) DRAW[kind](c, KIND_COLOR[kind]);
    cache.set(kind, s);
  }
  return s;
}

const urls = new Map<SpriteKind, string>();
/** Тот же спрайт как data-URL — иконка легенды в левой панели совпадает с картой 1-в-1. */
export function spriteUrl(kind: SpriteKind): string {
  let u = urls.get(kind);
  if (!u) urls.set(kind, (u = getSprite(kind).toDataURL()));
  return u;
}
