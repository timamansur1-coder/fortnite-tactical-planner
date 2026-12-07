import { TACTICAL_COLORS } from '../domain/constants';
import s from './PropertiesPanel.module.css';

/** Выбор цвета из контрастной тактической палитры. */
export function ColorPalette({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return (
    <div className={s.palette} role="radiogroup" aria-label={label}>
      {TACTICAL_COLORS.map((c) => (
        <button
          key={c}
          role="radio"
          aria-checked={value.toLowerCase() === c.toLowerCase()}
          aria-label={c}
          title={c}
          className={s.swatch}
          style={{ background: c }}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  );
}
