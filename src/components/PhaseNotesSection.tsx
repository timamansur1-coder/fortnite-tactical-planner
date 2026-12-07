import p from './Panel.module.css';
import s from './PropertiesPanel.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { STAGES, TEXT_LIMITS } from '../domain/constants';

const MAX_PHASE_NOTES = TEXT_LIMITS.phaseNotes;

/** «План этапа» — показывается, когда на холсте ничего не выделено. */
export function PhaseNotesSection() {
  const stage = useEditorStore((st) => st.activeStage);
  const notes = useEditorStore((st) => st.strategy.stages[st.activeStage].notes);
  const setPhaseNotes = useEditorStore((st) => st.setPhaseNotes);
  const label = STAGES.find((x) => x.id === stage)?.label ?? stage;

  return (
    <div className={p.section}>
      <label className={p.label} htmlFor="phase-notes">
        План этапа · {label}
      </label>
      <textarea
        id="phase-notes"
        className={`${p.input} ${s.notes}`}
        value={notes}
        maxLength={MAX_PHASE_NOTES}
        rows={5}
        placeholder="Тайминги, условия ротации, задачи команды. Например: забираем 4 сундука на севере и выходим по зиплайну до закрытия 1-й зоны"
        onChange={(e) => setPhaseNotes(e.target.value)}
      />
      <span className={`${s.counter} mono`}>
        {notes.length}/{MAX_PHASE_NOTES}
      </span>
    </div>
  );
}
