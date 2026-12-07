import { useRef, useState } from 'react';
import { Download, Trash2, Upload } from 'lucide-react';
import p from './Panel.module.css';
import s from './AuthoringPanel.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { useMapObjectsStore } from '../store/useMapObjectsStore';
import { MAP_OBJECT_TYPES, countByType, parseMapObjectsFile, serializeMapObjects } from '../domain/mapObjects';

type Message = { kind: 'ok' | 'error'; text: string } | null;

/** Панель режима разметки: тип нового объекта, счётчики, MOCK, экспорт/импорт базы. */
export function AuthoringPanel() {
  const authoringType = useEditorStore((st) => st.authoringType);
  const setAuthoringType = useEditorStore((st) => st.setAuthoringType);
  const selectObject = useEditorStore((st) => st.selectObject);
  const { mapId, objects, persistError, replaceAllObjects, clearMockSamples } = useMapObjectsStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<Message>(null);

  const counts = countByType(objects);
  const mockCount = objects.filter((o) => o.source === 'MOCK_SAMPLE').length;

  const exportDb = () => {
    const blob = new Blob([serializeMapObjects(mapId, objects, Date.now())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `map-objects-${mapId}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage({ kind: 'ok', text: `Экспортировано объектов: ${objects.length}` });
  };

  const importDb = async (file: File) => {
    const r = parseMapObjectsFile(await file.text(), mapId);
    if (!r.ok) {
      setMessage({ kind: 'error', text: `Импорт отменён: ${r.error}` });
      return;
    }
    // Импорт заменяет базу целиком — спрашиваем, если есть что терять.
    if (objects.length > 0 && !window.confirm(`Заменить текущую базу (${objects.length} объектов) на ${r.objects.length} из файла?`)) {
      return;
    }
    selectObject(null);
    replaceAllObjects(r.objects);
    setMessage({ kind: 'ok', text: `Импортировано объектов: ${r.objects.length}` });
  };

  return (
    <div className={`${p.section} ${s.panel}`}>
      <span className={p.label}>Добавлять кликом:</span>
      <div className={s.types} role="radiogroup" aria-label="Тип нового объекта">
        {MAP_OBJECT_TYPES.map((t) => (
          <button
            key={t.id}
            role="radio"
            aria-checked={authoringType === t.id}
            className={`${s.type} ${authoringType === t.id ? s.typeActive : ''}`}
            onClick={() => setAuthoringType(t.id)}
          >
            <span className={s.swatch} style={{ background: t.color }} aria-hidden />
            <span className={s.typeLabel}>{t.label}</span>
            <span className={`${s.count} mono`}>{counts[t.id]}</span>
          </button>
        ))}
      </div>
      <p className={s.hint}>
        ЛКМ — добавить · перетаскивание — сдвинуть · Delete — удалить · пан: средняя кнопка или Space + drag
      </p>
      <button className={p.button} disabled={mockCount === 0} onClick={clearMockSamples}>
        <Trash2 size={14} aria-hidden /> Очистить тестовые точки (MOCK_SAMPLE: {mockCount})
      </button>
      <div className={s.row}>
        <button className={p.button} onClick={exportDb}>
          <Download size={14} aria-hidden /> Экспорт базы (.json)
        </button>
        <button className={p.button} onClick={() => fileRef.current?.click()}>
          <Upload size={14} aria-hidden /> Импорт базы (.json)
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // повторный выбор того же файла снова вызовет onChange
          if (file) {
            importDb(file).catch(() => setMessage({ kind: 'error', text: 'Не удалось прочитать файл' }));
          }
        }}
      />
      {message && (
        <p role="status" className={message.kind === 'error' ? s.error : s.ok}>
          {message.text}
        </p>
      )}
      {persistError && (
        <p role="alert" className={s.error}>
          {persistError}
        </p>
      )}
    </div>
  );
}
