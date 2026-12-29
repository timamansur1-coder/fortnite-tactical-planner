import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import s from './App.module.css';
import { connectMapObjectsPersistence, syncObjectsDataset } from './store/useMapObjectsStore';
import { connectStrategyPersistence } from './store/useStrategyLibraryStore';
import { loadStormPhases } from './store/useStormPhasesStore';
import { TopBar } from './components/TopBar';
import { LayersPanel } from './components/LayersPanel';
import { MapCanvas } from './components/MapCanvas';
import { PropertiesPanel } from './components/PropertiesPanel';
import { Timeline } from './components/Timeline';
import { LiveBar } from './components/LiveBar';
import { MobileNav, type MobileSheet } from './components/MobileNav';
import { useEditorStore } from './store/useEditorStore';
import { MOBILE_QUERY, useMediaQuery } from './hooks/useMediaQuery';

export function App() {
  const live = useEditorStore((st) => st.liveMode);
  const mobile = useMediaQuery(MOBILE_QUERY);
  // на телефоне боковые панели открываются шторкой снизу
  const [sheet, setSheet] = useState<MobileSheet>(null);

  useEffect(() => {
    void loadStormPhases();
    let alive = true;
    const offs: (() => void)[] = [];
    // база объектов и стратегии хранятся и загружаются независимо
    for (const connect of [connectMapObjectsPersistence, connectStrategyPersistence]) {
      void connect().then((unsubscribe) => {
        if (!alive) return unsubscribe(); // StrictMode размонтировал раньше, чем данные загрузились
        offs.push(unsubscribe);
        // public/data/objects.json — только после чтения IndexedDB, иначе загрузка базы затрёт датасет
        if (connect === connectMapObjectsPersistence) void syncObjectsDataset();
      });
    }
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, []);

  // шторка не нужна на десктопе и в Live; Esc закрывает её
  useEffect(() => {
    if (!mobile || live) setSheet(null);
  }, [mobile, live]);
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSheet(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  const sheetSlot = (id: Exclude<MobileSheet, null>, title: string, children: React.ReactNode) => (
    <div className={`${s.slot} ${sheet === id ? s.open : ''}`} aria-hidden={mobile && sheet !== id ? true : undefined}>
      <div className={s.sheetHeader}>
        <span className={s.handle} aria-hidden />
        <span className={s.sheetTitle}>{title}</span>
        <button className={s.sheetClose} onClick={() => setSheet(null)} aria-label="Закрыть панель">
          <X size={18} aria-hidden />
        </button>
      </div>
      {children}
    </div>
  );

  return (
    <div className={`${s.layout} ${live ? s.live : ''}`}>
      <TopBar />
      {!live && sheetSlot('layers', 'Слои', <LayersPanel />)}
      <MapCanvas />
      {!live && sheetSlot('props', 'Свойства', <PropertiesPanel />)}
      {live ? <LiveBar /> : <Timeline />}
      {sheet && <div className={s.backdrop} onClick={() => setSheet(null)} aria-hidden />}
      {!live && <MobileNav sheet={sheet} onSheet={setSheet} />}
    </div>
  );
}
