import { NORMALIZED_MAX, type NormalizedPoint } from '../types';

/** Произвольная точка в пикселях (экран или пространство холста). */
export interface Point {
  x: number;
  y: number;
}

/** Камера Konva Stage: масштаб и смещение (stage.position()). */
export interface Camera {
  scale: number;
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Полосы по краям, занятые кнопками поверх карты (px): общий план и центр обзора — между ними. */
export interface Insets {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
}

/** Область карты на экране. */
export interface Viewport extends Size {
  insets?: Insets;
}

/** Центр свободной от кнопок части области. */
export function viewCenter({ width, height, insets }: Viewport): Point {
  return { x: (width + (insets?.left ?? 0) - (insets?.right ?? 0)) / 2, y: (height + (insets?.top ?? 0) - (insets?.bottom ?? 0)) / 2 };
}

/**
 * Аффинная калибровка мировых координат UE → нормализованная сетка:
 * nx = ax*wx + bx*wy + cx, ny = ay*wx + by*wy + cy.
 * Аффинная форма покрывает сдвиг, масштаб, зеркалирование и обмен осей.
 */
export interface AffineCalibration {
  ax: number;
  bx: number;
  cx: number;
  ay: number;
  by: number;
  cy: number;
}

/** Калибровка и карта, на которой она подобрана: сигнатура и границы POI в мировых единицах. */
export interface CalibrationRef {
  calibration: AffineCalibration;
  signature: string;
  worldBounds: { minX: number; maxX: number; minY: number; maxY: number };
}

const clampInt =(v: number): number => Math.min(NORMALIZED_MAX, Math.max(0, Math.round(v)));

/** Округляет до целых и зажимает в [0, 10000]. */
export function clampNormalized(p: Point): NormalizedPoint {
  return { x: clampInt(p.x), y: clampInt(p.y) };
}

/** Нормализованная точка → координаты холста (карта занимает квадрат mapSize × mapSize от (0,0)). */
export function normalizedToCanvas(p: NormalizedPoint, mapSize: number): Point {
  const k = mapSize / NORMALIZED_MAX;
  return { x: p.x * k, y: p.y * k };
}

/** Координаты холста → нормализованная точка (целые, зажаты в [0, 10000]). */
export function canvasToNormalized(p: Point, mapSize: number): NormalizedPoint {
  const k = NORMALIZED_MAX / mapSize;
  return clampNormalized({ x: p.x * k, y: p.y * k });
}

export function isInsideMap(p: Point, mapSize: number): boolean {
  return p.x >= 0 && p.y >= 0 && p.x <= mapSize && p.y <= mapSize;
}

/** Экранная точка (относительно Stage) → координаты холста с учётом зума и пана. */
export function screenToCanvas(p: Point, cam: Camera): Point {
  return { x: (p.x - cam.x) / cam.scale, y: (p.y - cam.y) / cam.scale };
}

export function canvasToScreen(p: Point, cam: Camera): Point {
  return { x: p.x * cam.scale + cam.x, y: p.y * cam.scale + cam.y };
}

export function clampScale(scale: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, scale));
}

/** Новый масштаб так, что точка холста под курсором остаётся под курсором. */
export function zoomAtPoint(cam: Camera, pointer: Point, newScale: number): Camera {
  const anchor = screenToCanvas(pointer, cam);
  return { scale: newScale, x: pointer.x - anchor.x * newScale, y: pointer.y - anchor.y * newScale };
}

/** Камера, вписывающая карту в окно по центру с отступом padding (px). */
export function fitCamera(viewport: Viewport, mapSize: number, padding = 0): Camera {
  const { width, height, insets } = viewport;
  const avail = Math.max(1, Math.min(width - (insets?.left ?? 0) - (insets?.right ?? 0), height - (insets?.top ?? 0) - (insets?.bottom ?? 0)) - padding * 2);
  return focusCamera({ x: mapSize / 2, y: mapSize / 2 }, viewport, avail / mapSize);
}

/** Камера с масштабом scale, у которой точка холста p стоит в центре свободной части окна (быстрый переход к POI). */
export function focusCamera(p: Point, viewport: Viewport, scale: number): Camera {
  const c = viewCenter(viewport);
  return { scale, x: c.x - p.x * scale, y: c.y - p.y * scale };
}

/** Кадр перелёта от a к b, t = 0..1. Масштаб меняется равномерно по ощущению, точка схождения двух видов стоит на месте — без рывка в сторону. */
export function interpolateCamera(a: Camera, b: Camera, t: number): Camera {
  if (t >= 1) return b;
  if (Math.abs(b.scale / a.scale - 1) < 0.01) {
    const mix = (from: number, to: number) => from + (to - from) * t;
    return { scale: mix(a.scale, b.scale), x: mix(a.x, b.x), y: mix(a.y, b.y) };
  }
  const scale = a.scale * (b.scale / a.scale) ** t;
  const still = { x: (b.x * a.scale - a.x * b.scale) / (a.scale - b.scale), y: (b.y * a.scale - a.y * b.scale) / (a.scale - b.scale) };
  return zoomAtPoint(a, still, scale);
}

/** Мировые координаты UE → сетка без округления и зажима: чтобы увидеть, что точка вне карты. */
export function worldToGridRaw(w: Point, c: AffineCalibration): Point {
  return { x: c.ax * w.x + c.bx * w.y + c.cx, y: c.ay * w.x + c.by * w.y + c.cy };
}

/** Мировые координаты UE → нормализованная сетка по заданной калибровке. */
export function worldToNormalized(w: Point, c: AffineCalibration): NormalizedPoint {
  return clampNormalized(worldToGridRaw(w, c));
}

/** Прямоугольник в единицах сетки (может выходить за 0..10000). */
export interface GridRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Видимая часть карты в единицах сетки с запасом marginPx пикселей экрана с каждой стороны. */
export function visibleGridRect(cam: Camera, viewport: Size, mapSize: number, marginPx = 0): GridRect {
  const k = NORMALIZED_MAX / mapSize;
  const a = screenToCanvas({ x: -marginPx, y: -marginPx }, cam);
  const b = screenToCanvas({ x: viewport.width + marginPx, y: viewport.height + marginPx }, cam);
  return { minX: a.x * k, minY: a.y * k, maxX: b.x * k, maxY: b.y * k };
}

/** Viewport culling: только элементы, чья позиция внутри прямоугольника. */
export function cullToRect<T extends { position: NormalizedPoint }>(items: T[], r: GridRect): T[] {
  return items.filter(
    (o) => o.position.x >= r.minX && o.position.x <= r.maxX && o.position.y >= r.minY && o.position.y <= r.maxY,
  );
}

export interface View {
  size: Viewport;
  /** Камера «вписать в экран» для этого размера. */
  fit: Camera;
}

/** Камера после смены размера области: общий план вписывается заново, приближенная карта сохраняет зум (в % от «вписать») и центр обзора. Во время перелёта (flightTo — его цель) — сразу вид на цель.
 * keepScale — вместо процента сохраняется видимый масштаб (поворот экрана, размер окна). */
export function refitCamera(current: Camera, from: View, to: View, flightTo: Camera | null = null, keepScale = false): Camera {
  const cam = flightTo ?? current;
  const zoom = cam.scale / from.fit.scale;
  if (zoom < 1.001) return to.fit; // допуск на погрешность дробей
  const scale = keepScale ? cam.scale : zoom * to.fit.scale;
  if (scale < to.fit.scale) return to.fit; // на новом экране карта помещается целиком
  return focusCamera(screenToCanvas(viewCenter(from.size), cam), to.size, scale);
}
