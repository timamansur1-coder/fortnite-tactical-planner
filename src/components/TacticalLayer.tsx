import { Fragment, type ReactNode } from 'react';
import { Arrow, Circle, Group, Label, Line, Tag, Text } from 'react-konva';
import type Konva from 'konva';
import type { LayerVisibility, NormalizedPoint, Player, StageSnapshot, TacticalSelection } from '../types';
import { MAP_SIZE } from '../config/mapConfig';
import { canvasToNormalized, normalizedToCanvas } from '../utils/coordinates';
import { ANNOTATION_CATEGORIES, TEAM_ROUTE_COLOR } from '../domain/constants';
import { freeSpot, spotsAround, type Rect } from '../domain/labelLayout';
import { textWidth } from '../utils/textWidth';
import { useCanvasFonts } from '../hooks/useCanvasFonts';
import { segmentMidpoints } from '../domain/stageEdit';
import type { GhostTrail } from '../domain/timeline';

const INFO = '#3B82F6';
const OUTLINE = '#0D1117';
const PLAYER_R = 14; // кружок игрока с обводкой
const PLAYER_LABEL_MAX = 160;
const PLAYER_LINE = 11 * 1.25;
const CATEGORY = Object.fromEntries(ANNOTATION_CATEGORIES.map((c) => [c.id, c]));

interface Props {
  snapshot: StageSnapshot;
  players: Player[];
  layers: LayerVisibility;
  /** 1 пиксель экрана в единицах холста (1 / scale): толщины линий и стрелок постоянны на экране. */
  px: number;
  /** Масштаб маркеров игроков и заметок (как у объектов карты). */
  markerScale: number;
  /** Инструмент Select вне режима разметки: элементы выделяются и перетаскиваются. */
  interactive: boolean;
  selection: TacticalSelection | null;
  routeDraft: NormalizedPoint[] | null;
  draftColor: string;
  /** Цвет выделения. */
  accent: string;
  zoneDraft: { center: NormalizedPoint; radius: number } | null;
  cursor: NormalizedPoint | null;
  /** Названия локаций: рисуются над линиями, но под ручками маршрута и игроками. */
  names: ReactNode;
  /** Видимые названия на экране (координаты холста × масштаб камеры): подписи игроков и шторма их обходят. */
  nameRects: { major: Rect[]; minor: Rect[] };
  /** Переходы игроков с предыдущего этапа (пусто — не рисуем). */
  trails: GhostTrail[];
  canDrag: () => boolean;
  onSelect: (sel: TacticalSelection) => void;
  onMovePlayer: (playerId: string, p: NormalizedPoint) => void;
  onMoveZone: (id: string, p: NormalizedPoint) => void;
  onMoveAnnotation: (id: string, p: NormalizedPoint) => void;
  onMoveStorm: (id: string, p: NormalizedPoint) => void;
  /** Позиция круга во время перетаскивания (для прогноза). */
  onDragStorm?: (drag: { id: string; center: NormalizedPoint }) => void;
  onMoveRoutePoint: (routeId: string, index: number, p: NormalizedPoint) => void;
  onInsertRoutePoint: (routeId: string, index: number, p: NormalizedPoint) => void;
  onRemoveRoutePoint: (routeId: string, index: number) => void;
}

const toCanvas = (p: NormalizedPoint) => normalizedToCanvas(p, MAP_SIZE);
const flat = (pts: NormalizedPoint[]) => pts.flatMap((p) => {
  const c = toCanvas(p);
  return [c.x, c.y];
});
const radiusToCanvas = (r: number) => (r * MAP_SIZE) / 10000;

