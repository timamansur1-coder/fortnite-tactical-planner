import { create } from 'zustand';
import type {
  AnnotationCategory,
  ControlZone,
  EditorTool,
  GameMode,
  LayerVisibility,
  LineStyle,
  LootModes,
  MapAnnotation,
  MapObjectType,
  NormalizedPoint,
  Player,
  Route,
  RouteKind,
  StageId,
  StormCircle,
  Strategy,
  StrategyStatus,
  TacticalSelection,
} from '../types';
import { createEmptyStrategy, resizePlayers } from '../domain/strategy';
import * as edit from '../domain/stageEdit';
import * as timeline from '../domain/timeline';
import { DEFAULT_ZONE_RADIUS, STORM_COLORS, STORM_LABELS } from '../domain/constants';
import { nextLootMode, parseLootModes } from '../domain/lootVisibility';
import { stormRadiusFor } from './useStormPhasesStore';
import { emptyHistory, record, redo as redoHistory, undo as undoHistory, type History } from '../domain/history';
import { newId } from '../utils/newId';

export interface RouteSettings {
  /** null — командный маршрут. */
  playerId: string | null;
  kind: RouteKind;
  style: LineStyle;
}

export interface ZoneSettings {
  radius: number;
  style: LineStyle;
}

/** Настройки нового круга шторма: номер зоны (радиус берётся из пресета), подпись, цвет. */
export interface StormSettings {
  phase: number;
  label: string;
  color: string;
}

const DEFAULT_ZONE_COLOR = '#A855F7';

const LOOT_MODES_KEY = 'ftp:loot-modes';

// localStorage, а не IndexedDB: читается синхронно, до первого кадра карты. Недоступно — работаем без сохранения.
function loadLootModes(): LootModes {
  try {
    return parseLootModes(localStorage.getItem(LOOT_MODES_KEY));
  } catch {
    return parseLootModes(null);
  }
}
function saveLootModes(modes: LootModes): void {
  try {
    localStorage.setItem(LOOT_MODES_KEY, JSON.stringify(modes));
  } catch {
    // выбор действует до закрытия вкладки
  }
}

/** Шаг истории: стратегия и этап, на котором была правка (undo/redo переключают на него). */
export interface HistoryEntry {
  strategy: Strategy;
  stage: StageId;
}

interface EditorState {
  strategy: Strategy;
  activeStage: StageId;
  activeTool: EditorTool;
  layers: LayerVisibility;
  /** Показ объектов карты по типам; переживает перезагрузку. */
  lootModes: LootModes;
  authoringMode: boolean;
  /** Live Match Mode: свёрнутые панели, крупные кнопки этапов и инструментов — для игры на втором мониторе/планшете. */
  liveMode: boolean;
  setLiveMode: (on: boolean) => void;
  /** Тип объекта, который добавляет клик в режиме разметки. */
  authoringType: MapObjectType;
  selectedObjectId: string | null;
  /** Выделенный тактический элемент активного этапа. */
  selection: TacticalSelection | null;
  /** Точки строящегося маршрута (инструмент Route). */
  routeDraft: NormalizedPoint[] | null;
  routeSettings: RouteSettings;
  zoneSettings: ZoneSettings;
  stormSettings: StormSettings;
  /** Показывать прогноз следующей зоны (не сохраняется в стратегию). */
  forecastOn: boolean;
  setForecastOn: (on: boolean) => void;
  annotationCategory: AnnotationCategory;
  /** Центр видимой области карты — туда ставится игрок кнопкой «На карту». */
  viewCenter: NormalizedPoint;
  /** История правок открытой стратегии (Undo/Redo), сбрасывается при открытии другой стратегии. */
  history: History<HistoryEntry>;
  /** Запрос камере: центрировать точку с приближением (nonce — повторный выбор той же точки). */
  focusRequest: { point: NormalizedPoint; nonce: number } | null;
  focusOn: (point: NormalizedPoint) => void;
  undo: () => void;
  redo: () => void;

