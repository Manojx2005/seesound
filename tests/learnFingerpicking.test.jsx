// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { harmonyColor } from '../src/harmony/colors.js';
import { applyHarmonyEvents, initialHarmony } from '../src/harmony/state.js';
import { chordRole, chordTones, shortName } from '../src/harmony/theory.js';
import { createHarmonyTracker } from '../src/harmony/tracker.js';
import { clampCapo, transposeChord, transposeKey } from '../src/learn/capo.js';
import { analyseChart } from '../src/learn/chart.js';
import { PlayAlong } from '../src/learn/PlayAlong.jsx';
import { predictNext, rankTheory } from '../src/learn/predict.js';
import { setLang } from '../src/ui/i18n/index.js';

const RATE = 24000;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const F_MAJOR = { tonic: 5, mode: 'major', label: 'F major' };
const D_MAJOR = { tonic: 2, mode: 'major', label: 'D major' };

function synthArpeggioBar(arpMidis, vocalNotes, seconds) {
  const n = Math.round(seconds * RATE);
  const out = new Float32Array(n);
  const stepSec = seconds / arpMidis.length;
  for (let s = 0; s < arpMidis.length; s += 1) {
    const f = hz(arpMidis[s]);
    const t0 = Math.round(s * stepSec * RATE);
    for (let i = 0; t0 + i < n && i < RATE * 0.9; i += 1) {
      const t = i / RATE;
      const env = Math.min(1, t / 0.003) * Math.exp(-t / 0.25);
      out[t0 + i] += (Math.sin(2 * Math.PI * f * t) + 0.65 * Math.sin(4 * Math.PI * f * t) + 0.35 * Math.sin(6 * Math.PI * f * t)) * 0.13 * env;
    }
  }
  const vStep = seconds / vocalNotes.length;
  for (let s = 0; s < vocalNotes.length; s += 1) {
    const m = vocalNotes[s];
    if (!m) continue;
    const f = hz(m);
    const t0 = Math.round(s * vStep * RATE);
    const len = Math.round(vStep * RATE);
    for (let i = 0; i < len && t0 + i < n; i += 1) {
      const t = i / RATE;
      const env = Math.min(1, t / 0.015) * Math.min(1, (len - i) / (0.015 * RATE));
      const ph = 2 * Math.PI * f * (1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t)) * t;
      out[t0 + i] += (Math.sin(ph) + 0.8 * Math.sin(2 * ph) + 0.45 * Math.sin(3 * ph)) * 0.28 * env;
    }
  }
  return out;
}

function highPass(samples, cutoffHz = 140) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / RATE;
  const alpha = rc / (rc + dt);
  const out = new Float32Array(samples.length);
  out[0] = samples[0];
  for (let i = 1; i < samples.length; i += 1) out[i] = alpha * (out[i - 1] + samples[i] - samples[i - 1]);
  return out;
}

function concat(parts) {
  const out = new Float32Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  setLang('en');
});

