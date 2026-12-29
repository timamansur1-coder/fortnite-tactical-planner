import { useState } from 'react';
import { ChevronDown, ChevronUp, Radar, TriangleAlert, X } from 'lucide-react';
import { Circle, Group } from 'react-konva';
import s from './StormForecast.module.css';
import l from '../styles/ui.module.css';
import { MAP_SIZE } from '../config/mapConfig';
import { forecastProbability, forecastSource, stormForecast, type StormForecast } from '../domain/stormForecast';
import { findPhase, phaseCircleRadius, STORM_PHASE_COUNT } from '../domain/stormPhases';
import { useEditorStore } from '../store/useEditorStore';
import { activeStormProfile, useStormPhasesStore } from '../store/useStormPhasesStore';
import type { NormalizedPoint } from '../types';
import { normalizedToCanvas } from '../utils/coordinates';

/** Перетаскиваемый круг: прогноз идёт за пальцем, в стратегию позиция попадает только в конце. */
export type StormDrag = { id: string; center: NormalizedPoint } | null;

/** Что показывать по кнопке «Прогноз»; null — прогноз выключен. Ничего не сохраняется: всё считается из кругов этапа. */
function useStormForecast() {
  const on = useEditorStore((st) => st.forecastOn && !st.authoringMode);
  const circles = useEditorStore((st) => st.strategy.stages[st.activeStage].stormCircles);
  const selection = useEditorStore((st) => st.selection);
  const file = useStormPhasesStore((st) => st.file);
  const error = useStormPhasesStore((st) => st.error);
  useStormPhasesStore((st) => st.profileId);
  if (!on) return null;
  const source = forecastSource(circles, selection);
  const profile = activeStormProfile();
  const forecast = source && stormForecast(profile, source.phase + 1);
  const phase = source ? findPhase(profile, source.phase) : undefined;
  const message = !file
    ? error ?? 'Фазы шторма загружаются…'
    : !source
      ? 'Поставьте круг шторма: инструмент «Шторм», затем нажмите на карту.'
      : source.phase >= STORM_PHASE_COUNT
        ? 'Это последняя зона — дальше прогнозировать нечего.'
        : !forecast
          ? 'Для этой фазы прогноза нет.'
          : null;
  return {
    source,
    forecast,
    message,
    gridPerCm: file?.gridPerCm ?? 0,
    zone: source && source.phase < STORM_PHASE_COUNT ? source.phase + 1 : null,
    /** Радиус круга изменён вручную (или поставлен по другому профилю). */
    mismatch: source && phase && forecast && source.radius !== phaseCircleRadius(phase) ? phase : null,
  };
}

const FILL = '255,170,20';
const LINE = '#FFFFFF';
const UNDER = '#0D1117';

/** Заливка: чем гуще, тем вероятнее (относительно самой вероятной точки этой зоны). */
function fillStops(f: StormForecast, outer: number) {
  const marks = f.kind === 'inside' ? [f.safe ?? 0] : [f.inner, Math.abs(f.shift - f.radius), f.shift];
  const at = [...new Set([...Array.from({ length: 33 }, (_, i) => i / 32), ...marks.map((m) => Math.min(1, m / outer))])].sort((a, b) => a - b);
  const p = at.map((t) => forecastProbability(f, t * outer));
  const max = Math.max(...p);
  return at.flatMap((t, i) => [t, `rgba(${FILL},${max > 0 && p[i]! > 0 ? (0.1 + 0.42 * (p[i]! / max)).toFixed(3) : 0})`]);
}

/** Слой прогноза: лежит под лутом, названиями и маршрутами, нажатия не ловит. */
export function ForecastShapes({ px, drag }: { px: number; drag: StormDrag }) {
  const v = useStormForecast();
  if (!v?.forecast || !v.source) return null;
  const f = v.forecast;
  const toCanvas = (cm: number) => (cm * v.gridPerCm * MAP_SIZE) / 10000;
  const center = normalizedToCanvas(drag?.id === v.source.id ? drag.center : v.source.center, MAP_SIZE);
  const outer = f.kind === 'ring' ? f.outer : f.from;
  const outline = (cm: number, dash?: number[]) => (
    <>
      <Circle radius={toCanvas(cm)} stroke={UNDER} strokeWidth={6 * px} opacity={0.7} dash={dash?.map((d) => d * px)} lineCap="round" />
      <Circle radius={toCanvas(cm)} stroke={LINE} strokeWidth={(dash ? 2.5 : 3.5) * px} dash={dash?.map((d) => d * px)} lineCap="round" />
    </>
  );
  return (
    <Group name="forecast" x={center.x} y={center.y} listening={false}>
      <Circle
        radius={toCanvas(outer)}
        fillRadialGradientStartRadius={0}
        fillRadialGradientEndRadius={toCanvas(outer)}
        fillRadialGradientColorStops={fillStops(f, outer)}
        perfectDrawEnabled={false}
      />
      {f.kind === 'inside' && f.safe !== null && outline(f.safe)}
      {f.kind === 'ring' && (
        <>
          {outline(f.shift, [1, 7])}
          {/* зона-точка (r = 0) может попасть только на кольцо центров — пунктир там лишний */}
          {f.radius > 0 && outline(f.outer, [12, 8])}
          {f.radius > 0 && f.inner > 0 && outline(f.inner, [12, 8])}
        </>
      )}
    </Group>
  );
}

