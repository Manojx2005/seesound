"""Prepare small, reproducible evaluation subsets. Keep the audio outside the repository."""

import argparse
import csv
import io
import json
import re
import shutil
import statistics
import subprocess
import wave
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote
from urllib.request import Request, urlopen

import mido
from remotezip import RemoteZip

IDMT = "https://zenodo.org/records/7544248/files/IDMT-PIANO-MM.zip?download=1"
MAESTRO = "https://huggingface.co/datasets/ddPn08/maestro-v3.0.0/resolve/main/"
GUITAR_AUDIO = "https://zenodo.org/records/3371780/files/audio_mono-mic.zip?download=1"
GUITAR_LABELS = "https://zenodo.org/records/3371780/files/annotation.zip?download=1"
DEAM_AUDIO = "https://cvml.unige.ch/databases/DEAM/DEAM_audio.zip"
DEAM_LABELS = "https://cvml.unige.ch/databases/DEAM/DEAM_Annotations.zip"


def download(url):
    with urlopen(Request(url, headers={"User-Agent": "SeeSound research evaluation"}), timeout=40) as reply:
        return reply.read()


def wav48(data, extension, target, seconds=None):
    if not target.exists():
        with TemporaryDirectory() as scratch:
            original = Path(scratch) / ("audio" + extension)
            original.write_bytes(data)
            trim = [] if seconds is None else ["-t", str(seconds)]
            rendered = Path(scratch) / "rendered.wav"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(original), *trim,
                            "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", str(rendered)], check=True)
            shutil.move(rendered, target)
    with wave.open(str(target)) as audio:
        return audio.getnframes() / audio.getframerate()


def midi_notes(data, seconds):
    """Keep MIDI key-up and the pedal-extended end as independent references."""
    pressed, held, pedals = {}, {}, set()
    notes = []
    end = seconds * 1000
    now = 0

    def release(key, time):
        note = pressed.pop(key, None)
        if note is None:
            return
        note["t1"] = time
        notes.append(note)
        if key[0] in pedals:
            held[key] = note

    for message in mido.MidiFile(file=io.BytesIO(data)):
        now += message.time * 1000
        if now >= end:
            break
        if message.type == "control_change" and message.control == 64:
            if message.value >= 64:
                pedals.add(message.channel)
            else:
                pedals.discard(message.channel)
                for key in list(held):
                    if key[0] == message.channel:
                        held.pop(key)["sustainEnd"] = now
        if message.type in ("note_on", "note_off"):
            key = (message.channel, message.note)
            release(key, now)
            if message.type == "note_on" and message.velocity:
                old = held.pop(key, None)
                if old is not None:
                    old["sustainEnd"] = now
                pressed[key] = {"midi": message.note, "t0": now, "strength": message.velocity / 127}
    for key in list(pressed):
        release(key, end)
    for note in held.values():
        note["sustainEnd"] = end
    return sorted((note for note in notes if note["t1"] > note["t0"]), key=lambda note: note["t0"])


def phone_piano(out, selections=((2, "bartok", "iphone"), (4, "mozart", "redmi"),
                                 (6, "joplin", "lg"), (8, "chords", "iphone"))):
    with RemoteZip(IDMT, timeout=40) as archive:
        for room, piece, device in selections:
            name = f"ROOM_room{room}_MUS_{piece}"
            clip_id = f"{name}_DEV_{device}"
            wav = out / f"{clip_id}.wav"
            audio = None if wav.exists() else archive.read(f"IDMT-PIANO-MM/audio/{wav.name}")
            seconds = wav48(audio, ".wav", wav)
            raw_midi = archive.read(f"IDMT-PIANO-MM/midi/{name}.mid")
            yield {"id": clip_id, "wav": wav.name, "seconds": seconds, "device": device,
                   "notes": midi_notes(raw_midi, seconds)}


def maestro_piano(out):
    table = csv.DictReader(io.StringIO(download(MAESTRO + "maestro-v3.0.0.csv").decode()))
    # Short complete recordings from distinct test-set composers.
    composers = set()
    for row in sorted(table, key=lambda item: float(item["duration"])):
        composer = row["canonical_composer"]
        if row["split"] != "test" or composer in composers:
            continue
        clip_id = Path(row["audio_filename"]).stem
        wav = out / f"{clip_id}.wav"
        audio = None if wav.exists() else download(MAESTRO + quote(row["audio_filename"]))
        seconds = wav48(audio, ".wav", wav)
        midi = download(MAESTRO + quote(row["midi_filename"]))
        yield {"id": clip_id, "wav": wav.name, "seconds": seconds, "notes": midi_notes(midi, seconds)}
        composers.add(composer)
        if len(composers) == 4:
            return


