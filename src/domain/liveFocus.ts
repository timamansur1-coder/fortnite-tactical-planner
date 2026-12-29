import type { NormalizedPoint, StageSnapshot, TacticalSelection } from '../types';

export interface FocusTarget {
  center: NormalizedPoint;
  /** Радиус области в единицах сетки: камера вписывает её целиком. Нет — обычный приближенный зум к точке. */
  radius?: number;
}

/**
 * Куда вести камеру по Space («активная зона/спот»): выделенный элемент → последний круг шторма этапа →
 * последняя зона → путь автобуса (его середина) → первая заметка → null (вписать всю карту).
 */
export function activeFocus(snap: StageSnapshot, sel: TacticalSelection | null): FocusTarget | null {
  const byId = <T extends { id: string }>(list: T[]) => (sel ? list.find((x) => x.id === sel.id) : undefined);
  if (sel?.kind === 'storm') {
    const c = byId(snap.stormCircles);
    if (c) return { center: c.center, radius: c.radius };
  }
  if (sel?.kind === 'zone') {
    const z = byId(snap.zones);
    if (z) return { center: z.center, radius: z.radius };
  }
  if (sel?.kind === 'annotation') {
    const a = byId(snap.annotations);
    if (a) return { center: a.position };
  }
  if (sel?.kind === 'player') {
    const p = snap.placements.find((x) => x.playerId === sel.id);
    if (p) return { center: p.position };
  }
  const storm = snap.stormCircles[snap.stormCircles.length - 1];
  if (storm) return { center: storm.center, radius: storm.radius };
  const zone = snap.zones[snap.zones.length - 1];
  if (zone) return { center: zone.center, radius: zone.radius };
  const bus = snap.busPath;
  if (bus) return { center: { x: Math.round((bus.start.x + bus.end.x) / 2), y: Math.round((bus.start.y + bus.end.y) / 2) } };
  const note = snap.annotations[0];
  return note ? { center: note.position } : null;
}

/** Space без круга (точка, маршрут): 250% от «вписать в экран». */
export const SPOT_FOCUS_ZOOM = 2.5;

/** Переход к локации, раз от «вписать в экран». Не меньше LOOT_ICON_ZOOM: после перехода лут — значками. */
export const POI_FOCUS_ZOOM = { desktop: 8, mobile: 9 }; // на телефоне значки теснее
