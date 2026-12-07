# PROJECT_CONTEXT — Fortnite Tactical Planner

> Снимок текущего состояния. Обновляется **перезаписью** (см. `CLAUDE.md`). Архитектура и форматы — `docs/SPEC.md`.
> Актуально на: 2026-12-07 — **v0.3 часть 2 завершена**: `npm run sync:game` извлекает реальные объекты (2164 шт.) из локальных паков Fortnite 44.00 в `public/data/objects.json`.

## 1. Суть
Локальное веб-приложение (без бэкенда) для тактических схем соревновательного Fortnite (Ranked / FNCS): карта, база игровых объектов, размеченная вручную, стратегии с игроками/маршрутами/зонами/заметками по этапам матча.

## 2. Стек
React 18.3 + TypeScript (strict) + Vite 8 · CSS Modules (`src/styles/theme.css`) · Zustand 5 · idb-keyval 6 · konva 10.13 + react-konva 18.2 · lucide-react · Vitest 5 (+ @vitest/coverage-v8) · dev: tsx 4 + @types/node 24 (CLI `scripts/`, проверяется `tsconfig.scripts.json` в `build`/`typecheck`) · извлечение из игры: .NET SDK 10 + CUE4Parse (исходники, коммит `0bf1d0d`) — ставятся сами в `.tools/` (в `.gitignore`).

## 3. Ключевые решения
- **Координаты:** целые `0..10000`, (0,0) — левый верх. Карта на холсте — квадрат `MAP_SIZE = 2048`. Камера `{scale, x, y}` = Konva Stage.
- **Konva 10 + react-konva 18** совместимы, даунгрейд до 9.x не нужен.
- **Картинка карты** грузится с `crossOrigin = 'anonymous'`; `toDataURL()` после загрузки работает (основа PNG-экспорта).
- **POI откалиброваны** (`POI_CALIBRATION`, без поворота осей; подбор по 7 подписям на `images.pois`, проверка на 7 других, ошибка ≤ 2 px из 2048) → `images.blank` + свои векторные подписи (растровые подписи не двоятся). Данные карты грузятся один раз на приложение (`useMapData`, `useMapPois`).
- **mapSignature** (`domain/mapSignature.ts`, FNV-1a по URL текстуры + POI): калибровка привязана к карте `3040b782` (`POI_CALIBRATION_REF`). `checkPoiCalibration`: та же сигнатура → exact; другая, но границы POI в пределах 5% и все POI на карте → kept (формула остаётся, в статусе «проверить»); иначе off (картинка API с подписями). Это проверка, не пересчёт формулы.
- **Карта из API:** сеть (8 с) → кэш `ftp:map-cache` → fallback-сетка.
- **База объектов:** `useMapObjectsStore`, ключ `ftp:map-objects:<mapId>` (`MAP_ID = 'br-current'`). MOCK_SAMPLE (5 шт., без `vehicle`) — только если ключа нет.
- **Датасет объектов** `public/data/objects.json` (`MapObjectsDataset`: 1177 сундуков, 863 ящика патронов, 124 машины; Fortnite 44.00, остров `Vega_Terrain`) — после чтения IndexedDB `syncObjectsDataset` подгружает его, если в нём есть реальные (не MOCK) объекты и локальная база пуста/только MOCK или файл новее последней правки и прошлого датасета; своя база перед заменой → ключ `…:backup-<время>`. Метаданные — `ftp:map-objects-meta:<mapId>`; сигнатура = текущей → зелёная плашка «База актуальна», ≠ → жёлтая «Карта обновилась — база объектов устарела». Собирается `npm run sync:game` (`docs/DATA_SYNC.md`).
- **sync:game:** ключи AES (fortnite-api.com) + маппинги (uedb.dev, кэш по сборке) → C#-утилита `scripts/cue4parse-cli` (CUE4Parse): остров ищется по сундукам у POI из API, выгружаются ячейки World Partition + EDL-слои; мировая позиция = `RelativeLocation` корневого компонента по цепочке `AttachParent` → `spawnParser` (реальные классы, пропы из `/Props/` отсекаются) → калибровка → атомарная запись.
- **Рендер объектов:** viewport culling (`visibleGridRect` + `cullToRect`, запас 40 px); вне разметки все маркеры — один Konva `Shape` с `sceneFunc` без событий и теней; в разметке — узел на объект; зум < 75% — патроны и напольный лут точками.
- **Стратегии:** библиотека в `useStrategyLibraryStore` (ключи `ftp:strategies`, `ftp:active-strategy-id`), открытая — в `useEditorStore`; правки сразу попадают в библиотеку, запись в IndexedDB — с задержкой 400 мс. Порча данных → копия `ftp:strategies:corrupt-<время>`; ошибка чтения или копии → без записи. Все правки этапа — чистые функции `domain/stageEdit.ts`.
- **Undo/Redo:** `domain/history.ts` (30 шагов); все правки стратегии в `useEditorStore` идут через `commit()`; правки с одним ключом чаще 1 с (набор текста, перетаскивание, ползунок) — один шаг; шаг помнит этап и при отмене переключает на него; `loadStrategy` очищает историю.
- **Круги шторма** `StageSnapshot.stormCircles` — обязательное поле; для данных v0.1 `[]` подставляет только `validateStrategy` (IndexedDB и импорт), `schemaVersion` остался 1. Пресеты радиусов — приблизительные из задания, не данные Epic.
- **Импорт стратегии** всегда добавляет копию с новыми id (`cloneWithNewIds`), ничего не затирает; одна функция `validateStrategy` проверяет и файлы, и данные из IndexedDB.
- **PNG:** вся карта активного этапа через Konva `toDataURL` (`pixelRatio` 2, сторона ≤ 4096), без выделения и черновика.
- **Сборка:** konva и react вынесены в отдельные чанки (`vite.config.ts`), каждый < 500 kB — сборка без предупреждений.
- **Модели тактики:** `Route { playerId | null (командный), kind, style, smooth }`, `ControlZone { radius 20..10000, style }`, `MapAnnotation { category info/danger/regroup }`, `PlayerPlacement.actionLabel?`, `StageSnapshot.notes` («План этапа»).
- **Этапы изолированы:** копирование между этапами клонирует данные (`domain/timeline.ts`); подтверждение замены — в панели, не `confirm()`.

