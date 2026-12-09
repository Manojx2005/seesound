"""Export original SeeSound scores as MIDI and optionally render a local SF2 corpus."""

import argparse
import json
import shutil
import struct
import subprocess
import wave
from pathlib import Path

RATE = 48000
MAJOR_SIGNATURES = (0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5)
MINOR_SIGNATURES = (-3, 4, -1, -6, 1, -4, 3, -2, 5, 0, -5, 2)


def variable_length(value):
    """Encode the delta time used by a Standard MIDI File track."""
    result = [value & 0x7F]
    while value > 127:
        value >>= 7
        result.append((value & 0x7F) | 0x80)
    return bytes(reversed(result))


def midi_for(clip, program):
    # 500 ticks per quarter at 120 BPM gives exactly one millisecond per tick.
    events = []
    for note in clip["notes"]:
        midi = note["midi"]
        start, end = round(note["t0"]), round(note["t1"])
        if not 0 <= midi <= 127 or not 0 <= start < end:
            raise ValueError(f"Invalid note in {clip['id']}: {note}")
        events.append((start, 1, midi))
        events.append((end, 0, midi))
    track = bytearray([0, 0xFF, 0x51, 3, 0x07, 0xA1, 0x20, 0, 0xC0, program])
    if key := clip.get("key"):
        minor = key["mode"] == "minor"
        signatures = MINOR_SIGNATURES if minor else MAJOR_SIGNATURES
        track.extend([0, 0xFF, 0x59, 2, signatures[key["tonic"]] & 0xFF, int(minor)])
    previous = 0
    for time, on, midi in sorted(events):
        track.extend(variable_length(time - previous))
        track.extend([0x90 if on else 0x80, midi, 88 if on else 0])
        previous = time
    track.extend(variable_length(max(0, round(clip["seconds"] * 1000) - previous)))
    track.extend([0xFF, 0x2F, 0])
    header = b"MThd" + struct.pack(">IHHH", 6, 0, 1, 500)
    return header + b"MTrk" + struct.pack(">I", len(track)) + track


def render(program, soundfont, executable, midi_path, wav_path):
    """FluidSynth defaults to stereo PCM. The evaluator folds both channels to mono."""
    subprocess.run(
        [executable, "-ni", "-r", str(RATE), "-T", "wav", "-F", str(wav_path), str(soundfont), str(midi_path)],
        check=True, stdin=subprocess.DEVNULL,
    )
    with wave.open(str(wav_path), "rb") as audio:
        if audio.getframerate() != RATE or audio.getsampwidth() != 2:
            raise ValueError(f"Expected {RATE} Hz signed 16-bit PCM for program {program}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scores", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--soundfont", type=Path)
    parser.add_argument("--fluidsynth", default="fluidsynth")
    parser.add_argument("--program", type=int, choices=range(128), default=0, metavar="0–127")
    args = parser.parse_args()

    executable = shutil.which(args.fluidsynth) if args.soundfont else None
    if args.soundfont and (not args.soundfont.is_file() or not executable):
        parser.error("--soundfont requires a local SoundFont and an available FluidSynth executable")
    args.out.mkdir(parents=True, exist_ok=True)
    corpus = []
    for clip in json.loads(args.scores.read_text(encoding="utf-8"))["clips"]:
        identifier = clip["id"]
        if not identifier or Path(identifier).name != identifier:
            raise ValueError(f"Expected a filename-safe clip ID, got {identifier!r}")
        midi_path = args.out / (identifier + ".mid")
        midi_path.write_bytes(midi_for(clip, args.program))
        rendered = {**clip, "midi": midi_path.name}
        if args.soundfont:
            wav_path = args.out / (identifier + ".wav")
            render(args.program, args.soundfont, executable, midi_path, wav_path)
            # SoundFonts play the nominal MIDI key. The detune stress clip is synthetic-only.
            rendered = {**rendered, "wav": wav_path.name, "cents": 0}
            if clip.get("cents") and clip["id"] == "detuned":
                rendered["id"] = "nominal-a4"
        corpus.append(rendered)
    (args.out / "manifest.json").write_text(
        json.dumps({"program": args.program, "rendered": bool(args.soundfont), "clips": corpus}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Wrote {len(corpus)} {'rendered' if args.soundfont else 'symbolic'} clips to {args.out}")


if __name__ == "__main__":
    main()
