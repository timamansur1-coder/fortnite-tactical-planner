import { describe, expect, it } from 'vitest';
import { STAGES, playerCountForMode } from './constants';
import { createEmptyStrategy, resizePlayers } from './strategy';

describe('playerCountForMode', () => {
  it('maps modes to team size', () => {
    expect(playerCountForMode('solo')).toBe(1);
    expect(playerCountForMode('duo')).toBe(2);
    expect(playerCountForMode('trio')).toBe(3);
    expect(playerCountForMode('squad')).toBe(4);
  });
});

describe('STAGES', () => {
  it('keeps timeline order', () => {
    expect(STAGES.map((s) => s.id)).toEqual([
      'landing', 'looting', 'firstRotation', 'midGame', 'engagement', 'endgame',
    ]);
  });
});

describe('resizePlayers', () => {
  it('keeps existing players when shrinking and growing', () => {
    const squad = resizePlayers([], 'squad');
    const duo = resizePlayers(squad, 'duo');
    expect(duo).toEqual(squad.slice(0, 2));
    const trio = resizePlayers(duo, 'trio');
    expect(trio.slice(0, 2)).toEqual(duo);
    expect(trio).toHaveLength(3);
  });
});

describe('createEmptyStrategy', () => {
  it('creates an empty snapshot for every stage', () => {
    const s = createEmptyStrategy('trio', 1);
    expect(s.players).toHaveLength(3);
    expect(Object.keys(s.stages)).toEqual(STAGES.map((st) => st.id));
    expect(s.stages.landing).toEqual({ placements: [], routes: [], zones: [], annotations: [], stormCircles: [], busPath: null, notes: '' });
  });
});