  /** Открыть стратегию: первый этап, без выделения и черновика. Хранение — useStrategyLibraryStore. */
  loadStrategy: (s: Strategy) => void;
  setName: (name: string) => void;
  setStatus: (status: StrategyStatus) => void;
  setMode: (mode: GameMode) => void;
  updatePlayer: (id: string, patch: Partial<Omit<Player, 'id'>>) => void;
  setActiveStage: (stage: StageId) => void;
  setActiveTool: (tool: EditorTool) => void;
  toggleLayer: (layer: keyof LayerVisibility) => void;
  /** авто → всегда → скрыт → авто. */
  cycleLootMode: (type: MapObjectType) => void;
  setAuthoringMode: (on: boolean) => void;
  setAuthoringType: (type: MapObjectType) => void;
  selectObject: (id: string | null) => void;

  select: (sel: TacticalSelection | null) => void;
  setViewCenter: (p: NormalizedPoint) => void;
  setRouteSettings: (patch: Partial<RouteSettings>) => void;
  setZoneSettings: (patch: Partial<ZoneSettings>) => void;
  setStormSettings: (patch: Partial<StormSettings>) => void;
  setAnnotationCategory: (c: AnnotationCategory) => void;

  placePlayer: (playerId: string, position: NormalizedPoint) => void;
  removePlacement: (playerId: string) => void;
  setPlacementAction: (playerId: string, actionLabel: string) => void;
  setPhaseNotes: (notes: string) => void;
  /** Заменить позиции игроков активного этапа копией предыдущего. */
  copyPlacementsFromPrevious: () => void;
  /** Заменить всё на карте активного этапа копией предыдущего (новые id). */
  copyWholePhaseFromPrevious: () => void;
  appendRoutePoint: (p: NormalizedPoint) => void;
  /** minDist — минимальное расстояние между точками (ед. сетки). Возвращает id маршрута или null. */
  finishRoute: (minDist: number) => string | null;
  cancelRoute: () => void;
  updateRoute: (id: string, patch: Partial<Omit<Route, 'id'>>) => void;
  addZone: (center: NormalizedPoint, radius: number) => string;
  updateZone: (id: string, patch: Partial<Omit<ControlZone, 'id'>>) => void;
  moveRoutePoint: (id: string, index: number, p: NormalizedPoint) => void;
  insertRoutePoint: (id: string, index: number, p: NormalizedPoint) => void;
  removeRoutePoint: (id: string, index: number) => void;
  /** Круг шторма с радиусом пресета выбранной зоны. */
  addStorm: (center: NormalizedPoint) => string;
  updateStorm: (id: string, patch: Partial<Omit<StormCircle, 'id'>>) => void;
  addAnnotation: (position: NormalizedPoint) => string;
  updateAnnotation: (id: string, patch: Partial<Omit<MapAnnotation, 'id'>>) => void;
  deleteSelection: () => void;
  /** Первая точка строящегося пути автобуса (инструмент Bus Path, 2 клика). */
  busDraft: NormalizedPoint | null;
  /** Клик инструмента Bus Path: 1-й — вход, 2-й — выход (пересоздаёт путь). minDist — минимальная длина (ед. сетки). Возвращает true, если путь задан. */
  clickBus: (p: NormalizedPoint, minDist: number) => boolean;
  moveBusPoint: (which: 'start' | 'end', p: NormalizedPoint) => void;
  reverseBus: () => void;
  setBusCorridor: (show: boolean) => void;
  clearBus: () => void;
}

const touch = (s: Strategy, patch: Partial<Strategy>): Strategy => ({ ...s, ...patch, updatedAt: Date.now() });

/**
 * Единая точка записи правок стратегии: кладёт состояние до правки в историю.
 * key — правки с одним ключом подряд (набор текста, перетаскивание) объединяются в один шаг.
 */