const Swatch = ({ kind }: { kind: 'solid' | 'dots' | 'dash' | 'fill' }) => (
  <svg className={s.swatch} width="22" height="10" aria-hidden>
    {kind === 'fill' ? (
      <>
        <rect x="0" width="7" height="10" fill={`rgba(${FILL},0.85)`} />
        <rect x="7" width="7" height="10" fill={`rgba(${FILL},0.5)`} />
        <rect x="14" width="8" height="10" fill={`rgba(${FILL},0.2)`} />
      </>
    ) : (
      <line x1="2" y1="5" x2="20" y2="5" stroke={LINE} strokeWidth={kind === 'solid' ? 3 : 2.5} strokeLinecap="round" strokeDasharray={kind === 'solid' ? undefined : kind === 'dots' ? '0.1 6' : '7 5'} />
    )}
  </svg>
);

/** Легенда и оговорки поверх карты. */
export function ForecastCard({ live }: { live: boolean }) {
  const v = useStormForecast();
  const [open, setOpen] = useState(true);
  // плашка «Выбрано» / черновика занимает то же место на телефоне — карточка отступает
  const pill = useEditorStore((st) => !!(st.selection || st.routeDraft || st.busDraft));
  if (!v) return null;
  const f = v.forecast;
  return (
    <section className={`${l.group} ${s.card} ${live ? s.live : ''} ${pill ? s.pill : ''}`} aria-label="Прогноз шторма" data-map-overlay>
      <div className={s.head}>
        <button className={`${l.btn} ${s.title}`} aria-expanded={open} onClick={() => setOpen((x) => !x)} title={open ? 'Свернуть легенду' : 'Показать легенду'}>
          {v.zone ? `Прогноз зоны ${v.zone}` : 'Прогноз шторма'}
          {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
        </button>
        <button className={`${l.btn} ${s.close}`} onClick={() => useEditorStore.getState().setForecastOn(false)} aria-label="Закрыть прогноз" title="Закрыть прогноз">
          <X size={16} aria-hidden />
        </button>
      </div>
      {f?.kind === 'ring' && <p className={s.approx}>Приблизительно: не проверено в реальных матчах</p>}
      {v.mismatch && <p className={s.approx}>Радиус круга не совпадает с зоной {v.mismatch.phase}: расчёт по игровому радиусу {v.mismatch.radiusMeters} м.</p>}
      {open && (
        <div className={s.body}>
          {v.message ? (
            <p>{v.message}</p>
          ) : (
            f && (
              <>
                <ul>
                  {f.kind === 'inside' && f.safe !== null && <li><Swatch kind="solid" />Безопасно по расчёту</li>}
                  {f.kind === 'ring' && (
                    <>
                      <li><Swatch kind="dots" />Где может быть центр</li>
                      {f.radius > 0 && <li><Swatch kind="dash" />Куда может попасть зона</li>}
                    </>
                  )}
                  {f.radius > 0 && <li><Swatch kind="fill" />Гуще — вероятнее</li>}
                </ul>
                {f.radius === 0 && <p>Зона {f.zone} схлопывается в точку.</p>}
                <p>Расчёт по размерам зон, не точное предсказание.</p>
                <p className={s.warn}><TriangleAlert size={12} aria-hidden /> Разделение шторма не учитывается.</p>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}

/** Кнопка «Прогноз» в панелях шторма. */
export function ForecastToggle({ className }: { className: string }) {
  const on = useEditorStore((st) => st.forecastOn);
  return (
    <button className={`${className} ${s.toggle}`} aria-pressed={on} onClick={() => useEditorStore.getState().setForecastOn(!on)} title="Прогноз следующей зоны">
      <Radar size={16} aria-hidden /> Прогноз
    </button>
  );
}
