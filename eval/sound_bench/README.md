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

## Basic Pitch note timing calibration

The calibration used the first ten seconds of eight MAESTRO v3 test recordings. To select the excerpts, sort the test split by duration and take the shortest piece from each of the first eight distinct composers. Use the aligned MIDI key-down and key-up times, with any notes still held at the clip boundary closed at ten seconds. These labels measure key timing. Pedal sustain and acoustic decay can continue after key-up. [MAESTRO dataset and metadata](https://magenta.withgoogle.com/datasets/maestro)

Micro-averaged onset F1 across clean audio, simulated crowd noise at 10 dB SNR, and simulated 1.5-second room reverberation went from 0.791 to 0.799. F1 requiring both onset and release matches went from 0.095 to 0.275. The four excerpts reserved from calibration went from 0.117 to 0.334 on the combined timing measure. On the generated fixtures, the combined timing F1 rose from 0.679 to 0.790 overall and fell from 0.909 to 0.839 at 5 dB SNR.

## Full-file analysis on localhost

Install the optional CPU models and start SeeSound. On Windows, run the following in PowerShell.

```powershell
$analysisEnv = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.seesound-analysis'
uv venv --python 3.11 $analysisEnv
$analysisPython = Join-Path $analysisEnv 'Scripts/python.exe'
uv pip install --python $analysisPython -r eval/sound_bench/requirements-offline.txt
npm.cmd run dev
```

Open the localhost link, select an audio file, and open **Sound details**. Choose **Transcribe solo piano** to inspect note timing and pedal intervals, or **Find beats and downbeats** to sync the playback flashes. Files can be up to five minutes long. Beat This! downloads its weights on the first run. For a Python environment in a different location, set `SEESOUND_ANALYSIS_PYTHON` to its executable before starting Vite. Audio is processed on localhost and temporary files are removed after the request.

## Reproduce the recording benchmarks

The preparation script writes small subsets of MAESTRO, IDMT-PIANO-MM, GuitarSet, GTZAN-Rhythm, and DEAM to a directory you choose. It uses FFmpeg to create 48 kHz mono PCM for evaluation. Keep the recordings outside git and follow the source dataset licenses. IDMT contains recordings made with physical smartphone microphones.

```powershell
$bench = Join-Path ([IO.Path]::GetTempPath()) 'seesound-recordings'
foreach ($corpusName in @('maestro', 'idmt', 'idmt-stage', 'guitarset', 'gtzan', 'deam')) {
  uv run --no-project --python 3.11 --with remotezip --with mido python eval/sound_bench/prepare_recordings.py $corpusName --out "$bench/$corpusName"
}
$basicPitch = "$bench/nmp.onnx"
Invoke-WebRequest 'https://raw.githubusercontent.com/spotify/basic-pitch/v0.4.0/basic_pitch/saved_models/icassp_2022/nmp.onnx' -OutFile $basicPitch
foreach ($pianoCorpus in @('maestro', 'idmt', 'idmt-stage')) {
  & $analysisPython eval/sound_bench/offline_models.py piano --corpus "$bench/$pianoCorpus/manifest.json" --out "$bench/$pianoCorpus/transkun.json"
  npm.cmd run eval:notes -- --model $basicPitch --corpus "$bench/$pianoCorpus/manifest.json" --compare "$bench/$pianoCorpus/transkun.json" --clean --out "$bench/$pianoCorpus/results"
}
npm.cmd run eval:notes -- --model $basicPitch --corpus "$bench/guitarset/manifest.json" --clean --out "$bench/guitarset/results"
npm.cmd run eval:harmony -- --corpus "$bench/guitarset/manifest.json" --clean --out "$bench/guitarset/results"
& $analysisPython eval/sound_bench/offline_models.py beats --corpus "$bench/gtzan/manifest.json" --out "$bench/gtzan/beat-this.json"
npm.cmd run eval:rhythm -- --corpus "$bench/gtzan/manifest.json" --compare "$bench/gtzan/beat-this.json" --clean --out "$bench/gtzan/results"
npm.cmd run eval:emotion -- --corpus "$bench/deam/manifest.json" --ast --clean --out "$bench/deam/results"
```

Chord scores on GuitarSet use its instructed progression for the supported labels and exclude unannotated bass and inversion measures. GTZAN uses annotated beat and downbeat positions. The DEAM check compares whole-clip estimates with averaged listener ratings. [IDMT-PIANO-MM](https://www.idmt.fraunhofer.de/en/publications/datasets/piano-mm.html) · [GuitarSet](https://zenodo.org/records/1422265) · [GTZAN-Rhythm](https://anasynth.new.ircam.fr/datasets.html) · [DEAM](https://cvml.unige.ch/databases/DEAM/)

| Recording check | Comparison | Result |
|---|---|---:|
| Four complete MAESTRO pieces | Basic Pitch → Transkun, onset + key-up F1 | 0.287 → 0.866 |
| Four complete MAESTRO pieces | Basic Pitch → Transkun, onset + pedal-extended end F1 | 0.303 → 0.957 |
| Four smartphone piano recordings | Basic Pitch → Transkun, onset F1 | 0.828 → 0.944 |
| Four smartphone piano recordings | Basic Pitch → Transkun, onset + key-up F1 | 0.277 → 0.332 |
| Stage piano recorded by an iPhone | Basic Pitch → Transkun, onset + key-up F1 | 0.288 → 0.533 |
| Six GuitarSet excerpts | Previous → revised chord vocabulary WCSR | 0.221 → 0.239 |
| Ten GTZAN-Rhythm excerpts | Previous → revised live tracker, beat F1 | 0.691 → 0.707 |
| Ten GTZAN-Rhythm excerpts | Revised live tracker → Beat This!, beat F1 | 0.707 → 0.928 |

Beat This! scored 0.873 downbeat F1 on the ten GTZAN-Rhythm excerpts. The chunk-clock timing estimate had a 53 ms p95 error for matched beats with the revised live tracker. This estimate excludes hardware and browser paint latency. The chord change reduced clean synthetic major/minor WCSR from 0.820 to 0.811 while improving the GuitarSet result. Phone validation covers piano, including the stage-piano recording. Replayed full-band tracks are a separate validation gap.

On 30 DEAM recordings, the DSP-only mood heuristic had Pearson correlations of 0.163 for valence and 0.401 for arousal against the averaged listener ratings. With AudioSet mood cues, the correlations were 0.216 and 0.418. The app presents these readings as estimates.

## Emotion valence and arousal head

Train a ridge regressor over 512-d CLAP audio embeddings from DEAM, PMEmo, or a local JSON/JSONL dataset using standard-library Python:

```powershell
uv run --no-project eval/sound_bench/train_affect.py --deam-csv <annotations.csv> --embeddings <clap-embeddings.jsonl> --out-weights <affect-head.json> --out-report <affect-metrics.json>
npm.cmd run eval:emotion -- --dataset <heldout-dataset.json> --head <affect-head.json>
```
