import { useEffect, useState } from 'react';
import { Bus, ChevronDown, ChevronUp, CloudLightning, MousePointer2, Spline } from 'lucide-react';
import type { EditorTool } from '../types';
import s from './LiveBar.module.css';
import l from '../styles/ui.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { STAGES, STORM_PHASE_MAX } from '../domain/constants';
import { StormPhaseInfo, StormProfileSelect } from './ToolSettingsSection';
import { ForecastToggle } from './StormForecast';
import { activeStormPhase, useStormPhasesStore } from '../store/useStormPhasesStore';

const TOOL_BUTTONS: { tool: EditorTool; key?: string; label: string; Icon: typeof Bus }[] = [
  { tool: 'select', label: 'Выбор', Icon: MousePointer2 },
  { tool: 'bus', key: 'B', label: 'Автобус', Icon: Bus },
  { tool: 'storm', key: 'S', label: 'Шторм', Icon: CloudLightning },
  { tool: 'route', key: 'R', label: 'Маршрут', Icon: Spline },
];

/** Live Match Mode поверх карты: план и этапы 01–06, инструменты, фазы шторма. На компьютере — по углам, на телефоне — одна панель снизу. */
export function LiveBar() {
  const stage = useEditorStore((st) => st.activeStage);
  const setStage = useEditorStore((st) => st.setActiveStage);
  const tool = useEditorStore((st) => st.activeTool);
  const setTool = useEditorStore((st) => st.setActiveTool);
  const notes = useEditorStore((st) => st.strategy.stages[st.activeStage].notes);
  const stormPhase = useEditorStore((st) => st.stormSettings.phase);
  const setStorm = useEditorStore((st) => st.setStormSettings);
  useStormPhasesStore((st) => st.file);
  // телефон: пока выбирают фазу, этапы и инструменты свёрнуты — карте больше места
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [tool]);

  return (
    <section className={`${s.bar} ${tool === 'storm' && !expanded ? s.compact : ''}`} aria-label="Live Match Mode">
      <div className={`${l.group} ${s.plan}`}>
        <h2 className={s.title}>{STAGES.find((x) => x.id === stage)?.label}</h2>
        <p className={s.text}>{notes.trim() || 'План этапа не задан'}</p>
        <div className={s.stages} role="group" aria-label="Этапы">
          {STAGES.map((st, i) => (
            <button key={st.id} className={`${l.btn} ${s.stage} ${stage === st.id ? l.on : ''}`} aria-pressed={stage === st.id} aria-label={`Этап ${i + 1}: ${st.label}`} title={`${st.label} (${i + 1})`} onClick={() => setStage(st.id)}>
              <span className="mono">{String(i + 1).padStart(2, '0')}</span>
            </button>
          ))}
        </div>
      </div>
      <div className={`${l.group} ${s.tools}`}>
        {tool === 'storm' && (
          <div className={s.storm}>
            <button className={`${l.btn} ${s.expand}`} aria-expanded={expanded} aria-label="Этапы и инструменты" title="Этапы и инструменты" onClick={() => setExpanded((v) => !v)}>
              {expanded ? <ChevronDown size={20} aria-hidden /> : <ChevronUp size={20} aria-hidden />}
            </button>
            <div className={s.phases} role="group" aria-label="Фаза шторма">
              {Array.from({ length: STORM_PHASE_MAX }, (_, i) => i + 1).map((n) => (
                <button key={n} className={`${l.btn} ${s.stage} ${stormPhase === n ? l.on : ''}`} aria-pressed={stormPhase === n} title={activeStormPhase(n) ? `${activeStormPhase(n)?.radiusMeters} м` : undefined} onClick={() => setStorm({ phase: n })}>
                  <span className="mono">{n}</span>
                </button>
              ))}
            </div>
            <div className={s.stormInfo}>
              <StormProfileSelect />
              <StormPhaseInfo phase={stormPhase} />
              <ForecastToggle className={`${l.btn} ${s.forecast}`} />
            </div>
          </div>
        )}
        <div className={s.toolRow} role="group" aria-label="Инструменты">
          {TOOL_BUTTONS.map(({ tool: t, key, label, Icon }) => (
            <button key={t} className={`${l.btn} ${s.tool} ${tool !== t ? '' : t === 'select' ? l.rest : l.on}`} aria-pressed={tool === t} title={key ? `${label} (${key})` : label} onClick={() => setTool(tool === t && t !== 'select' ? 'select' : t)}>
              <Icon size={18} aria-hidden /> <span>{label}</span> {key && <kbd>{key}</kbd>}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
