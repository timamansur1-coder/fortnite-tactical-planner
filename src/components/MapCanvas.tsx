import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Circle, Group, Image as KImage, Layer, Line, Rect, Stage, Text } from 'react-konva';
import type Konva from 'konva';
import { Maximize, X } from 'lucide-react';
import type { EditorTool, MapObjectType, NormalizedPoint } from '../types';
import { MAP_SIZE } from '../config/mapConfig';
import {
  canvasToNormalized,
  canvasToScreen,
  clampScale,
  cullToRect,
  fitCamera,
  focusCamera,
  interpolateCamera,
  isInsideMap,
  normalizedToCanvas,
  refitCamera,
  screenToCanvas,
  viewCenter,
  visibleGridRect,
  zoomAtPoint,
  type Camera,
  type Insets,
  type Size,
} from '../utils/coordinates';
import { useCanvasFonts } from '../hooks/useCanvasFonts';
import { useHtmlImage } from '../hooks/useHtmlImage';
import { useMapPois } from '../hooks/useMapData';
import { LOW_QUERY, MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { useEditorStore } from '../store/useEditorStore';
import { useMapObjectsStore } from '../store/useMapObjectsStore';
import { GameObjectsLayer } from './GameObjectsLayer';
import { ForecastCard, ForecastShapes, type StormDrag } from './StormForecast';
import { drawRank, hitRadiusPx, objectLod } from './gameObjectSprites';
import { TacticalLayer } from './TacticalLayer';
import { BusPathLayer } from './BusPathLayer';
import { TEAM_ROUTE_COLOR } from '../domain/constants';
import { ghostTrails } from '../domain/timeline';
import { getMapStage, registerMapStage } from './mapExport';
import { STAGES, TOOLS } from '../domain/constants';
import { POI_FOCUS_ZOOM, SPOT_FOCUS_ZOOM, activeFocus } from '../domain/liveFocus';
import { labelBox, pickLabel, placeLabels } from '../domain/labelLayout';
import { textWidth } from '../utils/textWidth';
import { isLootVisible } from '../domain/lootVisibility';
import { isControl, isTextEntry } from './keys';
import s from './CanvasArea.module.css';
import l from '../styles/ui.module.css';
import { MapQuickBar } from './MapQuickBar';
import { LootBar } from './LootBar';

const ZOOM_STEP = 1.15;
const MIN_ZOOM = 0.5; // относительно «вписать в экран»
const MAX_ZOOM = 16;
const FIT_PADDING = { desktop: 24, live: 16, mobile: 8 };
/** Место под кнопки поверх карты: на общем плане они не закрывают остров. */
const NO_INSETS: Insets = { top: 0, bottom: 0 };
const MOBILE_INSETS: Insets = { top: 58, bottom: 66 }; // ряд лута сверху, инструменты и Fit снизу
const MOBILE_LIVE_INSETS: Insets = { top: 120, bottom: 196 }; // Live: две строки сверху, панель этапов и инструментов снизу
// телефон на боку: кнопки по бокам, остров между ними
const LOW_INSETS: Insets = { top: 0, bottom: 0, left: 112, right: 144 };
const LOW_LIVE_INSETS: Insets = { top: 0, bottom: 0, left: 160, right: 288 };
const FLIGHT_MS = 350; // перелёт камеры
const GRID_STEP = 1000; // в нормализованных единицах
const SMALL_MARKERS_BELOW = 60; // % зума, ниже которого маркеры уменьшаются
const SMALL_MARKER_FACTOR = 0.6;
const ROUTE_MIN_GAP_PX = 6; // точки маршрута ближе этого (px экрана) считаются одной — двойной клик
const ZONE_DRAG_MIN_PX = 6; // протяжка короче — зона с радиусом по умолчанию
const LANDMARKS_FROM_ZOOM = 1.4; // от «вписать»: мелкие ориентиры подписываются только при приближении
const LABEL_PAD = 2; // поля подложки названия сверху и снизу
const LABEL_PAD_X = 5; // поля подложки по бокам
const POI_HIT_PX = { mouse: 8, touch: 22 }; // радиус нажатия вокруг точки: для пальца зона 44 px
const CLICK_SLOP_PX = 4; // сдвиг мыши больше — это пан, а не клик по POI
const TAP_SLOP_PX = 10; // то же для пальца: он дрожит сильнее мыши
const CULL_MARGIN_PX = 40; // запас вокруг экрана: маркер у края не «моргает» при пане
const CALIBRATION_HINT = {
  exact: 'POI откалиброваны под эту карту: подписи рисуются поверх чистой карты, клик — переход',
  kept: 'Карта в API изменилась после калибровки, но размах POI тот же и все попадают на остров — формула оставлена. Стоит перепроверить по docs/SPEC.md §8',
  off: 'Калибровка не подходит к этой карте (или карты нет) — POI показаны только надписями на картинке API',
} as const;

const SOURCE_LABEL = { network: 'API', cache: 'кэш', fallback: 'офлайн' } as const;

function FallbackGrid() {
  const { mono } = useCanvasFonts();
  const lines = [];
  for (let v = 0; v <= 10000; v += GRID_STEP) {
    const c = normalizedToCanvas({ x: v, y: v }, MAP_SIZE).x;
    const major = v % 5000 === 0;
    const stroke = major ? '#4A5563' : '#30363D';
    lines.push(
      <Line key={`v${v}`} points={[c, 0, c, MAP_SIZE]} stroke={stroke} strokeWidth={1} strokeScaleEnabled={false} />,
      <Line key={`h${v}`} points={[0, c, MAP_SIZE, c]} stroke={stroke} strokeWidth={1} strokeScaleEnabled={false} />,
    );
    if (v < 10000) {
      lines.push(
        <Text key={`tx${v}`} x={c + 8} y={8} text={String(v)} fontFamily={mono} fontSize={44} fill="#8B949E" />,
        <Text key={`ty${v}`} x={8} y={c + 8} text={String(v)} fontFamily={mono} fontSize={44} fill="#8B949E" />,
      );
    }
  }
  return <>{lines}</>;
}

export function MapCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [cam, setCam] = useState<Camera | null>(null);
  const [cursor, setCursor] = useState<NormalizedPoint | null>(null);
  const [panning, setPanning] = useState(false);
  const [overPoi, setOverPoi] = useState(false);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const spaceRef = useRef(false);
  const spaceUsedRef = useRef(false); // Space использовали для пана — по отпусканию зум не сбрасываем
  const camRef = useRef<Camera | null>(null);
  const overCanvasRef = useRef(false);

  const stage = useEditorStore((st) => st.activeStage);
  const tool = useEditorStore((st) => st.activeTool);
  const authoring = useEditorStore((st) => st.authoringMode);
  const layers = useEditorStore((st) => st.layers);
  const lootModes = useEditorStore((st) => st.lootModes);
  const showPoi = layers.poi;
  const authoringType = useEditorStore((st) => st.authoringType);
  const selectedId = useEditorStore((st) => st.selectedObjectId);
  const selectObject = useEditorStore((st) => st.selectObject);
  const allObjects = useMapObjectsStore((st) => st.objects);
  const addObject = useMapObjectsStore((st) => st.addObject);
  const moveObject = useMapObjectsStore((st) => st.moveObject);
  const canDragMarker = useCallback(() => !spaceRef.current, []);

  const strategy = useEditorStore((st) => st.strategy);
  const snapshot = strategy.stages[stage];
  const trails = useMemo(() => (layers.transitions ? ghostTrails(strategy, stage) : []), [layers.transitions, strategy, stage]);
  const selection = useEditorStore((st) => st.selection);
  const select = useEditorStore((st) => st.select);
  const routeDraft = useEditorStore((st) => st.routeDraft);
  const routePlayerId = useEditorStore((st) => st.routeSettings.playerId);
  const placePlayer = useEditorStore((st) => st.placePlayer);
  const updateZone = useEditorStore((st) => st.updateZone);
  const updateAnnotation = useEditorStore((st) => st.updateAnnotation);
  const updateStorm = useEditorStore((st) => st.updateStorm);
  const moveRoutePoint = useEditorStore((st) => st.moveRoutePoint);
  const insertRoutePoint = useEditorStore((st) => st.insertRoutePoint);
  const removeRoutePoint = useEditorStore((st) => st.removeRoutePoint);
  const busDraft = useEditorStore((st) => st.busDraft);
  const moveBusPoint = useEditorStore((st) => st.moveBusPoint);
  const forecastOn = useEditorStore((st) => st.forecastOn);
  const [stormDrag, setStormDrag] = useState<StormDrag>(null);
  const onMoveStorm = useCallback((id: string, center: NormalizedPoint) => {
    updateStorm(id, { center });
    setStormDrag(null);
  }, [updateStorm]);
  const [zoneDraft, setZoneDraft] = useState<{ center: NormalizedPoint; radius: number } | null>(null);
  const draftColor =
    (routePlayerId && strategy.players.find((pl) => pl.id === routePlayerId)?.color) || TEAM_ROUTE_COLOR;
  const onMovePlayer = useCallback((id: string, pos: NormalizedPoint) => placePlayer(id, pos), [placePlayer]);
  const onMoveZone = useCallback((id: string, center: NormalizedPoint) => updateZone(id, { center }), [updateZone]);
  const onMoveAnnotation = useCallback(
    (id: string, position: NormalizedPoint) => updateAnnotation(id, { position }),
    [updateAnnotation],
  );

  const { map, check, pois } = useMapPois();
  // С калибровкой — всегда чистая карта и свои векторные подписи (иначе подписи двоятся с растровыми).
  // Без неё названия POI берём только с официальной картинки API, свои маркеры не рисуем.
  const calibrated = check.calibration !== null;
  const imageUrl = map?.data ? (showPoi && !calibrated ? map.data.imageWithPoisUrl : map.data.imageUrl) : null;
  const { image, status } = useHtmlImage(imageUrl);
  const poiDownRef = useRef<{ x: number; y: number } | null>(null);
  const tapRef = useRef(false); // текущее касание — тап: один палец и почти без сдвига
  const focusOn = useEditorStore((st) => st.focusOn);

  const mobile = useMediaQuery(MOBILE_QUERY);
  const live = useEditorStore((st) => st.liveMode);
  const low = useMediaQuery(LOW_QUERY);
  const insets = !mobile ? NO_INSETS : low ? (live ? LOW_LIVE_INSETS : LOW_INSETS) : live ? MOBILE_LIVE_INSETS : MOBILE_INSETS;
  const padding = FIT_PADDING[mobile ? 'mobile' : live ? 'live' : 'desktop'];
  const { ui: font } = useCanvasFonts();
  const view = useMemo(() => ({ ...size, insets }), [size, insets]);
  const fit = useMemo(() => fitCamera(view, MAP_SIZE, padding), [view, padding]);
  const accent = useMemo(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), []);
  const zoomPct = cam ? Math.round((cam.scale / fit.scale) * 100) : 100;
  // сундуки рисуются поверх остального лута, редкие — поверх обычных
  const ordered = useMemo(() => [...allObjects].sort((a, b) => drawRank(a) - drawRank(b)), [allObjects]);
  const shownLoot = useMemo(
    () => (Object.keys(lootModes) as MapObjectType[]).filter((t) => isLootVisible(lootModes[t], zoomPct, authoring)),
    [lootModes, zoomPct, authoring],
  );
  const objects = useMemo(
    () => ordered.filter((o) => isLootVisible(lootModes[o.type], zoomPct, authoring)),
    [ordered, lootModes, zoomPct, authoring],
  );

  // Названия POI: крупные раньше мелких; каждое появляется с масштаба, где не задевает более важные. Точки крупных видны всегда.
  const poiLabels = useMemo(() => {
    const labels = pois.map((poi) => {
      const text = poi.major ? poi.name.toUpperCase() : poi.name;
      const fontSize = poi.major && !mobile ? 13 : 11;
      const spacing = poi.major ? 0.5 : 0;
      const textW = textWidth(text, `${poi.major ? 'bold ' : ''}${fontSize}px ${font}`, spacing);
      return {
        poi,
        major: poi.major,
        text,
        fontSize,
        spacing,
        w: textW + 2 * LABEL_PAD_X,
        h: fontSize + 2 * LABEL_PAD,
        dot: poi.major ? 6 : 5,
        ...normalizedToCanvas(poi.position, MAP_SIZE),
        from: poi.major ? 0 : fit.scale * LANDMARKS_FROM_ZOOM,
      };
    });
    const places = placeLabels(labels, MAP_SIZE, fit.scale);
    return labels.map((l, i) => ({ ...l, from: places[i]!.from, box: labelBox(l, places[i]!.side) }));
  }, [pois, fit.scale, mobile, font]);
  const camScale = cam?.scale ?? 0;
  /** Точки на экране: у крупных — всегда, название — только если помещается. */
  const shownPois = useMemo(
    () => (showPoi ? poiLabels.filter((l) => l.major || camScale >= l.from).map((l) => ({ ...l, named: camScale >= l.from })) : []),
    [showPoi, poiLabels, camScale],
  );
  const namedPois = useMemo(() => shownPois.filter((l) => l.named), [shownPois]);
  const labelRects = useMemo(
    () => namedPois.map(({ x, y, box }) => ({ ...box, x: x * camScale + box.x, y: y * camScale + box.y })),
    [namedPois, camScale],
  );
  const nameRects = useMemo(() => {
    const of = (major: boolean) => labelRects.filter((_, i) => namedPois[i]!.major === major);
    return { major: of(true), minor: of(false) };
  }, [labelRects, namedPois]);
  /** Локация под указателем: видимое название или ближайшая точка. */
  const poiAt = (p: { x: number; y: number } | null | undefined, radius: number) => {
    if (!p || !cam || authoring || tool !== 'select') return undefined;
    const targets = shownPois.map((l) => {
      const c = canvasToScreen(l, cam);
      return { ...c, box: l.named ? { ...l.box, x: c.x + l.box.x, y: c.y + l.box.y } : null };
    });
    return shownPois[pickLabel(p, targets, radius)]?.poi;
  };

  // Вход в Live, поворот телефона, размер окна: область карты меняется — вписываем карту заново (приближенная сохраняет центр и зум:
  // в Live — в процентах, при смене размера — видимый масштаб).
  // Перелёт камеры — без prefers-reduced-motion. Палец, мышь или колесо сразу его прерывают.
  const flightRef = useRef(0);
  const flightToRef = useRef<Camera | null>(null); // цель текущего перелёта; null — карта стоит
  const stopFlight = useCallback(() => {
    cancelAnimationFrame(flightRef.current);
    flightToRef.current = null;
  }, []);
  const flyTo = useCallback(
    (to: Camera) => {
      stopFlight();
      const from = camRef.current;
      if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setCam(to);
      flightToRef.current = to;
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / FLIGHT_MS));
        setCam(interpolateCamera(from, to, 1 - (1 - t) ** 3)); // быстро трогается, мягко тормозит
        if (t < 1) flightRef.current = requestAnimationFrame(step);
        else flightToRef.current = null;
      };
      flightRef.current = requestAnimationFrame(step);
    },
    [stopFlight],
  );
  useEffect(() => {
    const el = containerRef.current;
    // кнопки поверх карты (в т.ч. «Выйти») — не касание карты
    const down = (e: PointerEvent) => {
      if (!(e.target instanceof Element && e.target.closest('[data-map-overlay]'))) stopFlight();
    };
    el?.addEventListener('pointerdown', down, true);
    el?.addEventListener('wheel', stopFlight, true);
    return () => {
      stopFlight();
      el?.removeEventListener('pointerdown', down, true);
      el?.removeEventListener('wheel', stopFlight, true);
    };
  }, [stopFlight]);

  const laidOutRef = useRef({ size: view, fit, live });
  useLayoutEffect(() => {
    const prev = laidOutRef.current;
    const el = containerRef.current;
    if (!el) return;
    // ResizeObserver сообщит новый размер позже — измеряем сразу, чтобы вписать карту без промежуточного кадра
    const next = { width: el.clientWidth, height: el.clientHeight, insets };
    if (prev.live === live && prev.size.width === next.width && prev.size.height === next.height && prev.size.insets === insets) return;
    const flightTo = flightToRef.current;
    stopFlight();
    const nextFit = fitCamera(next, MAP_SIZE, padding);
    setSize({ width: next.width, height: next.height });
    setCam((c) => c && refitCamera(c, prev, { size: next, fit: nextFit }, flightTo, prev.live === live));
    laidOutRef.current = { size: next, fit: nextFit, live };
  }, [view, fit, live, insets, padding, stopFlight]);

  // Переход к POI из поиска или по клику на метку: локация видна целиком. Ресайз окна не повторяет переход.
  const focusRequest = useEditorStore((st) => st.focusRequest);
  const viewRef = useRef({ size: view, fit });
  viewRef.current = { size: view, fit };
  const mobileRef = useRef(mobile);
  mobileRef.current = mobile;
  useEffect(() => {
    const { size: vs, fit: vf } = viewRef.current;
    if (!focusRequest || vs.width === 0) return;
    flyTo(focusCamera(normalizedToCanvas(focusRequest.point, MAP_SIZE), vs, vf.scale * POI_FOCUS_ZOOM[mobileRef.current ? 'mobile' : 'desktop']));
  }, [focusRequest, flyTo]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Первая камера — как только известен размер окна.
  useEffect(() => {
    if (!cam && size.width > 0 && size.height > 0) setCam(fit);
  }, [cam, fit, size]);

  // Центр видимой области — для кнопки «На карту» в панели игроков.
  useEffect(() => {
    if (!cam) return;
    const c = screenToCanvas(viewCenter(view), cam);
    useEditorStore.getState().setViewCenter(canvasToNormalized(c, MAP_SIZE));
  }, [cam, view]);

  /** Сколько единиц сетки в n пикселях экрана при текущем зуме. */
  const pxToNormalized = (n: number) => (cam ? (n / cam.scale) * (10000 / MAP_SIZE) : 0);
  const pxRef = useRef(pxToNormalized);
  pxRef.current = pxToNormalized;

  useEffect(() => {
    // Клавиша относится к карте, если курсор над картой (фокус может остаться на кнопке/чекбоксе после клика)
    // или фокус не на элементе управления. В полях ввода текста пробел и Backspace всегда остаются тексту.
    const forMap = (e: KeyboardEvent) => !isTextEntry(e.target) && (overCanvasRef.current || !isControl(e.target));
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && forMap(e)) {
        if (!spaceRef.current) spaceUsedRef.current = false;
        spaceRef.current = true;
        e.preventDefault(); // не нажимаем кнопку/чекбокс в фокусе
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !forMap(e)) return;
      const ed = useEditorStore.getState();
      // Tab — Live Match Mode (вне полей ввода; при фокусе на кнопке и курсоре вне карты Tab остаётся навигацией)
      if (e.code === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        ed.setLiveMode(!ed.liveMode);
        return;
      }
      if (ed.authoringMode) return; // в разметке объектов тактические клавиши отключены
      // e.code, а не e.key: работает в любой раскладке
      const toolByKey: Record<string, EditorTool> = { KeyB: 'bus', KeyS: 'storm', KeyR: 'route' };
      const tool = toolByKey[e.code];
      if (tool) {
        e.preventDefault();
        ed.setActiveTool(ed.activeTool === tool ? 'select' : tool);
        return;
      }
      const digit = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
      const stageDef = digit ? STAGES[Number(digit[1]) - 1] : undefined;
      if (stageDef) {
        e.preventDefault();
        ed.setActiveStage(stageDef.id);
      }
    };
    const del = (e: KeyboardEvent) => {
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || !forMap(e)) return;
      const ed = useEditorStore.getState();
      const vis = ed.layers;
      if (ed.authoringMode) {
        const obj = useMapObjectsStore.getState().objects.find((o) => o.id === ed.selectedObjectId);
        // удаляем только видимый выбранный объект и только в режиме разметки
        if (!obj || ed.lootModes[obj.type] === 'hidden') return;
        e.preventDefault();
        useMapObjectsStore.getState().deleteObject(obj.id);
        ed.selectObject(null);
        return;
      }
      const sel = ed.selection;
      if (!sel) return;
      // скрытый слоем элемент не удаляем вслепую
      const hidden =
        (sel.kind === 'route' && !vis.routes) ||
        (sel.kind === 'zone' && !vis.zones) ||
        (sel.kind === 'annotation' && !vis.annotations) ||
        (sel.kind === 'storm' && !vis.storm) ||
        (sel.kind === 'bus' && !vis.bus);
      if (hidden) return;
      e.preventDefault();
      ed.deleteSelection();
    };
    const routeKeys = (e: KeyboardEvent) => {
      const ed = useEditorStore.getState();
      if (ed.busDraft && e.key === 'Escape' && forMap(e)) {
        e.preventDefault();
        useEditorStore.setState({ busDraft: null });
        return;
      }
      if (!ed.routeDraft || !forMap(e)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        const id = ed.finishRoute(pxRef.current(ROUTE_MIN_GAP_PX));
        if (id) ed.select({ kind: 'route', id });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        ed.cancelRoute();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const wasHeld = spaceRef.current;
      if (wasHeld) e.preventDefault(); // кнопки и чекбоксы срабатывают на keyup
      spaceRef.current = false;
      // короткое нажатие Space без пана — камера на активную зону/спот (или вся карта)
      if (wasHeld && !spaceUsedRef.current) focusActiveRef.current();
    };
    const blur = () => {
      spaceRef.current = false; // отпустили Space в другом окне — не залипаем в режиме пана
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keydown', del);
    window.addEventListener('keydown', routeKeys);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keydown', del);
      window.removeEventListener('keydown', routeKeys);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const resetCamera = useCallback(() => flyTo(fit), [flyTo, fit]);

  // Space: камера на активную зону/спот; круг вписывается целиком, остальное — зум 250%; нечего показывать — вся карта.
  const focusActive = () => {
    const { size: vs, fit: vf } = viewRef.current;
    const ed = useEditorStore.getState();
    const target = activeFocus(ed.strategy.stages[ed.activeStage], ed.selection);
    if (!target) return flyTo(vf);
    const center = normalizedToCanvas(target.center, MAP_SIZE);
    const radius = target.radius ? (target.radius * MAP_SIZE) / 10000 : 0;
    const scale = radius > 0 ? (vf.scale * MAP_SIZE * 0.85) / (2 * radius) : vf.scale * SPOT_FOCUS_ZOOM;
    flyTo(focusCamera(center, vs, clampScale(scale, vf.scale * MIN_ZOOM, vf.scale * MAX_ZOOM)));
  };
  const focusActiveRef = useRef(focusActive);
  focusActiveRef.current = focusActive;
  camRef.current = cam;

  // Касание: один палец — пан (кроме перетаскивания элементов), два — pinch-to-zoom вокруг середины между пальцами.
  // Тап без сдвига идёт дальше как клик (инструменты рисуют по тапу).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = false;
    let start = { x: 0, y: 0 };
    let blocked = false; // палец лёг на перетаскиваемый элемент — им управляет Konva
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      // кнопки поверх карты (Fit, быстрые инструменты): без захвата указателя, иначе тап не станет кликом
      if (e.target instanceof Element && e.target.closest('button, [data-map-overlay]')) return;
      const p = local(e);
      if (pts.size === 0) {
        moved = false;
        start = p;
        tapRef.current = true;
        const hit = getMapStage()?.getIntersection(p);
        blocked = !!hit && (hit.draggable() || hit.getAncestors().some((a) => a.draggable()));
      } else {
        blocked = false; // второй палец — всегда pinch
        tapRef.current = false;
      }
      pts.set(e.pointerId, p);
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId);
      if (e.pointerType !== 'touch' || !prev) return;
      const p = local(e);
      const others = [...pts.entries()].filter(([id]) => id !== e.pointerId).map(([, v]) => v);
      pts.set(e.pointerId, p);
      if (Math.hypot(p.x - start.x, p.y - start.y) > TAP_SLOP_PX) tapRef.current = false;
      if (others.length === 1) {
        const o = others[0]!;
        const d0 = Math.hypot(prev.x - o.x, prev.y - o.y);
        const d1 = Math.hypot(p.x - o.x, p.y - o.y);
        const m0 = { x: (prev.x + o.x) / 2, y: (prev.y + o.y) / 2 };
        const m1 = { x: (p.x + o.x) / 2, y: (p.y + o.y) / 2 };
        if (d0 < 1) return;
        moved = true;
        const { fit: vf } = viewRef.current;
        setCam((c) => {
          if (!c) return c;
          const z = zoomAtPoint(c, m0, clampScale(c.scale * (d1 / d0), vf.scale * MIN_ZOOM, vf.scale * MAX_ZOOM));
          return { ...z, x: z.x + (m1.x - m0.x), y: z.y + (m1.y - m0.y) };
        });
      } else if (others.length === 0 && !blocked) {
        if (!moved && Math.hypot(p.x - prev.x, p.y - prev.y) < 1) return;
        moved = true;
        setCam((c) => (c ? { ...c, x: c.x + p.x - prev.x, y: c.y + p.y - prev.y } : c));
      }
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);

  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return;
    const factor = e.evt.deltaY > 0 ? 1 / ZOOM_STEP : ZOOM_STEP;
    setCam((c) =>
      c ? zoomAtPoint(c, pointer, clampScale(c.scale * factor, fit.scale * MIN_ZOOM, fit.scale * MAX_ZOOM)) : c,
    );
  };

  const onMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const { button, clientX, clientY } = e.evt;
    poiDownRef.current = { x: clientX, y: clientY };
    // Фон: слои карты и POI не слушают события, поэтому target === Stage означает «пустое место».
    // С названия POI тоже можно начать пан, а клик без сдвига (onClick) переходит к локации.
    const stageNode = e.target.getStage();
    const onBackground = e.target === stageNode;
    if (authoring && button === 0 && !spaceRef.current && onBackground) {
      // Разметка: ЛКМ по пустому месту карты создаёт объект выбранного типа.
      const pointer = stageNode?.getPointerPosition();
      // до загрузки базы из IndexedDB не добавляем: загрузка затёрла бы новый объект
      if (!cam || !pointer || !useMapObjectsStore.getState().loaded) return;
      const c = screenToCanvas(pointer, cam);
      if (!isInsideMap(c, MAP_SIZE)) {
        selectObject(null);
        return;
      }
      // Konva обновляет карту попаданий на следующем кадре; проверяем маркер по геометрии, чтобы не плодить дубли.
      const hitRadius = hitRadiusPx(objectLod(zoomPct).size) / cam.scale;
      const near = objects.find((o) => {
        const p = normalizedToCanvas(o.position, MAP_SIZE);
        return Math.hypot(p.x - c.x, p.y - c.y) <= hitRadius;
      });
      selectObject(near ? near.id : addObject(authoringType, canvasToNormalized(c, MAP_SIZE)).id);
      return;
    }
    if (!authoring && button === 0 && !spaceRef.current && tool !== 'select') {
      // Инструменты рисования: тактический слой не слушает события, клик всегда приходит в Stage.
      const pointer = stageNode?.getPointerPosition();
      if (!cam || !pointer) return;
      const c = screenToCanvas(pointer, cam);
      if (!isInsideMap(c, MAP_SIZE)) return;
      const pos = canvasToNormalized(c, MAP_SIZE);
      const ed = useEditorStore.getState();
      if (tool === 'route') ed.appendRoutePoint(pos);
      else if (tool === 'zone') setZoneDraft({ center: pos, radius: 0 });
      else if (tool === 'storm') select({ kind: 'storm', id: ed.addStorm(pos) });
      else if (tool === 'bus') ed.clickBus(pos, pxRef.current(ROUTE_MIN_GAP_PX));
      else {
        e.evt.preventDefault(); // иначе mousedown заберёт фокус у поля текста новой заметки
        select({ kind: 'annotation', id: ed.addAnnotation(pos) });
      }
      return;
    }
    if (!authoring && button === 0 && tool === 'select' && onBackground && !spaceRef.current) select(null);
    const leftOnBackground = button === 0 && tool === 'select' && !authoring && onBackground;
    if (button === 1 || (button === 0 && spaceRef.current) || leftOnBackground) {
      if (spaceRef.current) spaceUsedRef.current = true;
      e.evt.preventDefault(); // убирает автоскролл средней кнопкой
      panRef.current = { x: clientX, y: clientY };
      setPanning(true);
    }
  };

  const onMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (!cam) return;
    const start = panRef.current;
    let current = cam;
    if (start) {
      const dx = e.evt.clientX - start.x;
      const dy = e.evt.clientY - start.y;
      panRef.current = { x: e.evt.clientX, y: e.evt.clientY };
      current = { ...cam, x: cam.x + dx, y: cam.y + dy };
      // функциональное обновление: несколько mousemove до ре-рендера не теряют смещение
      setCam((c) => (c ? { ...c, x: c.x + dx, y: c.y + dy } : c));
    }
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return;
    setOverPoi(!start && e.target === e.target.getStage() && !!poiAt(pointer, POI_HIT_PX.mouse));
    const c = screenToCanvas(pointer, current);
    setCursor(isInsideMap(c, MAP_SIZE) ? canvasToNormalized(c, MAP_SIZE) : null);
    if (zoneDraft) {
      const n = canvasToNormalized(c, MAP_SIZE);
      setZoneDraft({ ...zoneDraft, radius: Math.hypot(n.x - zoneDraft.center.x, n.y - zoneDraft.center.y) });
    }
  };

  /** Клик или касание по карте: переход к локации. Тактические элементы лежат выше и забирают нажатие себе. */
  const openPoi = (target: Konva.Node, radius: number) => {
    const stageNode = target.getStage();
    const poi = target === stageNode ? poiAt(stageNode.getPointerPosition(), radius) : undefined;
    if (poi) focusOn(poi.position);
  };

  const endPan = () => {
    panRef.current = null;
    setPanning(false);
  };

  const onMouseUp = () => {
    endPan();
    if (!zoneDraft) return;
    const ed = useEditorStore.getState();
    const radius = zoneDraft.radius < pxToNormalized(ZONE_DRAG_MIN_PX) ? ed.zoneSettings.radius : zoneDraft.radius;
    setZoneDraft(null);
    select({ kind: 'zone', id: ed.addZone(zoneDraft.center, radius) });
  };

  const onDblClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (authoring || tool !== 'route' || e.evt.button !== 0) return;
    const ed = useEditorStore.getState();
    // Konva считает dblclick любые 2 клика по Stage за 400 мс, даже в разных местах.
    // Завершаем только настоящий двойной клик: две последние точки почти совпадают.
    const d = ed.routeDraft;
    const a = d?.[d.length - 1];
    const b = d?.[d.length - 2];
    const gap = pxToNormalized(ROUTE_MIN_GAP_PX);
    if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) > gap) return;
    const id = ed.finishRoute(gap);
    if (id) select({ kind: 'route', id });
  };

  const markerScale = (zoomPct < SMALL_MARKERS_BELOW ? SMALL_MARKER_FACTOR : 1) / (cam ? cam.scale : 1);
  // Viewport culling: на холст идут только объекты в видимой области (+ запас).
  const rendered = useMemo(
    () => (cam ? cullToRect(objects, visibleGridRect(cam, size, MAP_SIZE, CULL_MARGIN_PX)) : objects),
    [objects, cam, size],
  );
  // над маршрутами и зонами, чтобы линии не перечёркивали названия
  // (memo: при сдвиге масштаб тот же, и React не пересобирает названия на каждом кадре)
  const names = useMemo(() => shownPois.length > 0 && camScale > 0 && (
    <Group listening={false}>
      {shownPois.map(({ poi: p, x, y, w, h, text, fontSize, spacing, box, named }) => (
        // масштаб 1/scale: подпись векторная и одного размера на экране при любом зуме — не мылится
        <Group key={p.id} x={x} y={y} scaleX={1 / camScale} scaleY={1 / camScale}>
          <Circle radius={p.major ? 4 : 3} fill={p.major ? '#FFFFFF' : '#C9D1D9'} stroke="#0D1117" strokeWidth={1.5} />
          {/* мягкая тёмная подложка вместо толстой обводки; тень Konva на каждом кадре дорогая */}
          {named && <Rect x={box.x} y={box.y} width={w} height={h} cornerRadius={4} fill="#0B0E13" opacity={0.74} perfectDrawEnabled={false} />}
          {named && (
            <Text
              text={text}
              x={box.x + LABEL_PAD_X}
              y={box.y + LABEL_PAD}
              fontSize={fontSize}
              fontFamily={font}
              fontStyle={p.major ? 'bold' : 'normal'}
              letterSpacing={spacing}
              fill={p.major ? '#FFFFFF' : '#C9D1D9'}
            />
          )}
        </Group>
      ))}
    </Group>
  ), [shownPois, camScale, font]);
  const cursorClass = panning ? s.grabbing : authoring || tool !== 'select' ? s.crosshair : overPoi ? s.pointer : s.grab;
  const mapStatus =
    map === null ? 'загрузка…' : `${SOURCE_LABEL[map.source]}${status === 'error' ? ', картинка недоступна' : ''}`;

  return (
    <main className={s.area}>
      <div
        ref={containerRef}
        className={`${s.canvas} ${cursorClass}`}
        // и на движение: после F5 курсор уже над картой, а mouseenter не приходит
        onMouseEnter={() => (overCanvasRef.current = true)}
        onMouseMove={() => (overCanvasRef.current = true)}
        onMouseLeave={() => (overCanvasRef.current = false)}
      >
        {cam && (
          <Stage
            ref={registerMapStage}
            width={size.width}
            height={size.height}
            scaleX={cam.scale}
            scaleY={cam.scale}
            x={cam.x}
            y={cam.y}
            onWheel={onWheel}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onDblClick={onDblClick}
            onClick={(e) => {
              const d = poiDownRef.current;
              if (e.evt.button === 0 && d && Math.hypot(e.evt.clientX - d.x, e.evt.clientY - d.y) <= CLICK_SLOP_PX) openPoi(e.target, POI_HIT_PX.mouse);
            }}
            // касание Konva не превращает в click; сдвиг пальца проверяем сами
            onTap={(e) => tapRef.current && openPoi(e.target, POI_HIT_PX.touch)}
            onMouseLeave={() => {
              endPan();
              setZoneDraft(null); // увели мышь с карты — протяжку зоны отменяем
              setCursor(null);
            }}
            onContextMenu={(e) => e.evt.preventDefault()}
          >
            {/* Два холста на всю сцену: каждый лишний заметно замедляет сдвиг карты на телефоне */}
            <Layer listening={authoring}>
              <Group listening={false}>
                <Rect width={MAP_SIZE} height={MAP_SIZE} fill="#0D1117" />
                {image && status !== 'error' ? (
                  <KImage image={image} width={MAP_SIZE} height={MAP_SIZE} />
                ) : (
                  <FallbackGrid />
                )}
              </Group>
              <ForecastShapes px={1 / cam.scale} drag={stormDrag} />
              <GameObjectsLayer
                objects={rendered}
                zoomPct={zoomPct}
                interactive={authoring}
                markerScale={1 / cam.scale}
                labels={labelRects}
                selectedId={authoring ? selectedId : null}
                accent={accent}
                shown={shownLoot}
                iconScale={mobile ? 1.05 : 1.25}
                canDrag={canDragMarker}
                onSelect={selectObject}
                onMove={moveObject}
              />
            </Layer>
            <Layer>
              <BusPathLayer
                path={layers.bus ? snapshot.busPath : null}
                draft={!authoring && tool === 'bus' ? busDraft : null}
                cursor={cursor}
                px={1 / cam.scale}
                busTool={!authoring && tool === 'bus'}
                interactive={!authoring && tool === 'select'}
                selected={selection?.kind === 'bus'}
                accent={accent}
                canDrag={canDragMarker}
                onSelect={() => select({ kind: 'bus', id: 'bus' })}
                onMove={moveBusPoint}
              />
              <TacticalLayer
                snapshot={snapshot}
                players={strategy.players}
                layers={layers}
                px={1 / cam.scale}
                markerScale={markerScale}
                interactive={!authoring && tool === 'select'}
                selection={authoring ? null : selection}
                routeDraft={routeDraft}
                draftColor={draftColor}
                accent={accent}
                zoneDraft={zoneDraft}
                cursor={cursor}
                trails={trails}
                names={names}
                nameRects={nameRects}
                canDrag={canDragMarker}
                onSelect={select}
                onMovePlayer={onMovePlayer}
                onMoveZone={onMoveZone}
                onMoveAnnotation={onMoveAnnotation}
                onMoveStorm={onMoveStorm}
                onDragStorm={forecastOn ? setStormDrag : undefined}
                onMoveRoutePoint={moveRoutePoint}
                onInsertRoutePoint={insertRoutePoint}
                onRemoveRoutePoint={removeRoutePoint}
              />
            </Layer>
          </Stage>
        )}
        <div className={`${l.group} ${s.corner} ${live ? s.cornerLive : ''}`} data-map-overlay>
          <button className={l.btn} onClick={resetCamera} title="Показать всю карту (Fit to Screen)" aria-label="Показать всю карту">
            <Maximize size={18} aria-hidden />
          </button>
          {live && (
            <button className={l.btn} onClick={() => useEditorStore.getState().setLiveMode(false)} title="Выйти из Live Match Mode (Tab)">
              <X size={18} aria-hidden /> <span>Выйти</span> <kbd className={s.key}>Tab</kbd>
            </button>
          )}
        </div>
        <LootBar />
        <ForecastCard live={live} />
        <MapQuickBar minGap={pxToNormalized(ROUTE_MIN_GAP_PX)} />
      </div>
      {!live && <footer className={`${s.status} mono`}>
        <span>stage: {STAGES.find((x) => x.id === stage)?.label}</span>
        <span>
          tool: {TOOLS.find((x) => x.id === tool)?.label}
          {routeDraft && <> (точек: {routeDraft.length})</>}
        </span>
        {authoring && <span className={s.authoring}>AUTHORING</span>}
        <span className={s.extra} title="На экране / всего в базе">obj: {rendered.length}/{allObjects.length}</span>
        <span className={`${s.extra} ${s.shrink}`} title={check.signature ? `Сигнатура карты (mapSignature): ${check.signature}` : undefined}>
          map: {mapStatus}
          {check.signature && <> · {check.signature}</>}
        </span>
        <span className={`${s.extra} ${s.shrink}`} title={CALIBRATION_HINT[check.mode]}>
          poi: {map?.data ? map.data.pois.length : 0}
          {check.mode === 'kept' ? ' (карта новая — проверить)' : check.mode === 'off' && map?.data ? ' (не откалиброваны)' : ''}
        </span>
        <span className={s.coords}>zoom: {String(zoomPct).padStart(4, ' ')}%</span>
        <span className={s.extra}>
          X: {cursor ? String(cursor.x).padStart(5, '0') : '-----'} Y: {cursor ? String(cursor.y).padStart(5, '0') : '-----'}
        </span>
      </footer>}
    </main>
  );
}
