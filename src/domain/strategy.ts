import type { GameMode, Player, StageId, StageSnapshot, Strategy } from '../types';
import { PLAYER_COLORS, PLAYER_ROLES, STAGES, playerCountForMode } from './constants';
import { newId } from '../utils/newId';

export const emptySnapshot = (): StageSnapshot => ({ placements: [], routes: [], zones: [], annotations: [], stormCircles: [], busPath: null, notes: '' });

function defaultPlayer(index: number): Player {
  return {
    id: newId(),
    name: `Player ${index + 1}`,
    color: PLAYER_COLORS[index % PLAYER_COLORS.length] ?? '#3B82F6',
    role: PLAYER_ROLES[index % PLAYER_ROLES.length] ?? 'Flex',
  };
}

/** Подгоняет состав под режим: лишних убирает с конца, недостающих добавляет. */
export function resizePlayers(players: Player[], mode: GameMode): Player[] {
  const count = playerCountForMode(mode);
  const kept = players.slice(0, count);
  for (let i = kept.length; i < count; i++) kept.push(defaultPlayer(i));
  return kept;
}

export function createEmptyStrategy(mode: GameMode = 'squad', now: number = Date.now()): Strategy {
  const stages = Object.fromEntries(STAGES.map((s) => [s.id, emptySnapshot()])) as Record<
    StageId,
    StageSnapshot
  >;
  return {
    id: newId(),
    schemaVersion: 1,
    name: 'Новая стратегия',
    status: 'draft',
    mode,
    players: resizePlayers([], mode),
    stages,
    createdAt: now,
    updatedAt: now,
  };
}
