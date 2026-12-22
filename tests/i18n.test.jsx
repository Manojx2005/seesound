// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN } from '../src/ui/i18n/en.js';
import { JA } from '../src/ui/i18n/ja.js';
import { getLang, setLang, subscribeLang, t } from '../src/ui/i18n/index.js';
import { paramLabel, paramText } from '../src/ui/i18n/params.js';
import { genreName, keyLabel, referenceLabel, visualWord } from '../src/ui/i18n/terms.js';
import { PARAMETERS, parameterById } from '../src/sound/registry.js';
import { REFERENCES } from '../src/sound/references.js';
import { statusLine, headline, levelReadout } from '../src/ui/copy.js';
import { formatReading } from '../src/components/inspector/ParamRow.jsx';
import { SoundInspector } from '../src/components/inspector/SoundInspector.jsx';
import { AppHeader, LangSwitch, SectionLinks, TabBar } from '../src/components/nav/AppHeader.jsx';
import { useHashTab } from '../src/components/nav/useHashTab.js';
import { toLensFrame } from '../src/sound/lensFrame.js';
import { ReviewArchive } from '../src/sound-lab/ReviewArchive.jsx';
import { FrameRecorder } from '../src/sound-lab/FrameRecorder.jsx';

beforeEach(() => setLang('ja'));
afterEach(() => {
  cleanup();
  setLang('en');
  localStorage.clear();
});

describe('dictionaries', () => {
  it('has a Japanese text for every English key', () => {
    const missing = Object.keys(EN).filter((key) => !(key in JA));
    expect(missing).toEqual([]);
  });

  it('gives every sound parameter a Japanese label, explanation and method', () => {
    const untranslated = PARAMETERS.filter((param) => paramText(param) === param).map((param) => param.id);
    expect(untranslated).toEqual([]);
    expect(paramText(parameterById('level.rms')).label).toBe('信号レベル');
    expect(paramText(parameterById('instrument.piano')).label).toBe('ピアノ');
    expect(paramText(parameterById('descriptor.warm')).explain).toContain('温かい');
    expect(paramText(parameterById('mood.happy')).explain).toContain('ムード');
  });

  it('names every reference clip in Japanese', () => {
    expect(REFERENCES.every((clip) => referenceLabel(clip) !== clip.label)).toBe(true);
  });
});

describe('t()', () => {
  it('fills placeholders, runs function entries and falls back', () => {
    expect(t('row.confidence', { percent: '80%' })).toBe('確信度 80%');
    expect(t('status.listeningDownload', { progress: '1 / 2 MB' })).toBe('準備中… 1 / 2 MB');
    expect(t('row.expected', {})).toBe('期待値 {value}');
    expect(t('no.such.key')).toBe('no.such.key');
    setLang('en');
    expect(t('reading.harmonics', { count: 1 })).toBe('1 harmonic');
    expect(t('reading.harmonics', { count: 3 })).toBe('3 harmonics');
  });

  it('remembers the language, updates <html lang> and notifies listeners once per change', () => {
    const listener = vi.fn();
    const stop = subscribeLang(listener);
    setLang('en');
    setLang('en');
    setLang('xx');
    expect(listener).toHaveBeenCalledOnce();
    expect(getLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('seesound.lang')).toBe('en');
    stop();
  });
});

describe('music terms', () => {
  it('writes keys the way Japanese musicians say them and leaves chords alone', () => {
    expect(keyLabel('C major')).toBe('Cメジャー');
    expect(keyLabel('F♯ minor')).toBe('F♯マイナー');
    expect(keyLabel('B♭ major')).toBe('B♭メジャー');
    expect(keyLabel('Bb minor')).toBe('Bbマイナー');
    expect(keyLabel('Cmaj7/E')).toBe('Cmaj7/E');
    expect(keyLabel(undefined)).toBeUndefined();
    setLang('en');
    expect(keyLabel('C major')).toBe('C major');
  });

  it('translates genre families, Discogs genres and visual words, keeping unknown names', () => {
    expect(genreName('Rock')).toBe('ロック');
    expect(genreName('Funk / Soul')).toBe('ファンク / ソウル');
    expect(genreName('City Pop')).toBe('City Pop');
    expect(visualWord('hue')).toBe('色相');
    expect(paramLabel(undefined, 'missing.id')).toBe('missing.id');
  });

  it('shows status lines and headlines in Japanese', () => {
    const ready = { status: 'ready', loaded: 0, total: 0 };
    expect(statusLine(ready, { status: 'listening' }).text).toBe('聴いています');
    expect(statusLine({ status: 'loading', loaded: 45e6, total: 91e6 }, { status: 'idle' }).text).toContain('45 / 91 MB');
    expect(headline(null, { status: 'listening', source: 'song.mp3' }).subtitle).toBe('少しお待ちください');
    expect(levelReadout(0.001, 30, true, 30).hint).toContain('近づけてください');
  });
});

