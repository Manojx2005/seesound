"""Train linear ridge valence/arousal heads on CLAP embeddings (stdlib only)."""

import argparse
import csv
import hashlib
import json
import math
from pathlib import Path

MODEL_ID = "Xenova/clap-htsat-unfused"
DIM = 512
LAMBDA_GRID = (0.01, 0.1, 1.0, 10.0, 100.0)
TARGETS = {"valence": 0.60, "arousal": 0.75}


def unit_vector(values, dim=DIM):
    """Validate and L2-normalize a dense embedding vector."""
    if not isinstance(values, list) or len(values) != dim:
        raise ValueError(f"Expected {dim}-d embedding, got {len(values) if isinstance(values, list) else type(values)}")
    out = [float(x) for x in values]
    if not all(math.isfinite(x) for x in out):
        raise ValueError("Embedding contains non-finite numbers")
    norm_sq = sum(x * x for x in out)
    if not norm_sq > 0.0:
        raise ValueError("Embedding has zero norm")
    inv = 1.0 / math.sqrt(norm_sq)
    return [x * inv for x in out]


def detect_scale(records, requested="auto"):
    """Infer whether targets are in [-1, 1] ('unit') or [1, 9] ('1..9')."""
    if requested in ("unit", "1..9"):
        return requested
    values = [float(r[k]) for r in records for k in ("valence", "arousal")]
    if any(v > 1.0 + 1e-6 for v in values):
        return "1..9"
    if any(v < -1e-6 for v in values):
        return "unit"
    return "1..9" if values and min(values) >= 1.0 else "unit"


def rescale_target(value, scale):
    """Map an emotion target into [-1, 1]."""
    raw = float(value)
    if not math.isfinite(raw):
        raise ValueError(f"Non-finite emotion target: {value}")
    mapped = (raw - 5.0) / 4.0 if scale == "1..9" else raw
    return max(-1.0, min(1.0, mapped))


def _load_json_or_jsonl(path):
    text = Path(path).read_text(encoding="utf-8").strip()
    if not text:
        return []
    if Path(path).suffix.lower() != ".jsonl":
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list):
                return parsed
            if isinstance(parsed, dict) and isinstance(parsed.get("records"), list):
                return parsed["records"]
            return [parsed]
        except json.JSONDecodeError:
            pass
    return [json.loads(line) for line in text.splitlines() if line.strip()]


def _pick_field(row, names):
    for name in names:
        if name in row and row[name] != "":
            return row[name]
    raise KeyError(f"Missing required column from {names}")


