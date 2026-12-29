import { ArrowLeftRight, Check, Trash2, X } from 'lucide-react';
import type { AnnotationCategory, LineStyle, RouteKind } from '../types';
import p from './Panel.module.css';
import s from './PropertiesPanel.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { ANNOTATION_CATEGORIES, MIN_ZONE_RADIUS, ROUTE_KINDS, STORM_COLORS, STORM_LABELS, STORM_PHASE_MAX, TEXT_LIMITS } from '../domain/constants';
import { activeStormProfile, useStormPhasesStore } from '../store/useStormPhasesStore';
import { findPhase, phaseCircleRadius } from '../domain/stormPhases';
import { ForecastToggle } from './StormForecast';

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
          <StormProfileSelect />
          <span className={p.label}>Зона</span>
          <StormPresetSelect value={storm.phase} onChange={(phase) => setStorm({ phase })} label="Номер новой зоны шторма" />
          <StormPhaseInfo phase={storm.phase} />
          <span className={p.label}>Подпись</span>
          <StormLabelInput value={storm.label} onChange={(label) => setStorm({ label })} label="Подпись новой зоны шторма" />
          <span className={p.label}>Цвет</span>
          <StormColorPicker value={storm.color} onChange={(color) => setStorm({ color })} />
          <p className={`${s.hint} ${s.span2}`}>Клик по карте — круг выбранной зоны с радиусом из игровых данных</p>
          <ForecastToggle className={`${p.button} ${s.span2}`} />
        </div>
      )}
      {tool === 'bus' && (
        <div className={s.form}>
          <p className={`${s.hint} ${s.span2}`}>Два клика: точка входа → точка выхода. Концы линии можно тянуть мышью или пальцем</p>
          <BusControls />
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

/** Фазы 1..12 из игровых данных (storm-phases.json); без данных — просто номера, радиус задаётся вручную. */
export function StormPresetSelect({ value, onChange, label }: { value: number; onChange: (phase: number) => void; label: string }) {
  useStormPhasesStore((st) => st.file); // перерисовка после загрузки файла
  const profile = activeStormProfile();
  return (
    <select className={p.select} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}>
      {Array.from({ length: STORM_PHASE_MAX }, (_, i) => i + 1).map((n) => {
        const f = findPhase(profile, n);
        return <option key={n} value={n}>Зона {n}{f ? ` — ${f.radiusMeters} м (${phaseCircleRadius(f)})` : ''}</option>;
      })}
    </select>
  );
}

/** Профиль данных: Battle Royale / Competitive (Showdown). */
export function StormProfileSelect() {
  const file = useStormPhasesStore((st) => st.file);
  const error = useStormPhasesStore((st) => st.error);
  const profileId = useStormPhasesStore((st) => st.profileId);
  const setProfile = useStormPhasesStore((st) => st.setProfile);
  if (!file) return <p className={`${s.hint} ${s.span2}`}>{error ?? 'Фазы шторма загружаются…'}</p>;
  return (
    <>
      <span className={p.label}>Данные</span>
      <select className={p.select} value={profileId} onChange={(e) => setProfile(e.target.value === 'br' ? 'br' : 'competitive')} aria-label="Профиль фаз шторма">
        {file.profiles.map((pr) => <option key={pr.id} value={pr.id}>{pr.label}</option>)}
      </select>
    </>
  );
}

/** Тайминги фазы: ожидание / сужение / урон в секунду (из игры; Radius = радиус к концу сужения). */
export function StormPhaseInfo({ phase }: { phase: number }) {
  useStormPhasesStore((st) => st.file);
  useStormPhasesStore((st) => st.profileId);
  const f = findPhase(activeStormProfile(), phase);
  if (!f) return null;
  return (
    <p className={`${s.hint} ${s.span2}`} data-testid="storm-phase-info">
      Ожидание {f.waitSec} с · сужение {f.shrinkSec} с · урон {f.damagePerSecond}/с · радиус {f.radiusMeters} м{f.radiusGrid === 0 ? ' (полное схлопывание)' : ''}
    </p>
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
        <button key={c} role="radio" aria-checked={value === c} className={`${p.button} ${value === c ? p.rest : ''}`} onClick={() => onChange(c)}>
          <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: c }} aria-hidden /> {c === STORM_COLORS[0] ? 'Неон' : 'Белый'}
        </button>
      ))}
    </div>
  );
}

/** Управление путём автобуса активного этапа: направление, коридор, сброс. */
export function BusControls() {
  const bus = useEditorStore((st) => st.strategy.stages[st.activeStage].busPath);
  const reverseBus = useEditorStore((st) => st.reverseBus);
  const setCorridor = useEditorStore((st) => st.setBusCorridor);
  const clearBus = useEditorStore((st) => st.clearBus);
  if (!bus) return <p className={`${s.hint} ${s.span2}`}>Пути автобуса на этом этапе нет</p>;
  return (
    <>
      <label className={`${s.span2} ${s.check}`}>
        <input type="checkbox" checked={bus.showCorridor} onChange={(e) => setCorridor(e.target.checked)} />
        Коридор планирования высадки
      </label>
      <p className={`${s.hint} ${s.span2}`}>Ширина коридора — ориентир для планирования, не игровые данные</p>
      <div className={`${s.span2} ${s.actions}`}>
        <button className={p.button} onClick={reverseBus} title="Поменять вход и выход местами"><ArrowLeftRight size={14} aria-hidden /> Инвертировать</button>
        <button className={p.button} onClick={clearBus} title="Убрать путь автобуса с этапа"><Trash2 size={14} aria-hidden /> Сбросить</button>
      </div>
    </>
  );
}
