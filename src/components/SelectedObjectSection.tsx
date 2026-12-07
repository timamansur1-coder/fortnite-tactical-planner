import { Trash2 } from 'lucide-react';
import type { MapObjectType } from '../types';
import p from './Panel.module.css';
import s from './PropertiesPanel.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { useMapObjectsStore } from '../store/useMapObjectsStore';
import { MAP_OBJECT_TYPES, MAX_LABEL } from '../domain/mapObjects';

/** Свойства выбранного объекта карты (только в режиме разметки). */
export function SelectedObjectSection() {
  const authoring = useEditorStore((st) => st.authoringMode);
  const selectedId = useEditorStore((st) => st.selectedObjectId);
  const selectObject = useEditorStore((st) => st.selectObject);
  const obj = useMapObjectsStore((st) => st.objects.find((o) => o.id === selectedId));
  const updateObject = useMapObjectsStore((st) => st.updateObject);
  const deleteObject = useMapObjectsStore((st) => st.deleteObject);

  if (!authoring || !obj) return null;

  return (
    <div className={p.section}>
      <span className={p.label}>Выбранный объект</span>
      <div className={s.objectGrid}>
        <span className={p.label}>Тип</span>
        <select
          className={p.select}
          value={obj.type}
          onChange={(e) => updateObject(obj.id, { type: e.target.value as MapObjectType })}
          aria-label="Тип объекта"
        >
          {MAP_OBJECT_TYPES.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        <span className={p.label}>Подпись</span>
        <input
          className={p.input}
          value={obj.label ?? ''}
          maxLength={MAX_LABEL}
          onChange={(e) => updateObject(obj.id, { label: e.target.value })}
          aria-label="Подпись объекта"
        />
        <span className={p.label}>X / Y</span>
        <span className="mono">
          {String(obj.position.x).padStart(5, '0')} / {String(obj.position.y).padStart(5, '0')}
        </span>
        <span className={p.label}>Источник</span>
        <span className={`mono ${obj.source === 'MOCK_SAMPLE' ? s.mock : ''}`}>{obj.source}</span>
      </div>
      <button
        className={p.button}
        onClick={() => {
          deleteObject(obj.id);
          selectObject(null);
        }}
      >
        <Trash2 size={14} aria-hidden /> Удалить объект
      </button>
    </div>
  );
}
