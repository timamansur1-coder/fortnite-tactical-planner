import { Bus, Check, Circle, CloudLightning, MousePointer2, Spline, Trash2, Type, Undo2, X } from 'lucide-react';
import type { EditorTool } from '../types';
import s from './MapQuickBar.module.css';
import l from '../styles/ui.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { TOOLS } from '../domain/constants';

const TOOL_ICONS: Record<EditorTool, typeof Circle> = {
  select: MousePointer2,
  route: Spline,
  zone: Circle,
  annotation: Type,
  storm: CloudLightning,
  bus: Bus,
};

/**
 * Кнопки поверх карты.
 * - Панель черновика (маршрут / автобус): на любом экране — завершить и отменить без клавиатуры.
 * - Быстрые инструменты и «Удалить выделенное»: только на телефоне (на десктопе это в Properties и клавишах).
 */
export function MapQuickBar({ minGap }: { minGap: number }) {
  const tool = useEditorStore((st) => st.activeTool);
  const setTool = useEditorStore((st) => st.setActiveTool);
  const routeDraft = useEditorStore((st) => st.routeDraft);
  const busDraft = useEditorStore((st) => st.busDraft);
  const selection = useEditorStore((st) => st.selection);
  const authoring = useEditorStore((st) => st.authoringMode);
  const live = useEditorStore((st) => st.liveMode);

  const draftClass = `${l.group} ${s.draft} ${live ? s.draftLive : ''}`;

  const finish = () => {
    const ed = useEditorStore.getState();
    const id = ed.finishRoute(minGap);
    if (id) ed.select({ kind: 'route', id });
  };

  return (
    <>
      {!authoring && !live && (
        <div className={`${l.group} ${s.rail}`} role="toolbar" aria-label="Инструменты" data-map-overlay>
          {TOOLS.map((t) => {
            const Icon = TOOL_ICONS[t.id];
            const on = tool === t.id;
            return (
              <button key={t.id} className={`${l.btn} ${!on ? '' : t.id === 'select' ? l.rest : l.on}`} aria-pressed={on} aria-label={t.label} title={t.label} onClick={() => setTool(on && t.id !== 'select' ? 'select' : t.id)}>
                <Icon size={18} aria-hidden />
              </button>
            );
          })}
        </div>
      )}

      {routeDraft && (
        <div className={draftClass} role="group" aria-label="Черновик маршрута" data-map-overlay>
          <span className={s.draftText}>
            Маршрут · <span className="mono">{routeDraft.length}</span> {pointsWord(routeDraft.length)}
          </span>
          <button className={`${l.btn} ${s.pill}`} disabled={routeDraft.length === 0} onClick={() => useEditorStore.setState({ routeDraft: routeDraft.length > 1 ? routeDraft.slice(0, -1) : null })} title="Убрать последнюю точку">
            <Undo2 size={15} aria-hidden /> <span className={s.pillLabel}>Точка</span>
          </button>
          <button className={`${l.btn} ${l.on}`} disabled={routeDraft.length < 2} onClick={finish} title="Завершить маршрут (Enter)">
            <Check size={15} aria-hidden /> Готово
          </button>
          <button className={`${l.btn} ${s.pill}`} onClick={() => useEditorStore.getState().cancelRoute()} title="Отменить (Esc)" aria-label="Отменить маршрут">
            <X size={15} aria-hidden />
          </button>
        </div>
      )}

      {busDraft && !routeDraft && (
        <div className={draftClass} role="group" aria-label="Черновик пути автобуса" data-map-overlay>
          <span className={s.draftText}>Автобус: поставьте конечную точку</span>
          <button className={`${l.btn} ${s.pill}`} onClick={() => useEditorStore.setState({ busDraft: null })} aria-label="Отменить путь автобуса" title="Отменить (Esc)">
            <X size={15} aria-hidden />
          </button>
        </div>
      )}

      {selection && !routeDraft && !busDraft && !authoring && !live && (
        <div className={`${l.group} ${s.draft} ${s.mobileOnly}`} role="group" aria-label="Выделенный элемент" data-map-overlay>
          <span className={s.draftText}>Выбрано: {KIND_LABEL[selection.kind] ?? selection.kind}</span>
          <button className={`${l.btn} ${s.pill} ${s.danger}`} onClick={() => useEditorStore.getState().deleteSelection()}>
            <Trash2 size={15} aria-hidden /> {selection.kind === 'player' ? 'Снять' : 'Удалить'}
          </button>
          <button className={`${l.btn} ${s.pill}`} onClick={() => useEditorStore.getState().select(null)} aria-label="Снять выделение">
            <X size={15} aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}

const KIND_LABEL: Record<string, string> = {
  player: 'игрок',
  route: 'маршрут',
  zone: 'зона',
  annotation: 'заметка',
  storm: 'зона шторма',
  bus: 'путь автобуса',
};

function pointsWord(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'точка';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'точки';
  return 'точек';
}
