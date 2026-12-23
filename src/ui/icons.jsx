// The app's line icons, drawn on a 24-unit grid in the text colour. Decorative: the control's text names it.
const SHAPES = {
  chevron: <path d="M9 5l7 7-7 7" />,
  out: <path d="M8 16L18 6M9 6h9v9" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  stop: <rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="currentColor" />,
  file: <><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>,
  device: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M9 20.5h6M8 9.5v2M12 7.5v6M16 9.5v2" /></>,
  heart: <path d="M12 20S4 15 4 9.500A4.300 4.300 0 0 1 12 7.500a4.300 4.300 0 0 1 8 2C20 15 12 20 12 20z" fill="currentColor" />,
  phone: <><rect x="6.5" y="2.500" width="11" height="19" rx="2.500" /><path d="M11 18h2" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  loop: <path d="M17 3l3 3-3 3M4 12V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 12v3a3 3 0 0 1-3 3H4" />,
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3.4" />,
  volume: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />,
  muted: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5" />,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.1" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  listen: <path d="M3 12h2M7 8v8M11 4v16M15 8v8M19 11v2" />,
  details: <path d="M4 6h16M4 12h10M4 18h13" />,
  learn: <path d="M7 3v18M12 3v18M17 3v18M4 8h16M4 15h16" />,
  words: <path d="M4 6h16M4 12h16M4 18h9" />,
  drop: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.500 4.500" /></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  poster: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M5 17l5-5 3.500 3.500 2-2L19 17" /><circle cx="14.500" cy="8" r="1.500" /></>,
  shuffle: <path d="M3 7h3.500c5 0 5.500 10 10.500 10h4M3 17h3.500c1.700 0 2.800-1.100 3.700-2.600M13.300 9.600C14.200 8.100 15.300 7 17 7h4M18 4l3 3-3 3M18 14l3 3-3 3" />,
  game: <><rect x="2.500" y="7" width="19" height="11" rx="5.500" /><path d="M8 10.500v4M6 12.500h4M15 13.500v.1M17.500 11.500v.1" /></>,
  score: <><path d="M4 5h16M4 9h16M4 13h7M4 17h7" /><ellipse cx="16" cy="18" rx="2.6" ry="2" /><path d="M18.600 18v-7" /></>,
  songs: <><path d="M4 6h10M4 11h10M4 16h6" /><circle cx="16" cy="17" r="2.5" /><path d="M18.5 17V7l3 1" /></>,
};

export function Icon({ name, size = 20 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SHAPES[name]}
    </svg>
  );
}
