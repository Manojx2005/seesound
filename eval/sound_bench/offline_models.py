"""Run the local file models used by SeeSound and its comparison benchmarks."""

import argparse
import json
import os
import time
from functools import lru_cache
from importlib.resources import files
from pathlib import Path

import soundfile as sf
import soxr
import torch


@lru_cache
def piano_model():
    import moduleconf

    pretrained = files("transkun").joinpath("pretrained")
    config = moduleconf.parseFromFile(str(pretrained.joinpath("2.0.conf")))["Model"]
    model = config.module.TransKun(conf=config.config)
    checkpoint = torch.load(str(pretrained.joinpath("2.0.pt")), map_location="cpu", weights_only=True)
    model.load_state_dict(checkpoint.get("best_state_dict", checkpoint["state_dict"]), strict=False)
    return model.eval()


@lru_cache
def beat_model():
    from beat_this.inference import Audio2Beats

    return Audio2Beats(checkpoint_path="small0", device="cpu", dbn=False)


@torch.inference_mode()
def predict(path, mode):
    audio, rate = sf.read(path, dtype="float32", always_2d=True)
    if not len(audio):
        raise ValueError("Audio file is empty")
    seconds = len(audio) / rate
    started = time.perf_counter()
    result = {"seconds": seconds}
    if mode == "piano":
        model = piano_model()
        signal = soxr.resample(audio, rate, model.fs) if rate != model.fs else audio
        inferred = model.transcribe(torch.from_numpy(signal), discardSecondHalf=False)
        notes, pedal = [], []
        for event in inferred:
            start, end = max(0, float(event.start)), min(seconds, float(event.end))
            if end <= start:
                continue
            interval = {"t0": 1000 * start, "t1": 1000 * end}
            if 0 < event.pitch <= 127:
                notes.append(dict(interval, midi=int(event.pitch), velocity=int(event.velocity) / 127))
            elif event.pitch == -64:
                pedal.append(interval)
        result.update(model="Transkun 2.0", notes=notes, pedal=pedal)
    else:
        beats, downbeats = beat_model()(audio, rate)
        result.update(model="Beat This! small0",
                      beats=[float(t) for t in beats if 0 <= t < seconds],
                      downbeats=[float(t) for t in downbeats if 0 <= t < seconds])
    result["inferenceMs"] = 1000 * (time.perf_counter() - started)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("piano", "beats"))
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--audio", type=Path)
    inputs.add_argument("--corpus", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    if args.audio:
        result = predict(args.audio, args.mode)
    else:
        manifest = json.loads(args.corpus.read_text(encoding="utf-8"))
        predictions = []
        for clip in manifest["clips"]:
            prediction = predict(args.corpus.parent / clip["wav"], args.mode)
            predictions.append({"id": clip["id"], **prediction})
        result = {"predictions": predictions}
    args.out.write_text(json.dumps(result, allow_nan=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
