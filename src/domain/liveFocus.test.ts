import { describe, expect, it } from 'vitest';
import { emptySnapshot } from './strategy';
import { activeFocus } from './liveFocus';

const snap = () => ({
  ...emptySnapshot(),
  stormCircles: [
    { id: 's1', center: { x: 100, y: 100 }, radius: 3000, phase: 1, label: '', color: '#C084FC' },
    { id: 's2', center: { x: 200, y: 200 }, radius: 1500, phase: 2, label: '', color: '#C084FC' },
  ],
  zones: [{ id: 'z1', center: { x: 300, y: 300 }, radius: 400, label: '', color: '#3B82F6', style: 'solid' as const }],
});

describe('activeFocus (Space)', () => {
  it('выделенный элемент важнее остального', () => {
    expect(activeFocus(snap(), { kind: 'storm', id: 's1' })).toEqual({ center: { x: 100, y: 100 }, radius: 3000 });
    expect(activeFocus(snap(), { kind: 'zone', id: 'z1' })).toEqual({ center: { x: 300, y: 300 }, radius: 400 });
  });
  it('без выделения — последний круг шторма, затем зона, затем автобус', () => {
    expect(activeFocus(snap(), null)).toEqual({ center: { x: 200, y: 200 }, radius: 1500 });
    expect(activeFocus({ ...snap(), stormCircles: [] }, null)).toEqual({ center: { x: 300, y: 300 }, radius: 400 });
    const onlyBus = { ...emptySnapshot(), busPath: { start: { x: 0, y: 0 }, end: { x: 1001, y: 400 }, showCorridor: true } };
    expect(activeFocus(onlyBus, null)).toEqual({ center: { x: 501, y: 200 } });
  });
  it('пустой этап и несуществующее выделение — null / запасной вариант', () => {
    expect(activeFocus(emptySnapshot(), null)).toBeNull();
    expect(activeFocus(emptySnapshot(), { kind: 'storm', id: 'nope' })).toBeNull();
    expect(activeFocus(snap(), { kind: 'storm', id: 'nope' })?.radius).toBe(1500);
  });
});
