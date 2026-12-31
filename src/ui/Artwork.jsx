import { useLayoutEffect, useRef, useState } from 'react';

function Picture({ src, size, className, fallback }) {
  const ref = useRef(null);
  const [state, setState] = useState('loading');
  useLayoutEffect(() => { // one the browser still has shows at once, without a fade
    if (ref.current.complete && ref.current.naturalWidth > 0) setState('ready');
  }, []);
  if (state === 'failed') return fallback;
  return (
    <img ref={ref} className={`${className} artwork${state === 'ready' ? ' is-ready' : ''}`} src={src} alt="" width={size} height={size} decoding="async"
      onLoad={() => setState('ready')} onError={() => setState('failed')} />
  );
}

/** A song's picture from the internet: its place is kept, and it appears softly. fallback: shown when it cannot be loaded. */
export const Artwork = ({ src, fallback = null, ...props }) => <Picture key={src} src={src} fallback={fallback} {...props} />;
