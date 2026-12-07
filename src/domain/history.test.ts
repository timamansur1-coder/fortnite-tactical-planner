import { describe, expect, it } from 'vitest';
import { COALESCE_MS, HISTORY_LIMIT, emptyHistory, record, redo, undo } from './history';

describe('history', () => {
  it('undo/redo проходят по шагам в обе стороны', () => {
    let h = emptyHistory<number>();
    h = record(h, 0, null, 0); // 0 → 1
    h = record(h, 1, null, 10); // 1 → 2
    const u1 = undo(h, 2);
    expect(u1?.value).toBe(1);
    const u2 = undo(u1!.history, 1);
    expect(u2?.value).toBe(0);
    expect(undo(u2!.history, 0)).toBeNull();
    const r1 = redo(u2!.history, 0);
    expect(r1?.value).toBe(1);
    const r2 = redo(r1!.history, 1);
    expect(r2?.value).toBe(2);
    expect(redo(r2!.history, 2)).toBeNull();
  });

  it('новая правка очищает future', () => {
    let h = record(emptyHistory<number>(), 0, null, 0);
    h = undo(h, 1)!.history;
    expect(h.future).toEqual([1]);
    h = record(h, 0, null, 100);
    expect(h.future).toEqual([]);
  });

  it(`хранит не больше ${HISTORY_LIMIT} шагов, отбрасывая самые старые`, () => {
    let h = emptyHistory<number>();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) h = record(h, i, null, i * 10_000);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(5);
    let steps = 0;
    for (let r = undo(h, -1); r; r = undo(r.history, r.value)) steps++;
    expect(steps).toBe(HISTORY_LIMIT);
  });

  it('redo тоже соблюдает лимит past', () => {
    const h = { past: Array.from({ length: HISTORY_LIMIT }, (_, i) => i), future: [99], lastKey: null, lastAt: 0 };
    const r = redo(h, 50)!;
    expect(r.history.past).toHaveLength(HISTORY_LIMIT);
    expect(r.history.past[HISTORY_LIMIT - 1]).toBe(50);
  });

  it('быстрые правки с одним ключом — один шаг, с исходным состоянием до серии', () => {
    let h = record(emptyHistory<string>(), '', 'name', 0);
    h = record(h, 'a', 'name', 300);
    h = record(h, 'ab', 'name', 600);
    expect(h.past).toEqual(['']);
    // пауза дольше окна — новый шаг
    h = record(h, 'abc', 'name', 600 + COALESCE_MS + 1);
    expect(h.past).toEqual(['', 'abc']);
    // другой ключ — новый шаг сразу
    h = record(h, 'abcd', 'notes', 600 + COALESCE_MS + 2);
    expect(h.past).toHaveLength(3);
  });

  it('ключ null никогда не объединяется; после undo серия начинается заново', () => {
    let h = record(emptyHistory<number>(), 0, null, 0);
    h = record(h, 1, null, 1);
    expect(h.past).toEqual([0, 1]);
    let k = record(emptyHistory<number>(), 0, 'drag', 0);
    k = undo(k, 1)!.history;
    k = record(k, 0, 'drag', 5);
    expect(k.past).toEqual([0]);
    expect(k.lastKey).toBe('drag');
  });
});