function commit(st: EditorState, strategy: Strategy, key: string | null = null): Partial<EditorState> {
  if (strategy === st.strategy) return {};
  return { strategy, history: record(st.history, { strategy: st.strategy, stage: st.activeStage }, key, Date.now()) };
}

/** Применить шаг истории. Владелец нового маршрута сбрасывается, если в восстановленном составе его нет. */
function restore(st: EditorState, history: History<HistoryEntry>, entry: HistoryEntry): Partial<EditorState> {
  const owner = st.routeSettings.playerId;
  const ownerAlive = owner === null || entry.strategy.players.some((p) => p.id === owner);
  return {
    history,
    strategy: entry.strategy,
    activeStage: entry.stage,
    selection: null,
    routeDraft: null,
    busDraft: null,
    routeSettings: ownerAlive ? st.routeSettings : { ...st.routeSettings, playerId: null },
  };
}

export const useEditorStore = create<EditorState>()((set, get) => ({
  strategy: createEmptyStrategy(),
  activeStage: 'landing',
  activeTool: 'select',
  layers: {
    poi: true,
    zones: true,
    storm: true,
    bus: true,
    routes: true,
    annotations: true,
    transitions: true,
  },
  lootModes: loadLootModes(),
  authoringMode: false,
  liveMode: false,
  setLiveMode: (liveMode) => set(liveMode ? { liveMode, authoringMode: false, selectedObjectId: null } : { liveMode }),
  authoringType: 'chest',
  selectedObjectId: null,
  selection: null,
  routeDraft: null,
  busDraft: null,
  routeSettings: { playerId: null, kind: 'rotation', style: 'solid' },
  zoneSettings: { radius: DEFAULT_ZONE_RADIUS, style: 'dashed' },
  stormSettings: { phase: 1, label: STORM_LABELS[0], color: STORM_COLORS[0] },
  forecastOn: false,
  setForecastOn: (forecastOn) => set({ forecastOn }),
  annotationCategory: 'info',
  viewCenter: { x: 5000, y: 5000 },
  history: emptyHistory(),
  focusRequest: null,
  focusOn: (point) => set((st) => ({ focusRequest: { point, nonce: (st.focusRequest?.nonce ?? 0) + 1 } })),

  // Undo/redo возвращают и этап правки: изменение не отменяется «вслепую» на невидимом этапе.
  undo: () =>
    set((st) => {
      const target = st.history.past[st.history.past.length - 1];
      const r = target && undoHistory(st.history, { strategy: st.strategy, stage: target.stage });
      return r ? restore(st, r.history, r.value) : {};
    }),
  redo: () =>
    set((st) => {
      const target = st.history.future[0];
      const r = target && redoHistory(st.history, { strategy: st.strategy, stage: target.stage });
      return r ? restore(st, r.history, r.value) : {};
    }),

  loadStrategy: (strategy) =>
    set((st) => ({
      strategy,
      history: emptyHistory(),
      activeStage: 'landing',
      selection: null,
      routeDraft: null,
      busDraft: null,
      routeSettings: { ...st.routeSettings, playerId: null },
    })),
  setStatus: (status) => set((st) => commit(st, touch(st.strategy, { status }))),
  setName: (name) => set((st) => commit(st, touch(st.strategy, { name }), 'name')),
  setMode: (mode) =>
    set((st) => {
      const players = resizePlayers(st.strategy.players, mode);
      const strategy = edit.pruneMissingPlayers(touch(st.strategy, { mode, players }));
      const alive = (id: string | null) => id === null || players.some((p) => p.id === id);
      return {
        ...commit(st, strategy),
        routeSettings: alive(st.routeSettings.playerId) ? st.routeSettings : { ...st.routeSettings, playerId: null },
        selection: st.selection?.kind === 'player' && !alive(st.selection.id) ? null : st.selection,
      };
    }),
  updatePlayer: (id, patch) =>
    set((st) =>
      commit(
        st,
        touch(st.strategy, { players: st.strategy.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) }),
        `player:${id}:${Object.keys(patch).join()}`,
      ),
    ),
  // Смена этапа/инструмента сбрасывает выделение и черновик: они относятся к прежнему контексту.
  setActiveStage: (activeStage) => set({ activeStage, selection: null, routeDraft: null, busDraft: null }),
  setActiveTool: (activeTool) => set({ activeTool, selection: null, routeDraft: null, busDraft: null }),
  toggleLayer: (layer) => set((st) => ({ layers: { ...st.layers, [layer]: !st.layers[layer] } })),
  cycleLootMode: (type) => {
    const lootModes = { ...get().lootModes, [type]: nextLootMode(get().lootModes[type]) };
    set({ lootModes });
    saveLootModes(lootModes);
  },
  // Разметка и тактика не пересекаются: вход в разметку снимает тактическое выделение, выход — выделение объекта.
  setAuthoringMode: (authoringMode) =>
    set(authoringMode ? { authoringMode, selection: null, routeDraft: null, busDraft: null } : { authoringMode, selectedObjectId: null }),
  setAuthoringType: (authoringType) => set({ authoringType }),
  selectObject: (selectedObjectId) => set({ selectedObjectId }),

  select: (selection) => set({ selection }),
  setViewCenter: (viewCenter) => set({ viewCenter }),
  setRouteSettings: (patch) => set((st) => ({ routeSettings: { ...st.routeSettings, ...patch } })),
  setZoneSettings: (patch) =>
    set((st) => ({ zoneSettings: { ...st.zoneSettings, ...patch, radius: edit.clampRadius(patch.radius ?? st.zoneSettings.radius) } })),
  setStormSettings: (patch) => set((st) => ({ stormSettings: { ...st.stormSettings, ...patch } })),
  setAnnotationCategory: (annotationCategory) => set({ annotationCategory }),

  placePlayer: (playerId, position) =>
    set((st) => commit(st, edit.placePlayer(st.strategy, st.activeStage, playerId, position), `place:${playerId}`)),
  removePlacement: (playerId) =>
    set((st) => ({
      ...commit(st, edit.removePlacement(st.strategy, st.activeStage, playerId)),
      selection: st.selection?.kind === 'player' && st.selection.id === playerId ? null : st.selection,
    })),
  setPlacementAction: (playerId, actionLabel) =>
    set((st) => commit(st, edit.setPlacementAction(st.strategy, st.activeStage, playerId, actionLabel), `action:${playerId}`)),
  setPhaseNotes: (notes) => set((st) => commit(st, timeline.setPhaseNotes(st.strategy, st.activeStage, notes), `notes:${st.activeStage}`)),
  // копирование заменяет содержимое этапа: выделение и черновик могли ссылаться на старые элементы
  copyPlacementsFromPrevious: () =>
    set((st) => ({
      ...commit(st, timeline.copyPlacementsFromPreviousPhase(st.strategy, st.activeStage)),
      selection: null,
      routeDraft: null,
    })),
  copyWholePhaseFromPrevious: () =>
    set((st) => ({
      ...commit(st, timeline.copyWholePhaseFromPrevious(st.strategy, st.activeStage, newId)),
      selection: null,
      routeDraft: null,
    })),
  appendRoutePoint: (p) => set((st) => ({ routeDraft: [...(st.routeDraft ?? []), p] })),
  finishRoute: (minDist) => {
    const st = get();
    const points = st.routeDraft ? edit.finalizeRoutePoints(st.routeDraft, minDist) : null;
    if (!points) {
      set({ routeDraft: null });
      return null;
    }
    const route: Route = { id: newId(), points, smooth: false, ...st.routeSettings };
    set({ ...commit(st, edit.addRoute(st.strategy, st.activeStage, route)), routeDraft: null });
    return route.id;
  },
  cancelRoute: () => set({ routeDraft: null }),
  updateRoute: (id, patch) => set((st) => commit(st, edit.updateRoute(st.strategy, st.activeStage, id, patch))),
  moveRoutePoint: (id, index, p) =>
    set((st) => commit(st, edit.moveRoutePoint(st.strategy, st.activeStage, id, index, p), `routept:${id}:${index}`)),
  insertRoutePoint: (id, index, p) => set((st) => commit(st, edit.insertRoutePoint(st.strategy, st.activeStage, id, index, p))),
  removeRoutePoint: (id, index) => set((st) => commit(st, edit.removeRoutePoint(st.strategy, st.activeStage, id, index))),
  addStorm: (center) => {
    const st = get();
    const { phase, label, color } = st.stormSettings;
    const radius = stormRadiusFor(phase) ?? DEFAULT_ZONE_RADIUS;
    const circle: StormCircle = { id: newId(), center, radius, phase, label, color };
    set(commit(st, edit.addStorm(st.strategy, st.activeStage, circle)));
    return circle.id;
  },
  updateStorm: (id, patch) =>
    set((st) => commit(st, edit.updateStorm(st.strategy, st.activeStage, id, patch), `storm:${id}:${Object.keys(patch).join()}`)),
  addZone: (center, radius) => {
    const st = get();
    const zone: ControlZone = {
      id: newId(),
      center,
      radius,
      label: '',
      color: DEFAULT_ZONE_COLOR,
      style: st.zoneSettings.style,
    };
    set(commit(st, edit.addZone(st.strategy, st.activeStage, zone)));
    return zone.id;
  },
  updateZone: (id, patch) => set((st) => commit(st, edit.updateZone(st.strategy, st.activeStage, id, patch), `zone:${id}:${Object.keys(patch).join()}`)),
  addAnnotation: (position) => {
    const st = get();
    const note: MapAnnotation = { id: newId(), position, text: '', category: st.annotationCategory };
    set(commit(st, edit.addAnnotation(st.strategy, st.activeStage, note)));
    return note.id;
  },
  updateAnnotation: (id, patch) =>
    set((st) => commit(st, edit.updateAnnotation(st.strategy, st.activeStage, id, patch), `annotation:${id}:${Object.keys(patch).join()}`)),
  clickBus: (p, minDist) => {
    const st = get();
    const a = st.busDraft;
    if (!a) {
      set({ busDraft: p });
      return false;
    }
    if (Math.hypot(p.x - a.x, p.y - a.y) < minDist) return false; // второй клик почти там же — ждём другую точку
    const keep = st.strategy.stages[st.activeStage].busPath?.showCorridor ?? true;
    set({ ...commit(st, edit.setBusPath(st.strategy, st.activeStage, { start: a, end: p, showCorridor: keep })), busDraft: null, selection: { kind: 'bus', id: 'bus' } });
    return true;
  },
  moveBusPoint: (which, p) => set((st) => commit(st, edit.moveBusPoint(st.strategy, st.activeStage, which, p), `bus:${which}`)),
  reverseBus: () => set((st) => commit(st, edit.reverseBusPath(st.strategy, st.activeStage))),
  setBusCorridor: (show) => set((st) => commit(st, edit.setBusCorridor(st.strategy, st.activeStage, show))),
  clearBus: () => set((st) => ({ ...commit(st, edit.setBusPath(st.strategy, st.activeStage, null)), selection: st.selection?.kind === 'bus' ? null : st.selection })),
  deleteSelection: () =>
    set((st) => {
      const sel = st.selection;
      if (!sel) return {};
      const s = st.strategy;
      const stage = st.activeStage;
      const strategy =
        sel.kind === 'player'
          ? edit.removePlacement(s, stage, sel.id)
          : sel.kind === 'route'
            ? edit.removeRoute(s, stage, sel.id)
            : sel.kind === 'zone'
              ? edit.removeZone(s, stage, sel.id)
              : sel.kind === 'storm'
                ? edit.removeStorm(s, stage, sel.id)
                : sel.kind === 'bus'
                  ? edit.setBusPath(s, stage, null)
                  : edit.removeAnnotation(s, stage, sel.id);
      return { ...commit(st, strategy), selection: null };
    }),
}));
