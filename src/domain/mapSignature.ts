import type { ApiPoi } from '../types';

/**
 * Сигнатура карты: короткий хэш URL текстуры и списка POI (id, название, целые мировые x/y, по id).
 * Одна функция для приложения и CLI `sync-spawns`: поменялись POI или картинка — поменялась сигнатура.
 * Без браузерных API и idb-keyval, чтобы её можно было импортировать из Node.
 */
export function mapSignature(map: { imageUrl: string; pois: ApiPoi[] }): string {
  const pois = [...map.pois]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((p) => `${p.id}|${p.name}|${Math.round(p.world.x)}|${Math.round(p.world.y)}`);
  return fnv1a([map.imageUrl, ...pois].join('\n'));
}

/** FNV-1a 32 бита → 8 hex-символов. Для сравнения версий, не для защиты. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
