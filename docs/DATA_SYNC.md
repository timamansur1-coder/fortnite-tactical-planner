# Обновление базы объектов: `npm run sync:game`

База объектов карты (сундуки, патроны, транспорт…) берётся из файлов установленной игры, а не придумывается. Приложение само подгружает готовую базу из `public/data/objects.json`. Этот файл собирает одна команда, FModel не нужен.

## Когда обновлять
- В левой панели (под слоями объектов) вместо зелёной плашки **«База актуальна»** появилась жёлтая **«Карта обновилась — база объектов устарела»**.
- Вышел патч или новый сезон. Сначала обновите игру в Epic Games Launcher.

## Команда
```powershell
npm run sync:game
```
Параметры (необязательные):
- `-- --dry-run`: только отчёт, файл не записывается.
- `-- --paks "D:\Games\Fortnite\FortniteGame\Content\Paks"`: другая папка игры (или переменная окружения `FORTNITE_PAKS`). По умолчанию `C:\Program Files\Epic Games\Fortnite\FortniteGame\Content\Paks`.
- `-- --map <корень карты>`: пропустить автопоиск острова, например `FortniteGame/Plugins/GameFeatures/Vega_Map/Content/Maps/Vega_Terrain`.
- `-- --out <путь>`: другой выходной файл.

Первый запуск скачивает инструменты (около 1,2 ГБ на диске) и ищет остров (около 4 минут). Повторный запуск на той же версии игры занимает около 40 секунд.

## Что делает `scripts/sync-game.ts`
1. **Инструменты** (всё в `.tools/`, папка в `.gitignore`):
   - **.NET SDK 10:** официальный zip Microsoft (около 300 МБ). Ссылку берёт из `releases.json`, сверяет SHA-512 и распаковывает в `.tools/dotnet`.
   - **CUE4Parse из исходников** (`github.com/FabianFG/CUE4Parse`, закреплённый коммит `0bf1d0d`) → `.tools/src/CUE4Parse`. Пакет NuGet 1.2.2.202612 не читает контейнеры 44.00 (ошибка «Read size is smaller than zero»), поэтому нужен коммит из master.
   - Сборка `scripts/cue4parse-cli` (утилита `MapSpawns`) → `.tools/cue4parse-cli`. Нативная часть CUE4Parse не собирается (`CUE4PARSE_SKIP_NATIVE=1`).
   - **Oodle** (распаковка паков): в игре его отдельной DLL нет. При первом запуске CUE4Parse скачивает `oodle-data-shared.dll` (около 1 МБ, проект OodleUE на GitHub) в `.tools/natives`.
2. **Ключи и маппинги:**
   - AES-ключи берутся с `fortnite-api.com/v2/aes` при каждом запуске (основной ключ и динамические).
   - Если версия ключей не совпадает с установленной игрой (`Cloud/cloudcontent.json`), команда останавливается.
   - Маппинги `.usmap` (около 3 МБ) берутся с `uedb.dev/svc/api/v1/fortnite/mappings` и кэшируются по версии сборки в `.tools/cache/mappings/`.
   - Адрес `fortnitecentral.genxgames.gg/api/v1/mappings` из исходного задания отвечает 404.
3. **Поиск острова:**
   - Утилита перечисляет карты World Partition (папки `_Generated_`, от 500 ячеек).
   - Для каждой карты выгружает сундуки и считает, у скольких крупных POI из `fortnite-api.com/v1/map` в радиусе 50 м есть хотя бы 5 сундуков.
   - Нужно совпадение не меньше 70% POI. Иначе команда останавливается и просит указать `--map`.
   - Результат кэшируется по сборке (`.tools/cache/map-root.json`). На 44.10 остров `Vega_Terrain` набрал 14 из 15, остальные карты от 0 до 3 из 15.
4. **Выгрузка:**
   - Берутся все ячейки карты плюс EDL-слои других фич (`…/Content/EDL/<hash>/<Plugin>/<путь карты>/_Generated_/`). В них лежат, например, машины `Valet` и часть сундуков.
   - У каждого актора нужного класса координата считается от `RootComponent` по цепочке `AttachParent` (с поворотом и масштабом). У актора в ячейке World Partition `RelativeLocation` корневого компонента — это уже мировые координаты, смещения ячейки нет.
   - Повторы одного актора в разных ячейках склеиваются.
   - Результат пишется в `.tools/cache/spawns.json`.
5. **Разбор и запись** (`src/domain/spawnParser.ts`, `scripts/lib/writeDataset.ts`):
   - Классы переводятся в типы по правилам `CLASS_RULES`.
   - Калибровка проверяется (`checkPoiCalibration`). Если она не подходит, команда останавливается.
   - Точки вне карты отбрасываются, повторы в одной клетке сетки склеиваются, `id = spawn-<тип>-<x>-<y>`.
   - Файл пишется атомарно (сначала `.tmp`) с текущей `mapSignature` и `updatedAt`, по одному объекту на строку.
   - Если объектов 0, файл не записывается.

