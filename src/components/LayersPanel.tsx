import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Info, MapPinPlus, Search } from 'lucide-react';
import p from './Panel.module.css';
import s from './LayersPanel.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { LAYERS } from '../domain/constants';
import { AuthoringPanel } from './AuthoringPanel';
import { useMapPois } from '../hooks/useMapData';
import { useMapObjectsStore } from '../store/useMapObjectsStore';
import { isDatasetStale } from '../domain/objectsDataset';
import { spriteUrl, type SpriteKind } from './gameObjectSprites';
import { isLootLayer } from '../domain/lootVisibility';
import { LOOT_MODE_VIEW } from './LootBar';

/** Иконки легенды — те же спрайты, что на карте. */
const LEGEND: Partial<Record<string, SpriteKind[]>> = {
  chest: ['chest', 'chest_rare'],
  ammo_box: ['ammo_box'],
  floor_loot: ['floor_loot'],
  vending_machine: ['vending_machine'],
  vehicle: ['vehicle'],
  npc: ['npc'],
};

/** Поиск локации: выбор из списка центрирует камеру на ней с приближением 250%. */
function PoiSearch() {
  const { pois } = useMapPois();
  const focusOn = useEditorStore((st) => st.focusOn);
  const [query, setQuery] = useState('');
  if (pois.length === 0) return null;
  const go = (text: string) => {
    const q = text.trim().toLowerCase();
    const hit = pois.find((x) => x.label.toLowerCase() === q) ?? (q ? pois.find((x) => x.label.toLowerCase().startsWith(q)) : undefined);
    if (hit) focusOn(hit.position);
    return hit;
  };
  return (
    <div className={s.search}>
      <Search size={13} aria-hidden />
      <input
        className={p.input}
        list="poi-list"
        value={query}
        placeholder={`Перейти к POI (${pois.length})`}
        aria-label="Поиск локации на карте"
        onChange={(e) => {
          setQuery(e.target.value);
          // выбор из выпадающего списка приходит как точное совпадение — переходим сразу
          if (pois.some((x) => x.label === e.target.value)) go(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const hit = go(query);
            if (hit) setQuery(hit.label);
          }
        }}
      />
      <datalist id="poi-list">
        {pois.map((x) => <option key={x.id} value={x.label} />)}
      </datalist>
    </div>
  );
}

/** Состояние базы объектов из public/data/objects.json: устарела под новую карту, сообщения автозагрузки. */
function DatasetStatus() {
  const { check } = useMapPois();
  const meta = useMapObjectsStore((st) => st.datasetMeta);
  const notice = useMapObjectsStore((st) => st.datasetNotice);
  const count = useMapObjectsStore((st) => st.objects.length);
  const stale = isDatasetStale(meta, check.signature);
  const fresh = meta !== null && check.signature !== null && !stale;
  if (!stale && !fresh && !notice) return null;
  return (
    <>
      {fresh && (
        <div className={s.fresh} role="status" title={meta.source}>
          <CheckCircle2 size={14} aria-hidden />
          <span>
            База актуальна: <code>{meta.mapSignature}</code> · {count} объектов · {new Date(meta.updatedAt).toLocaleDateString('ru-RU')}
          </span>
        </div>
      )}
      {stale && meta && (
        <div className={s.stale} role="status">
          <AlertTriangle size={14} aria-hidden />
          <div>
            <strong>Карта обновилась — база объектов устарела</strong>
            <span>
              База собрана под карту <code>{meta.mapSignature}</code>, сейчас <code>{check.signature}</code>. Обновить:{' '}
              <code>npm run sync:game</code> (см. docs/DATA_SYNC.md)
            </span>
          </div>
        </div>
      )}
      {notice && (
        <div className={s.notice} role="status">
          <Info size={14} aria-hidden />
          <span>{notice}</span>
        </div>
      )}
    </>
  );
}

const LAST_OBJECT_LAYER = 'vehicle';

export function LayersPanel() {
  const layers = useEditorStore((st) => st.layers);
  const toggleLayer = useEditorStore((st) => st.toggleLayer);
  const lootModes = useEditorStore((st) => st.lootModes);
  const cycleLootMode = useEditorStore((st) => st.cycleLootMode);
  const authoringMode = useEditorStore((st) => st.authoringMode);
  const setAuthoringMode = useEditorStore((st) => st.setAuthoringMode);

  return (
    <aside className={`${p.panel} ${s.panel}`}>
      <h2 className={p.title}>Layers</h2>
      <ul className={s.list}>
        {LAYERS.map((l) => {
          // объекты карты: три режима, те же, что у кнопок на карте; остальные слои — вкл/выкл
          const id = l.id;
          const loot = isLootLayer(id) ? LOOT_MODE_VIEW[lootModes[id]] : null;
          const on = isLootLayer(id) ? lootModes[id] !== 'hidden' : layers[id];
          const Icon = loot?.Icon ?? (on ? Eye : EyeOff);
          return (
            <li key={l.id}>
              <button
                className={s.row}
                aria-pressed={loot ? undefined : on}
                aria-label={loot ? `${l.label}: ${loot.hint}` : undefined}
                title={loot?.hint}
                onClick={() => (isLootLayer(id) ? cycleLootMode(id) : toggleLayer(id))}
              >
                <Icon size={14} aria-hidden />
                <span className={on ? '' : s.off}>{l.label}</span>
                {loot && <span className={s.mode}>{loot.label}</span>}
                {LEGEND[l.id]?.map((k) => <img key={k} className={`${s.icon} ${on ? '' : s.off}`} src={spriteUrl(k)} width={18} height={18} alt="" />)}
              </button>
              {l.id === 'poi' && <PoiSearch />}
              {l.id === LAST_OBJECT_LAYER && <DatasetStatus />}
            </li>
          );
        })}
      </ul>
      <div className={p.section}>
        <label className={s.switch}>
          <input type="checkbox" checked={authoringMode} onChange={(e) => setAuthoringMode(e.target.checked)} />
          <MapPinPlus size={14} aria-hidden />
          Режим разметки объектов
        </label>
      </div>
      {authoringMode && <AuthoringPanel />}
    </aside>
  );
}
