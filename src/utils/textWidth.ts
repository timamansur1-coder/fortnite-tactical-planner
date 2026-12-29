let ctx: CanvasRenderingContext2D | null = null;

/** Ширина строки на холсте, px: font — как в CSS («bold 11px Inter»). */
export function textWidth(text: string, font: string, spacing = 0): number {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * 7;
  ctx.font = font;
  return ctx.measureText(text).width + spacing * text.length;
}
