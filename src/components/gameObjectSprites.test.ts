import { describe, expect, it } from 'vitest';
import { hitRadiusPx, objectLod, spriteKind } from './gameObjectSprites';

describe('objectLod', () => {
  it('точки 5–7 px на общем плане', () => {
    for (const z of [50, 100, 119]) {
      const l = objectLod(z);
      expect(l.sprite).toBe(false);
      expect(l.size).toBeGreaterThanOrEqual(5);
      expect(l.size).toBeLessThanOrEqual(7);
    }
  });
  it('спрайты 14–18 px на 120–220% и 20–24 px дальше', () => {
    expect(objectLod(120)).toEqual({ sprite: true, size: 14 });
    expect(objectLod(220).size).toBe(18);
    expect(objectLod(221).size).toBeGreaterThanOrEqual(20);
    expect(objectLod(1600).size).toBe(24);
  });
  it('зона попадания не меньше 8 px и больше маркера', () => {
    expect(hitRadiusPx(5)).toBe(8);
    expect(hitRadiusPx(24)).toBe(15);
  });
});

describe('spriteKind', () => {
  it('редкий сундук — по подписи, остальное — по типу', () => {
    expect(spriteKind({ type: 'chest', label: 'Редкий сундук' })).toBe('chest_rare');
    expect(spriteKind({ type: 'chest' })).toBe('chest');
    expect(spriteKind({ type: 'vehicle', label: 'Редкий сундук' })).toBe('vehicle');
  });
});