## 4. Структура
```
CLAUDE.md                     правила для Claude Code
docs/SPEC.md                  архитектура, модели, форматы JSON, правила камеры, разметки и инструментов
docs/PROJECT_CONTEXT.md       этот файл
docs/DATA_SYNC.md             npm run sync:game: как обновить базу объектов, классы, ограничения
public/data/objects.json      датасет объектов (MapObjectsDataset), подгружается при старте; объект на строку
scripts/sync-game.ts          CLI: паки игры → public/data/objects.json (ставит SDK/CUE4Parse в .tools, ключи, маппинги, поиск острова)
scripts/cue4parse-cli/        C#-утилита MapSpawns (режимы maps/stats/extract); сборка в .tools/cue4parse-cli
scripts/sync-spawns.ts        CLI: готовые JSON-экспорты FModel/CUE4Parse → objects.json (запасной путь)
scripts/lib/writeDataset.ts   общая часть: разбор, проверка калибровки, атомарная запись
.tools/                       (в .gitignore) dotnet, исходники CUE4Parse, nuget, Oodle, кэш ключей/маппингов/выгрузки
src/main.tsx, App.tsx         вход; App подключает хранение базы объектов и стратегий (независимо)
src/types/                    map.ts (Poi с label/major), strategy.ts (Route, ControlZone, StormCircle, MapAnnotation…), editor.ts (EditorTool, LayerId, TacticalSelection)
src/config/mapConfig.ts       MAP_SIZE, MAP_ID, POI_CALIBRATION + POI_CALIBRATION_REF (сигнатура и границы POI карты калибровки)
src/utils/coordinates.ts      все переводы координат, зум к точке, fit, focusCamera, калибровка (worldToGridRaw без зажима), visibleGridRect / cullToRect
src/services/fortniteApi.ts   загрузка /v1/map, разбор ответа, кэш IndexedDB
src/domain/constants.ts       режимы, роли, этапы, слои, инструменты, палитра, типы маршрутов, категории заметок, пресеты шторма
src/domain/history.ts         стек Undo/Redo: record (лимит, объединение), undo, redo
src/domain/pois.ts            calibratePois: POI → сетка, крупные/ориентиры, уникальные подписи; checkPoiCalibration
src/domain/mapSignature.ts    сигнатура карты (общая для приложения и CLI)
src/domain/objectsDataset.ts  проверка датасета и метаданных, shouldApplyDataset, isDatasetStale
src/domain/spawnParser.ts     CLASS_RULES (реальные классы 44.00, label «Редкий сундук»), classRule (отсекает /Props/), classFilterPattern, extractSpawns, spawnsToObjects, buildDataset
src/domain/limits.ts          MAX_ROUTE_POINTS, MAX_STAGE_ITEMS
src/domain/strategy.ts        создание стратегии, подгонка состава под режим
src/domain/stageEdit.ts       CRUD игроков/маршрутов/зон/кругов шторма/заметок, вершины маршрута (move/insert/remove, segmentMidpoints), actionLabel, pruneMissingPlayers, finalizeRoutePoints
src/domain/timeline.ts        порядок этапов, копирование позиций/всего этапа, план этапа, счётчики, переходы
src/domain/mapObjects.ts      типы объектов, MOCK_SAMPLE, сериализация и строгая валидация JSON базы
src/domain/strategyLibrary.ts создание, дублирование (новые id), удаление, поиск/фильтр, заполненные этапы
src/domain/strategyIo.ts      JSON стратегии: экспорт, строгая проверка, импорт с новыми id; имена файлов .json/.png
src/store/useEditorStore.ts   открытая стратегия + история (undo/redo) + UI: этап, инструмент, слои, разметка, выделение, черновик маршрута, настройки инструментов, запрос фокуса камеры
src/store/useMapObjectsStore.ts  CRUD базы объектов + connectMapObjectsPersistence (IndexedDB, метаданные датасета) + syncObjectsDataset
src/store/useStrategyLibraryStore.ts  библиотека стратегий + connectStrategyPersistence (IndexedDB, debounce, индикатор)
src/hooks/                    useMapData (один запрос на приложение) + useMapPois (проверка калибровки, POI), useHtmlImage
src/components/MapCanvas.tsx  Stage: камера, пан/зум, переход к POI, подписи POI, клавиши, логика всех инструментов и разметки, строка состояния
src/components/keys.ts        isControl / isTextEntry — цель клавиатурного события
src/components/GameObjectsLayer.tsx  маркеры объектов: drawMarker на canvas, один Shape вне разметки / узлы в разметке
src/components/TacticalLayer.tsx     круги шторма → зоны → маршруты (+ручки вершин выделенного) → черновики → переходы → заметки → игроки
src/components/Timeline.tsx          карточки этапов со счётчиками, кнопки копирования с подтверждением в панели
src/components/PhaseNotesSection.tsx «План этапа» (когда ничего не выделено)
src/components/PropertiesPanel.tsx   инструменты, состав (палитра, «На карту»/«Снять»); + ToolSettingsSection, TacticalSelectionSection, SelectedObjectSection, ColorPalette
src/components/TopBar.tsx            «Стратегии», название, Draft/Saved, режим, Undo/Redo + горячие клавиши, индикатор сохранения, Импорт/Экспорт/PNG, сообщения
src/components/StrategyManager.tsx   модальное окно библиотеки: создать, поиск, фильтр, открыть, дублировать, удалить
src/components/mapExport.ts          регистрация Konva Stage и снимок PNG
src/components/                LayersPanel (+поиск POI, плашка «База актуальна»/«устарела», сообщения датасета, AuthoringPanel)
```
Тесты рядом с кодом: `*.test.ts` (162 шт., 15 файлов; v0.2 — `history`, `useEditorStore`, `v02`, `pois`; v0.3 — `v03`, в т.ч. разбор настоящих записей выгрузки Vega).

