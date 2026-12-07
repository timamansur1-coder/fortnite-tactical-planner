import { useEffect, useState } from 'react';

export type ImageStatus = 'idle' | 'loading' | 'loaded' | 'error';

/** Загружает картинку для Konva. crossOrigin обязателен, иначе экспорт PNG упадёт (tainted canvas). */
export function useHtmlImage(url: string | null): { image: HTMLImageElement | null; status: ImageStatus } {
  const [state, setState] = useState<{ image: HTMLImageElement | null; status: ImageStatus }>({
    image: null,
    status: 'idle',
  });

  useEffect(() => {
    if (!url) {
      setState({ image: null, status: 'idle' });
      return;
    }
    setState((s) => ({ image: s.image, status: 'loading' }));
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setState({ image: img, status: 'loaded' });
    img.onerror = () => setState({ image: null, status: 'error' });
    img.src = url;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [url]);

  return state;
}
