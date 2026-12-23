// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strandColors } from '../src/ar/screenFx.js';
import { AppHeader } from '../src/components/nav/AppHeader.jsx';
import { ColoursSheet } from '../src/components/ColoursSheet.jsx';
import { SEESOUND, harmonyColor } from '../src/harmony/colors.js';
import { getPalette, noteColor, resetPalette, setChordColor, setNoteColor } from '../src/harmony/palette.js';
import { FileLane } from '../src/learn/ChordLane.jsx';
import { posterSong } from '../src/poster/posterSong.js';
import { setLang } from '../src/ui/i18n/index.js';
import { gelColor } from '../src/visual/stageLight.js';

const KEY = 'seesound.colours';
const sheet = () => render(<ColoursSheet musicalKey={null} chord={null} onClose={vi.fn()} />);

beforeEach(() => { localStorage.clear(); resetPalette(); setLang('en'); });
afterEach(() => { cleanup(); resetPalette(); vi.resetModules(); });

describe('the listener’s own note colours', () => {
  it('starts with SeeSound’s colours', () => {
    expect(getPalette()).toEqual([...SEESOUND]);
  });

  it('gives a changed note its colour in chords, light, ribbons and posters', () => {
    const before = gelColor(0);
    setNoteColor(0, '#123456');
    expect(noteColor(0)).toBe('#123456');
    expect(harmonyColor(0, 'major')).toBe('#123456');
    expect(harmonyColor(0, 'minor')).not.toBe('#123456');
    expect(gelColor(0)).not.toBe(before);
    expect(strandColors({ root: 0, quality: 'major' }, null, null).notes[0]).toBeCloseTo(0x12 / 255);
    expect(posterSong({ id: 'a', stripe: [{ root: 0, quality: 'major', length: 1 }] }).chords[0].color).toBe('#123456');
    expect(SEESOUND[0]).toBe('#ff116b');
  });

  it('ignores what is not a note or a colour', () => {
    setNoteColor(0, 'red');
    setNoteColor(12, '#123456');
    expect(getPalette()).toEqual([...SEESOUND]);
  });

  it('is remembered on the next visit, and forgotten after a reset', async () => {
    setNoteColor(9, '#abcdef');
    vi.resetModules();
    expect((await import('../src/harmony/palette.js')).noteColor(9)).toBe('#abcdef');
    resetPalette();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it.each(['nonsense', '[]', 'null', JSON.stringify(Array(12).fill('red'))])('starts with SeeSound’s colours when the saved ones are broken: %s', async (saved) => {
    localStorage.setItem(KEY, saved);
    vi.resetModules();
    expect((await import('../src/harmony/palette.js')).getPalette()).toEqual([...SEESOUND]);
  });

  it('follows a change made in another tab', () => {
    localStorage.setItem(KEY, JSON.stringify(['#010203', ...SEESOUND.slice(1)]));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    expect(noteColor(0)).toBe('#010203');
  });

  it('changes a note from its key, and puts all colours back', () => {
    sheet();
    const reset = screen.getByRole('button', { name: 'Reset colours' });
    expect(reset.disabled).toBe(true);
    const input = screen.getByLabelText('Colour of C♯');
    fireEvent.change(input, { target: { value: '#00ff00' } });
    expect(noteColor(1)).toBe('#00ff00');
    expect(input.value).toBe('#00ff00');
    expect(input.closest('li').style.getPropertyValue('--c')).toBe('#00ff00');
    fireEvent.click(reset);
    expect(input.value).toBe(SEESOUND[1]);
    expect(reset.disabled).toBe(true);
  });

  it('changes any chord from the chart: a major one with its note, a minor one on its own', () => {
    sheet();
    const [major, minor] = ['C', 'Cm'].map((chord) => screen.getByLabelText(`Colour of the ${chord} chord`));
    fireEvent.change(major, { target: { value: '#00ff00' } });
    expect(noteColor(0)).toBe('#00ff00');
    expect(minor.value).toBe(harmonyColor(0, 'minor')); // still follows its note
    fireEvent.change(minor, { target: { value: '#0000ff' } });
    fireEvent.change(major, { target: { value: '#ff0000' } });
    expect([major.value, minor.value]).toEqual(['#ff0000', '#0000ff']);
    expect(screen.getByLabelText('Colour of C').value).toBe('#ff0000');
    expect(harmonyColor(7, 'minor')).toBe(harmonyColor(7, 'minor', SEESOUND));
    fireEvent.click(screen.getByRole('button', { name: 'Reset colours' }));
    expect([major.value, minor.value]).toEqual([SEESOUND[0], harmonyColor(0, 'minor', SEESOUND)]);
  });

  it('remembers a minor chord’s own colour', async () => {
    setChordColor(9, 'minor', '#abcdef');
    vi.resetModules();
    const { harmonyColor: colorNow } = await import('../src/harmony/colors.js');
    expect([colorNow(9, 'minor'), colorNow(9, 'major'), colorNow(0, 'minor')]).toEqual(['#abcdef', SEESOUND[9], harmonyColor(0, 'minor', SEESOUND)]);
  });

  it('recolours chords that were charted before, and the wheel in the header', () => {
    const segments = [{ start: 0, end: 2, root: 0, quality: 'major', color: SEESOUND[0] }];
    const { container } = render(<><AppHeader onColours={vi.fn()} /><FileLane segments={segments} trackRef={{ current: null }} currentIndex={0} /></>);
    sheet();
    fireEvent.change(screen.getByLabelText('Colour of C'), { target: { value: '#00ff00' } });
    expect(container.querySelector('.lane-block').style.getPropertyValue('--c')).toBe('#00ff00');
    expect(container.querySelector('.colour-wheel').style.background).toMatch(/#00ff00|rgb\(0, 255, 0\)/);
  });
});
