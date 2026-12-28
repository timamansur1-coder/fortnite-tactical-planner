import { useEffect, useRef, useState } from 'react';
import { CircleAlert, Crosshair, Radio, Download, FolderOpen, Image, LoaderCircle, Check, MoreHorizontal, Redo2, Undo2, Upload, X } from 'lucide-react';
import p from './Panel.module.css';
import s from './TopBar.module.css';
import l from '../styles/ui.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { useStrategyLibraryStore, type SaveStatus } from '../store/useStrategyLibraryStore';
import { GAME_MODES, TEXT_LIMITS } from '../domain/constants';
import { parseStrategyFile, pngFileName, serializeStrategy, strategyFileName } from '../domain/strategyIo';
import { exportMapPng } from './mapExport';
import { StrategyManager } from './StrategyManager';
import { isTextEntry } from './keys';
import { newId } from '../utils/newId';

type Message = { kind: 'ok' | 'error'; text: string } | null;

const SAVE_LABEL: Record<SaveStatus, string> = {
  loading: 'Загрузка…',
  saving: 'Сохранение…',
  saved: 'Сохранено',
  error: 'Ошибка хранилища',
};

function download(href: string, fileName: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = fileName;
  a.click();
}

export function TopBar() {
  const name = useEditorStore((st) => st.strategy.name);
  const mode = useEditorStore((st) => st.strategy.mode);
  const status = useEditorStore((st) => st.strategy.status);
  const setName = useEditorStore((st) => st.setName);
  const setMode = useEditorStore((st) => st.setMode);
  const setStatus = useEditorStore((st) => st.setStatus);
  const saveStatus = useStrategyLibraryStore((st) => st.saveStatus);
  const persistError = useStrategyLibraryStore((st) => st.persistError);
  const addAndOpen = useStrategyLibraryStore((st) => st.addAndOpen);
  const [managerOpen, setManagerOpen] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false); // меню действий на телефоне
  const menuRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canUndo = useEditorStore((st) => st.history.past.length > 0);
  const canRedo = useEditorStore((st) => st.history.future.length > 0);
  const undo = useEditorStore((st) => st.undo);
  const redo = useEditorStore((st) => st.redo);
  const live = useEditorStore((st) => st.liveMode);
  const setLive = useEditorStore((st) => st.setLiveMode);

  // Ctrl/Cmd+Z — отменить, Ctrl+Y и Ctrl/Cmd+Shift+Z — вернуть. e.code: работает в любой раскладке.
  // В текстовых полях клавиши остаются тексту (их собственная отмена ввода).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // <select> своей отмены не имеет — там Ctrl+Z отменяет правку стратегии
      const inText = isTextEntry(e.target) && !(e.target instanceof HTMLSelectElement);
      if (!(e.ctrlKey || e.metaKey) || e.altKey || inText) return;
      const isRedo = e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey);
      if (!isRedo && e.code !== 'KeyZ') return;
      e.preventDefault();
      const ed = useEditorStore.getState();
      if (isRedo) ed.redo();
      else ed.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // меню «⋯» закрывается тапом вне его
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [menuOpen]);

  // сообщения об успехе гаснут сами, ошибки — до следующего действия или закрытия
  useEffect(() => {
    if (message?.kind !== 'ok') return;
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, [message]);

  const exportJson = () => {
    const strategy = useEditorStore.getState().strategy;
    const url = URL.createObjectURL(new Blob([serializeStrategy(strategy)], { type: 'application/json' }));
    download(url, strategyFileName(strategy));
    URL.revokeObjectURL(url);
    setMessage({ kind: 'ok', text: `Стратегия «${strategy.name}» экспортирована` });
  };

  const importJson = async (file: File) => {
    const r = parseStrategyFile(await file.text(), newId);
    if (!r.ok) {
      setMessage({ kind: 'error', text: `Импорт отменён: ${r.error}` });
      return;
    }
    addAndOpen(r.strategy);
    setMessage({ kind: 'ok', text: `Импортирована и открыта стратегия «${r.strategy.name}»` });
  };

  const exportPng = async () => {
    setBusy(true);
    try {
      const { strategy, activeStage } = useEditorStore.getState();
      const fileName = pngFileName(strategy, activeStage);
      download(await exportMapPng(), fileName);
      setMessage({ kind: 'ok', text: `PNG сохранён: ${fileName}` });
    } catch (e) {
      const reason = e instanceof DOMException && e.name === 'SecurityError' ? 'браузер запретил чтение картинки карты (CORS)' : e instanceof Error ? e.message : String(e);
      setMessage({ kind: 'error', text: `Не удалось сохранить PNG: ${reason}` });
    } finally {
      setBusy(false);
    }
  };

  const SaveIcon = saveStatus === 'error' ? CircleAlert : saveStatus === 'saved' ? Check : LoaderCircle;

  const overlays = (
    <>
      {message && (
        <div className={`${s.toast} ${message.kind === 'error' ? s.toastError : ''}`} role={message.kind === 'error' ? 'alert' : 'status'}>
          {message.kind === 'error' ? <CircleAlert size={18} aria-hidden /> : <Check size={18} aria-hidden />}
          <span>{message.text}</span>
          <button className={s.toastClose} onClick={() => setMessage(null)} aria-label="Закрыть сообщение">
            <X size={16} aria-hidden />
          </button>
        </div>
      )}
      {managerOpen && <StrategyManager onClose={() => setManagerOpen(false)} />}
    </>
  );

  // в матче — только открыть другую стратегию и отменить правку; остальное — в обычном режиме
  if (live) {
    return (
      <header className={s.liveBar}>
        <div className={l.group}>
          <button className={`${l.btn} ${s.liveName}`} onClick={() => setManagerOpen(true)} aria-haspopup="dialog" aria-label={`Стратегия «${name}». Открыть другую`} title="Библиотека стратегий">
            <FolderOpen size={18} aria-hidden /> <span>{name}</span>
          </button>
          <button className={l.btn} onClick={undo} disabled={!canUndo} title="Отменить (Ctrl+Z)" aria-label="Отменить (Ctrl+Z)">
            <Undo2 size={18} aria-hidden />
          </button>
          <button className={l.btn} onClick={redo} disabled={!canRedo} title="Вернуть (Ctrl+Y, Ctrl+Shift+Z)" aria-label="Вернуть (Ctrl+Y, Ctrl+Shift+Z)">
            <Redo2 size={18} aria-hidden />
          </button>
        </div>
        {(saveStatus === 'error' || persistError) && (
          <span className={`${l.group} ${s.liveError}`} role="status" title={persistError ?? undefined}>
            <CircleAlert size={18} aria-hidden /> Не сохраняется
          </span>
        )}
        {overlays}
      </header>
    );
  }

  return (
    <header className={`${p.panel} ${s.bar}`}>
      <div className={s.brand}>
        <Crosshair size={18} color="var(--accent)" aria-hidden />
        <span className={s.brandText}>Tactical Planner</span>
      </div>
      <button className={`${p.button} ${s.iconBtn}`} onClick={() => setManagerOpen(true)} aria-haspopup="dialog" aria-label="Стратегии" title="Библиотека стратегий">
        <FolderOpen size={14} aria-hidden /> <span className={s.label}>Стратегии</span>
      </button>
      <input
        className={`${p.input} ${s.name}`}
        value={name}
        maxLength={TEXT_LIMITS.strategyName}
        onChange={(e) => setName(e.target.value)}
        aria-label="Название стратегии"
      />
      <div className={s.row2}>
      <button
        className={`${p.button} ${s.status} ${status === 'saved' ? s.statusSaved : ''}`}
        onClick={() => setStatus(status === 'saved' ? 'draft' : 'saved')}
        aria-label={`Статус: ${status === 'saved' ? 'Saved' : 'Draft'}. Переключить`}
        title="Draft — в работе, Saved — готова. Нажмите, чтобы переключить"
      >
        {status === 'saved' ? 'Saved' : 'Draft'}
      </button>
      <select className={`${p.select} ${s.modeSelect}`} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} aria-label="Режим">
        {GAME_MODES.map((m) => (
          <option key={m.id} value={m.id}>{m.label}</option>
        ))}
      </select>
      <div className={`${p.segments} ${s.modes}`} role="radiogroup" aria-label="Режим">
        {GAME_MODES.map((m) => (
          <button
            key={m.id}
            role="radio"
            aria-checked={mode === m.id}
            className={`${p.button} ${mode === m.id ? p.rest : ''}`}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className={s.history}>
        <button className={p.button} onClick={undo} disabled={!canUndo} title="Отменить (Ctrl+Z)" aria-label="Отменить (Ctrl+Z)">
          <Undo2 size={14} aria-hidden /> <span className={s.label}>Undo</span>
        </button>
        <button className={p.button} onClick={redo} disabled={!canRedo} title="Вернуть (Ctrl+Y, Ctrl+Shift+Z)" aria-label="Вернуть (Ctrl+Y, Ctrl+Shift+Z)">
          <Redo2 size={14} aria-hidden /> <span className={s.label}>Redo</span>
        </button>
      </div>
      </div>
      <div className={s.menuWrap} ref={menuRef}>
      <button className={`${p.button} ${s.more}`} onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen} aria-haspopup="menu" aria-label="Ещё действия">
        <MoreHorizontal size={16} aria-hidden />
      </button>
      <div
        className={`${s.actions} ${menuOpen ? s.menuOpen : ''}`}
        onClick={(e) => {
          if (e.target instanceof Element && e.target.closest('button')) setMenuOpen(false);
        }}
      >
        <button className={`${p.button} ${s.live}`} onClick={() => setLive(true)} title="Live Match Mode: свернуть панели, крупные кнопки этапов (Tab)">
          <Radio size={14} aria-hidden /> Live
        </button>
        <span
          className={`${s.save} ${saveStatus === 'error' ? s.saveError : persistError ? s.saveWarn : ''}`}
          role="status"
          title={persistError ?? 'Стратегии сохраняются в этом браузере (IndexedDB)'}
        >
          <SaveIcon size={13} aria-hidden /> <span className={s.actionLabel}>{SAVE_LABEL[saveStatus]}</span>
          {persistError && saveStatus !== 'error' ? ' (см. подсказку)' : ''}
        </span>
        <button className={p.button} onClick={() => fileRef.current?.click()} title="Добавить стратегию из .json в библиотеку" aria-label="Импорт">
          <Upload size={14} aria-hidden /> <span className={s.actionLabel}>Импорт</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Файл стратегии"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // тот же файл можно выбрать снова
            if (file) void importJson(file);
          }}
        />
        <button className={p.button} onClick={exportJson} title="Скачать текущую стратегию в .json" aria-label="Экспорт">
          <Download size={14} aria-hidden /> <span className={s.actionLabel}>Экспорт</span>
        </button>
        <button className={p.button} onClick={() => void exportPng()} disabled={busy} title="Скачать карту текущего этапа в .png">
          <Image size={14} aria-hidden /> PNG
        </button>
      </div>
      </div>
      {overlays}
    </header>
  );
}
