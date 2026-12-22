"""Fits src/harmony/chordKeyWeights.json: which key a list of chords is in (used by src/harmony/chordKey.js).

  node scripts/chord-key/build-set.mjs keysets.json
  python scripts/chord-key/fit.py keysets.json src/harmony/chordKeyWeights.json

A linear softmax over the 24 keys whose weights are shared by all 12 transpositions. Trained on 3 of every 4 songs, and
on random windows of them (a live listener has heard only part of the song); scored on the fourth.
"live": share of time and share of chords per scale degree. "file": the same plus the first and the last chord.
"""
import json
import random
import sys

import torch

DEGREES = 24
WINDOWS = (6, 12, 20)
MAX_SHARE = 4  # as in chordKey.js
L2 = 1e-4


def join_repeats(chords):
    out = []
    for c in chords:
        minor = c["quality"] == "minor"
        if out and out[-1][:2] == [c["root"], minor]:
            out[-1][2] += c["d"]
        else:
            out.append([c["root"], minor, c["d"]])
    return out


def features(chords, whole):
    time, count, first, last = (torch.zeros(DEGREES) for _ in range(4))
    degree = [root * 2 + int(minor) for root, minor, _ in chords]
    typical = sorted(c[2] for c in chords)[len(chords) // 2] or 1
    for d, (_, _, seconds) in zip(degree, chords):
        time[d] += min(seconds / typical, MAX_SHARE)
        count[d] += 1
    first[degree[0]] = last[degree[-1]] = 1
    parts = [time / time.sum(), count / count.sum()] + ([first, last] if whole else [])
    turn = torch.tensor([[((i // 2 + t) % 12) * 2 + i % 2 for i in range(DEGREES)] for t in range(12)])
    return torch.cat([p[turn] for p in parts], 1)


def stack(songs, whole):
    return torch.stack([features(q, whole) for q, _, _ in songs]), torch.tensor([k + 12 * m for _, k, m in songs])


def with_windows(songs):
    out = []
    for q, k, m in songs:
        out.append((q, k, m))
        for n in WINDOWS:
            if len(q) > n:
                a = random.randrange(len(q) - n)
                out.append((q[a : a + n], k, m))
    return out


def fit(songs, whole):
    x, y = stack(songs, whole)
    w = torch.zeros(2, x.shape[2], requires_grad=True)
    b = torch.zeros(1, requires_grad=True)
    opt = torch.optim.LBFGS([w, b], max_iter=150, line_search_fn="strong_wolfe")

    def closure():
        opt.zero_grad()
        loss = torch.nn.functional.cross_entropy(torch.cat([x @ w[0], x @ w[1] + b], 1), y) + L2 * (w**2).sum()
        loss.backward()
        return loss

    opt.step(closure)
    return w.detach(), b.detach()


def main(source, target):
    torch.manual_seed(7)
    random.seed(7)
    sets = json.load(open(source, encoding="utf8"))
    songs = {name: [(join_repeats(s["ch"]), s["tonic"], int(s["mode"] == "minor")) for s in items] for name, items in sets.items()}
    train = [s for items in songs.values() for i, s in enumerate(items) if i % 4]
    held = [s for items in songs.values() for i, s in enumerate(items) if i % 4 == 0]
    out = {}
    for name, whole in (("live", False), ("file", True)):
        w, b = fit(with_windows(train), whole)
        x, y = stack(held, whole)
        exact = (torch.cat([x @ w[0], x @ w[1] + b], 1).argmax(1) == y).float().mean().item()
        print(f"{name}: exact key on {len(held)} held-out songs {100 * exact:.1f}%")
        out[name] = {"major": [round(v, 2) for v in w[0].tolist()], "minor": [round(v, 2) for v in w[1].tolist()], "minorBias": round(b.item(), 2)}
    rows = ",\n".join(f'  "{k}": {json.dumps(v, separators=(",", ":"))}' for k, v in out.items())
    open(target, "w", encoding="utf8", newline="\n").write("{\n" + rows + "\n}\n")


if __name__ == "__main__":
    main(*sys.argv[1:3])
