"""Synthesise 10 short chord clips with exact, self-written chord charts.
Instruments: Karplus-Strong guitar strums, additive electric piano, organ pads,
plus optional bass and simple drums. Output: 44.1 kHz mono 16-bit WAV + charts.json."""
import json, sys, wave
import numpy as np

SR = 44100
rng = np.random.default_rng(7)
NAMES = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B']
QUAL = {'':[0,4,7],'m':[0,3,7],'7':[0,4,7,10],'m7':[0,3,7,10],'maj7':[0,4,7,11],'sus4':[0,5,7]}

def parse(ch):
    root = ch[0]; rest = ch[1:]
    if rest[:1] in ('#','b'):
        root += rest[0]; rest = rest[1:]
    root = {'Db':'C#','D#':'Eb','Gb':'F#','G#':'Ab','A#':'Bb'}.get(root, root)
    return NAMES.index(root), rest

def hz(midi): return 440 * 2 ** ((midi - 69) / 12)

def voicing(ch, low=52):
    r, q = parse(ch)
    notes = []
    base = low + ((r - low) % 12)  # root at/above E3
    for iv in QUAL[q]:
        notes.append(base + iv)
    notes += [base + 12, base + QUAL[q][1] + 12]  # double root and third
    return sorted(notes)

def ks(f, dur, bright=0.5):
    n = int(dur * SR); p = max(2, int(round(SR / f)))
    buf = rng.uniform(-1, 1, p); out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = 0.996 * (bright * buf[i % p] + (1 - bright) * 0.5 * (buf[i % p] + buf[(i + 1) % p]))
    return out

def ks_fast(f, dur):
    # vectorised-ish KS via block processing for speed
    n = int(dur * SR); p = max(2, int(round(SR / f)))
    out = np.zeros(n + p); out[:p] = rng.uniform(-1, 1, p)
    for start in range(p, n + p, p):
        prev = out[start - p:start]
        nxt = np.roll(prev, -1)
        seg = 0.995 * 0.5 * (prev + nxt)
        end = min(start + p, n + p)
        out[start:end] = seg[:end - start]
    return out[:n]

def epiano(f, dur):
    t = np.arange(int(dur * SR)) / SR
    env = np.exp(-t * 2.5)
    return env * (np.sin(2*np.pi*f*t) + 0.3*np.sin(2*np.pi*2*f*t)*np.exp(-t*6) + 0.1*np.sin(2*np.pi*3*f*t))

def organ(f, dur):
    t = np.arange(int(dur * SR)) / SR
    env = np.minimum(1, t / 0.03) * np.minimum(1, (dur - t) / 0.05).clip(0)
    return env * (np.sin(2*np.pi*f*t) + 0.5*np.sin(2*np.pi*2*f*t) + 0.25*np.sin(2*np.pi*4*f*t))

def bass(f, dur):
    t = np.arange(int(dur * SR)) / SR
    return np.exp(-t * 3) * (np.sin(2*np.pi*f*t) + 0.2*np.sin(2*np.pi*2*f*t))

def kick(): t = np.arange(int(0.25*SR))/SR; return np.sin(2*np.pi*(50+80*np.exp(-t*30))*t)*np.exp(-t*12)
def snare(): t = np.arange(int(0.2*SR))/SR; return rng.uniform(-1,1,len(t))*np.exp(-t*20)*0.6
def hat(): t = np.arange(int(0.05*SR))/SR; x = rng.uniform(-1,1,len(t)); x = np.diff(x, prepend=0); return x*np.exp(-t*80)*0.25

def add(buf, x, at, gain=1.0):
    i = int(at * SR); j = min(len(buf), i + len(x))
    if i < len(buf): buf[i:j] += gain * x[:j - i]

def render(clip):
    bpm = clip['bpm']; beat = 60 / bpm
    total_beats = sum(b for _, b in clip['chart'])
    dur = total_beats * beat + 1.0
    buf = np.zeros(int(dur * SR))
    t = 0.0; segs = []
    for ch, beats in clip['chart']:
        segs.append({'chord': ch, 'start': round(t, 4), 'end': round(t + beats * beat, 4)})
        notes = voicing(ch, clip.get('low', 52))
        r, _ = parse(ch)
        for b in range(beats):
            bt = t + b * beat
            inst = clip['inst']
            if inst == 'guitar':
                for k, m in enumerate(notes):  # down-strum, 12 ms between strings
                    add(buf, ks_fast(hz(m), beat * 1.2), bt + k * 0.012, 0.35)
            elif inst == 'epiano':
                for m in notes: add(buf, epiano(hz(m), beat * 1.1), bt, 0.25)
            elif inst == 'organ' and b == 0:
                for m in notes: add(buf, organ(hz(m), beats * beat), bt, 0.18)
            if clip.get('bass'):
                add(buf, bass(hz(36 + (r % 12))), bt, 0.5) if False else add(buf, bass(hz(36 + r), beat), bt, 0.5)
            if clip.get('drums'):
                add(buf, kick() if b % 2 == 0 else snare(), bt, 0.7)
                add(buf, hat(), bt, 1.0); add(buf, hat(), bt + beat / 2, 1.0)
        t += beats * beat
    buf /= np.max(np.abs(buf)) * 1.12
    return buf, segs, round(dur, 3)

def write(path, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

def bars(*chords, n=4): return [(c, n) for c in chords]

CLIPS = [
 dict(id='01_pop_I-V-vi-IV_guitar', inst='guitar', bpm=100, chart=bars('C','G','Am','F')*2, bass=True, drums=True),
 dict(id='02_doowop_I-vi-IV-V_epiano', inst='epiano', bpm=90, chart=bars('G','Em','C','D')*2, bass=True),
 dict(id='03_minor_i-VI-III-VII_guitar', inst='guitar', bpm=110, chart=bars('Am','F','C','G')*2, bass=True, drums=True),
 dict(id='04_blues_12bar_A_organ', inst='organ', bpm=120, chart=bars('A','A','A','A','D','D','A','A','E','D','A','E'), bass=True, drums=True),
 dict(id='05_canon_D_epiano', inst='epiano', bpm=80, chart=bars('D','A','Bm','F#m','G','D','G','A', n=2)*2, bass=True),
 dict(id='06_minor_ii-V-i_Dm_organ', inst='organ', bpm=96, chart=bars('Em','A','Dm','Dm','Gm','C','F','A')),
 dict(id='07_flat_keys_Eb_guitar', inst='guitar', bpm=126, chart=bars('Eb','Bb','Cm','Ab', n=2)*3, bass=True, drums=True),
 dict(id='08_andalusian_Em_guitar', inst='guitar', bpm=104, chart=bars('Em','D','C','B')*2, bass=True),
 dict(id='09_sevenths_jazz_epiano', inst='epiano', bpm=92, chart=bars('Dm7','G7','Cmaj7','A7')*2, bass=True, drums=True),
 dict(id='10_sus_and_fast_changes_guitar', inst='guitar', bpm=116, chart=[('E',2),('Esus4',2),('E',2),('A',2),('B',2),('C#m',2),('A',2),('B',2)]*2, bass=True, drums=True),
]

if __name__ == '__main__':
    out = sys.argv[1]; charts = []
    for c in CLIPS:
        x, segs, dur = render(c)
        write(f'{out}/{c["id"]}.wav', x)
        charts.append({'id': c['id'], 'bpm': c['bpm'], 'instrument': c['inst'], 'bass': bool(c.get('bass')), 'drums': bool(c.get('drums')), 'duration_s': dur, 'chart': segs})
        print(c['id'], dur)
    json.dump(charts, open(f'{out}/charts.json', 'w'), indent=1)