export function TacticalLayer(p: Props) {
  const { snapshot, px, interactive, selection } = p;
  const { ui, mono } = useCanvasFonts();
  const isSel = (kind: TacticalSelection['kind'], id: string) => selection?.kind === kind && selection.id === id;

  /** Общие обработчики перетаскиваемого элемента: выделение, запрет drag при Space, зажатие позиции. */
  const dragProps = (sel: TacticalSelection, onMove: (p: NormalizedPoint) => void) => ({
    draggable: interactive,
    onMouseDown: (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button === 0) p.onSelect(sel);
    },
    onTouchStart: () => p.onSelect(sel), // касание не даёт mousedown у слушающих фигур
    onDragStart: (e: Konva.KonvaEventObject<DragEvent>) => {
      if (!p.canDrag()) e.target.stopDrag();
    },
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      const n = canvasToNormalized({ x: e.target.x(), y: e.target.y() }, MAP_SIZE);
      e.target.position(toCanvas(n)); // react-konva не вернёт узел, если prop не изменился
      onMove(n);
    },
  });

  // Подписи шторма и игроков встают на свободное место: не спорят с крупными названиями, друг с другом и с чужими кружками.
  const onMap = (spots: Rect[]) => {
    const inside = spots.filter((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= MAP_SIZE / px && r.y + r.h <= MAP_SIZE / px);
    return inside.length > 0 ? inside : spots;
  };
  const k = p.markerScale / px;
  const discs = snapshot.placements.map(({ position }) => {
    const c = toCanvas(position);
    return { x: c.x / px, y: c.y / px };
  });
  const taken = [...p.nameRects.minor, ...discs.map(({ x, y }) => ({ x: x - PLAYER_R * k, y: y - PLAYER_R * k, w: 2 * PLAYER_R * k, h: 2 * PLAYER_R * k }))];
  const stormLabels = (p.layers.storm ? snapshot.stormCircles : []).map((z) => {
    const c = toCanvas(z.center);
    const at = { x: c.x / px, y: c.y / px };
    const text = z.label ? `Z${z.phase} · ${z.label}` : `Z${z.phase}`;
    const around = spotsAround(at, textWidth(text, `bold 12px ${mono}`) + 9, 20, radiusToCanvas(z.radius) / px + 6);
    const spots = onMap([around[1]!, ...around]); // привычное место — над кругом
    const spot = spots[freeSpot(spots, p.nameRects.major, taken)]!;
    taken.push(spot);
    return { text, x: (spot.x - at.x) * px, y: (spot.y - at.y) * px };
  });
  const playerLabels = snapshot.placements.map((pl, i) => {
    const player = p.players.find((x) => x.id === pl.playerId);
    const at = discs[i]!;
    const lines = [`${player?.name} · ${player?.role}`, ...(pl.actionLabel ? [pl.actionLabel] : [])];
    const w = Math.min(PLAYER_LABEL_MAX, Math.max(...lines.map((x) => textWidth(x, `11px ${ui}`))) + 10);
    const h = lines.length * PLAYER_LINE + 6;
    const spots = onMap(spotsAround(at, w * k, h * k, (PLAYER_R + 1) * k));
    const spot = spots[freeSpot(spots, p.nameRects.major, taken)]!;
    taken.push(spot);
    const x = (spot.x - at.x) / k;
    const y = (spot.y - at.y) / k;
    const away = Math.hypot(Math.max(x, -x - w, 0), Math.max(y, -y - h, 0)) > PLAYER_R + 6;
    return { text: lines.join('\n'), w, h, x, y, away };
  });

  const playerColor = (id: string | null) => (id === null ? TEAM_ROUTE_COLOR : p.players.find((pl) => pl.id === id)?.color ?? TEAM_ROUTE_COLOR);

  return (
    <Group listening={interactive}>
      {/* 0. Круги шторма — ниже всего; мышь ловят только обводка и подпись, чтобы не мешать работе внутри круга */}
      {p.layers.storm &&
        snapshot.stormCircles.map((z, i) => {
          const c = toCanvas(z.center);
          const r = radiusToCanvas(z.radius);
          const sel = isSel('storm', z.id);
          const label = stormLabels[i]!;
          return (
            <Group key={z.id} x={c.x} y={c.y} {...dragProps({ kind: 'storm', id: z.id }, (n) => p.onMoveStorm(z.id, n))} onDragMove={(e) => p.onDragStorm?.({ id: z.id, center: canvasToNormalized({ x: e.target.x(), y: e.target.y() }, MAP_SIZE) })}>
              {/* тёмная подложка — обводка читается и на снегу, и на воде */}
              <Circle radius={r} stroke={OUTLINE} strokeWidth={6 * px} opacity={0.55} listening={false} />
              <Circle
                radius={r}
                stroke={sel ? p.accent : z.color}
                strokeWidth={(sel ? 4 : 3) * px}
                hitStrokeWidth={16 * px}
                // без этого карта попаданий Konva заливает весь круг и он перехватывает клики внутри
                fillEnabled={false}
                shadowColor={z.color}
                shadowBlur={8}
                shadowOpacity={0.8}
              />
              <Circle radius={3 * px} fill={z.color} listening={false} />
              <Label x={label.x} y={label.y}>
                <Tag fill="rgba(13,17,23,0.9)" stroke={sel ? p.accent : z.color} strokeWidth={1.5 * px} cornerRadius={4 * px} />
                <Text text={label.text} padding={4 * px} fontSize={12 * px} fontStyle="bold" fontFamily={mono} fill={z.color} />
              </Label>
            </Group>
          );
        })}

      {/* 1. Зоны */}
      {p.layers.zones &&
        snapshot.zones.map((z) => {
          const c = toCanvas(z.center);
          const r = radiusToCanvas(z.radius);
          const sel = isSel('zone', z.id);
          return (
            <Group key={z.id} x={c.x} y={c.y} {...dragProps({ kind: 'zone', id: z.id }, (n) => p.onMoveZone(z.id, n))}>
              <Circle
                radius={r}
                fill={z.color}
                opacity={0.18}
              />
              <Circle
                radius={r}
                stroke={sel ? p.accent : z.color}
                strokeWidth={(sel ? 3 : 2) * px}
                dash={z.style === 'dashed' ? [10 * px, 7 * px] : undefined}
              />
              <Circle radius={3 * px} fill={z.color} />
              {z.label && (
                <Text
                  text={z.label}
                  x={-r}
                  width={r * 2}
                  y={6 * px}
                  align="center"
                  fontSize={13 * px}
                  fontFamily={ui}
                  fontStyle="bold"
                  fill="#FFFFFF"
                  shadowColor="#000"
                  shadowBlur={4}
                />
              )}
            </Group>
          );
        })}

      {/* 2. Маршруты */}
      {p.layers.routes &&
        snapshot.routes.map((r) => {
          const color = playerColor(r.playerId);
          const sel = isSel('route', r.id);
          const common = { points: flat(r.points), tension: r.smooth ? 0.4 : 0, lineCap: 'round' as const, lineJoin: 'round' as const };
          return (
            <Fragment key={r.id}>
              {sel && <Arrow {...common} stroke={p.accent} fill={p.accent} strokeWidth={11 * px} pointerLength={12 * px} pointerWidth={12 * px} opacity={0.75} perfectDrawEnabled={false} listening={false} />}
              {/* тонкая тёмная обводка: линия читается на воде, снегу и траве */}
              <Arrow {...common} stroke={OUTLINE} fill={OUTLINE} strokeWidth={6 * px} pointerLength={12 * px} pointerWidth={12 * px} listening={false} />
              <Arrow
                {...common}
                stroke={color}
                fill={color}
                strokeWidth={3 * px}
                hitStrokeWidth={14 * px}
                pointerLength={12 * px}
                pointerWidth={12 * px}
                dash={r.style === 'dashed' ? [12 * px, 8 * px] : undefined}
                onMouseDown={(e) => {
                  if (e.evt.button === 0) p.onSelect({ kind: 'route', id: r.id });
                }}
                onTouchStart={() => p.onSelect({ kind: 'route', id: r.id })}
              />
            </Fragment>
          );
        })}

      {/* Черновики: маршрут с сегментом до курсора и зона, задаваемая протягиванием */}
      {p.routeDraft && p.routeDraft.length > 0 && (
        <>
          <Line points={flat(p.cursor ? [...p.routeDraft, p.cursor] : p.routeDraft)} stroke={OUTLINE} strokeWidth={5 * px} opacity={0.6} listening={false} />
          <Line points={flat(p.cursor ? [...p.routeDraft, p.cursor] : p.routeDraft)} stroke={p.draftColor} strokeWidth={3 * px} dash={[6 * px, 6 * px]} listening={false} />
          {p.routeDraft.map((pt, i) => {
            const c = toCanvas(pt);
            return <Circle key={i} x={c.x} y={c.y} radius={4 * px} fill={p.draftColor} stroke={OUTLINE} strokeWidth={1.5 * px} listening={false} />;
          })}
        </>
      )}
      {p.zoneDraft && (
        <Circle
          {...toCanvas(p.zoneDraft.center)}
          radius={radiusToCanvas(p.zoneDraft.radius)}
          stroke={p.accent}
          strokeWidth={2 * px}
          dash={[6 * px, 6 * px]}
          fill={p.accent}
          opacity={0.5}
          listening={false}
        />
      )}

      {p.names}

      {p.layers.routes &&
        interactive &&
        snapshot.routes
          .filter((r) => isSel('route', r.id))
          .map((r) => (
            <RouteHandles key={r.id} accent={p.accent} routeId={r.id} points={r.points} color={playerColor(r.playerId)} px={px} canDrag={p.canDrag} onMove={p.onMoveRoutePoint} onInsert={p.onInsertRoutePoint} onRemove={p.onRemoveRoutePoint} />
          ))}

      {/* Переходы с предыдущего этапа: под заметками и игроками, мышь не ловят */}
      {p.trails.map((t) => {
        const color = playerColor(t.playerId);
        const from = toCanvas(t.from);
        return (
          <Fragment key={`trail-${t.playerId}`}>
            {/* тёмная подложка: без неё пунктир цвета игрока теряется на карте */}
            <Line points={flat([t.from, t.to])} stroke={OUTLINE} strokeWidth={5 * px} opacity={0.45} lineCap="round" listening={false} />
            <Line points={flat([t.from, t.to])} stroke={color} strokeWidth={2.5 * px} dash={[8 * px, 6 * px]} opacity={0.9} listening={false} />
            <Circle x={from.x} y={from.y} radius={7 * px} fill={OUTLINE} opacity={0.45} listening={false} />
            <Circle x={from.x} y={from.y} radius={6 * px} stroke={color} strokeWidth={2 * px} dash={[3 * px, 3 * px]} opacity={0.9} listening={false} />
          </Fragment>
        );
      })}

      {/* 3. Заметки */}
      {p.layers.annotations &&
        snapshot.annotations.map((a) => {
          const c = toCanvas(a.position);
          const cat = CATEGORY[a.category];
          const color = cat?.color ?? INFO;
          return (
            <Group
              key={a.id}
              x={c.x}
              y={c.y}
              scaleX={p.markerScale}
              scaleY={p.markerScale}
              {...dragProps({ kind: 'annotation', id: a.id }, (n) => p.onMoveAnnotation(a.id, n))}
            >
              {isSel('annotation', a.id) && <Circle radius={14} stroke={p.accent} strokeWidth={3} />}
              <Circle radius={10} fill={color} stroke={OUTLINE} strokeWidth={2} />
              <Text text={cat?.glyph ?? '?'} x={-10} y={-6} width={20} align="center" fontSize={13} fontFamily={ui} fontStyle="bold" fill="#FFFFFF" />
              <Label x={14} y={-10}>
                <Tag fill="rgba(13,17,23,0.85)" stroke={color} strokeWidth={1} cornerRadius={3} />
                <Text text={a.text || '…'} padding={4} fontSize={12} fontFamily={ui} fill="#E6EDF3" />
              </Label>
            </Group>
          );
        })}

      {/* 4. Игроки — всегда сверху */}
      {snapshot.placements.map((pl, i) => {
        const label = playerLabels[i]!;
        const idx = p.players.findIndex((x) => x.id === pl.playerId);
        const player = p.players[idx];
        if (!player) return null;
        const c = toCanvas(pl.position);
        return (
          <Group
            key={pl.playerId}
            x={c.x}
            y={c.y}
            scaleX={p.markerScale}
            scaleY={p.markerScale}
            {...dragProps({ kind: 'player', id: pl.playerId }, (n) => p.onMovePlayer(pl.playerId, n))}
          >
            {/* подпись отодвинута — линия показывает, чья она */}
            {label.away && <Line points={[0, 0, label.x + label.w / 2, label.y + label.h / 2]} stroke="#FFFFFF" strokeWidth={1.5} listening={false} />}
            {isSel('player', pl.playerId) && <Circle radius={17} stroke={p.accent} strokeWidth={3} />}
            <Circle radius={12} fill={player.color} stroke={OUTLINE} strokeWidth={2.5} shadowColor="#000" shadowBlur={5} shadowOpacity={0.6} />
            <Text text={String(idx + 1)} x={-12} y={-7} width={24} align="center" fontSize={14} fontStyle="bold" fontFamily={mono} fill={OUTLINE} />
            <Label x={label.x} y={label.y}>
              <Tag fill="rgba(13,17,23,0.85)" cornerRadius={3} />
              <Text text={label.text} padding={3} width={label.w} align="center" fontSize={11} lineHeight={1.25} fontFamily={ui} fill="#FFFFFF" wrap="none" ellipsis />
            </Label>
          </Group>
        );
      })}
    </Group>
  );
}

