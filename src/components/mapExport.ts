import type Konva from 'konva';
import { MAP_SIZE } from '../config/mapConfig';
import { useEditorStore } from '../store/useEditorStore';

/** Konva Stage карты; регистрирует MapCanvas (callback ref). */
let stage: Konva.Stage | null = null;
export const registerMapStage = (s: Konva.Stage | null): void => {
  stage = s;
};

export const getMapStage = (): Konva.Stage | null => stage;

/** Предел стороны картинки: на большом зуме pixelRatio уменьшается, чтобы не упереться в лимит canvas. */
const MAX_SIDE = 4096;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * PNG всей карты активного этапа (data URL). На время снимка убирает выделение и черновик маршрута,
 * потом возвращает их. Бросает ошибку, если карта не готова или canvas «испорчен» чужой картинкой.
 */
export async function exportMapPng(): Promise<string> {
  const st = stage;
  if (!st) throw new Error('Карта ещё не загружена');
  const before = useEditorStore.getState();
  const saved = { selection: before.selection, routeDraft: before.routeDraft, busDraft: before.busDraft, selectedObjectId: before.selectedObjectId, forecastOn: before.forecastOn };
  useEditorStore.setState({ selection: null, routeDraft: null, busDraft: null, selectedObjectId: null, forecastOn: false }); // прогноз без подписи на картинке вводил бы в заблуждение
  try {
    await nextFrame(); // React и Konva успевают перерисовать слой без служебных элементов
    const side = MAP_SIZE * st.scaleX();
    return st.toDataURL({
      x: st.x(),
      y: st.y(),
      width: side,
      height: side,
      pixelRatio: Math.min(2, MAX_SIDE / side),
      mimeType: 'image/png',
    });
  } finally {
    const now = useEditorStore.getState();
    if (now.strategy.id === before.strategy.id && now.activeStage === before.activeStage) useEditorStore.setState(saved);
  }
}
