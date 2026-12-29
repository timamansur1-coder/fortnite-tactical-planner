import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { TacticalSelection } from '../types';
import { useEditorStore } from '../store/useEditorStore';
import { MapQuickBar } from './MapQuickBar';

/** На сервере zustand отдаёт компонентам начальное состояние — меняем его. */
const render = (liveMode: boolean, selection: TacticalSelection | null) => {
  Object.assign(useEditorStore.getInitialState(), { liveMode, selection });
  return renderToStaticMarkup(<MapQuickBar minGap={1} />);
};

describe('MapQuickBar: панель «Выбрано»', () => {
  it.each(['player', 'route', 'zone', 'annotation', 'storm', 'bus'] as const)('%s: удаление есть и в обычном режиме, и в Live', (kind) => {
    for (const live of [false, true]) {
      const html = render(live, { kind, id: 'x' });
      expect(html).toContain('Выбрано:');
      expect(html).toContain(kind === 'player' ? 'Снять' : 'Удалить');
      expect(html).toContain('aria-label="Снять выделение"');
    }
  });

  it('без выделения панели нет', () => {
    expect(render(true, null)).toBe('');
  });
});
