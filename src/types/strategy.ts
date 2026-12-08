import type { NormalizedPoint } from './map';

export type GameMode = 'solo' | 'duo' | 'trio' | 'squad';

export type PlayerRole = 'IGL' | 'Fragger' | 'Support' | 'Flex';

export interface Player {
  id: string;
  name: string;
  /** CSS-цвет в формате #RRGGBB, им же красятся маршруты игрока. */
  color: string;
  role: PlayerRole;
}

export type StageId =
  | 'landing'
  | 'looting'
  | 'firstRotation'
  | 'midGame'
  | 'engagement'
  | 'endgame';

/** Позиция игрока на конкретном этапе. Игрок без позиции на карте не показан. */
export interface PlayerPlacement {
  playerId: string;
  position: NormalizedPoint;
  /** Задача игрока на этапе, например «лутает север». */
  actionLabel?: string;
}

export type RouteKind = 'landing' | 'loot' | 'rotation';
export type LineStyle = 'solid' | 'dashed';

export interface Route {
  id: string;
  /** null — командный маршрут (цвет TEAM_ROUTE_COLOR), иначе цвет берётся у игрока. */
  playerId: string | null;
  /** Не меньше 2 точек; стрелка на последней. */
  points: NormalizedPoint[];
  kind: RouteKind;
  style: LineStyle;
  /** true — сглаженная кривая, false — ломаная. */
  smooth: boolean;
}

export interface ControlZone {
  id: string;
  center: NormalizedPoint;
  /** Радиус в единицах нормализованной сетки, целое MIN_ZONE_RADIUS..10000. */
  radius: number;
  label: string;
  color: string;
  style: LineStyle;
}

/** Круг зоны шторма (безопасная зона) этапа: номер фазы, центр, радиус в единицах сетки. */
export interface StormCircle {
  id: string;
  center: NormalizedPoint;
  /** Целое MIN_ZONE_RADIUS..10000 в единицах сетки. */
  radius: number;
  /** Номер зоны 1..STORM_PHASE_MAX (подпись Z1, Z2…). */
  phase: number;
  /** Например «Текущая зона» / «Следующая зона». */
  label: string;
  color: string;
}

export type AnnotationCategory = 'info' | 'danger' | 'regroup';

export interface MapAnnotation {
  id: string;
  position: NormalizedPoint;
  text: string;
  category: AnnotationCategory;
}

/** Траектория боевого автобуса: точка входа, точка выхода и показ коридора планирования высадки. */
export interface BusPath {
  start: NormalizedPoint;
  end: NormalizedPoint;
  showCorridor: boolean;
}

/** Снимок одного этапа таймлайна. */
export interface StageSnapshot {
  placements: PlayerPlacement[];
  routes: Route[];
  zones: ControlZone[];
  annotations: MapAnnotation[];
  /** Круги зон шторма. В файлах v0.1 поля нет — при чтении подставляется []. */
  stormCircles: StormCircle[];
  /** Путь боевого автобуса (инструмент Bus Path). В файлах до v0.4 поля нет — при чтении подставляется null. */
  busPath: BusPath | null;
  /** «План этапа»: тайминги, условия ротации, задачи команды. */
  notes: string;
}

/** Draft — в работе, Saved — помечена пользователем как готовая. */
export type StrategyStatus = 'draft' | 'saved';

export interface Strategy {
  id: string;
  schemaVersion: 1;
  name: string;
  status: StrategyStatus;
  mode: GameMode;
  players: Player[];
  stages: Record<StageId, StageSnapshot>;
  createdAt: number;
  updatedAt: number;
}

/** Формат файла экспорта/импорта стратегии (.json). */
export interface StrategyFile {
  kind: 'ftp-strategy';
  schemaVersion: 1;
  exportedAt: number;
  strategy: Strategy;
}
