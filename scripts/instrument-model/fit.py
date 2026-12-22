"""Fits the small instrument model on the outputs of extract.mjs and compares it with the old fixed rule.

python -I scripts/instrument-model/fit.py <openmic folder> <out folder of extract.mjs> <clips.txt> [--save model.json]

One logistic regression per instrument family, from the AudioSet scores (AST), with or without the CLAP values.
Songs of an artist are only in the training or only in the test part (OpenMIC's own split).
"""
import argparse
import base64
import csv
import json
import os
import warnings

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.model_selection import cross_val_predict, GroupKFold

warnings.filterwarnings('ignore', category=FutureWarning)
AST = 527
ROW = 527 + 512
FAMILIES = {
    'voice': ['voice'], 'guitar': ['guitar'], 'bass': ['bass'], 'drums': ['drums', 'cymbals'], 'piano': ['piano'],
    'synth': ['synthesizer', 'organ'], 'strings': ['violin', 'cello'], 'brass': ['trumpet', 'trombone'],
    'woodwind': ['saxophone', 'clarinet', 'flute'], 'plucked': ['ukulele', 'banjo', 'mandolin'],
    'mallets': ['mallet_percussion'], 'reed': ['accordion'],
}
# The fixed rule of src/sound/instruments.js before this model: family -> AudioSet labels, and the score that adds it.
OLD_RULE = {
    'voice': (['Singing', 'Male singing', 'Female singing', 'Child singing', 'Choir', 'Rapping', 'Humming'], .2),
    'guitar': (['Guitar', 'Electric guitar', 'Acoustic guitar', 'Steel guitar, slide guitar'], .15),
    'bass': (['Bass guitar', 'Double bass'], .15),
    'drums': (['Drum kit', 'Drum', 'Snare drum', 'Bass drum', 'Hi-hat', 'Cymbal', 'Drum machine'], .2),
    'piano': (['Piano', 'Electric piano', 'Keyboard (musical)', 'Harpsichord'], .15),
    'synth': (['Synthesizer', 'Sampler', 'Organ', 'Electronic organ', 'Hammond organ', 'Theremin'], .15),
    'strings': (['Violin, fiddle', 'Cello', 'String section', 'Bowed string instrument', 'Orchestra'], .15),
    'brass': (['Brass instrument', 'Trumpet', 'Trombone', 'French horn'], .15),
    'woodwind': (['Saxophone', 'Clarinet', 'Flute', 'Wind instrument, woodwind instrument'], .15),
    'plucked': (['Ukulele', 'Banjo', 'Mandolin', 'Sitar', 'Harp', 'Zither'], .15),
    'mallets': (['Marimba, xylophone', 'Vibraphone', 'Glockenspiel', 'Steelpan', 'Mallet percussion', 'Tubular bells'], .15),
    'reed': (['Accordion', 'Harmonica', 'Bagpipes'], .15),
}
CONDITIONS = ('clean', 'phone')
VARIANTS = {
    'instrument labels': lambda labels: [i for i, l in enumerate(labels) if any(l in used for used, _ in OLD_RULE.values())],
    'AST': lambda labels: list(range(AST)),
    'CLAP': lambda labels: list(range(AST, ROW)),
    'AST + CLAP': lambda labels: list(range(ROW)),
}
LOWEST_CUT = .4  # OpenMIC holds more clips with each instrument than everyday music does, so never trust less than this
STRENGTH = 0.003  # inverse regularisation; chosen by cross-validation on the training part


