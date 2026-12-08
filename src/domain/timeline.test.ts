import { describe, expect, it } from 'vitest';
import type { Strategy } from '../types';
import { createEmptyStrategy } from './strategy';
import { addAnnotation, addRoute, addZone, placePlayer, setPlacementAction } from './stageEdit';
import {
  canCopyFromPrevious,
  copyPlacementsFromPreviousPhase,
  copyWholePhaseFromPrevious,
  ghostTrails,
  hasMapContent,
  nextStage,
  phaseSummary,
  previousStage,
  setPhaseNotes,
  stageIndex,
} from './timeline';

const pid = (s: Strategy, i: number): string => {
  const p = s.players[i];
  if (!p) throw new Error('no player');
  return p.id;
};

/** Landing: 2 игрока (у первого задача), маршрут, зона, заметка; Looting: свой план. */
function filled(): Strategy {
  let s = createEmptyStrategy('squad', 0);
  s = placePlayer(s, 'landing', pid(s, 0), { x: 1000, y: 1000 });
  s = setPlacementAction(s, 'landing', pid(s, 0), 'лутает север');
  s = placePlayer(s, 'landing', pid(s, 1), { x: 2000, y: 2000 });
  s = addRoute(s, 'landing', { id: 'r1', playerId: null, points: [{ x: 1, y: 1 }, { x: 2, y: 2 }], kind: 'landing', style: 'solid', smooth: false });
  s = addZone(s, 'landing', { id: 'z1', center: { x: 5000, y: 5000 }, radius: 300, label: 'Z', color: '#3B82F6', style: 'solid' });
  s = addAnnotation(s, 'landing', { id: 'a1', position: { x: 9, y: 9 }, text: 'go', category: 'info' });
  s = setPhaseNotes(s, 'looting', 'свой план');
  return s;
}

describe('stage order', () => {
  it('knows previous/next and index for all 6 stages', () => {
    expect(stageIndex('landing')).toBe(0);
    expect(stageIndex('endgame')).toBe(5);
    expect(previousStage('landing')).toBeNull();
    expect(previousStage('looting')).toBe('landing');
    expect(nextStage('midGame')).toBe('engagement');
    expect(nextStage('endgame')).toBeNull();
  });
  it('blocks copying on the first stage only', () => {
    expect(canCopyFromPrevious('landing')).toBe(false);
    expect(canCopyFromPrevious('firstRotation')).toBe(true);
  });
});

describe('copyPlacementsFromPreviousPhase', () => {
  it('copies placements with actionLabel and replaces current ones', () => {
    let s = filled();
    s = placePlayer(s, 'looting', pid(s, 3), { x: 7, y: 7 });
    const out = copyPlacementsFromPreviousPhase(s, 'looting', 5);
    expect(out.stages.looting.placements).toEqual(s.stages.landing.placements);
    expect(out.stages.looting.placements[0]?.actionLabel).toBe('лутает север');
    expect(out.stages.looting.notes).toBe('свой план');
    expect(out.stages.looting.routes).toEqual([]);
    expect(out.updatedAt).toBe(5);
  });
  it('deep-clones: moving on the new stage does not move the previous one', () => {
    const s = copyPlacementsFromPreviousPhase(filled(), 'looting');
    const a = s.stages.landing.placements[0];
    const b = s.stages.looting.placements[0];
    expect(b).not.toBe(a);
    expect(b?.position).not.toBe(a?.position);
    const moved = placePlayer(s, 'looting', pid(s, 0), { x: 4000, y: 4000 });
    expect(moved.stages.landing.placements[0]?.position).toEqual({ x: 1000, y: 1000 });
    expect(moved.stages.looting.placements[0]?.position).toEqual({ x: 4000, y: 4000 });
  });
  it('is a no-op on Landing', () => {
    const s = filled();
    expect(copyPlacementsFromPreviousPhase(s, 'landing')).toBe(s);
  });
});

