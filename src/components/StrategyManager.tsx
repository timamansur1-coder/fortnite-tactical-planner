import { useState } from 'react';
import { Copy, FolderOpen, Plus, Search, Trash2, X } from 'lucide-react';
import type { GameMode } from '../types';
import p from './Panel.module.css';
import s from './StrategyManager.module.css';
import { useStrategyLibraryStore } from '../store/useStrategyLibraryStore';
import { GAME_MODES, STAGES, TEXT_LIMITS } from '../domain/constants';
import { filledStageCount, filterStrategies, type ModeFilter } from '../domain/strategyLibrary';

const MODE_LABEL = Object.fromEntries(GAME_MODES.map((m) => [m.id, m.label])) as Record<GameMode, string>;
const FILTERS: { id: ModeFilter; label: string }[] = [{ id: 'all', label: 'Все' }, ...GAME_MODES];
const fmtDate = (t: number) => new Date(t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

/** Модальное окно библиотеки стратегий. */
export function StrategyManager({ onClose }: { onClose: () => void }) {
  const { strategies, activeId, open, create, duplicate, remove } = useStrategyLibraryStore();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<ModeFilter>('all');
  const [newName, setNewName] = useState('');
  const [newMode, setNewMode] = useState<GameMode>('squad');
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const list = filterStrategies(strategies, query, mode);

  return (
    <div className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={s.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="strategy-manager-title"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <header className={s.header}>
          <h2 id="strategy-manager-title" className={s.heading}>
            Стратегии <span className={s.count}>{strategies.length}</span>
          </h2>
          <button className={s.close} onClick={onClose} aria-label="Закрыть">
            <X size={16} aria-hidden />
          </button>
        </header>

        <form
          className={s.create}
          onSubmit={(e) => {
            e.preventDefault();
            create(newName, newMode);
            onClose();
          }}
        >
          <input
            className={p.input}
            value={newName}
            maxLength={TEXT_LIMITS.strategyName}
            placeholder="Название новой стратегии"
            onChange={(e) => setNewName(e.target.value)}
            aria-label="Название новой стратегии"
          />
          <select className={p.select} value={newMode} onChange={(e) => setNewMode(e.target.value as GameMode)} aria-label="Режим новой стратегии">
            {GAME_MODES.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
          <button type="submit" className={`${p.button} ${p.active}`}>
            <Plus size={14} aria-hidden /> Создать новую
          </button>
        </form>

        <div className={s.filters}>
          <label className={s.search}>
            <Search size={14} aria-hidden />
            <input
              className={p.input}
              value={query}
              autoFocus
              placeholder="Поиск по названию"
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Поиск по названию"
            />
          </label>
          <div className={s.modeFilter} role="radiogroup" aria-label="Фильтр по режиму">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="radio"
                aria-checked={mode === f.id}
                className={`${p.button} ${mode === f.id ? p.active : ''}`}
                onClick={() => setMode(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <ul className={s.list} aria-label="Список стратегий">
          {list.length === 0 && <li className={s.empty}>Ничего не найдено</li>}
          {list.map((st) => {
            const isActive = st.id === activeId;
            return (
              <li key={st.id} className={`${s.card} ${isActive ? s.active : ''}`} aria-label={st.name || 'Без названия'}>
                <div className={s.info}>
                  <div className={s.title}>
                    <span className={s.name}>{st.name || 'Без названия'}</span>
                    {isActive && <span className={s.open}>открыта</span>}
                  </div>
                  <div className={`${s.meta} mono`}>
                    <span className={s.badge}>{MODE_LABEL[st.mode]}</span>
                    <span className={`${s.badge} ${st.status === 'saved' ? s.saved : ''}`}>{st.status === 'saved' ? 'Saved' : 'Draft'}</span>
                    <span title="Этапы, где есть что-то на карте или план">
                      этапов {filledStageCount(st)}/{STAGES.length}
                    </span>
                    <span title="Последнее изменение">{fmtDate(st.updatedAt)}</span>
                  </div>
                </div>
                {confirmId === st.id ? (
                  <div className={s.actions} role="alert">
                    <span className={s.confirmText}>Удалить безвозвратно?</span>
                    <button
                      className={`${p.button} ${s.danger}`}
                      onClick={() => {
                        remove(st.id);
                        setConfirmId(null);
                      }}
                    >
                      Удалить
                    </button>
                    <button className={p.button} onClick={() => setConfirmId(null)}>
                      Отмена
                    </button>
                  </div>
                ) : (
                  <div className={s.actions}>
                    <button
                      className={p.button}
                      disabled={isActive}
                      onClick={() => {
                        open(st.id);
                        onClose();
                      }}
                    >
                      <FolderOpen size={14} aria-hidden /> Открыть
                    </button>
                    <button className={p.button} onClick={() => duplicate(st.id)} title="Копия с новыми id и пометкой «(копия)»">
                      <Copy size={14} aria-hidden /> Дублировать
                    </button>
                    <button className={p.button} onClick={() => setConfirmId(st.id)} aria-label={`Удалить «${st.name}»`}>
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
