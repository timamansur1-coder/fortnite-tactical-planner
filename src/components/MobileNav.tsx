import { Layers, Radio, SlidersHorizontal } from 'lucide-react';
import s from './MobileNav.module.css';
import { useEditorStore } from '../store/useEditorStore';

export type MobileSheet = 'layers' | 'props' | null;

/** Нижняя навигация на телефоне: открывает панели Layers / Properties шторкой и включает Live. */
export function MobileNav({ sheet, onSheet }: { sheet: MobileSheet; onSheet: (s: MobileSheet) => void }) {
  const live = useEditorStore((st) => st.liveMode);
  const setLive = useEditorStore((st) => st.setLiveMode);
  const hasSelection = useEditorStore((st) => st.selection !== null || st.selectedObjectId !== null);
  const toggle = (x: Exclude<MobileSheet, null>) => onSheet(sheet === x ? null : x);
  return (
    <nav className={s.nav} aria-label="Панели">
      <button className={`${s.item} ${sheet === 'layers' ? s.on : ''}`} aria-pressed={sheet === 'layers'} onClick={() => toggle('layers')} disabled={live}>
        <Layers size={20} aria-hidden />
        <span>Слои</span>
      </button>
      <button className={`${s.item} ${sheet === 'props' ? s.on : ''}`} aria-pressed={sheet === 'props'} onClick={() => toggle('props')} disabled={live}>
        <span className={s.iconWrap}>
          <SlidersHorizontal size={20} aria-hidden />
          {hasSelection && sheet !== 'props' && <span className={s.dot} aria-label="есть выделение" />}
        </span>
        <span>Свойства</span>
      </button>
      <button
        className={`${s.item} ${live ? s.on : ''}`}
        aria-pressed={live}
        onClick={() => {
          onSheet(null);
          setLive(!live);
        }}
      >
        <Radio size={20} aria-hidden />
        <span>Live</span>
      </button>
    </nav>
  );
}
