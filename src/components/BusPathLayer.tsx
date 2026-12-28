import { Arrow, Circle, Group, Label, Line, Tag, Text } from 'react-konva';
import type Konva from 'konva';
import type { BusPath, NormalizedPoint } from '../types';
import { MAP_SIZE } from '../config/mapConfig';
import { canvasToNormalized, normalizedToCanvas } from '../utils/coordinates';
import { useCanvasFonts } from '../hooks/useCanvasFonts';
import { busArrows, busCorridor, busDirection } from '../domain/busPath';

const BUS_COLOR = '#FACC15';
const OUTLINE = '#0D1117';
const ACCENT = '#3B82F6';

interface Props {
  path: BusPath | null;
  /** Первая точка строящегося пути (инструмент Bus Path) и курсор для предпросмотра. */
  draft: NormalizedPoint | null;
  cursor: NormalizedPoint | null;
  px: number;
  /** Инструмент Bus Path активен: концы линии тянутся, клик по карте задаёт путь. */
  busTool: boolean;
  /** Инструмент Select: линию можно выделить, выделенную — править ручками. */
  interactive: boolean;
  selected: boolean;
  /** Цвет выделения. */
  accent: string;
  canDrag: () => boolean;
  onSelect: () => void;
  onMove: (which: 'start' | 'end', p: NormalizedPoint) => void;
}

const toCanvas = (p: NormalizedPoint) => normalizedToCanvas(p, MAP_SIZE);
const flat = (pts: NormalizedPoint[]) => pts.flatMap((p) => {
  const c = toCanvas(p);
  return [c.x, c.y];
});

/** Путь боевого автобуса: коридор планирования, пунктирная линия, стрелки направления, метки старта/финиша. Свой Layer — мышь ловит только он. */
export function BusPathLayer({ path, draft, cursor, px, busTool, interactive, selected, accent, canDrag, onSelect, onMove }: Props) {
  const { mono } = useCanvasFonts();
  const handles = path !== null && (busTool || (interactive && selected));
  const dir = path && busDirection(path);

  const handle = (which: 'start' | 'end', p: NormalizedPoint) => {
    const c = toCanvas(p);
    return (
      <Circle
        key={which}
        x={c.x}
        y={c.y}
        radius={8 * px}
        fill="#FFFFFF"
        stroke={ACCENT}
        strokeWidth={3 * px}
        hitStrokeWidth={10 * px}
        draggable
        onMouseDown={(e) => {
          e.cancelBubble = true; // иначе клик по ручке в режиме Bus Path начнёт новый путь
        }}
        onTouchStart={(e) => {
          e.cancelBubble = true;
        }}
        onDragStart={(e) => {
          if (!canDrag()) e.target.stopDrag();
        }}
        onDragMove={(e) => onMove(which, canvasToNormalized({ x: e.target.x(), y: e.target.y() }, MAP_SIZE))}
        onDragEnd={(e: Konva.KonvaEventObject<DragEvent>) => {
          const n = canvasToNormalized({ x: e.target.x(), y: e.target.y() }, MAP_SIZE);
          e.target.position(toCanvas(n));
          onMove(which, n);
        }}
      />
    );
  };

  const tag = (p: NormalizedPoint, text: string) => {
    const c = toCanvas(p);
    return (
      <Label x={c.x} y={c.y - 14 * px} listening={false}>
        <Tag fill="rgba(13,17,23,0.92)" stroke={BUS_COLOR} strokeWidth={1.5 * px} cornerRadius={4 * px} pointerDirection="down" pointerWidth={8 * px} pointerHeight={5 * px} />
        <Text text={text} padding={4 * px} fontSize={12 * px} fontStyle="bold" fontFamily={mono} fill={BUS_COLOR} />
      </Label>
    );
  };

  return (
    <Group listening={busTool || interactive}>
      {path && (
        <>
          {path.showCorridor && (
            <Line points={flat(busCorridor(path))} closed fill={BUS_COLOR} opacity={0.13} stroke={BUS_COLOR} strokeWidth={1.5 * px} dash={[4 * px, 6 * px]} listening={false} />
          )}
          {/* тёмная подложка: жёлтый пунктир читается и на снегу, и на воде */}
          <Line points={flat([path.start, path.end])} stroke={OUTLINE} strokeWidth={7 * px} opacity={0.55} lineCap="round" listening={false} />
          {selected && <Line points={flat([path.start, path.end])} stroke={accent} strokeWidth={10 * px} opacity={0.5} lineCap="round" listening={false} />}
          <Line
            points={flat([path.start, path.end])}
            stroke={BUS_COLOR}
            strokeWidth={4 * px}
            dash={[14 * px, 9 * px]}
            lineCap="round"
            hitStrokeWidth={interactive ? 16 * px : 0}
            listening={interactive}
            onMouseDown={(e) => {
              if (e.evt.button === 0) onSelect();
            }}
            onTouchStart={onSelect}
          />
          {dir &&
            busArrows(path).map((a, i) => {
              const c = toCanvas(a);
              const len = 9 * px;
              return (
                <Arrow
                  key={i}
                  points={[c.x - dir.x * len, c.y - dir.y * len, c.x + dir.x * len, c.y + dir.y * len]}
                  stroke={BUS_COLOR}
                  fill={BUS_COLOR}
                  strokeWidth={4 * px}
                  pointerLength={14 * px}
                  pointerWidth={14 * px}
                  listening={false}
                />
              );
            })}
          <Group listening={false}>
            {tag(path.start, 'СТАРТ')}
            {tag(path.end, 'ФИНИШ')}
          </Group>
          {handles && (
            <>
              {handle('start', path.start)}
              {handle('end', path.end)}
            </>
          )}
        </>
      )}
      {draft && (
        <>
          {cursor && <Line points={flat([draft, cursor])} stroke={BUS_COLOR} strokeWidth={3 * px} dash={[8 * px, 6 * px]} listening={false} />}
          <Circle {...toCanvas(draft)} radius={6 * px} fill={BUS_COLOR} stroke={OUTLINE} strokeWidth={2 * px} listening={false} />
        </>
      )}
    </Group>
  );
}
