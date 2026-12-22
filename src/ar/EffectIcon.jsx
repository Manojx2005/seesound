const PATHS = Object.freeze({
  bloom: ['M12 9.8C8 6 10 2.5 12 2.5s4 3.5 0 7.3M14.2 12c3.8-4 7.3-2 7.3 0s-3.5 4-7.3 0M12 14.2c4 3.8 2 7.3 0 7.3s-4-3.5 0-7.3M9.8 12c-3.8 4-7.3 2-7.3 0s3.5-4 7.3 0', 'M12 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 1 0 0-4.4Z'],
  door: ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z', 'M4.5 16l4.5-5 3 3.5 2.5-2.5 5 4'],
  world: ['M2 18l6-8 4 5 3-4 7 7Z', 'M16 3.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 1 0 0-4.4Z'],
  ribbons: ['M2 8c3-4 6-4 10 0s7 4 10 0', 'M2 15c3-5 6-5 10 0s7 5 10 0'],
  prism: ['M12 4 21 19H3Z', 'M1 13l7-1M15 11l8-2M16 13l7 1'],
  glitch: ['M4 6h11M8 10h12M3 14h9M9 18h12'],
  dream: ['M2 8c3-4 6-4 10 0s7 4 10 0', 'M2 15c3-5 6-5 10 0s7 5 10 0'],
  kaleido: ['M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17', 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 1 0 0-9Z'],
});

/** A small line drawing of what an effect does to the picture. */
export function EffectIcon({ effect }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(PATHS[effect] ?? []).map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
