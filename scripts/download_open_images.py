#!/usr/bin/env python3
"""Download the instrument classes from Open Images V7 and export them as a YOLO dataset.

The 12 classes are read from data/instrument_classes.md (the "Chosen classes"
table), so that file stays the single source of truth.

What it does:
  1. Downloads, with FiftyOne, every Open Images V7 image (train, validation
     and test) that has a box of at least one chosen class. Only the boxes of
     the chosen classes are kept.
  2. Renames the Open Images classes to our short names (Musical keyboard ->
     keyboard, ...).
  3. Splits the images into train/val/test (default 80/10/10). The split is
     stratified by the rarest class in each image, so thin classes such as
     flute land in all three splits. It is seeded, so it's reproducible.
     Use --split-mode official to keep Open Images' own splits instead.
  4. Exports YOLO (Ultralytics / YOLOv5) format: images/, labels/ and
     dataset.yaml.
  5. Writes counts.json next to the export and the dataset card
     (data/dataset_card.md by default) with image and box counts per class
     and split.

Usage (from the repo root):
  pip install fiftyone
  python scripts/download_open_images.py --out D:/seesound-data/open_images
  python scripts/download_open_images.py --out /tmp/oi --max-samples 50   # quick test

Open Images is large. The full run (2026-12-15) gave 45,118 images and needed
about 30 GB of disk: 3 GB of Open Images metadata CSVs, 13.5 GB of raw images
in <out>/raw and 13 GB for the YOLO copy in <out>/yolo. It took about 15 min
on a fast connection. Re-runs reuse <out>/raw. The images go to the shared
drive, never to git.

FiftyOne needs MongoDB. `pip install fiftyone` normally brings its own; if it
says "MongoDB could not be installed", run a local mongod and set
FIFTYONE_DATABASE_URI=mongodb://127.0.0.1:27017.

Then train with Ultralytics, e.g.:
  yolo detect train data=<out>/yolo/dataset.yaml model=yolo11n.pt imgsz=640
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CLASSES_MD = REPO_ROOT / "data" / "instrument_classes.md"
DEFAULT_CARD = REPO_ROOT / "data" / "dataset_card.md"

OI_SPLITS = ("train", "validation", "test")
YOLO_SPLITS = ("train", "val", "test")
OI_TO_YOLO_SPLIT = {"train": "train", "validation": "val", "test": "test"}
LABEL_FIELD = "ground_truth"

# --person: Open Images labels people under several classes; all become one "person" class,
# appended after the instruments so the instrument ids (0..N-1) stay the same.
PERSON_NAME = "person"
PERSON_OI_NAMES = ("Person", "Man", "Woman", "Boy", "Girl")
PERSON_MID = "/m/01g317"


# --------------------------------------------------------------------------
# Pure helpers (no FiftyOne needed; tested in eval/tests)
# --------------------------------------------------------------------------

_ROW = re.compile(
    r"^\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\(`(/m/[^`]+)`\)\s*\|"
)


def parse_classes(md_text: str) -> list[dict]:
    """Read the 'Chosen classes' table of instrument_classes.md.

    Returns [{"id": 0, "name": "microphone", "oi_name": "Microphone",
    "mid": "/m/0hg7b"}, ...] in table order. The YOLO class id is the row
    number minus one.
    """
    section = md_text.split("## Chosen classes", 1)
    if len(section) != 2:
        raise ValueError("no '## Chosen classes' section found")
    body = section[1].split("\n## ", 1)[0]
    classes = []
    for line in body.splitlines():
        m = _ROW.match(line.strip())
        if m:
            num, name, oi_name, mid = m.groups()
            classes.append(
                {"id": int(num) - 1, "name": name.strip(), "oi_name": oi_name.strip(), "mid": mid}
            )
    if not classes:
        raise ValueError("no class rows found in the 'Chosen classes' table")
    ids = [c["id"] for c in classes]
    if ids != list(range(len(classes))):
        raise ValueError(f"class rows must be numbered 1..N in order, got {[i + 1 for i in ids]}")
    names = [c["name"] for c in classes]
    if len(set(names)) != len(names):
        raise ValueError(f"duplicate class names: {names}")
    return classes


def with_person(classes: list[dict]) -> list[dict]:
    """A new class list with "person" appended as the last id. The input is not changed."""
    if any(c["name"] == PERSON_NAME for c in classes):
        return list(classes)
    person = {"id": len(classes), "name": PERSON_NAME, "oi_name": ", ".join(PERSON_OI_NAMES), "mid": PERSON_MID}
    return [*classes, person]


def oi_rename_map(classes: list[dict]) -> dict[str, str]:
    """Open Images label -> our class name. The person class maps every Open Images people label."""
    mapping = {c["oi_name"]: c["name"] for c in classes if c["name"] != PERSON_NAME}
    if any(c["name"] == PERSON_NAME for c in classes):
        mapping.update({oi: PERSON_NAME for oi in PERSON_OI_NAMES})
    return mapping


def stratified_split(
    image_labels: dict[str, list[str]],
    class_order: list[str],
    fractions: tuple[float, float, float] = (0.8, 0.1, 0.1),
    seed: int = 51,
) -> dict[str, str]:
    """Assign each image to train/val/test.

    Each image is grouped by the rarest class it contains (rarest = fewest
    images overall), and each group is shuffled and cut by `fractions`. This
    keeps every class, even flute, in all three splits at about the same
    ratio. Images are never split across sets, so no leakage.

    image_labels: image id -> class names of its boxes.
    Returns image id -> "train" | "val" | "test".
    """
    if abs(sum(fractions) - 1.0) > 1e-6 or any(f < 0 for f in fractions):
        raise ValueError(f"fractions must be >= 0 and sum to 1, got {fractions}")

    images_per_class = Counter()
    for labels in image_labels.values():
        images_per_class.update(set(labels))
    order = {name: i for i, name in enumerate(class_order)}

    def rarity(name: str):
        return (images_per_class[name], order.get(name, len(order)), name)

    groups: dict[str, list[str]] = defaultdict(list)
    for image_id in sorted(image_labels):
        labels = set(image_labels[image_id])
        key = min(labels, key=rarity) if labels else "_none"
        groups[key].append(image_id)

    rng = random.Random(seed)
    assignment = {}
    for key in sorted(groups):
        ids = groups[key]
        rng.shuffle(ids)
        n = len(ids)
        n_val = round(n * fractions[1])
        n_test = round(n * fractions[2])
        # Give tiny groups at least one val/test image when the fraction allows it.
        if n >= 3:
            n_val = max(n_val, 1) if fractions[1] > 0 else 0
            n_test = max(n_test, 1) if fractions[2] > 0 else 0
        n_train = n - n_val - n_test
        for i, image_id in enumerate(ids):
            if i < n_train:
                assignment[image_id] = "train"
            elif i < n_train + n_val:
                assignment[image_id] = "val"
            else:
                assignment[image_id] = "test"
    return assignment


def count_split(
    image_labels: dict[str, list[str]], assignment: dict[str, str], class_names: list[str]
) -> dict:
    """Images and boxes per class and split, plus totals."""
    out = {
        s: {"images": 0, "boxes": 0, "classes": {c: {"images": 0, "boxes": 0} for c in class_names}}
        for s in YOLO_SPLITS
    }
    for image_id, labels in image_labels.items():
        s = assignment[image_id]
        out[s]["images"] += 1
        out[s]["boxes"] += len(labels)
        for c, n in Counter(labels).items():
            out[s]["classes"][c]["images"] += 1
            out[s]["classes"][c]["boxes"] += n
    return out


def render_card(classes: list[dict], counts: dict, meta: dict) -> str:
    """The dataset card (markdown)."""
    names = [c["name"] for c in classes]
    tot_img = sum(counts[s]["images"] for s in YOLO_SPLITS)
    tot_box = sum(counts[s]["boxes"] for s in YOLO_SPLITS)

    def pct(n, d):
        return f"{100 * n / d:.0f}%" if d else "–"

    lines = [
        "# Dataset card: Open Images instruments (YOLO)",
        "",
        f"Generated by `scripts/download_open_images.py` on {meta['date']}. "
        "Re-run the script to refresh the numbers; don't edit them by hand.",
        "",
        "## Summary",
        "",
        "| | |",
        "|---|---|",
        "| Source | [Open Images V7](https://storage.googleapis.com/openimages/web/index.html) bounding boxes, via FiftyOne `open-images-v7` |",
        f"| Classes | {len(classes)}, from `data/instrument_classes.md` |",
        f"| Images | {tot_img:,} |",
        f"| Boxes | {tot_box:,} |",
        f"| Split | {meta['split_desc']} |",
        f"| Sample limit | {meta['max_samples_desc']} |",
        f"| Group-of boxes | {meta['group_of_desc']} |",
        f"| Depiction boxes | {meta['depiction_desc']} |",
        f"| Images dropped (no boxes left) | {meta['dropped_images']:,} |",
        "| Format | Ultralytics / YOLOv5: `images/<split>/*.jpg`, `labels/<split>/*.txt` (`class cx cy w h`, normalised), `dataset.yaml` |",
        "| Location | Shared drive, not git: `<out>/yolo/` (YOLO) and `<out>/raw/` (Open Images cache), about 30 GB together for the full set |",
        "",
        "## Images per split",
        "",
        "| Split | Images | Boxes | Share of images |",
        "|---|---:|---:|---:|",
    ]
    for s in YOLO_SPLITS:
        lines.append(
            f"| {s} | {counts[s]['images']:,} | {counts[s]['boxes']:,} | {pct(counts[s]['images'], tot_img)} |"
        )
    lines.append(f"| **total** | **{tot_img:,}** | **{tot_box:,}** | |")

    lines += [
        "",
        "## Per class",
        "",
        "Boxes and (in brackets) images that contain the class. One image can hold several classes and several boxes.",
        "",
        "| id | Class | Open Images name | train | val | test | Total boxes | Total images |",
        "|---:|---|---|---:|---:|---:|---:|---:|",
    ]
    for c in classes:
        n = c["name"]
        cells = [f"{counts[s]['classes'][n]['boxes']:,} ({counts[s]['classes'][n]['images']:,})" for s in YOLO_SPLITS]
        tb = sum(counts[s]["classes"][n]["boxes"] for s in YOLO_SPLITS)
        ti = sum(counts[s]["classes"][n]["images"] for s in YOLO_SPLITS)
        lines.append(f"| {c['id']} | {n} | {c['oi_name']} | " + " | ".join(cells) + f" | {tb:,} | {ti:,} |")

    if meta.get("origin"):
        lines += [
            "",
            "## Where the images came from",
            "",
            "Open Images split of origin, per split of this dataset.",
            "",
            "| Split | from OI train | from OI validation | from OI test |",
            "|---|---:|---:|---:|",
        ]
        for s in YOLO_SPLITS:
            o = meta["origin"].get(s, {})
            lines.append(f"| {s} | " + " | ".join(f"{o.get(k, 0):,}" for k in OI_SPLITS) + " |")

    lines += [
        "",
        "## Known limits",
        "",
        "- **Imbalanced.** Microphone, guitar and drum have over ten times the boxes of the other classes; flute is the thinnest. Consider class weights or oversampling, and look at per-class mAP, not just the average.",
        "- **Not concert footage.** Many images are studio shots, product photos, podium mics and drawings. Expect a drop on real stage video; fine-tune on our own labelled concert frames.",
        "- **Missing labels.** Open Images boxes aren't exhaustive in the train split, so some instruments in an image have no box and count as background. Validation and test labels are more complete.",
        "- **Other classes ignored.** Only the 12 chosen classes are kept. Boxes of other instruments (French horn, harp…) in the same image are dropped, so those objects appear as background.",
        "- **Group-of boxes** cover several objects at once (a row of violins). They are noisy targets for YOLO; see the setting above.",
        "- **Re-split.** With the default stratified split, Open Images' own validation and test images can end up in train and the other way round. Don't compare these numbers directly with published Open Images results.",
        "- Mapping to AudioSet labels and per-class notes: see `data/instrument_classes.md`.",
        "",
        "## Licence",
        "",
        "Open Images annotations are CC BY 4.0 (Google). The images are listed as CC BY 2.0, but each image has its own author and licence, and Google doesn't verify them. Use for internal training and evaluation; check the individual image licence before showing any image publicly.",
        "",
        "## Reproduce",
        "",
        "```bash",
        "pip install fiftyone",
        f"python scripts/download_open_images.py {meta['cli_args']}".rstrip(),
        "```",
        "",
    ]
    return "\n".join(lines)


# --------------------------------------------------------------------------
# FiftyOne pipeline
# --------------------------------------------------------------------------


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--out", required=True, type=Path, help="Output folder (shared drive). Raw Open Images go to <out>/raw, YOLO export to <out>/yolo.")
    p.add_argument("--classes-md", type=Path, default=DEFAULT_CLASSES_MD, help="Class table (default: data/instrument_classes.md)")
    p.add_argument("--card", type=Path, default=DEFAULT_CARD, help="Where to write the dataset card (default: data/dataset_card.md)")
    p.add_argument("--split-mode", choices=("stratified", "official"), default="stratified",
                   help="stratified: re-split all images by --fractions (default). official: keep Open Images train/validation/test.")
    p.add_argument("--fractions", default="0.8,0.1,0.1", help="train,val,test fractions for --split-mode stratified (default 0.8,0.1,0.1)")
    p.add_argument("--seed", type=int, default=51, help="Random seed for the split and sampling (default 51)")
    p.add_argument("--max-samples", type=int, default=None, help="Max images per Open Images split, for quick tests (default: all)")
    p.add_argument("--drop-group-of", action="store_true", help="Drop IsGroupOf boxes (one box over several objects)")
    p.add_argument("--drop-depiction", action="store_true", help="Drop IsDepiction boxes (drawings, toys, logos)")
    p.add_argument("--num-workers", type=int, default=None, help="Download threads (FiftyOne default if omitted)")
    p.add_argument("--person", action="store_true",
                   help="Also keep people (Person, Man, Woman, Boy, Girl -> 'person', the last class id) on the same "
                        "instrument images, so one detector finds players and instruments. Images are still chosen "
                        "by the instrument classes only.")
    p.add_argument("--keep-fiftyone-dataset", action="store_true", help="Keep the merged FiftyOne dataset (name: seesound-instruments) to browse in the FiftyOne app")
    return p.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    fractions = tuple(float(x) for x in args.fractions.split(","))
    if len(fractions) != 3:
        sys.exit("--fractions needs three numbers, e.g. 0.8,0.1,0.1")

    instrument_classes = parse_classes(args.classes_md.read_text(encoding="utf-8"))
    classes = with_person(instrument_classes) if args.person else instrument_classes
    names = [c["name"] for c in classes]
    oi_to_name = oi_rename_map(classes)
    print(f"{len(classes)} classes: " + ", ".join(f"{c['name']} <- {c['oi_name']}" for c in classes))

    import fiftyone as fo
    import fiftyone.zoo as foz
    from fiftyone import ViewField as F

    out = args.out.resolve()
    raw_dir = out / "raw"
    yolo_dir = out / "yolo"

    # Raw Open Images (images + metadata CSVs) are cached here; re-runs reuse them.
    fo.config.dataset_zoo_dir = str(raw_dir)

    merged_name = "seesound-instruments"
    if fo.dataset_exists(merged_name):
        fo.delete_dataset(merged_name)
    merged = fo.Dataset(merged_name)
    merged.persistent = args.keep_fiftyone_dataset

    # 1. Download each Open Images split (only images with our classes, only our boxes).
    for oi_split in OI_SPLITS:
        print(f"\n== Open Images {oi_split} ==")
        kwargs = dict(
            split=oi_split,
            label_types=["detections"],
            # Images are chosen by instrument only. With --person every box on those images is
            # loaded (only_matching=False) and step 2 keeps just ours, including the people.
            classes=[c["oi_name"] for c in instrument_classes],
            only_matching=not args.person,
            dataset_name=f"{merged_name}-{oi_split}",
            drop_existing_dataset=True,
            load_hierarchy=False,
        )
        if args.max_samples:
            kwargs.update(max_samples=args.max_samples, shuffle=True, seed=args.seed)
        if args.num_workers:
            kwargs["num_workers"] = args.num_workers
        part = foz.load_zoo_dataset("open-images-v7", **kwargs)
        field = LABEL_FIELD if part.has_sample_field(LABEL_FIELD) else "detections"
        if field != LABEL_FIELD:
            part.rename_sample_field(field, LABEL_FIELD)
        part.set_values("oi_split", [oi_split] * len(part))
        merged.add_samples(part)
        fo.delete_dataset(part.name)
        print(f"   {len(merged)} images so far")

    # 2. Rename classes, keep only ours, optional box filters.
    dets = merged.values(f"{LABEL_FIELD}.detections.label")
    merged.set_values(
        f"{LABEL_FIELD}.detections.label",
        [[oi_to_name.get(l, l) for l in (ls or [])] for ls in dets],
    )
    keep = F("label").is_in(names)
    if args.drop_group_of:
        keep = keep & (F("IsGroupOf") != True)  # noqa: E712 (FiftyOne expression)
    if args.drop_depiction:
        keep = keep & (F("IsDepiction") != True)  # noqa: E712
    view = merged.filter_labels(LABEL_FIELD, keep, only_matches=False)
    view.save(LABEL_FIELD)
    no_boxes = merged.match(F(f"{LABEL_FIELD}.detections").length() == 0)
    dropped = len(no_boxes)
    merged.delete_samples(no_boxes)

    # 3. Split.
    # Key on the Open Images image id (file name), not the database id, so the
    # split is the same on every machine and every run.
    ids = [Path(f).stem for f in merged.values("filepath")]
    labels = merged.values(f"{LABEL_FIELD}.detections.label")
    image_labels = {i: list(ls or []) for i, ls in zip(ids, labels)}
    if args.split_mode == "official":
        assignment = {i: OI_TO_YOLO_SPLIT[s] for i, s in zip(ids, merged.values("oi_split"))}
        split_desc = "Open Images' own train / validation / test"
    else:
        assignment = stratified_split(image_labels, names, fractions, args.seed)
        split_desc = (
            f"Stratified re-split of all images, {'/'.join(f'{f:.0%}' for f in fractions)} "
            f"train/val/test by image, grouped by each image's rarest class, seed {args.seed}"
        )
    merged.set_values("split", [assignment[i] for i in ids])

    # 4. Export YOLO.
    for s in YOLO_SPLITS:
        split_view = merged.match(F("split") == s)
        print(f"\nExporting {s}: {len(split_view)} images")
        split_view.export(
            export_dir=str(yolo_dir),
            dataset_type=fo.types.YOLOv5Dataset,
            label_field=LABEL_FIELD,
            split=s,
            classes=names,  # fixed ids = table order, even if a split lacks a class
        )

    # 5. Counts + card.
    counts = count_split(image_labels, assignment, names)
    origin = defaultdict(Counter)
    for i, oi_split in zip(ids, merged.values("oi_split")):
        origin[assignment[i]][oi_split] += 1
    (out / "counts.json").write_text(
        json.dumps({"classes": classes, "splits": counts, "origin": origin}, indent=2), encoding="utf-8"
    )

    cli = ["--out <shared-drive>/open_images"]
    if args.split_mode != "stratified":
        cli.append(f"--split-mode {args.split_mode}")
    if args.fractions != "0.8,0.1,0.1":
        cli.append(f"--fractions {args.fractions}")
    if args.seed != 51:
        cli.append(f"--seed {args.seed}")
    if args.max_samples:
        cli.append(f"--max-samples {args.max_samples}")
    if args.drop_group_of:
        cli.append("--drop-group-of")
    if args.drop_depiction:
        cli.append("--drop-depiction")
    if args.person:
        cli.append("--person")
    meta = {
        "date": date.today().isoformat(),
        "split_desc": split_desc,
        "max_samples_desc": f"{args.max_samples} images per Open Images split (test run, not the full set)"
        if args.max_samples else "none (every matching image)",
        "group_of_desc": "dropped" if args.drop_group_of else "kept",
        "depiction_desc": "dropped" if args.drop_depiction else "kept",
        "dropped_images": dropped,
        "export_dir_name": "yolo",
        "origin": origin,
        "cli_args": " ".join(cli),
    }
    args.card.write_text(render_card(classes, counts, meta), encoding="utf-8")

    if not args.keep_fiftyone_dataset:
        merged.delete()
    print(f"\nDone. YOLO dataset: {yolo_dir / 'dataset.yaml'}")
    print(f"Counts: {out / 'counts.json'}\nCard: {args.card}")


if __name__ == "__main__":
    main()
