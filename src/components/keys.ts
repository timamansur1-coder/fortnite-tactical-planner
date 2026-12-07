/** Проверки цели клавиатурного события: общие для карты и горячих клавиш верхней панели. */

const TEXT_INPUT = /^(text|search|email|url|tel|password|number)$/;

/** Фокус на элементе управления (кнопка, поле, ссылка…). */
export const isControl = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && t.closest('input, select, textarea, button, a, [contenteditable]') !== null;

/** Фокус в поле ввода текста: там клавиши (Space, Backspace, Ctrl+Z) принадлежат тексту. */
export const isTextEntry = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement &&
  ((t instanceof HTMLInputElement && TEXT_INPUT.test(t.type)) || t.closest('textarea, select, [contenteditable]') !== null);