def deam_music(out):
    with RemoteZip(DEAM_LABELS, timeout=40) as labels, RemoteZip(DEAM_AUDIO, timeout=40) as audio:
        label_file = next(name for name in labels.namelist() if name.endswith("static_annotations_averaged_songs_1_2000.csv"))
        rows = list(csv.DictReader(io.StringIO(labels.read(label_file).decode()), skipinitialspace=True))
        names = set(audio.namelist())
        eligible = [row for row in rows if f"MEMD_audio/{row['song_id']}.mp3" in names]
        for index in range(30):
            row = eligible[index * len(eligible) // 30]
            clip_id = row["song_id"]
            wav = out / f"{clip_id}.wav"
            source = None if wav.exists() else audio.read(f"MEMD_audio/{clip_id}.mp3")
            seconds = wav48(source, ".mp3", wav)
            yield {"id": clip_id, "wav": wav.name, "seconds": seconds, "split": "test",
                   "valence": (float(row["valence_mean"]) - 5) / 4,
                   "arousal": (float(row["arousal_mean"]) - 5) / 4}


def guitar_chords(entries):
    quality_names = {"maj": "major", "min": "minor", "7": "7", "maj7": "maj7", "min7": "m7",
                     "dim": "dim", "aug": "aug", "sus2": "sus2", "sus4": "sus4", "5": "5"}
    roots = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
    for row in entries:
        symbol = re.fullmatch(r"([A-G])([b#]?):([a-z0-9]+)", row["value"])
        if not symbol or symbol[3] not in quality_names:
            continue
        root = (roots[symbol[1]] + symbol[2].count("#") - symbol[2].count("b")) % 12
        yield {"start": row["time"], "end": row["time"] + row["duration"], "root": root, "quality": quality_names[symbol[3]]}


def guitar_music(out):
    with RemoteZip(GUITAR_LABELS, timeout=40) as labels, RemoteZip(GUITAR_AUDIO, timeout=40) as audio:
        for player, style in enumerate(("BN", "Funk", "Jazz", "Rock", "SS", "Funk")):
            stem = Path(next(name for name in sorted(labels.namelist())
                             if name.startswith(f"{player:02}_{style}") and name.endswith("_comp.jams"))).stem
            record = json.loads(labels.read(stem + ".jams"))["annotations"]
            wav = out / (stem + ".wav")
            source = None if wav.exists() else audio.read(stem + "_mic.wav")
            seconds = wav48(source, ".wav", wav)
            notes = [{"midi": round(note["value"]), "t0": 1000 * note["time"],
                      "t1": 1000 * (note["time"] + note["duration"])}
                     for annotation in record if annotation["namespace"] == "note_midi"
                     for note in annotation["data"] if note["time"] >= 0 and note["duration"] > 0]
            beat_positions = next(a["data"] for a in record if a["namespace"] == "beat_position")
            chords = next(a["data"] for a in record if a["namespace"] == "chord")
            beats = [b["time"] for b in beat_positions if 0 <= b["time"] < seconds]
            bpm = 60 / statistics.median(b - a for a, b in zip(beats, beats[1:]))
            yield {"id": stem, "wav": wav.name, "seconds": seconds, "bpm": bpm, "beats": beats,
                   "downbeats": [b["time"] for b in beat_positions if b["time"] in beats and b["value"]["position"] == 1],
                   "notes": sorted(notes, key=lambda note: note["t0"]), "blocks": list(guitar_chords(chords))}


def gtzan_music(out):
    rows_url = ("https://datasets-server.huggingface.co/rows?dataset=ParitKansal%2Fmarsyas-gtzan"
                "&config=default&split=train&length=1&offset=")
    annotation_url = ("https://raw.githubusercontent.com/CPJKU/beat_this_annotations/main/"
                      "gtzan/annotations/beats/")
    for index in range(10):
        row = json.loads(download(rows_url + str(index * 100 + 12)))["rows"][0]["row"]
        clip_id = Path(row["file"].replace("\\", "/")).stem
        annotation = "gtzan_" + clip_id.replace(".", "_") + ".beats"
        beat_rows = [line.split() for line in download(annotation_url + annotation).decode().splitlines() if line.strip()]
        wav = out / (clip_id + ".wav")
        source = None if wav.exists() else download(row["audio"][0]["src"])
        seconds = wav48(source, ".wav", wav)
        labelled = [(float(time), int(position)) for time, position in beat_rows if 0 <= float(time) < seconds]
        beats = [time for time, _ in labelled]
        bpm = 60 / statistics.median(b - a for a, b in zip(beats, beats[1:]))
        yield {"id": clip_id, "wav": wav.name, "seconds": seconds, "bpm": bpm, "beats": beats,
               "downbeats": [time for time, position in labelled if position == 1]}


def main():
    parser = argparse.ArgumentParser()
    corpora = {"idmt": phone_piano, "maestro": maestro_piano, "deam": deam_music,
               "guitarset": guitar_music, "gtzan": gtzan_music,
               "idmt-stage": lambda out: phone_piano(out, ((5, "pachelbel", "iphone"),))}
    parser.add_argument("corpus", choices=corpora)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    clips = []
    manifest = args.out / "manifest.json"
    for clip in corpora[args.corpus](args.out):
        clips.append(clip)
        print(clip["id"], flush=True)
    manifest.write_text(json.dumps({"corpus": args.corpus, "rendered": True, "clips": clips}, indent=2) + "\n",
                        encoding="utf-8")
    print(manifest)


if __name__ == "__main__":
    main()
