"""Tests for the offline CLAP valence/arousal head trainer."""

import json
import random
import tempfile
import unittest
from pathlib import Path

from eval.sound_bench.train_affect import (
    DIM,
    MODEL_ID,
    fit_ridge_dual,
    fit_ridge_primal,
    load_records,
    split_records,
    train_affect_head,
)


def make_synthetic_records(count=60, seed=7, subspace=16):
    rng = random.Random(seed)
    true_v = [rng.gauss(0, 1) if j < subspace else 0.0 for j in range(DIM)]
    true_a = [rng.gauss(0, 1) if j < subspace else 0.0 for j in range(DIM)]
    records = []
    for i in range(count):
        emb = [rng.gauss(0, 1.0 if j < subspace else 0.05) for j in range(DIM)]
        norm = sum(x * x for x in emb) ** 0.5
        unit = [x / norm for x in emb]
        val = max(-1.0, min(1.0, 0.7 * sum(a * b for a, b in zip(unit, true_v)) + 0.1 + rng.gauss(0, 0.03)))
        aro = max(-1.0, min(1.0, 0.7 * sum(a * b for a, b in zip(unit, true_a)) - 0.1 + rng.gauss(0, 0.03)))
        records.append({
            "id": f"clip-{i}",
            "group": f"song-{i // 2}",
            "embedding": unit,
            "valence": val,
            "arousal": aro,
        })
    return records


class TrainAffectTests(unittest.TestCase):
    def test_dual_and_primal_ridge_match(self):
        rng = random.Random(11)
        x = [[rng.gauss(0, 1) for _ in range(12)] for _ in range(25)]
        y = [0.6 * row[0] - 0.4 * row[1] + 0.25 + rng.gauss(0, 0.05) for row in x]
        w_dual, b_dual = fit_ridge_dual(x, y, 0.5)
        w_primal, b_primal = fit_ridge_primal(x, y, 0.5)
        self.assertAlmostEqual(b_dual, b_primal, places=6)
        for a, b in zip(w_dual, w_primal):
            self.assertAlmostEqual(a, b, places=6)

    def test_grouped_split_prevents_song_leakage_and_achieves_target_r(self):
        records = make_synthetic_records(count=80, seed=3)
        train, held_out = split_records(records, test_fraction=0.2, seed=42)
        self.assertTrue(train and held_out)
        self.assertEqual({r["group"] for r in train} & {r["group"] for r in held_out}, set())

        head = train_affect_head(records, test_fraction=0.2, seed=42)
        self.assertEqual(head["version"], 1)
        self.assertEqual(head["model"], MODEL_ID)
        self.assertEqual(head["dim"], DIM)
        self.assertEqual(len(head["valence"]["weights"]), DIM)
        self.assertEqual(len(head["arousal"]["weights"]), DIM)
        self.assertGreater(head["metrics"]["valenceR"], 0.85)
        self.assertGreater(head["metrics"]["arousalR"], 0.85)
        self.assertTrue(head["metrics"]["targetsMet"]["valence"])
        self.assertTrue(head["metrics"]["targetsMet"]["arousal"])

    def test_deam_csv_and_1_to_9_rescaling(self):
        records = make_synthetic_records(count=6, seed=19)
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            emb_path = tmp_dir / "embeddings.jsonl"
            csv_path = tmp_dir / "deam.csv"
            emb_path.write_text(
                "\n".join(json.dumps({"id": f"s{i}", "embedding": r["embedding"]}) for i, r in enumerate(records)) + "\n",
                encoding="utf-8",
            )
            csv_rows = ["song_id,valence_mean,arousal_mean"]
            csv_rows.append("s0,9.0,1.0")
            csv_rows.append("s1,5.0,5.0")
            csv_rows.append("s2,1.0,9.0")
            csv_path.write_text("\n".join(csv_rows) + "\n", encoding="utf-8")

            loaded = load_records(deam_csv=csv_path, embeddings_path=emb_path)
            self.assertEqual(len(loaded), 3)
            self.assertAlmostEqual(loaded[0]["valence"], 1.0)
            self.assertAlmostEqual(loaded[0]["arousal"], -1.0)
            self.assertAlmostEqual(loaded[1]["valence"], 0.0)
            self.assertAlmostEqual(loaded[2]["valence"], -1.0)
            self.assertAlmostEqual(loaded[2]["arousal"], 1.0)


if __name__ == "__main__":
    unittest.main()