describe('inspector in Japanese', () => {
  const storeOf = (history) => ({ snapshot: () => history, subscribe: () => () => {} });

  it('labels groups, readings and review controls in Japanese and keeps review ids in English', () => {
    const history = [{ clip: 'reference/a4-440', elapsed: 1.5, frame: toLensFrame(1500, {
      'level.rms': { raw: -12 },
      'harmony.key': { raw: { tonic: 0, mode: 'major', label: 'C major' }, conf: .8 },
    }) }];
    const save = vi.fn();
    render(<SoundInspector inline lens={{ store: storeOf(history) }} stopLive={vi.fn()} saveReview={save} />);
    expect(screen.getByRole('region', { name: '音の詳細パネル' })).toBeTruthy();
    expect(screen.getAllByText('Cメジャー').length).toBeGreaterThan(0);
    expect(screen.getByRole('option', { name: 'A4（440 Hz）の正弦波' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^音量/ }));
    expect(screen.getByText('信号レベル')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('あなたの立場'), { target: { value: 'theory-teacher' } });
    fireEvent.click(screen.getByRole('button', { name: '信号レベル — 間違い' }));
    fireEvent.change(screen.getByLabelText('信号レベル の正しい値'), { target: { value: '−13 dBFS' } });
    fireEvent.click(screen.getByRole('button', { name: 'レビューを書き出す' }));
    expect(save.mock.calls[0][0]).toMatchObject({ role: 'theory-teacher',
      verdicts: [{ param: 'level.rms', verdict: 'wrong', correction: '−13 dBFS' }] });
  });

  it('names a chord as a chord, not as a key', () => {
    expect(formatReading({ root: 9, quality: 'minor', label: 'A minor' }, '', 'category')).toBe('Am');
    expect(formatReading({ tonic: 9, mode: 'minor', label: 'A minor' }, '', 'category')).toBe('Aマイナー');
  });

  it('shows one group at a time, the one chosen', () => {
    render(<SoundInspector inline startReviewing={false} lens={{ store: storeOf([]) }} stopLive={vi.fn()} />);
    expect(screen.queryByLabelText('あなたの立場')).toBeNull();
    expect(screen.getByRole('region', { name: 'ハーモニー' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^リズム/ }));
    expect(screen.getByRole('region', { name: 'リズム' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'ハーモニー' })).toBeNull();
  });

  it('switches its text when the language changes', () => {
    render(<SoundInspector inline lens={{ store: storeOf([]) }} stopLive={vi.fn()} />);
    expect(screen.getByRole('button', { name: '値を固定' })).toBeTruthy();
    act(() => setLang('en'));
    expect(screen.getByRole('button', { name: 'Freeze' })).toBeTruthy();
  });
});

describe('navigation', () => {
  const tabs = [{ id: 'listen', label: '聴く' }, { id: 'details', label: '音の詳細' }, { id: 'songs', label: '曲' }];

  it('selects tabs by click and arrow keys, wrapping around', () => {
    const onChange = vi.fn();
    render(<TabBar tabs={tabs} current="listen" onChange={onChange} />);
    const first = screen.getByRole('tab', { name: '聴く' });
    expect(first.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: '曲' }).tabIndex).toBe(-1);
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    fireEvent.keyDown(first, { key: 'End' });
    fireEvent.keyDown(first, { key: 'a' });
    fireEvent.click(screen.getByRole('tab', { name: '音の詳細' }));
    expect(onChange.mock.calls.map(([id]) => id)).toEqual(['songs', 'details', 'songs', 'details']);
  });

  it('keeps the tab in the URL hash and ignores unknown tabs', () => {
    const TABS = ['listen', 'details'];
    location.hash = '#details';
    const { result } = renderHook(() => useHashTab(TABS));
    expect(result.current[0]).toBe('details');
    act(() => { location.hash = '#nope'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    expect(result.current[0]).toBe('listen');
    act(() => { result.current[1]('details'); window.dispatchEvent(new HashChangeEvent('hashchange')); });
    expect(result.current[0]).toBe('details');
    act(() => result.current[1]('elsewhere'));
    expect(location.hash).toBe('#details');
    location.hash = '';
  });

  it('switches the whole header between Japanese and English', () => {
    render(<AppHeader arHref="/ar.html"><SectionLinks baseHref="/" /></AppHeader>);
    expect(screen.getByRole('link', { name: 'カメラ' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect(getLang()).toBe('en');
    expect(screen.getByRole('link', { name: 'Camera' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Explore' }).getAttribute('href')).toBe('/#details');
    expect(screen.getByRole('button', { name: '日本語' })).toBeTruthy(); // the button always names the other language
  });

  it('renders the language switch on its own', () => {
    render(<LangSwitch />);
    expect(screen.getByRole('group', { name: '言語' })).toBeTruthy();
  });
});

describe('review lab in Japanese', () => {
  it('labels the recorder and the agreement table', () => {
    const review = { version: 1, app: 'seesound', role: 'musician', date: '2026-12-09',
      verdicts: [{ clip: 'live', t: 1, param: 'level.rms', shown: -12, verdict: 'correct', correction: '', comment: '' }] };
    render(<>
      <FrameRecorder store={{ subscribe: () => () => {}, snapshot: () => [] }} />
      <ReviewArchive reviews={[review]} onImport={vi.fn()} />
    </>);
    expect(screen.getByRole('button', { name: '記録を開始' })).toBeTruthy();
    expect(screen.getByRole('option', { name: '演奏家・音楽家' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: '信号レベル' })).toBeTruthy();
    expect(screen.getByText('1 回のレビューで一致率 100%。')).toBeTruthy();
  });
});
