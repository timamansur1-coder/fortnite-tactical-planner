import { memo, useLayoutEffect, useRef } from 'react';
import { Circle, Group, Shape } from 'react-konva';
import Konva from 'konva';
import type { MapObject, MapObjectType, NormalizedPoint } from '../types';
import { MAP_SIZE } from '../config/mapConfig';
import { canvasToNormalized, normalizedToCanvas } from '../utils/coordinates';
import { useCanvasFonts } from '../hooks/useCanvasFonts';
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
function drawMarker(c: CanvasRenderingContext2D, o: MapObject, selected: boolean, lod: Lod, captioned: boolean, mono: string, live = false): void {
  const kind = spriteKind(o);
  const r = lod.size / 2;
  if (lod.sprite) {
    c.imageSmoothingQuality = 'high';
    c.drawImage(getSprite(kind, live), -r, -r, lod.size, lod.size);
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
    c.font = `10px ${mono}`;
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
  /** Live: новые значки, появление плавное. */
  live: boolean;
  /** Виды лута, показанные при текущем зуме: новый вид в Live проявляется. */
  shown: MapObjectType[];
  /** Размер значка Live относительно базового: на телефоне мельче, чтобы значки меньше закрывали друг друга. */
  iconScale: number;
  canDrag: () => boolean;
  onSelect: (id: string) => void;
  onMove: (id: string, position: NormalizedPoint) => void;
}

const setCursor = (e: Konva.KonvaEventObject<MouseEvent>, cursor: string) => {
  const container = e.target.getStage()?.container();
  if (container) container.style.cursor = cursor;
};

const FADE_MS = 180;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Прозрачность вида лута в этот момент; пока кто-то проявляется, слой перерисовывается каждый кадр. */
function useFadeIn(shown: MapObjectType[], live: boolean) {
  const groupRef = useRef<Konva.Group>(null);
  const since = useRef(new Map<MapObjectType, number>());
  const key = shown.join();
  useLayoutEffect(() => {
    const now = performance.now();
    const instant = !live || reducedMotion();
    since.current = new Map(shown.map((t) => [t, instant ? -FADE_MS : (since.current.get(t) ?? now)]));
    if (![...since.current.values()].some((t) => now - t < FADE_MS)) return;
    const anim = new Konva.Animation(() => {
      if (performance.now() - now > FADE_MS) anim.stop();
    }, groupRef.current?.getLayer());
    anim.start();
    return () => {
      anim.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shown сравнивается по содержимому
  }, [key, live]);
  const alpha = (type: MapObjectType) => Math.min(1, (performance.now() - (since.current.get(type) ?? -FADE_MS)) / FADE_MS);
  return { groupRef, alpha };
}

/**
 * Вне разметки все маркеры — одна фигура Konva без событий (sceneFunc рисует прямо на canvas): тысячи объектов
 * не создают тысячи узлов и не участвуют в hit-detection. В разметке — узел на объект (выделение, перетаскивание).
 */
export const GameObjectsLayer = memo(function GameObjectsLayer(p: Props) {
  const { mono } = useCanvasFonts();
  const base = objectLod(p.zoomPct);
  // у значков Live нет рамки-бейджа — сам силуэт крупнее
  const lod = p.live && base.sprite ? { ...base, size: base.size * p.iconScale } : base;
  const { groupRef, alpha } = useFadeIn(p.shown, p.live);
  const captions = lod.sprite ? captionsThatFit(p.objects, lod.size, p.markerScale, p.labels) : new Set<string>();
  if (!p.interactive) {
    return (
      <Group ref={groupRef} listening={false}>
        <Shape
          listening={false}
          perfectDrawEnabled={false}
          sceneFunc={(ctx) => {
            const c = ctx._context;
            // одна матрица и прозрачность на вид: save/restore на каждый из тысяч объектов заметно дороже
            const base = c.getTransform();
            const opacity = c.globalAlpha;
            const alphas = new Map(p.shown.map((type) => [type, opacity * alpha(type)]));
            const k = base.a * p.markerScale;
            c.save();
            for (const o of p.objects) {
              const at = normalizedToCanvas(o.position, MAP_SIZE);
              c.setTransform(k, 0, 0, k, base.a * at.x + base.e, base.d * at.y + base.f);
              c.globalAlpha = alphas.get(o.type) ?? opacity;
              drawMarker(c, o, false, lod, captions.has(o.id), mono, p.live);
            }
            c.restore();
          }}
        />
      </Group>
    );
  }
  return (
    <Group>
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
            <Shape listening={false} perfectDrawEnabled={false} sceneFunc={(ctx) => drawMarker(ctx._context, o, selected, lod, captions.has(o.id), mono)} />
          </Group>
        );
      })}
    </Group>
  );
});