## Классы (Fortnite 44.10, остров Vega_Terrain)
| Тип | Классы | Найдено на карте |
|---|---|---|
| chest | `Tiered_Chest_Athena_C`, `Tiered_Chest_Athena_FactionChest_NoLocks_C`, `AlwaysSpawn_NormalChest_C`; `AlwaysSpawn_RareChest_C` (подпись «Редкий сундук») | 1232 (из них 9 редких) |
| ammo_box | `Tiered_Ammo_Athena_C` | 872 |
| vehicle | `LW_BasicSUV_(Always)Spawner_C`, `Valet_SportsCar_(AlwaysSpawn_)LWSpawner_C` | 124 |
| floor_loot | `Tiered_Athena_FloorLoot_*_C`, кроме `_Warmup_` | 0: в этом сезоне на карте только лут острова разминки, он за пределами карты |
| vending_machine | `*VendingMachine*` не из папки `/Props/` | 0: на острове только `BP_Commerce_*VendingMachine*` и `Athena_Prop_Commerce_VendingMachine_Drink_C`, все из папок `/Props/`. Это автоматы с газировкой и пропы окружения, а не торговые автоматы за золото |
| npc | `*NPC*Spawner*`, `*AISpawner*` | 0: на острове таких классов нет |

Не берутся, потому что неоднозначны: сундуки событий с замками (`B_BrightCalm_LockedChest_Container_C`), хранилища (`BP_ChampionVault_Chest_C`), сундуки-пикапы `BloomingPledgeHummus`, `LootCannon`, холодильники `Tiered_Chest_Apollo_IceBox_C`.

Если после патча чего-то не хватает, классы можно посмотреть так (после одного запуска `sync:game`; `<сборка>` — имя файла в `.tools/cache/mappings/`):
```powershell
.tools\cue4parse-cli\bin\Release\net10.0\MapSpawns.exe --mode stats --paks "C:\Program Files\Epic Games\Fortnite\FortniteGame\Content\Paks" --aes .tools\cache\aes.json --usmap .tools\cache\mappings\<сборка>.usmap --oodle .tools\natives\oodle-data-shared.dll --root <корень карты> --classes "Chest|Ammo|Spawner"
```
Затем допишите правило в `CLASS_RULES` и тест в `src/domain/v03.test.ts`.

## Проверка в приложении
1. Перезапустите `npm run dev` или обновите страницу.
2. Приложение подгружает `/data/objects.json`, если:
   - в файле есть реальные объекты, **и**
   - локальная база пуста (или в ней только `MOCK_SAMPLE`), либо файл новее последней локальной правки и последней загруженной базы.
3. Если в локальной базе были свои объекты, перед заменой их копия сохраняется в IndexedDB (`ftp:map-objects:br-current:backup-<время>`).
4. В левой панели должна быть зелёная плашка «База актуальна: `<сигнатура>` · N объектов · дата».

## Ручной путь (FModel)
`npm run sync:spawns -- <файлы или папки JSON> [--dry-run]` разбирает готовые JSON-экспорты (FModel или CUE4Parse) тем же парсером. Он нужен, только если `sync:game` по какой-то причине не работает.

## Ограничения
- Только Windows: используются `dotnet.exe`, `tar.exe` из System32 и путь Epic Games.
- Команда зависит от трёх внешних сервисов: fortnite-api.com (ключи и карта), uedb.dev (маппинги) и GitHub (CUE4Parse, Oodle). Если маппингов для новой сборки ещё нет, остаётся ждать.
- Контейнеры `pakchunk10xx`, для которых сайт не даёт ключей, не монтируются. Что в них лежит, проверить нельзя.
- Число смонтированных файлов от запуска к запуску немного плавает (1930793–1932360). Ячеек Vega (1913) и акторов (2218) в двух полных прогонах было одинаково, но если результат вдруг изменится без патча, запустите команду ещё раз.
- Калибровка подбиралась на карте `3040b782` (2026-12-07). Если в статус-баре рядом с `poi:` написано «карта новая — проверить», формулу нужно перепроверить по `docs/SPEC.md` §8.

## Фазы шторма и режимы `sync:game` (v0.4)

- `npm run sync:game` теперь делает два шага: фазы шторма → `public/data/storm-phases.json`, затем объекты → `public/data/objects.json`. Один шаг: `-- --only storm` или `-- --only objects`; `--dry-run` ничего не пишет.
- Фазы: CLI-режим `dump` выгружает плейлист (BR — `Playlist_DefaultSolo`, Competitive — `Playlist_ShowdownAlt_Solo`), из него берётся `GameData` (CompositeCurveTable), строки `Default.SafeZone.Radius/WaitTime/ShrinkTime/Damage/ForceDistanceMin/ForceDistanceMax` считаются на фазах 1–12 (`src/domain/stormPhases.ts`). Список плейлистов — `STORM_PLAYLISTS` в `scripts/sync-game.ts`.
- **Без установленной игры** скрипт ничего не качает и не меняет: файлы из репозитория — запасной вариант (код 0). Если файла нет, а игры нет — ошибка.
- Доп. режимы CLI для разведки: `--mode find --pattern <regex>` (пути файлов), `--mode dump --asset <путь|/Game/…|/Плагин/…> [--out файл]` (экспорты ассета в JSON). В Git Bash задавайте `MSYS_NO_PATHCONV=1`, иначе `/Game/…` превратится в путь Windows.
- Извлечение позиций учитывает значения из шаблона компонента (если их нет в экспорте) и `bAbsoluteLocation`; на острове Vega 44.00 это ничего не меняет (проверено: 1181 сундук, 0 отличий).