## 5. Статус этапов
| Этап | Содержание | Статус |
|---|---|---|
| P-1 | каркас, SPEC, типы, тема, макет | ✅ |
| P-2 | координаты, карта из API, зум/пан/Fit | ✅ (POI без калибровки) |
| P-3 | база объектов, режим разметки, JSON базы | ✅ |
| P-4 | тактический редактор: Select/Route/Zone/Annotation, состав | ✅ |
| P-5 | Operation Timeline: изоляция этапов, копирование, план этапа, счётчики, переходы | ✅ |
| P-6/P-7 | менеджер стратегий, IndexedDB, JSON стратегий, PNG, стабилизация | ✅ — прототип v0.1 |
| v0.2 | Undo/Redo, правка вершин маршрута, круги шторма, калибровка POI, поиск и переход к POI | ✅ (проверено в браузере) |
| v0.3-1 | mapSignature и проверка калибровки, датасет объектов + автозагрузка + бейдж устаревания, culling и быстрый рендер, CLI sync:spawns | ✅ (проверено в браузере) |
| v0.3-2 | `sync:game`: извлечение объектов из локальных паков без FModel, реальная база 2164 объекта, плашка «База актуальна» | ✅ (проверено в браузере на 2 POI) |

Следующих этапов в плане нет — их содержание задаёт пользователь.

