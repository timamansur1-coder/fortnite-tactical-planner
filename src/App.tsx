import { useEffect } from 'react';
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
import { useEditorStore } from './store/useEditorStore';

export function App() {
  const live = useEditorStore((st) => st.liveMode);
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

  return (
    <div className={`${s.layout} ${live ? s.live : ''}`}>
      <TopBar />
      {!live && <LayersPanel />}
      <MapCanvas />
      {!live && <PropertiesPanel />}
      {live ? <LiveBar /> : <Timeline />}
    </div>
  );
}
