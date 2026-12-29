import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from './newId';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('работает и без crypto.randomUUID (планер открыт по http в домашней сети)', () => {
    const real = globalThis.crypto;
    expect(newId()).toMatch(V4);
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array<ArrayBuffer>) => real.getRandomValues(a) });
    const ids = Array.from({ length: 50 }, newId);
    ids.forEach((id) => expect(id).toMatch(V4));
    expect(new Set(ids).size).toBe(50);
  });
});