def rows(path):
    data = np.fromfile(path, '<f4')
    return data[:len(data) // ROW * ROW].reshape(-1, ROW)


def family_truth(root, keys):
    """keys x families: 1 present, 0 absent, nan not judged by the listeners."""
    seen = {}
    with open(os.path.join(root, 'openmic-2018-aggregated-labels.csv'), encoding='utf8') as file:
        for line in csv.DictReader(file):
            seen[line['sample_key'], line['instrument']] = float(line['relevance'])
    truth = np.full((len(keys), len(FAMILIES)), np.nan)
    for i, key in enumerate(keys):
        for j, members in enumerate(FAMILIES.values()):
            heard = [seen[key, m] for m in members if (key, m) in seen]
            if heard:
                truth[i, j] = max(heard) >= .5
    return truth


def add_known(folder, raw, truth, is_test, artists):
    """Adds recordings whose whole line-up is known: truth.json beside the .f32 files, [{present, part, artist}]."""
    songs = json.load(open(os.path.join(folder, 'truth.json'), encoding='utf8'))
    extra = {c: rows(os.path.join(folder, f'{c}.f32')) for c in CONDITIONS}
    n = min(len(songs), *(len(r) for r in extra.values()))
    known = np.array([[float(f in song['present']) for f in FAMILIES] for song in songs[:n]])
    return ({c: np.concatenate([raw[c], extra[c][:n]]) for c in CONDITIONS}, np.concatenate([truth, known]),
            np.concatenate([is_test, [song['part'] == 'test' for song in songs[:n]]]), artists + [song['artist'] for song in songs[:n]])


def fit(x, y):
    return LogisticRegression(C=STRENGTH, max_iter=400).fit(x, y)


def threshold_for(score, truth, precision):
    """The lowest score from which at least `precision` of the clips really have the instrument."""
    order = np.argsort(-score)
    share = np.cumsum(truth[order]) / np.arange(1, len(order) + 1)
    good = np.nonzero(share >= precision)[0]
    return max(LOWEST_CUT, float(score[order][good[-1]])) if len(good) else 1.0


def report(name, score, shown, truth):
    print(f'{name:22s}', 'family    clips  AUC   AP    precision recall')
    totals = []
    for j, family in enumerate(FAMILIES):
        ok = ~np.isnan(truth[:, j])
        t, s, on = truth[ok, j], score[ok, j], shown[ok, j]
        if len(set(t)) < 2:
            continue
        precision = t[on].mean() if on.any() else np.nan
        recall = on[t == 1].mean()
        totals.append((roc_auc_score(t, s), average_precision_score(t, s), precision, recall))
        print(f'{"":22s} {family:9s} {ok.sum():5d} ' + ' '.join(f'{v:5.2f}' for v in totals[-1]))
    print(f'{"":22s} {"MEAN":9s} {"":5s} ' + ' '.join(f'{v:5.2f}' for v in np.nanmean(totals, axis=0)))


def packed(weights, bias):
    """The layer format of src/sound/packedLayer.js."""
    scales = np.abs(weights).max(1) / 127
    q = np.round(weights / scales[:, None]).astype(np.int8)
    return {'rows': len(q), 'cols': q.shape[1], 'scales': [float(f'{s:.6g}') for s in scales],
            'q': base64.b64encode(q.tobytes()).decode(), 'b': [round(float(b), 5) for b in bias]}


def write_model(path, fitted):
    """fitted: variant name -> (weights, bias, cuts)."""
    (alone, alone_bias, _), (both, both_bias, cuts) = fitted['AST'], fitted['AST + CLAP']
    doc = {'families': list(FAMILIES), 'enter': [round(float(c), 3) for c in cuts], 'ast': packed(alone, alone_bias),
           'both': {'ast': packed(both[:, :AST], both_bias), 'clap': packed(both[:, AST:], both_bias)}}
    with open(path, 'w', encoding='utf8') as file:
        json.dump(doc, file, separators=(',', ':'))
        file.write('\n')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('root'), parser.add_argument('out'), parser.add_argument('clips')
    parser.add_argument('--save'), parser.add_argument('--precision', type=float, default=.85)
    parser.add_argument('--known', help='folder of extract.mjs outputs with a truth.json: songs whose line-up is known')
    parser.add_argument('--only', nargs='*', help='fit only these variants')
    args = parser.parse_args()
    keys = open(args.clips, encoding='utf8').read().split()
    raw = {c: rows(os.path.join(args.out, f'{c}.f32')) for c in CONDITIONS}
    n = min(len(keys), *(len(r) for r in raw.values()))
    keys, raw = keys[:n], {c: r[:n] for c, r in raw.items()}
    test_keys = set(open(os.path.join(args.root, 'partitions', 'split01_test.csv'), encoding='utf8').read().split())
    is_test = np.array([k in test_keys for k in keys])
    truth = family_truth(args.root, keys)
    artists = [k.split('_')[0] for k in keys]
    is_openmic_test = is_test.copy()
    if args.known:
        raw, truth, is_test, artists = add_known(args.known, raw, truth, is_test, artists)
        is_openmic_test = np.concatenate([is_openmic_test, np.zeros(len(truth) - n, bool)])
    labels = json.load(open(os.path.join(args.out, 'labels.json'), encoding='utf8'))
    print(f'{n} clips, {is_openmic_test.sum()} for testing')

    for c in CONDITIONS:
        p = 1 / (1 + np.exp(-raw[c][:, :AST]))
        score = np.stack([p[:, [labels.index(l) for l in OLD_RULE[f][0]]].max(1) for f in FAMILIES], 1)
        report(f'old rule, {c}', score[is_openmic_test], (score >= [OLD_RULE[f][1] for f in FAMILIES])[is_openmic_test], truth[is_openmic_test])

    both = np.concatenate([raw[c][~is_test] for c in CONDITIONS])
    mean, scale = both.mean(0), both.std(0) + 1e-6
    # CLAP's 512 values are weighted like the AudioSet scores after scaling.
    fitted = {}
    for name, used in ((n, u) for n, u in VARIANTS.items() if not args.only or n in args.only):
        columns = used(labels)
        size = len(columns)
        x = {c: ((raw[c] - mean) / scale)[:, columns] for c in CONDITIONS}
        models, cuts = [], []
        for j in range(len(FAMILIES)):
            use = ~is_test & ~np.isnan(truth[:, j])
            xs, ys = np.concatenate([x[c][use] for c in CONDITIONS]), np.tile(truth[use, j], 2)
            groups = np.tile(np.array(artists)[use], 2)
            out = cross_val_predict(LogisticRegression(C=STRENGTH, max_iter=400), xs, ys, groups=groups, cv=GroupKFold(4), method='predict_proba')[:, 1]
            judged = np.tile(np.arange(len(truth))[use] < n, 2)  # levels come from OpenMIC alone
            cuts.append(threshold_for(out[judged], ys[judged], args.precision))
            models.append(fit(xs, ys))
        for c in CONDITIONS:
            score = np.stack([m.predict_proba(x[c])[:, 1] for m in models], 1)
            report(f'{name}, {c}', score[is_openmic_test], (score >= cuts)[is_openmic_test], truth[is_openmic_test])
            if args.known:
                known = is_test & ~is_openmic_test
                print(f'{"":22s} known line-ups, {known.sum()} test songs, share shown: ' + ' '.join(
                    f'{f}:{v:.2f}' for f, v in zip(FAMILIES, (score >= cuts)[known].mean(0))))
        print('cuts', dict(zip(FAMILIES, np.round(cuts, 2))))
        if args.save:
            weights = np.stack([m.coef_[0] / scale[columns] for m in models])
            bias = [m.intercept_[0] - (w * mean[columns]).sum() for m, w in zip(models, weights)]
            fitted[name] = (weights, bias, cuts)

    if args.save:
        write_model(args.save, fitted)


if __name__ == '__main__':
    main()
