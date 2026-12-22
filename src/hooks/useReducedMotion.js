import { useEffect, useState } from 'react';

const reducedMotionQuery = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;

/** True while the person asks for reduced motion; follows changes to the setting. */
export function useReducedMotion() {
  const [isReduced, setReduced] = useState(() => Boolean(reducedMotionQuery()?.matches));
  useEffect(() => {
    const query = reducedMotionQuery();
    if (!query?.addEventListener) return undefined;
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return isReduced;
}
