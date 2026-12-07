import type { AnnotationCategory, EditorTool, GameMode, LayerId, PlayerRole, RouteKind, StageId } from '../types';

export const GAME_MODES: { id: GameMode; label: string; players: number }[] = [
  { id: 'solo', label: 'Solo', players: 1 },
  { id: 'duo', label: 'Duo', players: 2 },
  { id: 'trio', label: 'Trio', players: 3 },
  { id: 'squad', label: 'Squad', players: 4 },
];

export const PLAYER_ROLES: PlayerRole[] = ['IGL', 'Fragger', 'Support', 'Flex'];

export const STAGES: { id: StageId; label: string }[] = [
  { id: 'landing', label: 'Landing' },
  { id: 'looting', label: 'Looting' },
  { id: 'firstRotation', label: 'First Rotation' },
  { id: 'midGame', label: 'Mid Game' },
  { id: 'engagement', label: 'Engagement' },
  { id: 'endgame', label: 'Endgame' },
];

export const LAYERS: { id: LayerId; label: string }[] = [
  { id: 'poi', label: 'POI' },
  { id: 'chest', label: 'Сундуки' },
  { id: 'ammo_box', label: 'Ящики с патронами' },
  { id: 'floor_loot', label: 'Напольный лут' },
  { id: 'npc', label: 'NPC' },
  { id: 'vending_machine', label: 'Торговые автоматы' },
  { id: 'vehicle', label: 'Транспорт' },
  { id: 'zones', label: 'Зоны' },
  { id: 'storm', label: 'Зоны шторма' },
  { id: 'routes', label: 'Маршруты' },
  { id: 'annotations', label: 'Заметки' },
  { id: 'transitions', label: 'Переходы с прошл. этапа' },
];

export const TOOLS: { id: EditorTool; label: string }[] = [
  { id: 'select', label: 'Select / Move' },
  { id: 'route', label: 'Route' },
  { id: 'zone', label: 'Zone' },
  { id: 'annotation', label: 'Annotation' },
  { id: 'storm', label: 'Storm' },
];

/** Контрастная тактическая палитра; первые 4 — цвета игроков по умолчанию по слотам. */
export const TACTICAL_COLORS = ['#3B82F6', '#F59E0B', '#10B981', '#EF4444', '#A855F7', '#EC4899', '#06B6D4', '#F5F5F5'] as const;
export const PLAYER_COLORS = TACTICAL_COLORS.slice(0, 4);
export const TEAM_ROUTE_COLOR = '#F5F5F5';

export const ROUTE_KINDS: { id: RouteKind; label: string }[] = [
  { id: 'landing', label: 'Высадка' },
  { id: 'loot', label: 'Лут' },
  { id: 'rotation', label: 'Ротация' },
];

export const ANNOTATION_CATEGORIES: { id: AnnotationCategory; label: string; color: string; glyph: string }[] = [
  { id: 'info', label: 'Инфо', color: '#3B82F6', glyph: 'i' },
  { id: 'danger', label: 'Опасность', color: '#EF4444', glyph: '!' },
  { id: 'regroup', label: 'Сбор', color: '#10B981', glyph: 'R' },
];

/**
 * Пресеты кругов шторма: радиусы в единицах сетки 0..10000.
 * Приблизительные значения из задания пользователя (v0.2), НЕ официальные данные Epic — правьте под сезон.
 */
export const STORM_PRESETS: { phase: number; label: string; radius: number }[] = [
  { phase: 1, label: 'Zone 1', radius: 2200 },
  { phase: 2, label: 'Zone 2', radius: 1650 },
  { phase: 3, label: 'Zone 3', radius: 1200 },
  { phase: 4, label: 'Zone 4', radius: 850 },
  { phase: 5, label: 'Zone 5', radius: 600 },
  { phase: 6, label: 'Zone 6', radius: 420 },
  { phase: 7, label: 'Zone 7 (Moving)', radius: 280 },
  { phase: 8, label: 'Zone 8', radius: 180 },
];
export const STORM_PHASE_MAX = 12;
/** Неоново-фиолетовый и белый — тактическая обводка шторма. */
export const STORM_COLORS = ['#C084FC', '#FFFFFF'] as const;
export const STORM_LABELS = ['Текущая зона', 'Следующая зона'] as const;

/** Радиус зоны по умолчанию и минимум (единицы сетки). */
export const DEFAULT_ZONE_RADIUS = 400;
export const MIN_ZONE_RADIUS = 20;

export function playerCountForMode(mode: GameMode): number {
  const found = GAME_MODES.find((m) => m.id === mode);
  if (!found) throw new Error(`Unknown mode: ${String(mode)}`);
  return found.players;
}

/** Длины текстов: одни и те же для полей ввода и для проверки импортируемых файлов. */
export const TEXT_LIMITS = {
  strategyName: 100,
  playerName: 40,
  actionLabel: 60,
  zoneLabel: 60,
  stormLabel: 40,
  annotationText: 120,
  phaseNotes: 2000,
} as const;
