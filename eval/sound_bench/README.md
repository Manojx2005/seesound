# Local MIDI reference corpus

SeeSound supplies original note scores with millisecond timing, spellings and known keys. The exporter writes Standard MIDI Files and can render them with a local FluidSynth installation and SoundFont. The WAV files and weights stay outside the repository.

```powershell
$noteBench = Join-Path ([IO.Path]::GetTempPath()) 'seesound-midi-corpus'
New-Item -ItemType Directory -Force -Path $noteBench | Out-Null
npm.cmd run eval:notes -- --score "$noteBench/scores.json"
$env:UV_PROJECT_ENVIRONMENT = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.seesound-sound-bench-venv'
uv run --no-project eval/sound_bench/render_midi.py "$noteBench/scores.json" --out "$noteBench/midi"
```

The last command exports MIDI without needing FluidSynth. To render a dataset, rerun it with `--soundfont <local.sf2>` and, if needed, `--fluidsynth <path-to-fluidsynth>`. Use `--program` to choose a General MIDI instrument from 0 to 127 and a different output directory for each program. The SoundFont path is supplied locally. Use the shared-drive manifest to record the source and licence for each rendered collection.

Once rendered, run the evaluation with `npm.cmd run eval:notes -- --corpus <manifest.json> --model <local-nmp.onnx> --out <report-directory>`. Omit `--model` to test the spectral fallback. The renderer's MIDI-only manifest is useful for inspecting the ground truth and requires a render before evaluation. The original generated-audio benchmark adds the detuned A4 under controlled tuning.

## Emotion valence and arousal head

Train a ridge regressor over 512-d CLAP audio embeddings from DEAM, PMEmo, or a local JSON/JSONL dataset using standard-library Python:

```powershell
uv run --no-project eval/sound_bench/train_affect.py --deam-csv <annotations.csv> --embeddings <clap-embeddings.jsonl> --out-weights <affect-head.json> --out-report <affect-metrics.json>
npm.cmd run eval:emotion -- --dataset <heldout-dataset.json> --head <affect-head.json>
```
