import { Eye, EyeOff, ZoomIn } from 'lucide-react';
import type { LootMode, MapObjectType } from '../types';
import s from './LootBar.module.css';
import l from '../styles/live.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { spriteUrl } from './gameObjectSprites';

/** Как режим выглядит и читается — общее для кнопок на карте и строк LayersPanel. */
export const LOOT_MODE_VIEW: Record<LootMode, { Icon: typeof Eye; label: string; hint: string }> = {
  auto: { Icon: ZoomIn, label: 'авто', hint: 'авто, видны при приближении' },
  always: { Icon: Eye, label: 'всегда', hint: 'видны всегда' },
  hidden: { Icon: EyeOff, label: 'скрыт', hint: 'скрыты' },
};

const BUTTONS: { type: MapObjectType; label: string }[] = [
  { type: 'chest', label: 'Сундуки' },
  { type: 'ammo_box', label: 'Патроны' },
  { type: 'vehicle', label: 'Машины' },
];

/** Кнопки лута поверх карты: нажатие переключает авто → всегда → скрыт. */
export function LootBar() {
  const modes = useEditorStore((st) => st.lootModes);
  const cycle = useEditorStore((st) => st.cycleLootMode);
  const live = useEditorStore((st) => st.liveMode);
  return (
    <div className={live ? `${l.group} ${s.liveBar}` : s.bar} role="group" aria-label="Лут на карте" data-map-overlay>
      {BUTTONS.map(({ type, label }) => {
        const mode = modes[type];
        const { Icon, label: modeLabel, hint } = LOOT_MODE_VIEW[mode];
        return (
          <button key={type} className={live ? `${l.btn} ${s.liveBtn} ${s[`live-${mode}`] ?? ''}` : `${s.btn} ${s[mode]}`} aria-label={`${label}: ${hint}`} title={`${label}: ${hint}`} onClick={() => cycle(type)}>
            <img className={s.sprite} src={spriteUrl(type, live)} width={22} height={22} alt="" />
            <span className={s.text}>
              <span>{label}</span>
              <span className={s.mode}>
                <Icon size={12} aria-hidden /> {modeLabel}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
