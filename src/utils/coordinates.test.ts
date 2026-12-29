import { describe, expect, it } from 'vitest';
import {
  canvasToNormalized,
  canvasToScreen,
  clampNormalized,
  clampScale,
  fitCamera,
  focusCamera,
  interpolateCamera,
  isInsideMap,
  normalizedToCanvas,
  refitCamera,
  screenToCanvas,
  worldToNormalized,
  zoomAtPoint,
  type Camera,
} from './coordinates';

describe('clampNormalized', () => {
  it('keeps boundary values', () => {
    expect(clampNormalized({ x: 0, y: 10000 })).toEqual({ x: 0, y: 10000 });
  });
  it('clamps out-of-range values', () => {
    expect(clampNormalized({ x: -5, y: 10001 })).toEqual({ x: 0, y: 10000 });
    expect(clampNormalized({ x: -1e9, y: 1e9 })).toEqual({ x: 0, y: 10000 });
  });
  it('rounds to integers', () => {
    expect(clampNormalized({ x: 12.4, y: 12.5 })).toEqual({ x: 12, y: 13 });
  });
});

describe('normalizedToCanvas / canvasToNormalized', () => {
  it('maps corners and center', () => {
    expect(normalizedToCanvas({ x: 0, y: 0 }, 2048)).toEqual({ x: 0, y: 0 });
    expect(normalizedToCanvas({ x: 10000, y: 5000 }, 2048)).toEqual({ x: 2048, y: 1024 });
    expect(canvasToNormalized({ x: 2048, y: 1024 }, 2048)).toEqual({ x: 10000, y: 5000 });
  });
  it('clamps points outside the map', () => {
    expect(canvasToNormalized({ x: -10, y: 5000 }, 2048)).toEqual({ x: 0, y: 10000 });
  });
  it('round-trips every integer step for several map sizes', () => {
    for (const size of [500, 1000, 2048, 3333]) {
      for (const v of [0, 1, 1234, 5000, 9999, 10000]) {
        const p = { x: v, y: 10000 - v };
        expect(canvasToNormalized(normalizedToCanvas(p, size), size)).toEqual(p);
      }
    }
  });
});

describe('isInsideMap', () => {
  it('includes edges and excludes outside', () => {
    expect(isInsideMap({ x: 0, y: 2048 }, 2048)).toBe(true);
    expect(isInsideMap({ x: -0.1, y: 10 }, 2048)).toBe(false);
    expect(isInsideMap({ x: 10, y: -0.1 }, 2048)).toBe(false);
    expect(isInsideMap({ x: 2048.1, y: 10 }, 2048)).toBe(false);
    expect(isInsideMap({ x: 10, y: 2048.1 }, 2048)).toBe(false);
  });
});

