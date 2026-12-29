import { useSyncExternalStore } from 'react';

const SYSTEM = { ui: "system-ui, -apple-system, 'Segoe UI', sans-serif", mono: "'Cascadia Code', Consolas, ui-monospace, monospace" };
const LOADED = { ui: `Inter, ${SYSTEM.ui}`, mono: `'JetBrains Mono', ${SYSTEM.mono}` };

let fonts = SYSTEM;
const listeners = new Set<() => void>();
// canvas сам не перерисуется, когда шрифт догрузится: до этого рисуем системным, потом меняем имя шрифта
Promise.all(["11px Inter", "11px 'JetBrains Mono'"].map((f) => document.fonts.load(f, 'Aя'))).then(
  () => {
    fonts = LOADED;
    listeners.forEach((f) => f());
  },
  () => undefined, // не загрузился — остаётся системный
);

/** Шрифты подписей на карте (Konva), те же, что --font-ui и --font-mono. */
export const useCanvasFonts = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => fonts,
  );
