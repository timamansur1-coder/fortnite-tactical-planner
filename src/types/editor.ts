import type { MapObjectType } from './map';

export type EditorTool = 'select' | 'route' | 'zone' | 'annotation' | 'storm' | 'bus';

/** Слои левой панели: POI и категории объектов карты + слои стратегии. */
export type LayerId = 'poi' | MapObjectType | 'zones' | 'storm' | 'bus' | 'routes' | 'annotations' | 'transitions';

/** Слои «включён / выключен»; у объектов карты вместо этого режим лута. */
export type LayerVisibility = Record<Exclude<LayerId, MapObjectType>, boolean>;

/** Показ объектов типа: auto — только при приближении, always — всегда, hidden — скрыт. */
export type LootMode = 'auto' | 'always' | 'hidden';
export type LootModes = Record<MapObjectType, LootMode>;

/** Выделенный тактический элемент активного этапа (для игрока id = playerId). */
export interface TacticalSelection {
  kind: 'player' | 'route' | 'zone' | 'annotation' | 'storm' | 'bus';
  id: string;
}