## 6. Ограничения и нюансы
- **ЛКМ:** разметка → создание/выделение объектов; иначе по инструменту (Select: элементы/пан по фону; Route/Zone/Annotation: рисование). Пан всегда — средняя кнопка или Space + drag. В разметке тактические инструменты отключены.
- **Клавиши:** Space/Delete/Enter/Esc относятся к карте, если курсор над картой или фокус не на элементе управления; в текстовых полях — тексту. Ctrl/Cmd+Z, Ctrl+Y, Ctrl/Cmd+Shift+Z работают везде, кроме текстовых полей (там — отмена ввода браузера); проверка по `e.code`, раскладка не важна.
- **Undo** объединяет правки одного поля/элемента с паузой < 1 с: два быстрых перетаскивания одного элемента подряд отменяются одним шагом. История живёт в памяти, F5 её сбрасывает.
- Датасет подгружается и в пустую базу: если удалить все объекты базы, пришедшей из `objects.json`, при следующем запуске тот же датасет загрузится снова (правило «локальная база пуста» из задания v0.3).
- `checkPoiCalibration` не пересчитывает формулу под новую карту — только решает, оставить её или выключить; при «kept» перепроверять вручную.
- **Konva hit-канвас** заливает фигуру даже без `fill`: у обводок, которые не должны ловить клик внутри (круги шторма), нужен `fillEnabled={false}`.
- **POI:** клик по подписи (без сдвига мыши > 4 px) — переход к локации; с подписи можно начинать пан. Мелкие ориентиры подписаны только при зуме ≥ 140%. Подписи могут перекрываться (без раскладки).
- Konva обновляет карту попаданий на следующем кадре → создание объекта проверяет маркер рядом геометрически.
- Konva считает dblclick любые 2 клика по Stage за 400 мс → маршрут завершается двойным кликом только если две последние точки ближе 6 px.
- В инструменте Annotation mousedown делает `preventDefault`, иначе фокус уходит из поля текста новой заметки.
- Konva включает слушание тактического слоя на следующем кадре: клик сразу после переключения на Select может не выделить элемент (человек так быстро не кликает).
- Маршрут перетаскивать целиком нельзя; вершины правятся ручками (тянуть / «+» на середине — вставка кликом / ПКМ или двойной клик — удалить, минимум 2 точки). Перетаскивание «+» не вставляет вершину — только клик.
- Радиус круга шторма меняется в панели (пресет или поле), ручки радиуса на холсте нет.
- 3000 объектов (замер в браузере, 1440×900): пан при 100% зума (все на экране) ≈ 19 мс/кадр, при 57% ≈ 16 мс, при 405% ≈ 6 мс; в режиме разметки при 100% ≈ 21 мс (узел на объект, culling на «вписать» не помогает).
- База 44.00: напольного лута, торговых автоматов и NPC на острове нет (лут — только разминочный вне карты; автоматы — декоративные пропы; NPC-классов нет) → 0. Сундуки событий/хранилищ с замками не берутся.
- `sync:game` только для Windows, зависит от fortnite-api.com, uedb.dev и GitHub; первый запуск ~4 мин и ~1,2 ГБ в `.tools/`, повторный ~40 с. Контейнеры `pakchunk10xx` без ключей не монтируются (содержимое не проверить); число смонтированных файлов между запусками плавает на ~0,1%, выгрузка Vega в двух прогонах совпала.
- Подложка карты 2048 px: на 380% видно, что объекты в постройках POI и на дорогах (не в воде), но точность «в какой комнате» по картинке не проверить. Акторы Level Instance (если появятся) берутся без смещения инстанса.
- Маркеры объектов без теней (тени на тысячах маркеров дорогие), контраст — тёмной обводкой.
- IndexedDB в Vitest нет: хранилище передаётся параметром; настоящий адаптер idb проверен только в браузере.
- Правки за последние ~0,4 с перед закрытием вкладки могут не сохраниться (запись запускается на `pagehide`, но браузер может её прервать).
- Две открытые вкладки пишут в одни ключи: побеждает последняя запись (синхронизации вкладок нет).
- PNG снимает слои как на экране (скрытые слои не попадают); размер маркеров на PNG зависит от текущего зума.
- Статус Draft/Saved — только метка пользователя, к факту сохранения отношения не имеет.
- `vite preview` в фоне на Windows не завершается остановкой задачи — убивать по PID.
- В корне `.impeccable/` (дизайн-плагин, не трогать) и `coverage/`.