describe('I–IV–V–vi in F, fingerpicked: live detection, file chart & prediction', () => {
  const dur = 2 * (60 / 90); // 1.333 s per chord at 90 BPM
  const verseBars = [
    ['F', [41, 53, 57, 60, 65, 60, 57, 53], [69, 72, 69, 67]],
    ['B♭', [46, 53, 58, 62, 65, 62, 58, 53], [65, 67, 69, 65]],
    ['C', [48, 55, 60, 64, 67, 64, 60, 55], [67, 69, 67, 65]],
    ['Dm', [50, 57, 62, 65, 69, 65, 62, 57], [65, 69, 72, 69]],
    ['F', [41, 53, 57, 60, 65, 60, 57, 53], [69, 72, 74, 72]],
    ['B♭', [46, 53, 58, 62, 65, 62, 58, 53], [70, 69, 67, 65]],
    ['C', [48, 55, 60, 64, 67, 64, 60, 55], [67, 69, 72, 69]],
    ['Dm', [50, 57, 62, 65, 69, 65, 62, 57], [69, 65, 62, null]],
  ];

  it('tracks fingerpicked F–B♭–C–Dm under a loud vocal and speaker bass cut without false Am/Gm', () => {
    const clean = concat(verseBars.map(([, arp, voc]) => synthArpeggioBar(arp, voc, dur)));
    for (const audio of [clean, highPass(clean, 140)]) {
      const tracker = createHarmonyTracker({ sampleRate: RATE });
      let state = initialHarmony;
      for (let i = 0; i < audio.length; i += 1024) {
        state = applyHarmonyEvents(state, tracker.push(audio.subarray(i, i + 1024)));
      }
      const names = state.changes.map(shortName);
      expect(names.filter((name) => name === 'Am' || name === 'Gm')).toEqual([]);
      expect(names).toEqual(['F', 'B♭', 'C', 'Dm', 'F', 'B♭', 'C', 'Dm']);
    }
  });

  it('charts the opening F and B♭ from 0 s in file mode instead of dropping the first 3 seconds', () => {
    const audio = concat(verseBars.map(([, arp, voc]) => synthArpeggioBar(arp, voc, dur)));
    const chart = analyseChart(audio, RATE);
    expect(chart.segments[0].start).toBe(0);
    expect(chart.segments.slice(0, 4).map(shortName)).toEqual(['F', 'B♭', 'C', 'Dm']);
  });

  it('preserves diminished chords (C♯dim / A♯dim) and resolves dim and secondary dominants in predictNext', () => {
    const cSharpDim = { root: 1, quality: 'minor', kind: 'dim' };
    expect(shortName(cSharpDim)).toBe('C♯dim');
    expect(chordTones(cSharpDim)).toEqual(['C♯', 'E', 'G']);
    expect(chordRole(cSharpDim, F_MAJOR)).toMatchObject({ function: 'outside', isDiatonic: false });
    expect(chordRole({ root: 4, quality: 'minor', kind: 'dim' }, F_MAJOR)).toMatchObject({ numeral: 'vii°', function: 'dominant', isDiatonic: true });

    // Diminished passing chord resolves up a semitone: C♯dim → Dm (and Capo 3: A♯dim → Bm)
    const afterDim = predictNext([{ root: 0, quality: 'major' }, cSharpDim], F_MAJOR);
    expect(afterDim).toMatchObject({ root: 2, quality: 'minor' });
    expect(shortName(transposeChord(cSharpDim, 3, D_MAJOR), { key: D_MAJOR })).toBe('A♯dim');

    // Secondary dominant III (A in F major / F♯ in D major) resolves to vi (Dm / Bm)
    expect(rankTheory({ root: 9, quality: 'major' }, F_MAJOR)[0]).toMatchObject({ root: 2, quality: 'minor' });
    expect(rankTheory({ root: 6, quality: 'major' }, D_MAJOR)[0]).toMatchObject({ root: 11, quality: 'minor' });

    // Chorus IV–I–V–vi after Verse I–IV–V–vi predicts IV (B♭), not stale 1-chord Verse Dm→F
    const verse = [[5, 'major'], [10, 'major'], [0, 'major'], [2, 'minor']];
    const chorus = [[10, 'major'], [5, 'major'], [0, 'major'], [2, 'minor']];
    const history = [...verse, ...verse, ...chorus].map(([root, quality]) => ({ root, quality }));
    expect(predictNext(history, F_MAJOR)).toMatchObject({ root: 10, quality: 'major' });

    // Even when Dm has NEVER been followed by B♭ earlier in the song, 4-chord corpus IV–I–V–vi overrides stale 1-chord Dm→F
    const noPriorJump = [...verse, ...verse, [5, 'major'], [10, 'major'], [5, 'major'], [0, 'major'], [2, 'minor']]
      .map(([root, quality]) => ({ root, quality }));
    expect(predictNext(noPriorJump, F_MAJOR)).toMatchObject({ root: 10, quality: 'major', basis: 'corpus' });
  });
});

describe('Learn tab Capo transposition (Capo 3)', () => {
  it('transposes F–B♭–C–Dm–A–C♯dim to D–G–A–Bm–F♯–A♯dim at Capo 3 and shows sounding key', () => {
    expect(clampCapo('3')).toBe(3);
    expect(clampCapo(-2)).toBe(0);
    expect(clampCapo(15)).toBe(0);
    expect(transposeKey(F_MAJOR, 3)).toMatchObject({ tonic: 2, mode: 'major', label: 'D major' });

    const changes = [
      { id: 1, root: 5, quality: 'major', color: harmonyColor(5, 'major'), time: 0 },
      { id: 2, root: 10, quality: 'major', color: harmonyColor(10, 'major'), time: 1.3 },
      { id: 3, root: 0, quality: 'major', color: harmonyColor(0, 'major'), time: 2.6 },
      { id: 4, root: 1, quality: 'minor', kind: 'dim', color: harmonyColor(1, 'minor'), time: 3.9 },
    ];
    const harmony = { ...initialHarmony, key: F_MAJOR, changes };
    render(<PlayAlong harmony={harmony} isListening chart={{ status: 'none', chart: null, error: null }} player={null} />);

    // Concert pitch (Capo 0) shows C♯dim now and Dm next
    const [nowCard, nextCard] = document.querySelectorAll('.chord-card');
    expect(nowCard.querySelector('.chord-card-name').textContent).toBe('C♯dim');
    expect(nextCard.querySelector('.chord-card-name').textContent).toBe('Dm');

    // Switch to Capo 3 → the shapes a Capo 3 player reads (D, G, A, A♯dim → Bm)
    const press = (name) => fireEvent.click(screen.getByRole('button', { name }));
    for (let fret = 0; fret < 3; fret += 1) press('Capo one fret up');
    expect(screen.getByText('Capo 3')).toBeTruthy();
    expect(localStorage.getItem('seesound.capo')).toBe('3');
    expect(nowCard.querySelector('.chord-card-name').textContent).toBe('A♯dim');
    expect(nextCard.querySelector('.chord-card-name').textContent).toBe('Bm');
    press('Colours');
    expect(screen.getByText('Sounds F major')).toBeTruthy();
    press('Close');
    const laneNames = [...document.querySelectorAll('.lane-slot:not(.is-next)')]
      .map((el) => el.textContent)
      .filter(Boolean);
    expect(laneNames).toEqual(['D', 'G', 'A', 'A♯dim']);

    // Switching back to Capo 0 clears stored capo
    for (let fret = 0; fret < 3; fret += 1) press('Capo one fret down');
    expect(localStorage.getItem('seesound.capo')).toBeNull();
  });
});
