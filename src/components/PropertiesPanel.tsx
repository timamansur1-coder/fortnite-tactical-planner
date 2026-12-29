import { MousePointer2, Spline, Circle, CloudLightning, Bus, Type, MapPin, MapPinOff } from 'lucide-react';
import type { EditorTool, PlayerRole } from '../types';
import p from './Panel.module.css';
import s from './PropertiesPanel.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { PLAYER_ROLES, TOOLS } from '../domain/constants';
import { SelectedObjectSection } from './SelectedObjectSection';
import { TacticalSelectionSection } from './TacticalSelectionSection';
import { ToolSettingsSection } from './ToolSettingsSection';
import { ColorPalette } from './ColorPalette';
import { PhaseNotesSection } from './PhaseNotesSection';

const TOOL_ICONS: Record<EditorTool, typeof Circle> = {
  select: MousePointer2,
  route: Spline,
  zone: Circle,
  annotation: Type,
  storm: CloudLightning,
  bus: Bus,
};

export function PropertiesPanel() {
  const players = useEditorStore((st) => st.strategy.players);
  const placements = useEditorStore((st) => st.strategy.stages[st.activeStage].placements);
  const updatePlayer = useEditorStore((st) => st.updatePlayer);
  const placePlayer = useEditorStore((st) => st.placePlayer);
  const removePlacement = useEditorStore((st) => st.removePlacement);
  const select = useEditorStore((st) => st.select);
  const activeTool = useEditorStore((st) => st.activeTool);
  const setActiveTool = useEditorStore((st) => st.setActiveTool);
  const authoring = useEditorStore((st) => st.authoringMode);
  const nothingSelected = useEditorStore((st) => st.selection === null && st.selectedObjectId === null);

  return (
    <aside className={`${p.panel} ${s.panel}`}>
      <h2 className={p.title}>Properties</h2>
      <SelectedObjectSection />
      {!authoring && <TacticalSelectionSection />}
      {!authoring && nothingSelected && <PhaseNotesSection />}
      <div className={p.section}>
        <span className={p.label}>Инструмент</span>
        <div className={s.tools}>
          {TOOLS.map((t) => {
            const Icon = TOOL_ICONS[t.id];
            return (
              <button
                key={t.id}
                className={`${p.button} ${activeTool !== t.id || authoring ? '' : t.id === 'select' ? p.rest : p.active}`}
                aria-pressed={activeTool === t.id && !authoring}
                disabled={authoring}
                onClick={() => setActiveTool(t.id)}
              >
                <Icon size={14} aria-hidden /> {t.label}
              </button>
            );
          })}
        </div>
        {authoring && <p className={s.hint}>Инструменты недоступны, пока включён режим разметки объектов.</p>}
      </div>
      {!authoring && <ToolSettingsSection />}
      <div className={p.section}>
        <span className={p.label}>Игроки ({players.length})</span>
        <ul className={s.players}>
          {players.map((pl, i) => {
            const placed = placements.some((x) => x.playerId === pl.id);
            return (
              <li key={pl.id} className={s.playerCard}>
                <div className={s.player}>
                  <span className={`${s.slot} mono`} style={{ background: pl.color }}>
                    {i + 1}
                  </span>
                  <input
                    className={p.input}
                    value={pl.name}
                    maxLength={40}
                    onChange={(e) => updatePlayer(pl.id, { name: e.target.value })}
                    aria-label={`Имя игрока ${i + 1}`}
                  />
                  <select
                    className={p.select}
                    value={pl.role}
                    onChange={(e) => updatePlayer(pl.id, { role: e.target.value as PlayerRole })}
                    aria-label={`Роль: ${pl.name}`}
                  >
                    {PLAYER_ROLES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div className={s.playerRow}>
                  <ColorPalette value={pl.color} onChange={(color) => updatePlayer(pl.id, { color })} label={`Цвет: ${pl.name}`} />
                  {placed ? (
                    <button
                      className={`${p.button} ${s.small}`}
                      disabled={authoring}
                      onClick={() => removePlacement(pl.id)}
                      title="Убрать игрока с карты на этом этапе"
                    >
                      <MapPinOff size={13} aria-hidden /> Снять
                    </button>
                  ) : (
                    <button
                      className={`${p.button} ${s.small}`}
                      disabled={authoring}
                      onClick={() => {
                        const ed = useEditorStore.getState();
                        placePlayer(pl.id, ed.viewCenter);
                        if (ed.activeTool === 'select') select({ kind: 'player', id: pl.id });
                      }}
                      title="Поставить в центр видимой области; дальше — перетаскивание инструментом Select"
                    >
                      <MapPin size={13} aria-hidden /> На карту
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
