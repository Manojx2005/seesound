// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundInspector } from '../src/components/inspector/SoundInspector.jsx';
import { NoteRoll } from '../src/components/inspector/NoteRoll.jsx';
import { LOOK_SECTIONS, levelWord } from '../src/components/inspector/closerLook.js';
import { RANK_MIN, rankPresent } from '../src/components/inspector/overview.js';
import { PARAMETERS } from '../src/sound/registry.js';
import { toLensFrame } from '../src/sound/lensFrame.js';

afterEach(cleanup);

const instruments = PARAMETERS.filter((param) => param.section === 'instrument');
const frameAt = (ms, values) => ({ frame: { t: ms, params: Object.fromEntries(
  Object.entries(values).map(([id, value]) => [id, { raw: value, value, conf: .9 }])) } });

describe('rankPresent', () => {
  it('ranks on a two-second average, so one loud frame does not jump to the top', () => {
    const [piano, guitar] = [instruments.find(({ id }) => id === 'instrument.piano'), instruments.find(({ id }) => id === 'instrument.guitar')];
    const history = [
      frameAt(0, { 'instrument.piano': .8, 'instrument.guitar': .2 }),
      frameAt(1000, { 'instrument.piano': .8, 'instrument.guitar': .2 }),
      frameAt(1500, { 'instrument.piano': .7, 'instrument.guitar': .9 }),
    ];
    expect(rankPresent(history, [guitar, piano], 5).map(({ param }) => param.id)).toEqual(['instrument.piano', 'instrument.guitar']);
  });

  it('leaves out what is barely there and keeps registry order on ties', () => {
    const [a, b, c] = instruments;
    const history = [frameAt(0, { [a.id]: .5, [b.id]: .5, [c.id]: RANK_MIN / 2 })];
    expect(rankPresent(history, [a, b, c], 5).map(({ param }) => param.id)).toEqual([a.id, b.id]);
    expect(rankPresent([], [a], 3)).toEqual([]);
  });
});

describe('Overview', () => {
  const history = [{ clip: 'live', elapsed: 1, frame: toLensFrame(1000, {
    'instrument.piano': { raw: .9, conf: .9 },
    'rhythm.tempo': { raw: { bpm: 120 }, conf: .8 },
  }) }];
  const store = { snapshot: () => history, subscribe: () => () => {} };

  it('shows a few readings per group and the instruments most present, not every parameter', () => {
    render(<SoundInspector inline overview startReviewing={false} lens={{ store }} stopLive={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'Harmony' })).toBeTruthy(); // the first group is open
    fireEvent.click(screen.getByRole('button', { name: /^Instruments/ }));
    const card = screen.getByRole('region', { name: 'Instruments' });
    const top = within(card).getByRole('list', { name: 'Most present now' });
    expect(top.children).toHaveLength(4); // fixed slots once something is heard, so the card keeps its height
    expect(top.textContent).toMatch(/Piano.*Clear/);
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull();
    expect(document.querySelectorAll('.lens-row')).toHaveLength(0);
    expect(document.querySelectorAll('.lens-compact').length).toBeLessThan(60);
  });

  it('opens every reading of a group in the same panel, and folds them away again', () => {
    render(<SoundInspector inline overview startReviewing={false} startGroup="instrument" lens={{ store }} stopLive={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Show all \d+ Instruments parameters/ }));
    expect(document.querySelectorAll('.lens-row')).toHaveLength(PARAMETERS.filter(({ section }) => section === 'instrument').length);
    expect(screen.getByRole('button', { name: /^Harmony/ })).toBeTruthy(); // the list of groups stays beside it
    expect(screen.getByRole('button', { name: 'Freeze' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull(); // reviewing belongs to the lab
    fireEvent.click(screen.getByRole('button', { name: 'Fewer readings' }));
    expect(document.querySelectorAll('.lens-row')).toHaveLength(0);
  });
});

describe('closer look', () => {
  it('covers every group of readings exactly once', () => {
    const listed = LOOK_SECTIONS.flatMap(([, groups]) => groups);
    expect([...listed].sort()).toEqual([...new Set(PARAMETERS.map(({ section }) => section))].sort());
  });

  it('puts a group in one word from its recent average, or says nothing without readings', () => {
    const loud = [frameAt(0, { 'level.loudnessShortTerm': .1 }), frameAt(9000, { 'level.loudnessShortTerm': .9 }), frameAt(10000, { 'level.loudnessShortTerm': .8 })];
    expect(levelWord(loud, 'level')).toBe(2); // the old quiet frame is outside the window
    expect(levelWord([frameAt(0, { 'level.loudnessShortTerm': 1 })], 'level')).toBe(2);
    expect(levelWord([], 'level')).toBeNull();
    expect(levelWord(loud, 'harmony')).toBeNull();
  });
});

describe('NoteRoll', () => {
  it('names each lane beside it and shows the sounding notes in large type', () => {
    const name = (letter, fixedDo) => ({ letter, fixedDo, fixedDoLatin: letter, movableDo: letter });
    const notes = [
      { id: 'a', midi: 60, t0: 9000, t1: null, name: name('C4', 'ド4') },
      { id: 'b', midi: 64, t0: 8000, t1: 8100, name: name('E4', 'ミ4') },
    ];
    const history = [{ frame: { t: 10000, notes: [] }, noteSource: 'basic-pitch', noteHistory: notes }];
    render(<NoteRoll store={{ snapshot: () => history, subscribe: () => () => {} }} />);
    expect(document.querySelector('.lens-notes-now').textContent).toMatch(/C4 \/ ド4/);
    expect([...document.querySelectorAll('.lens-roll-key')].map((key) => key.textContent)).toEqual(['E4 / ミ4', 'C4 / ド4']);
    const short = [...document.querySelectorAll('.lens-roll-note')].find((note) => note.title === 'E4 / ミ4');
    expect(short.dataset.wide).toBe('false'); // too short for its own label: the lane name carries it
  });
});
