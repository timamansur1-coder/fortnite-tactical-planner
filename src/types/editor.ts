import type { MapObjectType } from './map';

export type EditorTool = 'select' | 'route' | 'zone' | 'annotation' | 'storm' | 'bus';

/** Слои левой панели: POI и категории объектов карты + слои стратегии. */
export type LayerId = 'poi' | MapObjectType | 'zones' | 'storm' | 'bus' | 'routes' | 'annotations' | 'transitions';

export type LayerVisibility = Record<LayerId, boolean>;

/** Выделенный тактический элемент активного этапа (для игрока id = playerId). */
export interface TacticalSelection {
  kind: 'player' | 'route' | 'zone' | 'annotation' | 'storm' | 'bus';
  id: string;
}
