import { describe, expect, it } from 'vitest';
import { POI_CALIBRATION, POI_CALIBRATION_REF } from '../config/mapConfig';
import { calibratePois } from './pois';
import { canvasToScreen, focusCamera, normalizedToCanvas, worldToNormalized } from '../utils/coordinates';
import { useEditorStore } from '../store/useEditorStore';
import type { ApiPoi } from '../types';

/**
 * Опорные POI: мировые координаты из /v1/map (2026-12-07) и центр подписи на images.pois (px текстуры 2048),
 * переведённый в сетку: n = px * 10000 / 2048. Допуск 15 ед. сетки ≈ 3 px текстуры.
 */
const REF: { name: string; world: { x: number; y: number }; px: { x: number; y: number } }[] = [
  { name: 'Signal Summit (север)', world: { x: 1017, y: -113174 }, px: { x: 984, y: 270 } },
  { name: 'Flaming Fields (запад)', world: { x: -97160, y: 10339 }, px: { x: 335, y: 1085 } },
  { name: 'Wallside Watch (восток)', world: { x: 76610, y: -13642 }, px: { x: 1482, y: 926 } },
  { name: 'Bluebell Bluffs (юг)', world: { x: -42382, y: 85169 }, px: { x: 696, y: 1579 } },
  // не участвовали в подборе формулы
  { name: 'Hungry Heights (центр)', world: { x: -42478, y: 23759 }, px: { x: 696, y: 1173 } },
  { name: 'Biters Bay', world: { x: -85578, y: -72993 }, px: { x: 411, y: 534 } },
  { name: "Pitcher's Pit", world: { x: 20981, y: 43212 }, px: { x: 1116, y: 1303 } },
];

describe('калибровка POI', () => {
  it('включена и привязана к карте калибровки', () => {
    expect(POI_CALIBRATION).not.toBeNull();
    expect(POI_CALIBRATION_REF?.calibration).toBe(POI_CALIBRATION);
    expect(POI_CALIBRATION_REF?.signature).toMatch(/^[0-9a-f]{8}$/);
  });

  it.each(REF)('$name попадает в свою подпись на карте API', ({ world, px }) => {
    const n = worldToNormalized(world, POI_CALIBRATION!);
    expect(Math.abs(n.x - (px.x * 10000) / 2048)).toBeLessThanOrEqual(15);
    expect(Math.abs(n.y - (px.y * 10000) / 2048)).toBeLessThanOrEqual(15);
    expect(Number.isInteger(n.x) && Number.isInteger(n.y)).toBe(true);
  });
});

describe('calibratePois', () => {
  const api: ApiPoi[] = [
    { id: 'Athena.Location.UnNamedPOI.Landmark.24', name: 'Infinity Vault', world: { x: 0, y: 0, z: 0 } },
    { id: 'Athena.Location.POI.Generic.10', name: 'Signal Summit', world: { x: 1017, y: -113174, z: 0 } },
    { id: 'Athena.Location.UnNamedPOI.Landmark.25', name: 'Infinity Vault', world: { x: 10, y: 10, z: 0 } },
  ];

  it('крупные POI первыми, у повторяющихся названий — номер, подписи уникальны', () => {
    const out = calibratePois(api, POI_CALIBRATION!);
    expect(out.map((p) => [p.label, p.major])).toEqual([
      ['Signal Summit', true],
      ['Infinity Vault #1', false],
      ['Infinity Vault #2', false],
    ]);
    expect(new Set(out.map((p) => p.id)).size).toBe(3);
    expect(out[1]?.position).toEqual(worldToNormalized({ x: 0, y: 0 }, POI_CALIBRATION!));
  });
});

describe('focusCamera / переход к POI', () => {
  it('ставит точку в центр окна с заданным масштабом', () => {
    const viewport = { width: 1200, height: 800 };
    const p = normalizedToCanvas({ x: 2500, y: 7500 }, 2048);
    const cam = focusCamera(p, viewport, 1.25);
    expect(cam.scale).toBe(1.25);
    expect(canvasToScreen(p, cam)).toEqual({ x: 600, y: 400 });
  });

  it('focusOn кладёт запрос камере; повтор той же точки — новый запрос', () => {
    const ed = useEditorStore.getState;
    ed().focusOn({ x: 100, y: 200 });
    const first = ed().focusRequest;
    ed().focusOn({ x: 100, y: 200 });
    expect(ed().focusRequest?.point).toEqual({ x: 100, y: 200 });
    expect(ed().focusRequest).not.toBe(first);
    expect(ed().focusRequest!.nonce).toBe(first!.nonce + 1);
  });
});
