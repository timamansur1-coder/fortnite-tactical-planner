import { Bus, CloudLightning, MousePointer2, Spline, X } from 'lucide-react';
import type { EditorTool } from '../types';
import s from './LiveBar.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { STAGES, STORM_PHASE_MAX } from '../domain/constants';
import { StormPhaseInfo, StormProfileSelect } from './ToolSettingsSection';
import { activeStormPhase } from '../store/useStormPhasesStore';
import { useStormPhasesStore } from '../store/useStormPhasesStore';

const TOOL_BUTTONS: { tool: EditorTool; key: string; label: string; Icon: typeof Bus }[] = [
  { tool: 'bus', key: 'B', label: 'Автобус', Icon: Bus },
  { tool: 'storm', key: 'S', label: 'Шторм', Icon: CloudLightning },
  { tool: 'route', key: 'R', label: 'Маршрут', Icon: Spline },
  { tool: 'select', key: 'Esc', label: 'Выбор', Icon: MousePointer2 },
];

/** Нижняя панель Live Match Mode: план этапа, крупные кнопки этапов 01–06 и быстрых инструментов (все ≥ 44 px). */
export function LiveBar() {
  const stage = useEditorStore((st) => st.activeStage);
  const setStage = useEditorStore((st) => st.setActiveStage);
  const tool = useEditorStore((st) => st.activeTool);
  const setTool = useEditorStore((st) => st.setActiveTool);
  const setLive = useEditorStore((st) => st.setLiveMode);
  const notes = useEditorStore((st) => st.strategy.stages[st.activeStage].notes);
  const stormPhase = useEditorStore((st) => st.stormSettings.phase);
  const setStorm = useEditorStore((st) => st.setStormSettings);
  useStormPhasesStore((st) => st.file);
  const index = STAGES.findIndex((x) => x.id === stage);

  return (
    <section className={s.bar} aria-label="Live Match Mode">
      <div className={s.plan}>
        <span className={`${s.planTitle} mono`}>{String(index + 1).padStart(2, '0')} · {STAGES[index]?.label}</span>
        <p className={s.planText}>{notes.trim() || 'План этапа не задан'}</p>
      </div>
      <div className={s.center}>
        <div className={s.row} role="group" aria-label="Этапы">
          {STAGES.map((st, i) => (
            <button key={st.id} className={`${s.big} ${stage === st.id ? s.on : ''}`} aria-pressed={stage === st.id} title={`${st.label} (${i + 1})`} onClick={() => setStage(st.id)}>
              <span className="mono">{String(i + 1).padStart(2, '0')}</span>
            </button>
          ))}
        </div>
        {tool === 'storm' && (
          <div className={s.storm}>
            <div className={s.row} role="group" aria-label="Фаза шторма">
              {Array.from({ length: STORM_PHASE_MAX }, (_, i) => i + 1).map((n) => (
                <button key={n} className={`${s.chip} ${stormPhase === n ? s.on : ''}`} aria-pressed={stormPhase === n} title={activeStormPhase(n) ? `${activeStormPhase(n)?.radiusMeters} м` : undefined} onClick={() => setStorm({ phase: n })}>
                  <span className="mono">{n}</span>
                </button>
              ))}
            </div>
            <div className={s.stormInfo}>
              <StormProfileSelect />
              <StormPhaseInfo phase={stormPhase} />
            </div>
          </div>
        )}
      </div>
      <div className={s.tools}>
        {TOOL_BUTTONS.map(({ tool: t, key, label, Icon }) => (
          <button key={t} className={`${s.big} ${s.wide} ${tool === t ? s.on : ''}`} aria-pressed={tool === t} title={`${label} (${key})`} onClick={() => setTool(tool === t && t !== 'select' ? 'select' : t)}>
            <Icon size={18} aria-hidden /> <span>{label}</span> <kbd>{key}</kbd>
          </button>
        ))}
        <button className={`${s.big} ${s.wide}`} onClick={() => setLive(false)} title="Выйти из Live Match Mode (Tab)">
          <X size={18} aria-hidden /> <span>Выйти</span> <kbd>Tab</kbd>
        </button>
      </div>
    </section>
  );
}
