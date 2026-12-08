# Fortnite Tactical Planner

Локальное веб-приложение (без бэкенда) для тактических схем соревновательного Fortnite: карта, база объектов из игровых файлов, стратегии по этапам матча (маршруты, зоны, шторм по реальным фазам, путь автобуса), Live Match Mode.

- Репозиторий: https://github.com/timamansur1-coder/fortnite-tactical-planner
- Онлайн (GitHub Pages): https://timamansur1-coder.github.io/fortnite-tactical-planner/

## Запуск
```powershell
npm ci
npm run dev
```
`npm test` — тесты, `npm run build` — проверка типов и сборка в `dist/`.

## Данные из игры
`npm run sync:game` (Windows, установленный Fortnite) обновляет `public/data/objects.json` и `public/data/storm-phases.json`. Подробности — `docs/DATA_SYNC.md`; архитектура — `docs/SPEC.md`; состояние проекта — `docs/PROJECT_CONTEXT.md`.

## Деплой
Пуш в `main` запускает `.github/workflows/deploy.yml`: `npm ci` → `npm test` → `npm run build` → публикация `dist/` на GitHub Pages. Сайт собирается с `base: '/fortnite-tactical-planner/'`.