describe('screen <-> canvas with camera', () => {
  const cams: Camera[] = [
    { scale: 1, x: 0, y: 0 },
    { scale: 0.25, x: 120, y: -40 },
    { scale: 4, x: -3000, y: -1500 },
  ];
  it('inverts each other at any zoom', () => {
    for (const cam of cams) {
      const p = { x: 333, y: 777 };
      const back = canvasToScreen(screenToCanvas(p, cam), cam);
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });
  it('applies scale and pan', () => {
    expect(screenToCanvas({ x: 220, y: 60 }, { scale: 2, x: 20, y: 20 })).toEqual({ x: 100, y: 20 });
  });
});

describe('zoomAtPoint', () => {
  it('keeps the normalized point under the cursor fixed across zooms', () => {
    const mapSize = 2048;
    let cam: Camera = { scale: 0.4, x: 50, y: 30 };
    const pointer = { x: 412, y: 287 };
    const before = canvasToNormalized(screenToCanvas(pointer, cam), mapSize);
    for (const s of [0.8, 3, 7.5, 0.2]) {
      cam = zoomAtPoint(cam, pointer, s);
      expect(cam.scale).toBe(s);
      expect(canvasToNormalized(screenToCanvas(pointer, cam), mapSize)).toEqual(before);
    }
  });
});

describe('clampScale', () => {
  it('limits to range', () => {
    expect(clampScale(0.01, 0.1, 8)).toBe(0.1);
    expect(clampScale(9, 0.1, 8)).toBe(8);
    expect(clampScale(2, 0.1, 8)).toBe(2);
  });
});

describe('fitCamera', () => {
  it('fits and centers the map in a wide viewport', () => {
    const cam = fitCamera({ width: 1000, height: 600 }, 2000, 50);
    expect(cam.scale).toBe(0.25);
    expect(cam).toEqual({ scale: 0.25, x: 250, y: 50 });
  });
  it('оставляет место кнопкам: карта вписана и отцентрирована между полосами', () => {
    const cam = fitCamera({ width: 390, height: 500, insets: { top: 60, bottom: 80 } }, 2000, 10);
    expect(cam.scale * 2000).toBeCloseTo(340); // 500 − 60 − 80 − 2·10
    expect(cam.y).toBeCloseTo(70);
    expect(cam.x).toBeCloseTo(25);
  });
  it('телефон на боку: карта вписана и отцентрирована между кнопками слева и справа', () => {
    const cam = fitCamera({ width: 600, height: 500, insets: { top: 0, bottom: 0, left: 100, right: 160 } }, 2000, 10);
    expect(cam.scale * 2000).toBeCloseTo(320); // 600 − 100 − 160 − 2·10
    expect(cam.x).toBeCloseTo(110);
    expect(cam.y).toBeCloseTo(90);
  });
  it('never returns zero or negative scale for tiny viewports', () => {
    expect(fitCamera({ width: 10, height: 10 }, 2000, 50).scale).toBeGreaterThan(0);
  });
  it('defaults padding to 0', () => {
    expect(fitCamera({ width: 500, height: 500 }, 1000)).toEqual({ scale: 0.5, x: 0, y: 0 });
  });
});

describe('interpolateCamera', () => {
  const a = { scale: 0.2, x: 10, y: 20 };
  const b = { scale: 1.6, x: -900, y: -400 };
  it('начинается в a, заканчивается ровно в b, масштаб растёт без скачков', () => {
    const start = interpolateCamera(a, b, 0);
    expect(start.x).toBeCloseTo(a.x);
    expect(start.y).toBeCloseTo(a.y);
    expect(interpolateCamera(a, b, 1)).toEqual(b);
    const near = interpolateCamera(a, b, 0.9999);
    expect(near.x).toBeCloseTo(b.x, 0);
    expect(near.scale).toBeCloseTo(b.scale, 2);
    expect(interpolateCamera(a, b, 0.5).scale).toBeCloseTo(Math.sqrt(0.2 * 1.6));
  });
  it('без смены масштаба — прямой сдвиг', () => {
    expect(interpolateCamera(a, { ...a, x: 110 }, 0.5)).toEqual({ scale: 0.2, x: 60, y: 20 });
  });
});

describe('worldToNormalized', () => {
  it('applies an affine calibration and clamps', () => {
    // identity-like calibration for the test only, not a real game mapping
    const c = { ax: 0, bx: 1, cx: 5000, ay: -1, by: 0, cy: 5000 };
    expect(worldToNormalized({ x: 100, y: 200 }, c)).toEqual({ x: 5200, y: 4900 });
    expect(worldToNormalized({ x: -1e6, y: 1e6 }, c)).toEqual({ x: 10000, y: 10000 });
  });
});

describe('refitCamera', () => {
  const view = (width: number, height: number) => {
    const size = { width, height };
    return { size, fit: fitCamera(size, 2048, 24) };
  };
  const from = view(940, 726);
  const to = view(1440, 715);

  it('общий план (в т.ч. сдвинутый) → карта снова вписана по центру', () => {
    expect(refitCamera(from.fit, from, to)).toEqual(to.fit);
    expect(refitCamera({ ...from.fit, x: 300 }, from, to)).toEqual(to.fit);
  });

  it('карта приближена → тот же зум в % и тот же центр обзора', () => {
    const cam = { scale: from.fit.scale * 3, x: -500, y: -700 };
    const next = refitCamera(cam, from, to);
    expect(next.scale / to.fit.scale).toBeCloseTo(3);
    const a = screenToCanvas({ x: 470, y: 363 }, cam);
    const b = screenToCanvas({ x: 720, y: 357.5 }, next);
    expect(b.x).toBeCloseTo(a.x);
    expect(b.y).toBeCloseTo(a.y);
  });

  it('поворот экрана (keepScale): видимый масштаб и центр прежние, туда и обратно', () => {
    const cam = { scale: from.fit.scale * 3, x: -500, y: -700 };
    const turned = refitCamera(cam, from, to, null, true);
    expect(turned.scale).toBe(cam.scale);
    const a = screenToCanvas({ x: 470, y: 363 }, cam);
    const b = screenToCanvas({ x: 720, y: 357.5 }, turned);
    expect(b.x).toBeCloseTo(a.x);
    expect(b.y).toBeCloseTo(a.y);
    const back = refitCamera(turned, to, from, null, true);
    expect(back.x).toBeCloseTo(cam.x);
    expect(back.y).toBeCloseTo(cam.y);
  });

  it('keepScale: общий план вписывается заново; если на новом экране карта помещается целиком — тоже', () => {
    expect(refitCamera(from.fit, from, to, null, true)).toEqual(to.fit);
    const big = view(3000, 3000);
    expect(refitCamera({ scale: from.fit.scale * 2, x: 0, y: 0 }, from, big, null, true)).toEqual(big.fit);
  });

  it('смена экрана во время перелёта → вид на цель перелёта, а не на промежуточный кадр', () => {
    const spot = { x: 600, y: 900 };
    const near = (v: typeof from) => focusCamera(spot, v.size, v.fit.scale * 8);
    for (const [a, b] of [[from, to], [to, from]] as const) {
      // к общему плану
      expect(refitCamera(interpolateCamera(near(a), a.fit, 0.5), a, b, a.fit)).toEqual(b.fit);
      // к локации
      const cam = refitCamera(interpolateCamera(a.fit, near(a), 0.5), a, b, near(a));
      expect(cam.scale).toBeCloseTo(near(b).scale);
      expect(cam.x).toBeCloseTo(near(b).x);
      expect(cam.y).toBeCloseTo(near(b).y);
    }
  });
});