def load_records(input_path=None, deam_csv=None, embeddings_path=None, scale="auto", dim=DIM):
    """Load training records from JSON/JSONL or DEAM/PMEmo CSV + embeddings."""
    raw_records = []
    if input_path:
        for item in _load_json_or_jsonl(input_path):
            raw_records.append({
                "id": str(item["id"]),
                "group": str(item.get("group") or item["id"]),
                "split": item.get("split"),
                "embedding": unit_vector(item["embedding"], dim),
                "valence": float(item["valence"]),
                "arousal": float(item["arousal"]),
            })
    elif deam_csv and embeddings_path:
        emb_map = {}
        for item in _load_json_or_jsonl(embeddings_path):
            key = str(item.get("song_id") or item.get("musicId") or item.get("id"))
            emb_map[Path(key).stem if "." in key else key] = unit_vector(item["embedding"], dim)
        with Path(deam_csv).open(encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                clean_row = {k.strip(): v.strip() for k, v in row.items() if k is not None}
                song_id = str(_pick_field(clean_row, ("song_id", "musicId", "id")))
                key = Path(song_id).stem if "." in song_id else song_id
                if key not in emb_map:
                    continue
                raw_records.append({
                    "id": song_id,
                    "group": clean_row.get("group") or key,
                    "split": clean_row.get("split") or None,
                    "embedding": emb_map[key],
                    "valence": float(_pick_field(clean_row, ("valence_mean", "valence", "Valence(mean)"))),
                    "arousal": float(_pick_field(clean_row, ("arousal_mean", "arousal", "Arousal(mean)"))),
                })
    else:
        raise ValueError("Provide either --input or both --deam-csv and --embeddings")

    if not raw_records:
        raise ValueError("No valid training records found")
    resolved_scale = detect_scale(raw_records, scale)
    return [
        {
            **rec,
            "valence": rescale_target(rec["valence"], resolved_scale),
            "arousal": rescale_target(rec["arousal"], resolved_scale),
        }
        for rec in raw_records
    ]


def _group_order(groups, seed):
    return sorted(groups, key=lambda g: hashlib.sha256(f"{seed}:{g}".encode("utf-8")).hexdigest())


def split_records(records, test_fraction=0.2, seed=42):
    """Split records into train and held-out sets without group leakage."""
    explicit_test = [r for r in records if r.get("split") in ("test", "heldout")]
    explicit_train = [r for r in records if r.get("split") == "train"]
    if explicit_test or explicit_train:
        if not explicit_train or not explicit_test:
            raise ValueError("Explicit split requires both 'train' and 'test'/'heldout' records")
        return explicit_train, explicit_test

    groups = _group_order({r["group"] for r in records}, seed)
    if len(groups) < 2:
        raise ValueError("At least 2 groups are required to form a held-out split")
    n_test = max(1, min(len(groups) - 1, round(len(groups) * test_fraction)))
    test_groups = set(groups[:n_test])
    train = [r for r in records if r["group"] not in test_groups]
    held_out = [r for r in records if r["group"] in test_groups]
    return train, held_out


def cholesky_solve(matrix, rhs):
    """Solve symmetric positive-definite linear system A x = b via Cholesky."""
    n = len(matrix)
    lower = [[0.0] * n for _ in range(n)]
    for i in range(n):
        row_i = lower[i]
        for j in range(i + 1):
            total = matrix[i][j] - sum(row_i[k] * lower[j][k] for k in range(j))
            if i == j:
                if total <= 0.0:
                    raise ValueError("Matrix is not positive definite")
                row_i[j] = math.sqrt(total)
            else:
                row_i[j] = total / lower[j][j]
    y = [0.0] * n
    for i in range(n):
        y[i] = (rhs[i] - sum(lower[i][k] * y[k] for k in range(i))) / lower[i][i]
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        x[i] = (y[i] - sum(lower[k][i] * x[k] for k in range(i + 1, n))) / lower[i][i]
    return x


def _center(X, y):
    n = len(X)
    d = len(X[0])
    x_mean = [sum(row[j] for row in X) / n for j in range(d)]
    y_mean = sum(y) / n
    xc = [[row[j] - x_mean[j] for j in range(d)] for row in X]
    yc = [v - y_mean for v in y]
    return xc, yc, x_mean, y_mean


def fit_ridge_dual(X, y, lam):
    """Fit ridge regression in dual form (best when N <= D)."""
    xc, yc, x_mean, y_mean = _center(X, y)
    n, d = len(xc), len(xc[0])
    gram = [[0.0] * n for _ in range(n)]
    for i in range(n):
        xi = xc[i]
        for j in range(i + 1):
            dot_ij = sum(a * b for a, b in zip(xi, xc[j]))
            gram[i][j] = dot_ij + (lam if i == j else 0.0)
            gram[j][i] = gram[i][j]
    alpha = cholesky_solve(gram, yc)
    weights = [sum(alpha[i] * xc[i][j] for i in range(n)) for j in range(d)]
    bias = y_mean - sum(w * m for w, m in zip(weights, x_mean))
    return weights, bias


def fit_ridge_primal(X, y, lam):
    """Fit ridge regression in primal form (best when N > D)."""
    xc, yc, x_mean, y_mean = _center(X, y)
    n, d = len(xc), len(xc[0])
    xtx = [[0.0] * d for _ in range(d)]
    for row in xc:
        for i in range(d):
            ri = row[i]
            if ri == 0.0:
                continue
            target = xtx[i]
            for j in range(i + 1):
                target[j] += ri * row[j]
    for i in range(d):
        xtx[i][i] += lam
        for j in range(i):
            xtx[j][i] = xtx[i][j]
    xty = [sum(xc[i][j] * yc[i] for i in range(n)) for j in range(d)]
    weights = cholesky_solve(xtx, xty)
    bias = y_mean - sum(w * m for w, m in zip(weights, x_mean))
    return weights, bias


def fit_ridge(X, y, lam):
    """Select dual or primal exact ridge solver based on sample/feature shape."""
    return fit_ridge_dual(X, y, lam) if len(X) <= len(X[0]) else fit_ridge_primal(X, y, lam)


def predict_axis(X, weights, bias):
    return [max(-1.0, min(1.0, bias + sum(w * x for w, x in zip(weights, row)))) for row in X]


def pearson_r(preds, targets):
    n = len(preds)
    if n < 2:
        return 0.0
    mp = sum(preds) / n
    mt = sum(targets) / n
    num = sum((p - mp) * (t - mt) for p, t in zip(preds, targets))
    dp = sum((p - mp) ** 2 for p in preds)
    dt = sum((t - mt) ** 2 for t in targets)
    denom = math.sqrt(dp * dt)
    return num / denom if denom > 0.0 else 0.0


def evaluate_predictions(preds, targets):
    n = len(preds)
    errs = [p - t for p, t in zip(preds, targets)]
    rmse = math.sqrt(sum(e * e for e in errs) / n)
    mae = sum(abs(e) for e in errs) / n
    return {"n": n, "r": pearson_r(preds, targets), "rmse": rmse, "mae": mae}


def grouped_folds(records, k=5, seed=42):
    groups = _group_order({r["group"] for r in records}, seed)
    fold_count = min(k, len(groups))
    group_to_fold = {g: idx % fold_count for idx, g in enumerate(groups)}
    folds = [[] for _ in range(fold_count)]
    for rec in records:
        folds[group_to_fold[rec["group"]]].append(rec)
    return folds


def select_lambda(train_records, target_key, lambdas=LAMBDA_GRID, k=5, seed=42):
    folds = grouped_folds(train_records, k=k, seed=seed)
    if len(folds) < 2:
        return 1.0
    best = None
    for lam in lambdas:
        fold_preds, fold_targets = [], []
        for val_idx in range(len(folds)):
            val = folds[val_idx]
            tr = [rec for idx, fold in enumerate(folds) if idx != val_idx for rec in fold]
            w, b = fit_ridge([r["embedding"] for r in tr], [r[target_key] for r in tr], lam)
            fold_preds.extend(predict_axis([r["embedding"] for r in val], w, b))
            fold_targets.extend(r[target_key] for r in val)
        stats = evaluate_predictions(fold_preds, fold_targets)
        score = (round(stats["r"], 6), -round(stats["rmse"], 6), -lam)
        if best is None or score > best[0]:
            best = (score, lam)
    return best[1]


def train_affect_head(records, test_fraction=0.2, seed=42, dim=DIM):
    """Train both valence and arousal linear heads and evaluate on a held-out split."""
    train, held_out = split_records(records, test_fraction=test_fraction, seed=seed)
    x_train = [r["embedding"] for r in train]
    x_test = [r["embedding"] for r in held_out]

    lam_v = select_lambda(train, "valence", seed=seed)
    w_v, b_v = fit_ridge(x_train, [r["valence"] for r in train], lam_v)
    eval_v = evaluate_predictions(predict_axis(x_test, w_v, b_v), [r["valence"] for r in held_out])

    lam_a = select_lambda(train, "arousal", seed=seed)
    w_a, b_a = fit_ridge(x_train, [r["arousal"] for r in train], lam_a)
    eval_a = evaluate_predictions(predict_axis(x_test, w_a, b_a), [r["arousal"] for r in held_out])

    return {
        "version": 1,
        "model": MODEL_ID,
        "dim": dim,
        "valence": {"weights": [round(v, 8) for v in w_v], "bias": round(b_v, 8), "lambda": lam_v},
        "arousal": {"weights": [round(v, 8) for v in w_a], "bias": round(b_a, 8), "lambda": lam_a},
        "metrics": {
            "trainCount": len(train),
            "heldOutCount": len(held_out),
            "valenceR": round(eval_v["r"], 4),
            "valenceRmse": round(eval_v["rmse"], 4),
            "valenceMae": round(eval_v["mae"], 4),
            "arousalR": round(eval_a["r"], 4),
            "arousalRmse": round(eval_a["rmse"], 4),
            "arousalMae": round(eval_a["mae"], 4),
            "targetsMet": {
                "valence": eval_v["r"] >= TARGETS["valence"],
                "arousal": eval_a["r"] >= TARGETS["arousal"],
            },
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, help="JSON/JSONL records with id, embedding, valence, arousal")
    parser.add_argument("--deam-csv", type=Path, help="DEAM/PMEmo annotations CSV")
    parser.add_argument("--embeddings", type=Path, help="JSON/JSONL CLAP embeddings keyed by song_id/id")
    parser.add_argument("--scale", choices=("auto", "unit", "1..9"), default="auto")
    parser.add_argument("--test-fraction", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out-weights", type=Path, required=True)
    parser.add_argument("--out-report", type=Path)
    args = parser.parse_args()

    records = load_records(args.input, args.deam_csv, args.embeddings, scale=args.scale)
    head = train_affect_head(records, test_fraction=args.test_fraction, seed=args.seed)
    args.out_weights.parent.mkdir(parents=True, exist_ok=True)
    args.out_weights.write_text(json.dumps(head, indent=2) + "\n", encoding="utf-8")
    if args.out_report:
        args.out_report.parent.mkdir(parents=True, exist_ok=True)
        args.out_report.write_text(json.dumps(head["metrics"], indent=2) + "\n", encoding="utf-8")
    m = head["metrics"]
    print(f"Trained on {m['trainCount']} clips, held-out {m['heldOutCount']}: valence r={m['valenceR']:.3f}, arousal r={m['arousalR']:.3f}")


if __name__ == "__main__":
    main()
