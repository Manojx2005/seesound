import { useId } from 'react';

/**
 * A button that opens the file picker for a song. The input stays in the page (only visually hidden), so it is
 * reachable with Tab and announced by screen readers; the label is what people see and tap.
 */
export function SongPicker({ label, className = 'ar-secondary', onSong }) {
  const id = useId();
  return (
    <label className={`${className} song-picker`} htmlFor={id}>
      <input id={id} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus" className="visually-hidden"
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          event.target.value = ''; // picking the same song again still fires
          if (file) onSong(file);
        }} />
      {label}
    </label>
  );
}
