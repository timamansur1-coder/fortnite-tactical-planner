import { useEffect, useState } from 'react';

/** true, пока выполняется CSS media query (например, «телефон»). */
export function useMediaQuery(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** Телефон на боку: по высоте места мало, кнопки уходят к левому и правому краю. */
export const LOW_QUERY = '(max-height: 540px) and (orientation: landscape)';
/** Телефонная раскладка. Те же условия — в @media стилей. */
export const MOBILE_QUERY = `(max-width: 900px), ${LOW_QUERY}`;
