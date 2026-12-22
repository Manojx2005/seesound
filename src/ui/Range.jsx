/** A slider in the app's look: the part up to the value is filled. Extra props go to the input. */
export function Range({ value, max, ...rest }) {
  const share = max > 0 ? Math.min(1, value / max) : 0;
  return <input className="range" type="range" min="0" max={max} value={value} style={{ '--fill': `${share * 100}%` }} {...rest} />;
}
