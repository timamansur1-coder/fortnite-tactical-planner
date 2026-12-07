import { memo } from 'react';
import { Circle, Group, Layer, Shape } from 'react-konva';
import type Konva from 'konva';
import type { MapObject, MapObjectType, NormalizedPoint } from '../types';
import { MAP_SIZE } from '../config/mapConfig';
import { canvasToNormalized, normalizedToCanvas } from '../utils/coordinates';
import { MAP_OBJECT_TYPES } from '../domain/mapObjects';

/** Радиус зоны попадания маркера в пикселях экрана (до масштаба). */
export const MARKER_HIT_RADIUS = 14;
const OUTLINE = '#0D1117';
const COLOR = Object.fromEntries(MAP_OBJECT_TYPES.map((t) => [t.id, t.color])) as Record<MapObjectType, string>;

/** Маркер в пикселях экрана (≈20 px), центр в (0,0). Форма + цвет: различимы и без цвета. Без теней — их цена на тысячах маркеров. */
function drawMarker(c: CanvasRenderingContext2D, o: MapObject, selected: boolean, dot: boolean): void {
  const mock = o.source === 'MOCK_SAMPLE';
  c.lineJoin = 'round';
  c.strokeStyle = OUTLINE;
  c.fillStyle = COLOR[o.type];
  c.lineWidth = dot ? 1.5 : 2;
  c.beginPath();
  if (dot) c.arc(0, 0, 4, 0, Math.PI * 2);
  else {
    switch (o.type) {
      case 'chest': c.rect(-9, -8, 18, 16); break; // квадрат с крышкой
      case 'ammo_box': c.rect(-10, -6, 20, 12); break; // широкий ящик с патронами
      case 'floor_loot': c.moveTo(0, -9); c.lineTo(9, 0); c.lineTo(0, 9); c.lineTo(-9, 0); c.closePath(); break; // ромб
      case 'npc': c.arc(0, 0, 9, 0, Math.PI * 2); break; // круг с «головой»
      case 'vending_machine': c.rect(-6, -10, 12, 20); break; // высокий прямоугольник с окном
      case 'vehicle': c.moveTo(0, -10); c.lineTo(9.5, 6.5); c.lineTo(-9.5, 6.5); c.closePath(); break; // треугольник
    }
  }
  c.fill();
  c.stroke();
  if (!dot) {
    c.fillStyle = OUTLINE;
    c.beginPath();
    if (o.type === 'chest') { c.moveTo(-9, -2); c.lineTo(9, -2); }
    else if (o.type === 'ammo_box') for (const x of [-4, 0, 4]) { c.moveTo(x, -3); c.lineTo(x, 3); }
    c.stroke();
    if (o.type === 'npc') { c.beginPath(); c.arc(0, -2, 3, 0, Math.PI * 2); c.fill(); }
    if (o.type === 'vending_machine') c.fillRect(-3, -7, 6, 7);
  }
  if (selected) ring(c, 16, '#3B82F6', 3);
  if (mock) {
    c.setLineDash([3, 3]);
    ring(c, dot ? 7 : 13.5, '#FFFFFF', 1.5);
    c.setLineDash([]);
  }
  const caption = mock ? 'MOCK' : o.label;
  if (caption && !dot) {
    c.font = '10px Consolas, monospace';
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.lineWidth = 3;
    c.strokeStyle = OUTLINE;
    c.strokeText(caption, 0, 16, 80);
    c.fillStyle = '#FFFFFF';
    c.fillText(caption, 0, 16, 80);
  }
}

function ring(c: CanvasRenderingContext2D, r: number, color: string, width: number): void {
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

/** Мелкие типы, которые на дальнем зуме рисуются точками. */
export const MINOR_OBJECT_TYPES: ReadonlySet<MapObjectType> = new Set(['floor_loot', 'ammo_box']);

interface Props {
  /** Уже отсечённые по видимой области (cullToRect). */
  objects: MapObject[];
  /** Дальний зум: мелкие типы — точками. */
  simplifyMinor: boolean;
  /** Режим разметки: маркеры выделяются и перетаскиваются. */
  interactive: boolean;
  /** Масштаб маркера в единицах холста: держит размер на экране постоянным. */
  markerScale: number;
  selectedId: string | null;
  canDrag: () => boolean;
  onSelect: (id: string) => void;
  onMove: (id: string, position: NormalizedPoint) => void;
}

const setCursor = (e: Konva.KonvaEventObject<MouseEvent>, cursor: string) => {
  const container = e.target.getStage()?.container();
  if (container) container.style.cursor = cursor;
};

/**
 * Вне разметки все маркеры — одна фигура Konva без событий (sceneFunc рисует прямо на canvas): тысячи объектов
 * не создают тысячи узлов и не участвуют в hit-detection. В разметке — узел на объект (выделение, перетаскивание).
 */
export const GameObjectsLayer = memo(function GameObjectsLayer(p: Props) {
  const dot = (o: MapObject) => p.simplifyMinor && MINOR_OBJECT_TYPES.has(o.type);
  if (!p.interactive) {
    return (
      <Layer listening={false}>
        <Shape
          listening={false}
          perfectDrawEnabled={false}
          sceneFunc={(ctx) => {
            const c = ctx._context;
            for (const o of p.objects) {
              const at = normalizedToCanvas(o.position, MAP_SIZE);
              c.save();
              c.translate(at.x, at.y);
              c.scale(p.markerScale, p.markerScale);
              drawMarker(c, o, false, dot(o));
              c.restore();
            }
          }}
        />
      </Layer>
    );
  }
  return (
    <Layer>
      {p.objects.map((o) => {
        const c = normalizedToCanvas(o.position, MAP_SIZE);
        const selected = o.id === p.selectedId;
        const asDot = dot(o);
        return (
          <Group
            key={o.id}
            name="map-object"
            x={c.x}
            y={c.y}
            scaleX={p.markerScale}
            scaleY={p.markerScale}
            draggable
            onMouseDown={(e) => {
              if (e.evt.button === 0) p.onSelect(o.id);
            }}
            onDragStart={(e) => {
              if (!p.canDrag()) e.target.stopDrag(); // Space + drag = пан камеры, а не перенос маркера
            }}
            onDragEnd={(e) => {
              const n = canvasToNormalized({ x: e.target.x(), y: e.target.y() }, MAP_SIZE);
              // react-konva не вернёт узел, если prop x/y не изменился, — ставим зажатую позицию сами
              e.target.position(normalizedToCanvas(n, MAP_SIZE));
              p.onMove(o.id, n);
            }}
            onMouseEnter={(e) => setCursor(e, 'move')}
            onMouseLeave={(e) => setCursor(e, '')}
          >
            {/* увеличенная зона попадания */}
            <Circle radius={MARKER_HIT_RADIUS} fill="transparent" />
            <Shape listening={false} perfectDrawEnabled={false} sceneFunc={(ctx) => drawMarker(ctx._context, o, selected, asDot)} />
          </Group>
        );
      })}
    </Layer>
  );
});
