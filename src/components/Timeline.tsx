import { useState } from 'react';
import { Circle, CloudLightning, Copy, CopyPlus, FileText, StickyNote, Spline, Users, Bus } from 'lucide-react';
import p from './Panel.module.css';
import s from './Timeline.module.css';
import { useEditorStore } from '../store/useEditorStore';
import { STAGES } from '../domain/constants';
import { canCopyFromPrevious, hasMapContent, phaseSummary, previousStage } from '../domain/timeline';

type CopyKind = 'placements' | 'whole';

export function Timeline() {
  const active = useEditorStore((st) => st.activeStage);
  const setActive = useEditorStore((st) => st.setActiveStage);
  const strategy = useEditorStore((st) => st.strategy);
  const authoring = useEditorStore((st) => st.authoringMode);
  const copyPlacements = useEditorStore((st) => st.copyPlacementsFromPrevious);
  const copyWhole = useEditorStore((st) => st.copyWholePhaseFromPrevious);
  // Подтверждение замены — прямо в панели (системный confirm мешает работе с клавиатурой).
  const [pending, setPending] = useState<CopyKind | null>(null);

  const prev = previousStage(active);
  const prevLabel = STAGES.find((x) => x.id === prev)?.label;
  const snap = strategy.stages[active];
  const prevSnap = prev ? strategy.stages[prev] : null;
  const canCopy = canCopyFromPrevious(active) && !authoring;
  const disabledTitle = !prev ? 'На первом этапе копировать неоткуда' : authoring ? 'Недоступно в режиме разметки' : '';

  const run = (kind: CopyKind) => (kind === 'placements' ? copyPlacements() : copyWhole());
  const request = (kind: CopyKind) => {
    const replacesSomething = kind === 'placements' ? snap.placements.length > 0 : hasMapContent(snap);
    if (replacesSomething) setPending(kind);
    else run(kind);
  };

  return (
    <nav className={`${p.panel} ${s.bar}`} aria-label="Operation Timeline">
      <div className={s.header}>
        <h2 className={`${p.title} ${s.title}`}>Operation Timeline</h2>
        {pending ? (
          <div className={s.confirm} role="alert">
            <span>
              {pending === 'placements'
                ? `Заменить позиции игроков (${snap.placements.length}) на этапе «${STAGES.find((x) => x.id === active)?.label}»?`
                : `Заменить всё на карте этапа «${STAGES.find((x) => x.id === active)?.label}»? План этапа сохранится.`}
            </span>
            <button
              className={`${p.button} ${s.small} ${s.danger}`}
              onClick={() => {
                run(pending);
                setPending(null);
              }}
            >
              Заменить
            </button>
            <button className={`${p.button} ${s.small}`} onClick={() => setPending(null)}>
              Отмена
            </button>
          </div>
        ) : (
          <div className={s.actions}>
            <button
              className={`${p.button} ${s.small}`}
              disabled={!canCopy || !prevSnap || prevSnap.placements.length === 0}
              title={disabledTitle || (prevSnap?.placements.length ? `Позиции игроков с «${prevLabel}»` : `На «${prevLabel}» игроки не расставлены`)}
              onClick={() => request('placements')}
            >
              <Copy size={13} aria-hidden /> <span className={s.long}>Копировать позиции с предыдущего этапа</span><span className={s.short}>Позиции ←</span>
            </button>
            <button
              className={`${p.button} ${s.small}`}
              disabled={!canCopy || !prevSnap || !hasMapContent(prevSnap)}
              title={disabledTitle || `Позиции, маршруты, зоны, зоны шторма и заметки с «${prevLabel}» (новые id)`}
              onClick={() => request('whole')}
            >
              <CopyPlus size={13} aria-hidden /> <span className={s.long}>Копировать весь этап</span><span className={s.short}>Весь этап ←</span>
            </button>
          </div>
        )}
      </div>
      <ol className={s.stages}>
        {STAGES.map((st, i) => {
          const sum = phaseSummary(strategy, st.id);
          const empty = sum.placed + sum.routes + sum.zones + sum.annotations + sum.storms === 0 && !sum.hasNotes;
          return (
            <li key={st.id}>
              <button
                className={`${s.stage} ${active === st.id ? s.current : ''} ${empty ? s.empty : ''}`}
                aria-current={active === st.id ? 'step' : undefined}
                onClick={() => {
                  setPending(null);
                  setActive(st.id);
                }}
                aria-label={`${st.label}: игроков ${sum.placed} из ${sum.players}, маршрутов ${sum.routes}, зон ${sum.zones}, заметок ${sum.annotations}, зон шторма ${sum.storms}${sum.hasNotes ? ', есть план' : ''}`}
              >
                <span className={s.name}>
                  <span className="mono">{String(i + 1).padStart(2, '0')}</span>
                  {st.label}
                </span>
                <span className={`${s.badges} mono`} aria-hidden>
                  <span className={sum.placed > 0 ? s.on : ''} title="Игроки на карте">
                    <Users size={11} /> {sum.placed}/{sum.players}
                  </span>
                  <span className={sum.routes > 0 ? s.on : ''} title="Маршруты">
                    <Spline size={11} /> {sum.routes}
                  </span>
                  <span className={sum.zones > 0 ? s.on : ''} title="Зоны">
                    <Circle size={11} /> {sum.zones}
                  </span>
                  <span className={sum.storms > 0 ? s.on : ''} title="Зоны шторма">
                    <CloudLightning size={11} /> {sum.storms}
                  </span>
                  {sum.hasBus && (
                    <span className={s.on} title="Есть путь автобуса">
                      <Bus size={11} />
                    </span>
                  )}
                  <span className={sum.annotations > 0 ? s.on : ''} title="Заметки на карте">
                    <StickyNote size={11} /> {sum.annotations}
                  </span>
                  {sum.hasNotes && (
                    <span className={s.on} title="Есть план этапа">
                      <FileText size={11} />
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
