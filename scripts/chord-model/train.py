"""Train SeeSound's chord model on songs built by build-set.mjs / build-ufret.mjs.

    python scripts/chord-model/train.py <train dir> [--out src/sound/harmony/chordModel.json] [--epochs 12]

Each song folder has features.f32 (frames x 61: the app's semitoneSpectrum, 10 frames a second) and labels.json
(timed chord segments as class ids, see labels.mjs). Steps:
  1. Fit each song's label timing to its audio (offset and a slight stretch), from how well the labelled chord's
     notes stand out in the spectrum; songs whose fit is not clearly better than chance are dropped (other version).
  2. Train a small causal network: the last WINDOW frames -> 37 classes (12 roots x major/minor/dim, no chord),
     with random transposition and cheap-phone-microphone augmentation.
  3. Export the weights as JSON for src/sound/harmony/chordModel.js (plain JS, no runtime needed).
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

import numpy as np
import torch
from torch import nn

WIDTH = 61  # SEMITONE_BINS + loudness
BINS = 60
LOW = 36  # MIDI of bin 0 (C2)
WINDOW = 12  # frames of context (1.2 s), all in the past: the same model runs live
CLASSES = 37
NO_CHORD = 36
WINDOW_CENTRE_LAG = 0.12  # a frame's analysis window ends at its time; its middle is this much earlier
MIN_FIT_GAIN = 0.06  # the labelled chords must fit the spectrum this much better than chords at random
SEED = 7

TRIADS = {0: (0, 4, 7), 1: (0, 3, 7), 2: (0, 3, 6)}


DUPLICATE_LENGTH_GAP = 3.0  # seconds: the same title this close in length is the same recording


def is_duplicate(song: dict, seen_recordings: set, seen_titles: dict) -> bool:
    """True for the same recording, or the same title at nearly the same length, as a song seen before (and records
    this one otherwise). Different performances of one piece (Winterreise singers) differ in length and stay."""
    title = "".join(ch for ch in song["title"].lower() if ch.isalnum())
    hop = float(song["times"][1] - song["times"][0]) if len(song["times"]) > 1 else 0.0  # a one-frame song has no hop
    length = len(song["feats"]) * hop
    if song["recording"] in seen_recordings or any(abs(length - l) < DUPLICATE_LENGTH_GAP for l in seen_titles.get(title, [])):
        return True
    if song["recording"]:
        seen_recordings.add(song["recording"])
    seen_titles.setdefault(title, []).append(length)
    return False


def load_song(folder: Path):
    meta = json.loads((folder / "labels.json").read_text(encoding="utf8"))
    feats = np.fromfile(folder / "features.f32", dtype=np.float32).reshape(-1, WIDTH)
    times = meta["firstTime"] + meta["hop"] * np.arange(len(feats))
    song = {"name": folder.name, "title": meta.get("title", folder.name), "feats": feats, "times": times,
            "recording": (meta.get("recording") or {}).get("id")}
    if "segments" in meta:
        song["segs"] = np.array(meta["segments"], dtype=np.float64).reshape(-1, 3)
    else:
        song["sheet"] = np.array(meta["sheet"], dtype=np.int64)
    return song


def chroma(feats):
    """Pitch-class profile per frame from the semitone spectrum (log values back to a linear-ish scale)."""
    lin = np.exp(6.0 * (feats[:, :BINS] - 1.0))
    out = np.zeros((len(feats), 12), dtype=np.float32)
    for b in range(BINS):
        out[:, (LOW + b) % 12] += lin[:, b]
    return out / (np.linalg.norm(out, axis=1, keepdims=True) + 1e-9)


def template_matrix():
    t = np.zeros((36, 12), dtype=np.float32)
    for c in range(36):
        root, fam = divmod(c, 3)
        for iv in TRIADS[fam]:
            t[c, (root + iv) % 12] = 1
    return t / np.linalg.norm(t, axis=1, keepdims=True)


TEMPLATES = template_matrix()


def labels_at(segs, query_times):
    """Class at each time (IGNORE -1 outside the annotation)."""
    out = np.full(len(query_times), -1, dtype=np.int64)
    starts, ends, cls = segs[:, 0], segs[:, 1], segs[:, 2].astype(np.int64)
    idx = np.searchsorted(starts, query_times, side="right") - 1
    ok = (idx >= 0) & (query_times < ends[np.clip(idx, 0, None)])
    out[ok] = cls[idx[ok]]
    return out


def fit_timing(song):
    """Best (offset, stretch) for the labels, how much better than chance it fits, and the fit itself."""
    fit = chroma(song["feats"]) @ TEMPLATES.T  # frames x 36
    centre = song["times"] - WINDOW_CENTRE_LAG
    results = []
    for stretch in (0.995, 1.0, 1.005):
        for offset in np.arange(-6.0, 6.01, 0.1):
            lab = labels_at(song["segs"], (centre - offset) / stretch)
            chord = (lab >= 0) & (lab < 36)
            if chord.sum() < 200:
                results.append((-1.0, offset, stretch))
                continue
            results.append((float(fit[chord, lab[chord]].mean()), offset, stretch))
    scores = np.array([r[0] for r in results])
    best = int(scores.argmax())
    gain = scores[best] - float(fit.mean())  # fit.mean(): the average chord, i.e. labels that know nothing
    return results[best][1], results[best][2], float(gain), float(scores[best])


SKIP_PENALTY = 0.6  # a sheet chord the recording does not play (or the alignment cannot see)
TEMPLATE_OUTSIDE_SCORE = 0.62  # per-frame score of the unlabelled intro/outro: above a poor fit, below a good one
BOUNDARY_FRAMES = 2  # frames this close to an aligned chord change stay unlabelled
MIN_SHEET_MARGIN = 0.015  # mean fit per frame by which the best transposition must beat the next best


def align_sheet(fit, sheet, outside=None):
    """Left-to-right Viterbi of the sheet's chords over the frames. Returns (score, state per frame: -1 outside)."""
    outside = TEMPLATE_OUTSIDE_SCORE if outside is None else outside
    frames, m = fit.shape[0], len(sheet)
    obs = fit[:, sheet]  # frames x m
    neg = -1e9
    # states: 0 = before the sheet, 1..m = sheet chords, m+1 = after
    score = np.full(m + 2, neg)
    score[0] = outside
    score[1] = obs[0, 0]
    back = np.zeros((frames, m + 2), dtype=np.int32)
    for t in range(1, frames):
        new = np.full(m + 2, neg)
        arg = np.zeros(m + 2, dtype=np.int32)
        new[0], arg[0] = score[0] + outside, 0
        stay, step = score[1:m + 1], np.concatenate([[score[0]], score[1:m]])
        skip = np.concatenate([[neg, neg], score[1:m - 1]]) - SKIP_PENALTY if m > 1 else np.full(m, neg)
        choices = np.stack([stay, step, skip])
        best = choices.argmax(0)
        new[1:m + 1] = choices.max(0) + obs[t]
        arg[1:m + 1] = np.arange(1, m + 1) - np.array([0, 1, 2])[best]
        arg[1:m + 1] = np.where((best == 1) & (np.arange(1, m + 1) == 1), 0, arg[1:m + 1])
        prev_end = max(score[m], score[m + 1])
        new[m + 1], arg[m + 1] = prev_end + outside, (m if score[m] >= score[m + 1] else m + 1)
        score, back[t] = new, arg
    state = int(np.argmax(score))
    total = float(score[state])
    path = np.empty(frames, dtype=np.int64)
    for t in range(frames - 1, -1, -1):
        path[t] = state
        state = back[t, state]
    return total, np.where((path >= 1) & (path <= m), path - 1, -1)


