import { useEffect } from 'react';
import s from './App.module.css';
import { connectMapObjectsPersistence, syncObjectsDataset } from './store/useMapObjectsStore';
import { connectStrategyPersistence } from './store/useStrategyLibraryStore';
import { TopBar } from './components/TopBar';
import { LayersPanel } from './components/LayersPanel';
import { MapCanvas } from './components/MapCanvas';
import { PropertiesPanel } from './components/PropertiesPanel';
import { Timeline } from './components/Timeline';

export function App() {
  useEffect(() => {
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
    <div className={s.layout}>
      <TopBar />
      <LayersPanel />
      <MapCanvas />
      <PropertiesPanel />
      <Timeline />
    </div>
  );
}
