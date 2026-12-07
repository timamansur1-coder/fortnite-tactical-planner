import { Check, X } from 'lucide-react';
import type { AnnotationCategory, LineStyle, RouteKind } from '../types';
import p from './Panel.module.css';
import s from './PropertiesPanel.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { ANNOTATION_CATEGORIES, MIN_ZONE_RADIUS, ROUTE_KINDS, STORM_COLORS, STORM_LABELS, STORM_PRESETS, TEXT_LIMITS } from '../domain/constants';

export const LINE_STYLES: { id: LineStyle; label: string }[] = [
  { id: 'solid', label: 'Сплошная' },
  { id: 'dashed', label: 'Пунктир' },
];

/** Настройки для новых элементов активного инструмента рисования. */
export function ToolSettingsSection() {
  const tool = useEditorStore((st) => st.activeTool);
  const players = useEditorStore((st) => st.strategy.players);
  const route = useEditorStore((st) => st.routeSettings);
  const setRoute = useEditorStore((st) => st.setRouteSettings);
  const draft = useEditorStore((st) => st.routeDraft);
  const cancelRoute = useEditorStore((st) => st.cancelRoute);
  const select = useEditorStore((st) => st.select);
  const zone = useEditorStore((st) => st.zoneSettings);
  const setZone = useEditorStore((st) => st.setZoneSettings);
  const storm = useEditorStore((st) => st.stormSettings);
  const setStorm = useEditorStore((st) => st.setStormSettings);
  const category = useEditorStore((st) => st.annotationCategory);
  const setCategory = useEditorStore((st) => st.setAnnotationCategory);

  if (tool === 'select') return null;

  return (
    <div className={p.section}>
      {tool === 'route' && (
        <div className={s.form}>
          <span className={p.label}>Чей маршрут</span>
          <select
            className={p.select}
            value={route.playerId ?? ''}
            onChange={(e) => setRoute({ playerId: e.target.value || null })}
            aria-label="Владелец нового маршрута"
          >
            <option value="">Команда</option>
            {players.map((pl, i) => (
              <option key={pl.id} value={pl.id}>{i + 1}. {pl.name}</option>
            ))}
          </select>
          <span className={p.label}>Тип</span>
          <select className={p.select} value={route.kind} onChange={(e) => setRoute({ kind: e.target.value as RouteKind })} aria-label="Тип нового маршрута">
            {ROUTE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
          <span className={p.label}>Линия</span>
          <select className={p.select} value={route.style} onChange={(e) => setRoute({ style: e.target.value as LineStyle })} aria-label="Стиль нового маршрута">
            {LINE_STYLES.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
      )}
      {tool === 'route' && (
        <>
          <p className={s.hint}>Клики ставят точки · двойной клик или Enter — завершить · Esc — отменить</p>
          <div className={s.actions}>
            <button
              className={p.button}
              disabled={!draft || draft.length < 2}
              onClick={() => {
                // кнопка не знает зум: близкие точки чистит только двойной клик/Enter
                const id = useEditorStore.getState().finishRoute(0);
                if (id) select({ kind: 'route', id });
              }}
            >
              <Check size={14} aria-hidden /> Завершить маршрут{draft ? ` (${draft.length})` : ''}
            </button>
            <button className={p.button} disabled={!draft} onClick={cancelRoute}>
              <X size={14} aria-hidden /> Отменить
            </button>
          </div>
        </>
      )}
      {tool === 'zone' && (
        <div className={s.form}>
          <span className={p.label}>Радиус</span>
          <RadiusInput value={zone.radius} onChange={(radius) => setZone({ radius })} label="Радиус новой зоны" />
          <span className={p.label}>Граница</span>
          <select className={p.select} value={zone.style} onChange={(e) => setZone({ style: e.target.value as LineStyle })} aria-label="Граница новой зоны">
            {LINE_STYLES.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
          <p className={`${s.hint} ${s.span2}`}>Клик — зона с этим радиусом · протянуть — задать радиус мышью</p>
        </div>
      )}
      {tool === 'storm' && (
        <div className={s.form}>
          <span className={p.label}>Зона</span>
          <StormPresetSelect value={storm.phase} onChange={(phase) => setStorm({ phase })} label="Номер новой зоны шторма" />
          <span className={p.label}>Подпись</span>
          <StormLabelInput value={storm.label} onChange={(label) => setStorm({ label })} label="Подпись новой зоны шторма" />
          <span className={p.label}>Цвет</span>
          <StormColorPicker value={storm.color} onChange={(color) => setStorm({ color })} />
          <p className={`${s.hint} ${s.span2}`}>Клик по карте — круг выбранной зоны. Радиусы пресетов приблизительные, правьте под сезон</p>
        </div>
      )}
      {tool === 'annotation' && (
        <div className={s.form}>
          <span className={p.label}>Категория</span>
          <select className={p.select} value={category} onChange={(e) => setCategory(e.target.value as AnnotationCategory)} aria-label="Категория новой заметки">
            {ANNOTATION_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <p className={`${s.hint} ${s.span2}`}>Клик по карте — заметка, текст вводится справа</p>
        </div>
      )}
    </div>
  );
}

/** Радиус в единицах сетки: ползунок + точное число. */
export function RadiusInput({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className={s.radius}>
      <input
        type="range"
        min={MIN_ZONE_RADIUS}
        max={3000}
        step={10}
        value={Math.min(value, 3000)}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
      <input
        type="number"
        className={`${p.input} mono`}
        min={MIN_ZONE_RADIUS}
        max={10000}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v > 0) onChange(v);
        }}
        aria-label={`${label}, число`}
      />
    </div>
  );
}

/** Номер зоны шторма из пресетов (подпись показывает радиус пресета). */
export function StormPresetSelect({ value, onChange, label }: { value: number; onChange: (phase: number) => void; label: string }) {
  return (
    <select className={p.select} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}>
      {STORM_PRESETS.map((z) => (
        <option key={z.phase} value={z.phase}>{z.label} — {z.radius}</option>
      ))}
    </select>
  );
}

/** Подпись круга шторма: свободный текст с подсказками «Текущая / Следующая зона». */
export function StormLabelInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <>
      <input className={p.input} list="storm-labels" value={value} maxLength={TEXT_LIMITS.stormLabel} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      <datalist id="storm-labels">
        {STORM_LABELS.map((l) => <option key={l} value={l} />)}
      </datalist>
    </>
  );
}

export function StormColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className={s.actions} role="radiogroup" aria-label="Цвет обводки шторма">
      {STORM_COLORS.map((c) => (
        <button key={c} role="radio" aria-checked={value === c} className={`${p.button} ${value === c ? p.active : ''}`} onClick={() => onChange(c)}>
          <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: c }} aria-hidden /> {c === STORM_COLORS[0] ? 'Неон' : 'Белый'}
        </button>
      ))}
    </div>
  );
}
