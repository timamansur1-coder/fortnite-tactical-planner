import type { MapObject, MapObjectType } from '../types';
import { LOOT_ICON_ZOOM } from '../domain/lootVisibility';
import { drawLiveSprite } from './liveSprites';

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

const DARK = '#0D1117';
type Ctx = CanvasRenderingContext2D;

function path(c: Ctx, pts: [number, number][]): void {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

/** Залить + тёмная обводка (читается на снегу, траве и песке). */
function shape(c: Ctx, fill: string, w = 3.5): void {
  c.fillStyle = fill;
  c.strokeStyle = DARK;
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.fill();
  c.stroke();
}

function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function badge(c: Ctx, glow: string, round: boolean): void {
  c.fillStyle = 'rgba(13,17,23,0.82)';
  c.strokeStyle = glow;
  c.lineWidth = 3;
  if (round) {
    c.beginPath();
    c.arc(32, 32, 29, 0, Math.PI * 2);
  } else rrect(c, 3, 3, 58, 58, 13);
  c.fill();
  c.stroke();
}

function chest(c: Ctx, p: { body: string; lid: string; band: string; glow: string }): void {
  const g = c.createRadialGradient(32, 34, 4, 32, 34, 30);
  g.addColorStop(0, p.glow + 'aa');
  g.addColorStop(1, p.glow + '00');
  badge(c, p.glow, false);
  c.fillStyle = g;
  c.fillRect(3, 3, 58, 58);
  rrect(c, 12, 29, 40, 24, 3); shape(c, p.body); // корпус
  c.beginPath(); c.moveTo(12, 31); c.lineTo(12, 26); c.quadraticCurveTo(32, 4, 52, 26); c.lineTo(52, 31); c.closePath(); shape(c, p.lid); // выпуклая крышка
  for (const x of [16, 42]) { rrect(c, x, 17, 6, 36, 1); shape(c, p.band, 2.5); } // металлическая окантовка
  rrect(c, 12, 28, 40, 4, 1); shape(c, p.band, 2.5); // пояс по шву крышки
  rrect(c, 26, 28, 12, 12, 2); shape(c, p.band, 2.5); // замок
  c.fillStyle = DARK; c.beginPath(); c.arc(32, 33, 2.2, 0, Math.PI * 2); c.fill(); c.fillRect(31, 33, 2, 4);
}

const DRAW: Record<SpriteKind, (c: Ctx) => void> = {
  chest: (c) => chest(c, { body: '#8A4B14', lid: '#B9701F', band: '#F5C542', glow: '#F5C542' }),
  chest_rare: (c) => chest(c, { body: '#31507F', lid: '#4C86D6', band: '#DCEBFF', glow: '#38BDF8' }),
  ammo_box: (c) => {
    badge(c, '#A3B83A', false);
    c.beginPath(); c.arc(32, 19, 7, Math.PI, 0); shape(c, 'rgba(0,0,0,0)', 3.5); // ручка
    rrect(c, 9, 19, 46, 30, 3); shape(c, '#5B6B2A');
    c.fillStyle = '#FACC15'; c.fillRect(11, 31, 42, 7); // жёлтая полоса
    c.strokeStyle = DARK; c.lineWidth = 2; c.strokeRect(11, 31, 42, 7);
    c.fillStyle = '#E5E7EB'; for (const x of [18, 28, 38]) { rrect(c, x, 40, 6, 6, 3); c.fill(); } // патроны
  },
  floor_loot: (c) => {
    path(c, [[32, 4], [60, 32], [32, 60], [4, 32]]); shape(c, '#0E7490', 4);
    c.strokeStyle = '#67E8F9'; c.lineWidth = 3.5; c.beginPath(); c.arc(32, 32, 11, 0, Math.PI * 2); c.stroke(); // прицел
    for (const [x1, y1, x2, y2] of [[32, 14, 32, 22], [32, 42, 32, 50], [14, 32, 22, 32], [42, 32, 50, 32]] as const) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
    c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(32, 32, 2.5, 0, Math.PI * 2); c.fill();
  },
  vending_machine: (c) => {
    badge(c, '#3B9EF2', false);
    rrect(c, 17, 7, 30, 50, 4); shape(c, '#1D6FB8');
    rrect(c, 21, 12, 22, 16, 2); shape(c, '#7DD3FC', 2.5); // экран
    rrect(c, 21, 33, 22, 12, 2); shape(c, '#0F4C81', 2.5); // окно выдачи
    c.beginPath(); c.arc(41, 51, 4, 0, Math.PI * 2); shape(c, '#FACC15', 2.5); // жёлтый значок
  },
  vehicle: (c) => {
    badge(c, '#F87171', true);
    c.beginPath(); c.moveTo(11, 38); c.lineTo(11, 31); c.lineTo(20, 29); c.lineTo(25, 20); c.lineTo(42, 20); c.lineTo(48, 29); c.lineTo(54, 31); c.lineTo(54, 38); c.closePath(); shape(c, '#FFFFFF', 3);
    path(c, [[27, 23], [40, 23], [44, 29], [23, 29]]); shape(c, '#7DD3FC', 2.5); // окна
    for (const x of [22, 44]) { c.beginPath(); c.arc(x, 40, 6, 0, Math.PI * 2); shape(c, '#374151', 3); }
  },
  npc: (c) => {
    badge(c, '#60A5FA', true);
    c.beginPath(); c.arc(30, 24, 8, 0, Math.PI * 2); shape(c, '#FFFFFF', 3); // голова
    c.beginPath(); c.moveTo(14, 52); c.quadraticCurveTo(14, 35, 30, 35); c.quadraticCurveTo(46, 35, 46, 52); c.closePath(); shape(c, '#FFFFFF', 3); // плечи
    rrect(c, 40, 6, 20, 15, 5); shape(c, '#3B82F6', 2.5); // маркер диалога
    c.fillStyle = '#FFFFFF'; for (const x of [45, 50, 55]) { c.beginPath(); c.arc(x, 13.5, 1.8, 0, Math.PI * 2); c.fill(); }
  },
};

const cache = new Map<string, HTMLCanvasElement>();

/** Спрайт 64×64 рисуется один раз программно (без картинок и сети: работает офлайн, canvas не «пачкается» для toDataURL). */
export function getSprite(kind: SpriteKind, live = false): HTMLCanvasElement {
  const key = `${kind}${live}`;
  let s = cache.get(key);
  if (!s) {
    s = document.createElement('canvas');
    s.width = s.height = SPRITE_PX;
    const c = s.getContext('2d');
    if (c) live ? drawLiveSprite(c, kind) : DRAW[kind](c);
    cache.set(key, s);
  }
  return s;
}

const urls = new Map<string, string>();
/** Тот же спрайт как data-URL — иконка легенды в левой панели совпадает с картой 1-в-1. */
export function spriteUrl(kind: SpriteKind, live = false): string {
  const key = `${kind}${live}`;
  let u = urls.get(key);
  if (!u) urls.set(key, (u = getSprite(kind, live).toDataURL()));
  return u;
}