describe('copyWholePhaseFromPrevious', () => {
  it('copies everything with new unique ids and keeps current notes', () => {
    let n = 0;
    const s = filled();
    const out = copyWholePhaseFromPrevious(s, 'looting', () => `new-${++n}`, 9);
    const snap = out.stages.looting;
    expect(snap.placements).toEqual(s.stages.landing.placements);
    expect(snap.routes.map((r) => r.id)).toEqual(['new-1']);
    expect(snap.zones.map((z) => z.id)).toEqual(['new-2']);
    expect(snap.annotations.map((a) => a.id)).toEqual(['new-3']);
    expect(snap.routes[0]).toMatchObject({ kind: 'landing', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] });
    expect(snap.routes[0]?.points[0]).not.toBe(s.stages.landing.routes[0]?.points[0]);
    expect(snap.zones[0]?.center).not.toBe(s.stages.landing.zones[0]?.center);
    expect(snap.annotations[0]?.position).not.toBe(s.stages.landing.annotations[0]?.position);
    expect(snap.notes).toBe('свой план');
    expect(out.stages.landing.routes[0]?.id).toBe('r1');
  });
  it('is a no-op on Landing', () => {
    const s = filled();
    expect(copyWholePhaseFromPrevious(s, 'landing', () => 'x')).toBe(s);
  });
});

describe('setPhaseNotes', () => {
  it('updates only the given stage', () => {
    const s = setPhaseNotes(filled(), 'midGame', 'выходим по зиплайну', 3);
    expect(s.stages.midGame.notes).toBe('выходим по зиплайну');
    expect(s.stages.looting.notes).toBe('свой план');
    expect(s.updatedAt).toBe(3);
  });
});

describe('summaries', () => {
  it('counts content and ignores placements of players not in the roster', () => {
    const s = filled();
    expect(phaseSummary(s, 'landing')).toEqual({ placed: 2, players: 4, routes: 1, zones: 1, annotations: 1, storms: 0, hasBus: false, hasNotes: false });
    expect(phaseSummary(s, 'looting')).toMatchObject({ placed: 0, hasNotes: true });
    const ghost = placePlayer(s, 'landing', 'gone', { x: 1, y: 1 });
    expect(phaseSummary(ghost, 'landing').placed).toBe(2);
  });
  it('hasMapContent sees any element', () => {
    const s = filled();
    expect(hasMapContent(s.stages.landing)).toBe(true);
    expect(hasMapContent(s.stages.looting)).toBe(false);
    expect(hasMapContent(setPhaseNotes(s, 'midGame', 'x').stages.midGame)).toBe(false);
  });
});

describe('ghostTrails', () => {
  it('links positions of players placed on both stages that moved', () => {
    let s = copyPlacementsFromPreviousPhase(filled(), 'looting');
    expect(ghostTrails(s, 'looting')).toEqual([]); // никто не сдвинулся
    s = placePlayer(s, 'looting', pid(s, 0), { x: 3000, y: 3500 });
    s = placePlayer(s, 'looting', pid(s, 2), { x: 9000, y: 9000 }); // нет на Landing
    expect(ghostTrails(s, 'looting')).toEqual([
      { playerId: pid(s, 0), from: { x: 1000, y: 1000 }, to: { x: 3000, y: 3500 } },
    ]);
  });
  it('is empty on Landing', () => {
    expect(ghostTrails(filled(), 'landing')).toEqual([]);
  });
});

describe('setPlacementAction', () => {
  it('sets and clears the action label', () => {
    let s = filled();
    s = setPlacementAction(s, 'landing', pid(s, 1), 'держит хай');
    expect(s.stages.landing.placements[1]?.actionLabel).toBe('держит хай');
    s = setPlacementAction(s, 'landing', pid(s, 1), '');
    expect(s.stages.landing.placements[1]).not.toHaveProperty('actionLabel');
  });
});
