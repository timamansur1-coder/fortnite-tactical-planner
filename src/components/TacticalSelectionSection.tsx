import { Trash2 } from 'lucide-react';
import type { AnnotationCategory, LineStyle, RouteKind } from '../types';
import p from './Panel.module.css';
import s from './PropertiesPanel.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { ANNOTATION_CATEGORIES, ROUTE_KINDS } from '../domain/constants';
import { BusControls, LINE_STYLES, RadiusInput, StormColorPicker, StormLabelInput, StormPhaseInfo, StormPresetSelect } from './ToolSettingsSection';
import { stormRadiusFor } from '../store/useStormPhasesStore';
import { ForecastToggle } from './StormForecast';
import { ColorPalette } from './ColorPalette';

const fmt = (n: number) => String(n).padStart(5, '0');

/** Свойства выделенного тактического элемента активного этапа. */
export function TacticalSelectionSection() {
  const sel = useEditorStore((st) => st.selection);
  const snap = useEditorStore((st) => st.strategy.stages[st.activeStage]);
  const players = useEditorStore((st) => st.strategy.players);
  const updateRoute = useEditorStore((st) => st.updateRoute);
  const updateZone = useEditorStore((st) => st.updateZone);
  const updateAnnotation = useEditorStore((st) => st.updateAnnotation);
  const updateStorm = useEditorStore((st) => st.updateStorm);
  const deleteSelection = useEditorStore((st) => st.deleteSelection);
  const setPlacementAction = useEditorStore((st) => st.setPlacementAction);
  if (!sel) return null;

  const del = (
    <button className={p.button} onClick={deleteSelection}>
      <Trash2 size={14} aria-hidden /> {sel.kind === 'player' ? 'Снять с карты' : 'Удалить'}
    </button>
  );

  if (sel.kind === 'player') {
    const pl = snap.placements.find((x) => x.playerId === sel.id);
    const player = players.find((x) => x.id === sel.id);
    if (!pl || !player) return null;
    return (
      <div className={p.section}>
        <span className={p.label}>Выбран игрок</span>
        <div className={s.form}>
          <span className={p.label}>Игрок</span>
          <span>{player.name} · {player.role}</span>
          <span className={p.label}>Действие</span>
          <input
            className={p.input}
            value={pl.actionLabel ?? ''}
            maxLength={60}
            placeholder="Например: лутает север"
            onChange={(e) => setPlacementAction(pl.playerId, e.target.value)}
            aria-label="Действие игрока на этапе"
          />
          <span className={p.label}>X / Y</span>
          <span className="mono">{fmt(pl.position.x)} / {fmt(pl.position.y)}</span>
        </div>
        {del}
      </div>
    );
  }

  if (sel.kind === 'route') {
    const r = snap.routes.find((x) => x.id === sel.id);
    if (!r) return null;
    return (
      <div className={p.section}>
        <span className={p.label}>Выбран маршрут</span>
        <div className={s.form}>
          <span className={p.label}>Чей</span>
          <select
            className={p.select}
            value={r.playerId ?? ''}
            onChange={(e) => updateRoute(r.id, { playerId: e.target.value || null })}
            aria-label="Владелец маршрута"
          >
            <option value="">Команда</option>
            {players.map((pl, i) => <option key={pl.id} value={pl.id}>{i + 1}. {pl.name}</option>)}
          </select>
          <span className={p.label}>Тип</span>
          <select className={p.select} value={r.kind} onChange={(e) => updateRoute(r.id, { kind: e.target.value as RouteKind })} aria-label="Тип маршрута">
            {ROUTE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
          <span className={p.label}>Линия</span>
          <select className={p.select} value={r.style} onChange={(e) => updateRoute(r.id, { style: e.target.value as LineStyle })} aria-label="Стиль маршрута">
            {LINE_STYLES.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
          <span className={p.label}>Сгладить</span>
          <input type="checkbox" checked={r.smooth} onChange={(e) => updateRoute(r.id, { smooth: e.target.checked })} aria-label="Сглаженная линия" />
          <span className={p.label}>Точек</span>
          <span className="mono">{r.points.length}</span>
        </div>
        <p className={s.hint}>Тяните вершины на карте · «+» в середине отрезка — новая вершина · ПКМ или двойной клик по вершине — удалить</p>
        {del}
      </div>
    );
  }

  if (sel.kind === 'zone') {
    const z = snap.zones.find((x) => x.id === sel.id);
    if (!z) return null;
    return (
      <div className={p.section}>
        <span className={p.label}>Выбрана зона</span>
        <div className={s.form}>
          <span className={p.label}>Подпись</span>
          <input className={p.input} value={z.label} maxLength={60} onChange={(e) => updateZone(z.id, { label: e.target.value })} aria-label="Подпись зоны" />
          <span className={p.label}>Радиус</span>
          <RadiusInput value={z.radius} onChange={(radius) => updateZone(z.id, { radius })} label="Радиус зоны" />
          <span className={p.label}>Граница</span>
          <select className={p.select} value={z.style} onChange={(e) => updateZone(z.id, { style: e.target.value as LineStyle })} aria-label="Граница зоны">
            {LINE_STYLES.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
          <span className={p.label}>Цвет</span>
          <ColorPalette value={z.color} onChange={(color) => updateZone(z.id, { color })} label="Цвет зоны" />
          <span className={p.label}>Центр</span>
          <span className="mono">{fmt(z.center.x)} / {fmt(z.center.y)}</span>
        </div>
        {del}
      </div>
    );
  }

  if (sel.kind === 'bus') {
    if (!snap.busPath) return null;
    return (
      <div className={p.section}>
        <span className={p.label}>Выбран путь автобуса</span>
        <div className={s.form}>
          <BusControls />
          <span className={p.label}>Вход → выход</span>
          <span className="mono">{fmt(snap.busPath.start.x)}/{fmt(snap.busPath.start.y)} → {fmt(snap.busPath.end.x)}/{fmt(snap.busPath.end.y)}</span>
        </div>
        {del}
      </div>
    );
  }

  if (sel.kind === 'storm') {
    const c = snap.stormCircles.find((x) => x.id === sel.id);
    if (!c) return null;
    return (
      <div className={p.section}>
        <span className={p.label}>Выбрана зона шторма</span>
        <div className={s.form}>
          <span className={p.label}>Зона</span>
          <StormPresetSelect
            value={c.phase}
            // смена номера подставляет радиус пресета; точный радиус — полем ниже
            onChange={(phase) => updateStorm(c.id, { phase, radius: stormRadiusFor(phase) ?? c.radius })}
            label="Номер зоны шторма"
          />
          <StormPhaseInfo phase={c.phase} />
          <span className={p.label}>Радиус</span>
          <RadiusInput value={c.radius} onChange={(radius) => updateStorm(c.id, { radius })} label="Радиус зоны шторма" />
          <span className={p.label}>Подпись</span>
          <StormLabelInput value={c.label} onChange={(label) => updateStorm(c.id, { label })} label="Подпись зоны шторма" />
          <span className={p.label}>Цвет</span>
          <StormColorPicker value={c.color} onChange={(color) => updateStorm(c.id, { color })} />
          <span className={p.label}>Центр</span>
          <span className="mono">{fmt(c.center.x)} / {fmt(c.center.y)}</span>
          <ForecastToggle className={`${p.button} ${s.span2}`} />
        </div>
        {del}
      </div>
    );
  }

  const a = snap.annotations.find((x) => x.id === sel.id);
  if (!a) return null;
  return (
    <div className={p.section}>
      <span className={p.label}>Выбрана заметка</span>
      <div className={s.form}>
        <span className={p.label}>Текст</span>
        <input
          key={a.id} // autoFocus срабатывает для каждой новой заметки
          className={p.input}
          value={a.text}
          maxLength={120}
          autoFocus={a.text === ''}
          placeholder="Например: держим хай-граунд"
          onChange={(e) => updateAnnotation(a.id, { text: e.target.value })}
          aria-label="Текст заметки"
        />
        <span className={p.label}>Категория</span>
        <select
          className={p.select}
          value={a.category}
          onChange={(e) => updateAnnotation(a.id, { category: e.target.value as AnnotationCategory })}
          aria-label="Категория заметки"
        >
          {ANNOTATION_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <span className={p.label}>X / Y</span>
        <span className="mono">{fmt(a.position.x)} / {fmt(a.position.y)}</span>
      </div>
      {del}
    </div>
  );
}
