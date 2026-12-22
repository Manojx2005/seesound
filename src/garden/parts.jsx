import { useEffect, useState } from 'react';

function Icon({ d }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}
export const CloseIcon = () => <Icon d="M6 6l12 12M18 6 6 18" />;
export const PlusIcon = () => <Icon d="M12 5v14M5 12h14" />;
export const ShareIcon = () => <Icon d="M12 15V4M8 8l4-4 4 4M5 14v5h14v-5" />;

const sideFor = () => {
  const [width, height] = [globalThis.innerWidth || 390, globalThis.innerHeight || 844];
  return Math.round(width > height ? Math.min(width * 0.46, height * 0.92, 640) : Math.min(width * 1.06, height * 0.56, 640));
};

/** How large a flower on its own page is, in CSS pixels. */
export function useFlowerSide() {
  const [side, setSide] = useState(sideFor);
  useEffect(() => {
    const onResize = () => setSide(sideFor());
    globalThis.addEventListener('resize', onResize);
    return () => globalThis.removeEventListener('resize', onResize);
  }, []);
  return side;
}