interface HandlesProps {
  routeId: string;
  points: NormalizedPoint[];
  color: string;
  accent: string;
  px: number;
  canDrag: () => boolean;
  onMove: (routeId: string, index: number, p: NormalizedPoint) => void;
  onInsert: (routeId: string, index: number, p: NormalizedPoint) => void;
  onRemove: (routeId: string, index: number) => void;
}

/** Ручки вершин выделенного маршрута: тянуть — сдвиг, «+» на середине отрезка — новая вершина, ПКМ/двойной клик — удалить. */
function RouteHandles({ routeId, points, color, accent, px, canDrag, onMove, onInsert, onRemove }: HandlesProps) {
  const remove = (i: number) => (e: Konva.KonvaEventObject<MouseEvent>) => {
    e.evt.preventDefault();
    e.cancelBubble = true;
    onRemove(routeId, i);
  };
  return (
    <>
      {segmentMidpoints(points).map((m, i) => {
        const c = toCanvas(m);
        return (
          <Group
            key={`mid-${i}`}
            x={c.x}
            y={c.y}
            opacity={0.6}
            onMouseDown={(e) => {
              if (e.evt.button !== 0) return;
              e.cancelBubble = true;
              onInsert(routeId, i + 1, m);
            }}
          >
            <Circle radius={6 * px} fill={OUTLINE} stroke={color} strokeWidth={1.5 * px} hitStrokeWidth={4 * px} />
            <Text text="+" x={-6 * px} y={-6 * px} width={12 * px} height={12 * px} align="center" verticalAlign="middle" fontSize={12 * px} fontStyle="bold" fill="#FFFFFF" listening={false} />
          </Group>
        );
      })}
      {points.map((pt, i) => {
        const c = toCanvas(pt);
        return (
          <Circle
            key={`v-${i}`}
            x={c.x}
            y={c.y}
            radius={6 * px}
            fill="#FFFFFF"
            stroke={accent}
            strokeWidth={2.5 * px}
            hitStrokeWidth={6 * px}
            draggable
            onMouseDown={(e) => {
              e.cancelBubble = true;
            }}
            onDragStart={(e) => {
              if (!canDrag()) e.target.stopDrag();
            }}
            onDragMove={(e) => onMove(routeId, i, canvasToNormalized({ x: e.target.x(), y: e.target.y() }, MAP_SIZE))}
            onDragEnd={(e) => {
              const n = canvasToNormalized({ x: e.target.x(), y: e.target.y() }, MAP_SIZE);
              e.target.position(toCanvas(n));
              onMove(routeId, i, n);
            }}
            onContextMenu={remove(i)}
            onDblClick={remove(i)}
          />
        );
      })}
    </>
  );
}