MODEL_OUTSIDE_SCORE = 0.15  # with a trained model's probabilities: a right chord is usually far above this


def load_model(path):
    doc = json.loads(Path(path).read_text(encoding="utf8"))
    model = ChordNet(hidden=len(doc["layers"][1]["b"]), window=doc["window"])
    names = ["frame", "body.1", "body.3", "body.5"]
    model.load_state_dict({f"{n}.{k}": torch.tensor(np.array(layer[short], dtype=np.float32))
                           for n, layer in zip(names, doc["layers"]) for k, short in (("weight", "w"), ("bias", "b"))})
    return model.eval()


def sheet_labels(song, align_model=None):
    """Frame labels from an untimed sheet: best of 12 transpositions, None when no transposition clearly wins.
    With align_model (an earlier trained model), its probabilities score the alignment instead of note templates."""
    if align_model is not None:
        with torch.no_grad():
            fit = torch.softmax(align_model(torch.from_numpy(windows(song["feats"], align_model.window))), 1).numpy()[:, :36]
        outside = MODEL_OUTSIDE_SCORE
    else:
        fit = chroma(song["feats"]) @ TEMPLATES.T
        outside = TEMPLATE_OUTSIDE_SCORE
    fit = np.concatenate([fit, np.zeros((len(fit), 1), dtype=np.float32)], axis=1)
    results = []
    for shift in range(12):
        moved = ((song["sheet"] // 3 + shift) % 12) * 3 + song["sheet"] % 3
        total, idx = align_sheet(fit, moved, outside)
        results.append((total, moved, idx))
    results.sort(key=lambda r: -r[0])
    margin = (results[0][0] - results[1][0]) / len(fit)
    if margin < MIN_SHEET_MARGIN:
        return None, margin
    _, moved, idx = results[0]
    labels = np.where(idx >= 0, moved[np.clip(idx, 0, None)], -1)
    change = np.flatnonzero(np.diff(idx) != 0) + 1
    for c in change:
        labels[max(0, c - BOUNDARY_FRAMES):c + BOUNDARY_FRAMES] = -1
    return labels, margin


def frame_labels(song, offset, stretch):
    return labels_at(song["segs"], (song["times"] - WINDOW_CENTRE_LAG - offset) / stretch)


def transpose(x, y, shift):
    """Shift the semitone bins by `shift` (edges filled with silence) and the chord roots with them."""
    if shift == 0:
        return x, y
    x = x.clone()
    spec = x[..., :BINS]
    rolled = torch.roll(spec, shifts=shift, dims=-1)
    if shift > 0:
        rolled[..., :shift] = 0
    else:
        rolled[..., shift:] = 0
    x[..., :BINS] = rolled
    chord = (y >= 0) & (y < 36)
    y = y.clone()
    y[chord] = ((y[chord] // 3 + shift) % 12) * 3 + y[chord] % 3
    return x, y


def phone_like(x):
    """Cheap-phone microphone on the features: weak bass, a noise floor, a tilted spectrum (per window)."""
    n = x.shape[0]
    spec = x[..., :BINS]
    cutoff = torch.randint(0, 18, (n, 1, 1)).float()  # below about C2..F3 the phone mic loses level
    bins = torch.arange(BINS).float().view(1, 1, -1)
    loss = torch.clamp(cutoff - bins, min=0) * torch.rand(n, 1, 1) * 0.04
    tilt = (torch.rand(n, 1, 1) - 0.5) * 0.15 * (bins / BINS)
    noise = torch.rand(n, 1, 1) * 0.35
    spec = torch.maximum(spec - loss + tilt, noise + 0.03 * torch.randn_like(spec))
    phone = x.clone()
    phone[..., :BINS] = spec.clamp(0, 1)
    use = torch.rand(n) < 0.5  # half of each batch stays clean
    return torch.where(use.view(-1, 1, 1), phone, x)


class ChordNet(nn.Module):
    def __init__(self, hidden: int = 160, window: int = WINDOW):
        super().__init__()
        self.window = window
        self.frame = nn.Linear(WIDTH, 48)  # shared per frame
        self.body = nn.Sequential(nn.ReLU(), nn.Linear(48 * window, hidden), nn.ReLU(), nn.Linear(hidden, hidden), nn.ReLU(), nn.Linear(hidden, CLASSES))

    def forward(self, x):  # x: batch x WINDOW x WIDTH
        h = self.frame(x).flatten(1)
        return self.body(h)


def windows(feats, window: int = WINDOW):
    """batch-ready view: frame i -> frames i-window+1..i (padded with silence at the start)."""
    pad = np.zeros((window - 1, WIDTH), dtype=np.float32)
    padded = np.concatenate([pad, feats])
    idx = np.arange(len(feats))[:, None] + np.arange(window)[None, :]
    return padded[idx]


def frame_accuracy(model, songs):
    model.eval()
    right = total = 0
    with torch.no_grad():
        for s in songs:
            x = torch.from_numpy(windows(s["feats"], model.window))
            pred = model(x).argmax(1).numpy()
            mask = s["labels"] >= 0
            right += int((pred[mask] == s["labels"][mask]).sum())
            total += int(mask.sum())
    model.train()
    return right / max(total, 1)


def export(model, path):
    sd = {k: v.detach().numpy() for k, v in model.state_dict().items()}
    r = lambda a: np.round(a.astype(np.float64), 5).tolist()
    layers = [
        {"w": r(sd["frame.weight"]), "b": r(sd["frame.bias"])},
        {"w": r(sd["body.1.weight"]), "b": r(sd["body.1.bias"])},
        {"w": r(sd["body.3.weight"]), "b": r(sd["body.3.bias"])},
        {"w": r(sd["body.5.weight"]), "b": r(sd["body.5.bias"])},
    ]
    doc = {"version": 1, "window": model.window, "width": WIDTH, "classes": CLASSES, "layers": layers,
           "note": "SeeSound chord model: scripts/chord-model/train.py. Classes: root*3+(major,minor,dim), 36 = no chord."}
    Path(path).write_text(json.dumps(doc, separators=(",", ":")), encoding="utf8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("train_dirs", nargs="+")
    ap.add_argument("--out", default="src/sound/harmony/chordModel.json")
    ap.add_argument("--epochs", type=int, default=12)
    ap.add_argument("--val", type=float, default=0.1)
    ap.add_argument("--align-model", help="an earlier model.json to line untimed sheets up with (pseudo-labels)")
    ap.add_argument("--hidden", type=int, default=160, help="width of the two hidden layers")
    ap.add_argument("--window", type=int, default=WINDOW, help="frames of past context (10 a second)")
    ap.add_argument("--fraction", type=float, default=1.0, help="train on this share of the training songs (learning curve)")
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # song titles are Japanese, German, ...
    random.seed(SEED); np.random.seed(SEED); torch.manual_seed(SEED)

    songs = []
    align_model = load_model(args.align_model) if args.align_model else None
    # folders in the order the dirs were given, so a song in two sets is kept from the first one
    folders = [f for d in args.train_dirs for f in sorted(Path(d).iterdir()) if (f / "features.f32").exists()]
    seen_recordings, seen_titles = set(), {}
    for folder in folders:
        s = load_song(folder)
        if is_duplicate(s, seen_recordings, seen_titles):
            print(f"dup   {s['title']}")
            continue
        if "sheet" in s:
            labels, margin = sheet_labels(s, align_model)
            if labels is None:
                print(f"drop  sheet margin {margin:.3f} {s['title']}")
                continue
            s["labels"] = labels
            songs.append(s)
            print(f"keep  sheet margin {margin:.3f} labelled {np.mean(labels >= 0):.0%}  {s['title']}")
            continue
        offset, stretch, gain, score = fit_timing(s)
        if gain < MIN_FIT_GAIN or abs(offset) > 5:
            print(f"drop  gain {gain:.3f} offset {offset:+.1f}s {s['title']}")
            continue
        s["labels"] = frame_labels(s, offset, stretch)
        songs.append(s)
        print(f"keep  gain {gain:.3f} offset {offset:+.1f}s stretch {stretch} fit {score:.2f}  {s['title']}")
    random.shuffle(songs)
    n_val = max(1, int(len(songs) * args.val))
    val, train = songs[:n_val], songs[n_val:]
    train = train[:max(1, round(len(train) * args.fraction))]
    print(f"{len(train)} training songs, {len(val)} validation songs")

    # Every song's frames once, each preceded by window-1 silent frames; a batch cuts its windows out of this.
    pad = np.zeros((args.window - 1, WIDTH), dtype=np.float32)
    frames = torch.from_numpy(np.concatenate([part for s in train for part in (pad, s["feats"])]))
    starts, offset = [], 0
    for s in train:
        starts.append(offset + np.flatnonzero(s["labels"] >= 0))  # window start = frame index in padded song
        offset += len(s["feats"]) + args.window - 1
    starts = torch.from_numpy(np.concatenate(starts))
    Y = torch.from_numpy(np.concatenate([s["labels"][s["labels"] >= 0] for s in train]))
    span = torch.arange(args.window)
    print(f"{len(Y)} labelled frames")

    model = ChordNet(hidden=args.hidden, window=args.window)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    steps = args.epochs * math.ceil(len(Y) / 512)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=steps)
    lossf = nn.CrossEntropyLoss()
    best = (0.0, None)
    for epoch in range(args.epochs):
        perm = torch.randperm(len(Y))
        total = 0.0
        for i in range(0, len(Y), 512):
            b = perm[i:i + 512]
            x, y = frames[starts[b, None] + span], Y[b]
            x, y = transpose(x, y, random.randint(-5, 6))
            x = phone_like(x)
            loss = lossf(model(x), y)
            opt.zero_grad(); loss.backward(); opt.step(); sched.step()
            total += float(loss) * len(b)
        acc = frame_accuracy(model, val)
        print(f"epoch {epoch + 1}: loss {total / len(Y):.3f}  validation frame accuracy {acc:.1%}")
        if acc > best[0]:
            best = (acc, {k: v.clone() for k, v in model.state_dict().items()})
    model.load_state_dict(best[1])
    export(model, args.out)
    print(f"saved {args.out} (validation frame accuracy {best[0]:.1%})")


if __name__ == "__main__":
    main()
