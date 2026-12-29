import { describe, expect, it } from 'vitest';
import { LOOT_ICON_ZOOM } from '../domain/lootVisibility';
import { DOT_SHAPE, hitRadiusPx, objectLod, spriteKind } from './gameObjectSprites';

describe('objectLod', () => {
  it('до порога — маленькие точки, с порога — значки', () => {
    for (const z of [50, 100, 250, LOOT_ICON_ZOOM - 1]) {
      const l = objectLod(z);
      expect(l.sprite).toBe(false);
      expect(l.size).toBeGreaterThanOrEqual(6);
      expect(l.size).toBeLessThanOrEqual(9);
    }
    expect(objectLod(LOOT_ICON_ZOOM)).toEqual({ sprite: true, size: 16 });
    expect(objectLod(1600).size).toBe(20);
  });
  it('у каждого вида своя форма точки', () => {
    const forms = Object.values(DOT_SHAPE).map((s) => JSON.stringify(s));
    expect(new Set(forms).size).toBe(forms.length);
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