## 7. Changelog
- **P-1:** проект Vite + React 18 + TS strict, SPEC, типы, тема, макет.
- **P-2:** математика координат (100% покрытие), карта из API с кэшем и fallback, зум к курсору и пан; исправлены отставание пана и потеря шагов зума.
- **P-3:** 6 типов объектов, стор с автосохранением и защитой от порчи данных, режим разметки, JSON базы; исправлены дубли при быстром клике и Space при фокусе на панели.
- **P-4:** `Zone`/`Annotation` → `ControlZone`/`MapAnnotation`, новые поля маршрута; `stageEdit.ts` + тесты; `TacticalLayer`; инструменты Route/Zone/Annotation, выделение/перетаскивание/удаление; панель состава с палитрой; слой «Заметки»; исправлены преждевременное завершение маршрута двумя быстрыми кликами и потеря фокуса у новой заметки.
- **P-5:** `domain/timeline.ts` (100% покрытие), `notes` и `actionLabel` в модели, счётчики и кнопки копирования в таймлайне, «План этапа», слой переходов; исправлен тёмный текст в `textarea` (сброс цвета в теме).
- **v0.2:** Undo/Redo (`history.ts`, кнопки и клавиши); ручки вершин маршрута; `StormCircle` + инструмент Storm + слой «Зоны шторма» (совместимость с v0.1); калибровка POI, векторные подписи, поиск и переход с зумом 250%; исправлены перехват кликов внутри круга шторма, широкая область клика у подписей POI и ссылка владельца нового маршрута на исчезнувшего игрока после undo/redo смены режима. +32 теста.
- **v0.3-1:** `mapSignature` + `checkPoiCalibration` (статус карты и калибровки в статус-баре); `MapObjectsDataset`, `public/data/objects.json`, автозагрузка с резервной копией и бейдж устаревшей базы; culling + один `Shape` для маркеров, точки на дальнем зуме; CLI `sync:spawns` + `docs/DATA_SYNC.md`; tsx и @types/node в devDependencies. +15 тестов.
- **v0.3-2:** `scripts/sync-game.ts` + C#-утилита на CUE4Parse (master: NuGet-версия не читает 44.00), `CLASS_RULES` по реальным классам с отсечением пропов, тесты на настоящих записях, общая `scripts/lib/writeDataset.ts`, плашка «База актуальна»; заполнен `objects.json`.
- **P-6/P-7 (v0.1):** `status` у стратегии и `TEXT_LIMITS`; `strategyLibrary.ts`, `strategyIo.ts`, `useStrategyLibraryStore` с автосохранением и защитой от порчи (+46 тестов); менеджер стратегий, Импорт/Экспорт JSON, PNG; vendor-чанки вместо предупреждения о размере бандла.
