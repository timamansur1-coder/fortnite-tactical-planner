import { memo } from 'react';
import { Circle, Group, Layer, Shape } from 'react-konva';
import type Konva from 'konva';
import type { MapObject, NormalizedPoint } from '../types';
import { MAP_SIZE } from '../config/mapConfig';
import { canvasToNormalized, normalizedToCanvas } from '../utils/coordinates';
import { freeRects, type Rect } from '../domain/labelLayout';
import { DOT_SHAPE, KIND_COLOR, getSprite, hitRadiusPx, objectLod, spriteKind } from './gameObjectSprites';

const OUTLINE = '#0D1117';
const CAPTION_CHAR_PX = 6; // ширина знака моноширинного 10 px (с запасом)
const CAPTION_MAX_PX = 80;
const CAPTION_GAP_PX = 3;

const captionOf = (o: MapObject) => (o.source === 'MOCK_SAMPLE' ? 'MOCK' : o.label);

/** id объектов, чья подпись не ложится ни на значки, ни на названия локаций, ни на другую подпись. */
function captionsThatFit(objects: MapObject[], size: number, markerScale: number, labels: Rect[]): Set<string> {
  const at = (o: MapObject) => {
    const c = normalizedToCanvas(o.position, MAP_SIZE);
    return { x: c.x / markerScale, y: c.y / markerScale };
  };
  const named = objects.filter(captionOf);
  const icons = objects.map((o) => ({ x: at(o).x - size / 2, y: at(o).y - size / 2, w: size, h: size }));
  const free = freeRects(
    named.map((o) => {
      const w = Math.min(CAPTION_MAX_PX, (captionOf(o)?.length ?? 0) * CAPTION_CHAR_PX);
      return { x: at(o).x - w / 2, y: at(o).y + size / 2 + 1, w, h: 14 };
    }),
    [...icons, ...labels],
  );
  return new Set(named.filter((_, i) => free[i]).map((o) => o.id));
}

/** Маркер в пикселях экрана, центр в (0,0): точка издалека, спрайт вблизи. Без теней — их цена на тысячах маркеров. */
function drawMarker(c: CanvasRenderingContext2D, o: MapObject, selected: boolean, lod: Lod, captioned: boolean): void {
  const kind = spriteKind(o);
  const r = lod.size / 2;
  if (lod.sprite) {
    c.imageSmoothingQuality = 'high';
    c.drawImage(getSprite(kind), -r, -r, lod.size, lod.size);
  } else {
    c.beginPath();
    const form = DOT_SHAPE[kind];
    if (form === 'circle') c.arc(0, 0, r, 0, Math.PI * 2);
    else form.forEach(([x, y], i) => (i ? c.lineTo(x * r, y * r) : c.moveTo(x * r, y * r)));
    c.closePath();
    c.fillStyle = KIND_COLOR[kind];
    c.strokeStyle = OUTLINE;
    c.lineWidth = 1;
    c.fill();
    c.stroke();
  }
  if (selected) ring(c, r + 4, '#3B82F6', 3);
  const mock = o.source === 'MOCK_SAMPLE';
  if (mock) {
    c.setLineDash([3, 3]);
    ring(c, r + 3, '#FFFFFF', 1.5);
    c.setLineDash([]);
  }
  const caption = captionOf(o);
  if (caption && captioned) {
    c.font = '10px Consolas, monospace';
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.lineWidth = 3;
    c.strokeStyle = OUTLINE;
    c.strokeText(caption, 0, r + CAPTION_GAP_PX, CAPTION_MAX_PX);
    c.fillStyle = '#FFFFFF';
    c.fillText(caption, 0, r + CAPTION_GAP_PX, CAPTION_MAX_PX);
  }
}

function ring(c: CanvasRenderingContext2D, r: number, color: string, width: number): void {
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

type Lod = ReturnType<typeof objectLod>;

interface Props {
  /** Уже отсечённые по видимой области (cullToRect). */
  objects: MapObject[];
  /** Зум в % от «вписать»: выбирает точку или спрайт и размер на экране. */
  zoomPct: number;
  /** Режим разметки: маркеры выделяются и перетаскиваются. */
  interactive: boolean;
  /** 1 / масштаб камеры: держит размер маркера на экране постоянным. */
  markerScale: number;
  /** Названия локаций на экране (координаты холста × масштаб камеры) — подписи объектов их обходят. */
  labels: Rect[];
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
  const lod = objectLod(p.zoomPct);
  const captions = lod.sprite ? captionsThatFit(p.objects, lod.size, p.markerScale, p.labels) : new Set<string>();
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
              drawMarker(c, o, false, lod, captions.has(o.id));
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
            onTouchStart={() => p.onSelect(o.id)} // касание не даёт mousedown у слушающих фигур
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
            <Circle radius={hitRadiusPx(lod.size)} fill="transparent" />
            <Shape listening={false} perfectDrawEnabled={false} sceneFunc={(ctx) => drawMarker(ctx._context, o, selected, lod, captions.has(o.id))} />
          </Group>
        );
      })}
    </Layer>
  );
});
