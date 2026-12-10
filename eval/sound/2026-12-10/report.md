# SeeSound synthetic evaluation · 2026-12-10

48000 Hz mono · 140360 hops · 2048-sample capture blocks.

| Parameter | Synthetic metric | Clean | 20 dB SNR | 10 dB SNR | 5 dB SNR | RT60 0.6 s | RT60 1.5 s | RT60 3 s | -30 dB gain | -50 dB gain | Clipping | Phone mic | µs/hop | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| level.rms | Mean absolute dB error | 0.009 | 0.021 | 0.197 | 0.795 | 1.903 | 2.182 | 3.137 | 30.009 | 50.009 | 11.991 | 0.232 | 0.267 | tested |
| rhythm.beat | Beat F1 (±70 ms) | 1.000 | 0.982 | 0.982 | 0.971 | 1.000 | 0.989 | 1.000 | 0.982 | 0.982 | 0.982 | 1.000 | 139.719 | tested |
| rhythm.tempo | Tempo Acc1 (±4%) | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 139.719 | tested |
| harmony.chord | Exact triad accuracy | 1.000 | 1.000 | 1.000 | 1.000 | 0.917 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 7.395 | tested |
| harmony.key | Exact key accuracy on cadences | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.858 | tested |
| pitch.classes[12] | Correct top pitch classes | 0.976 | 0.976 | 0.976 | 0.976 | 1.000 | 1.000 | 0.952 | 0.976 | 0.976 | 0.976 | 0.976 | 1.763 | tested |
| style.genre | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| style.detail | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| level.loudnessMomentary | Mean absolute LU error | 0.007 | 0.073 | 0.572 | 1.562 | 1.919 | 2.203 | 3.156 | 29.993 | 49.993 | 12.007 | 0.216 | 53.124 | tested |
| level.loudnessShortTerm | Mean absolute LU error | 0.007 | 0.060 | 0.526 | 1.480 | 1.919 | 2.192 | 3.132 | 29.993 | 49.993 | 12.007 | 0.216 | 53.124 | tested |
| level.accent | Step recall within 30 ms | 1.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 1.000 | 1.000 | 0.800 | 0.800 | 53.124 | tested |
| level.dynamics | Mean absolute LRA error (LU) | 0.000 | 0.274 | 2.043 | 4.246 | 0.001 | 0.066 | 0.178 | 0.000 | 10.000 | 0.000 | 0.000 | 53.124 | tested |
| timbre.spectralCentroid | Mean relative error | 0.003 | 8.454 | 13.124 | 14.769 | 0.003 | 0.002 | 0.002 | 0.003 | 0.003 | 0.003 | 0.090 | 0.884 | tested |
| timbre.harmonicity | Mean absolute HNR error (dB) | 0.047 | 0.554 | 3.427 | 6.409 | 1.296 | 4.428 | 0.031 | 0.047 | 0.047 | 0.338 | 5.468 | 64.994 | tested |
| timbre.percussiveLoudness | Correlation with synthetic percussion stem ratio | 0.996 | 0.996 | 0.996 | 0.951 | 0.999 | 0.988 | 0.998 | 0.996 | 0.996 | 0.994 | 1.000 | 242.035 | tested |
| timbre.richness | Exact count accuracy | 1.000 | 0.667 | 0.000 | 0.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.000 | 0.000 | 64.829 | tested |
| timbre.flatness | Mean absolute flatness error (sine/noise) | 0.009 | 0.013 | 0.046 | 0.115 | 0.010 | 0.009 | 0.009 | 0.009 | 0.009 | 0.009 | 0.089 | 7.782 | tested |
| timbre.rolloff | Mean relative rolloff error | 0.017 | 0.018 | 0.215 | 0.285 | 0.258 | 0.243 | 0.009 | 0.017 | 0.017 | 0.245 | 0.015 | 0.794 | tested |
| timbre.bands[7] | Mean band-sine level error (dB) | 0.029 | 0.063 | 0.269 | 0.523 | 3.235 | 2.986 | 2.709 | 30.029 | 50.029 | 11.971 | 2.881 | 1.829 | tested |
| timbre.mfcc[13] | Mean correlation with reference MFCC | 1.000 | 0.999 | 1.000 | 1.000 | 1.000 | 1.000 | 0.998 | 1.000 | 1.000 | 1.000 | 1.000 | 10.141 | tested |
| timbre.attack | Mean relative attack-time error | 0.028 | 0.881 | 0.881 | 0.881 | 1.341 | 0.064 | 0.121 | — | — | 0.022 | 0.024 | 6.167 | tested |
| timbre.distortion | Clean vs overdriven ordering | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 2.352 | tested |
| timbre.roughness | Dyad roughness ordering | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.275 | tested |
| timbre.sharpness | Relative error vs DIN 1 kHz (1 acum) | 0.000 | 1.233 | 1.360 | 1.412 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.073 | tested |
| rhythm.onsetRate | Mean relative rate error | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.170 | 0.854 | 0.000 | 0.000 | 0.000 | 0.000 | 18.021 | tested |
| rhythm.pulseClarity | See the rhythm evaluation | — | — | — | — | — | — | — | — | — | — | — | 139.719 | separate report |
| rhythm.beatStrength | See the rhythm evaluation | — | — | — | — | — | — | — | — | — | — | — | 139.719 | separate report |
| rhythm.syncopation | See the rhythm evaluation | — | — | — | — | — | — | — | — | — | — | — | 139.719 | separate report |
| rhythm.meter | 3/4 vs 4/4 meter accuracy | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.500 | 1.000 | 1.000 | 0.750 | 1.000 | 139.719 | tested |
| tuning.offsetCents | Mean absolute tuning error (cents) | 1.167 | 1.193 | 1.104 | 0.971 | 1.238 | 1.652 | 0.794 | 1.167 | 1.167 | 1.167 | 1.129 | 5.999 | tested |
| notes.events | See the note evaluation | — | — | — | — | — | — | — | — | — | — | — | — | separate report |
| notes.name | See the note evaluation | — | — | — | — | — | — | — | — | — | — | — | — | separate report |
| pitch.height | See the note evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.258 | separate report |
| pitch.melody | Voiced pitch & noise-rejection accuracy | 1.000 | 1.000 | 1.000 | 0.971 | 1.000 | 0.935 | 0.877 | 1.000 | 1.000 | 1.000 | 1.000 | 1.682 | tested |
| pitch.contour | Scale slope sign accuracy | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.682 | tested |
| pitch.vibrato | FM rate (±0.3 Hz) & depth (±10 c) pass rate | 1.000 | 1.000 | 1.000 | 0.000 | 1.000 | 0.500 | 0.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.682 | tested |
| pitch.bass | See the harmony evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.201 | separate report |
| space.pan | Mean absolute stereo pan error | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.190 | tested |
| space.width | Mean absolute stereo width error | 0.002 | 0.005 | 0.042 | 0.112 | 0.003 | 0.006 | 0.001 | 0.002 | 0.002 | 0.002 | 0.002 | 0.190 | tested |
| space.reverb | RT60 monotonic ordering | 1.000 | 0.667 | 0.000 | 0.000 | 1.000 | 0.833 | 0.667 | 0.833 | — | 1.000 | 1.000 | 5.769 | tested |
| structure.novelty | Boundary hit within ±3 s | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.426 | tested |
| structure.energyTrend | Build-up / breakdown sign accuracy | 1.000 | 1.000 | 1.000 | 0.500 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.426 | tested |
| harmony.keyClarity | See the harmony evaluation | — | — | — | — | — | — | — | — | — | — | — | — | separate report |
| harmony.mode | See the harmony evaluation | — | — | — | — | — | — | — | — | — | — | — | — | separate report |
| harmony.intervals | See the harmony evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.792 | separate report |
| harmony.consonance | See the harmony evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.226 | separate report |
| harmony.tension | See the harmony evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.504 | separate report |
| harmony.changeRate | See the harmony evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.188 | separate report |
| affect.valence | See the emotion evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.881 | separate report |
| affect.arousal | See the emotion evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.881 | separate report |
| descriptor.warm | Requires expert/synesthete ratings | — | — | — | — | — | — | — | — | — | — | — | 1.123 | unverified |
| descriptor.bright | Requires expert/synesthete ratings | — | — | — | — | — | — | — | — | — | — | — | 1.123 | unverified |
| descriptor.dark | Requires expert/synesthete ratings | — | — | — | — | — | — | — | — | — | — | — | 1.123 | unverified |
| descriptor.dreamy | Requires expert/synesthete ratings | — | — | — | — | — | — | — | — | — | — | — | 1.123 | unverified |
| descriptor.aggressive | Requires expert/synesthete ratings | — | — | — | — | — | — | — | — | — | — | — | 1.123 | unverified |
| descriptor.smooth | Requires expert/synesthete ratings | — | — | — | — | — | — | — | — | — | — | — | 1.123 | unverified |
| descriptor.metallic | Requires expert/synesthete ratings | — | — | — | — | — | — | — | — | — | — | — | 1.123 | unverified |
| descriptor.airy | Requires expert/synesthete ratings | — | — | — | — | — | — | — | — | — | — | — | 1.123 | unverified |
| mood.happy | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| mood.sad | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| mood.tender | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| mood.exciting | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| mood.angry | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| mood.scary | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| mood.funny | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.musicalInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.pluckedStringInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.guitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.electricGuitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.bassGuitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.acousticGuitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.steelGuitarSlideGuitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.banjo | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.sitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.mandolin | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.zither | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.ukulele | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.keyboardMusical | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.piano | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.electricPiano | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.organ | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.electronicOrgan | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.hammondOrgan | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.synthesizer | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.sampler | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.harpsichord | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.percussion | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.drumKit | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.drumMachine | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.drum | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.snareDrum | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.bassDrum | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.timpani | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.tabla | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.cymbal | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.hiHat | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.woodBlock | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.tambourine | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.rattleInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.maraca | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.gong | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.tubularBells | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.malletPercussion | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.marimbaXylophone | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.glockenspiel | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.vibraphone | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.steelpan | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.orchestra | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.brassInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.frenchHorn | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.trumpet | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.trombone | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.bowedStringInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.stringSection | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.violinFiddle | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.cello | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.doubleBass | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.windInstrumentWoodwindInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.flute | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.saxophone | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.clarinet | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.harp | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.bell | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.churchBell | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.jingleBell | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.tuningFork | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.chime | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.windChime | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.harmonica | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.accordion | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.bagpipes | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.didgeridoo | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.shofar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.theremin | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| instrument.singingBowl | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| voice.singing | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| voice.male | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| voice.female | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| voice.child | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| voice.choir | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| voice.rap | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| voice.speech | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| voice.humming | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| context.applause | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| context.cheering | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| context.crowd | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| context.silence | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| context.speechBetweenSongs | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| sound.event.laughter | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| sound.event.alarm | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| sound.event.rain | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| sound.event.thunder | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| sound.event.bird | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |
| sound.event.traffic | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 1.833 | unverified |

## CPU

| Operation | µs per hop |
| --- | --- |
| tracker merge | 0.291 |
| harmony analysis | 55.198 |
| level.rms | 0.267 |
| pitch.classes[12] | 1.763 |
| shared | 151.354 |
| loudness | 53.124 |
| periodicity | 60.844 |
| timbre.harmonicity | 4.150 |
| tuning.offsetCents | 5.999 |
| rhythm.onsetRate | 18.021 |
| timbre.spectralCentroid | 0.884 |
| timbre.bands[7] | 1.829 |
| pitch.melody | 1.682 |
| timbre.attack | 6.167 |
| space.reverb | 5.769 |
| space.stereo | 0.190 |
| timbre.richness | 3.985 |
| timbre.percussiveLoudness | 242.035 |
| timbre.flatness | 7.782 |
| timbre.rolloff | 0.794 |
| timbre.mfcc[13] | 10.141 |
| timbre.distortion | 2.352 |
| affect estimate | 0.881 |
| harmony spectrum | 33.674 |
| harmony chroma | 1.012 |
| pitch.bass | 0.201 |
| harmony.key | 0.858 |
| harmony.chord | 7.395 |
| harmony.changeRate | 0.188 |
| harmony.intervals | 0.792 |
| harmony.consonance | 0.226 |
| harmony.tension | 0.504 |
| pitch.height spectral | 0.258 |
| structure | 0.426 |
| timbre.roughness | 0.275 |
| timbre.sharpness | 0.073 |
| tracker (shared) | 139.719 |
| lens total | 667.898 |
| ast mapping per result | 85.909 |
| ast mapping | 1.833 |
| descriptor mapping per result | 52.656 |
| descriptor mapping | 1.123 |

Lens total corresponds to approximately 3.13% of one core on this Node host. It includes frame construction and profiling overhead. The shared tracker is timed separately. Loudness CPU covers both windows and accent. Harmonicity and richness share the periodicity pass. AST inference adds no passes, and the reported label-mapping cost is amortised at one result per second.

## Interpretation

Errors use clean ground truth. Gain changes therefore increase absolute loudness error by design. A dash indicates missing observations or a parameter requiring annotated audio. Relative errors and accuracy are fractions. The machine-readable report contains case observations and failure categories.

Loudness uses generated mono equivalents of the [EBU Tech 3341](https://tech.ebu.ch/docs/tech/tech3341.pdf) case 1 and 2 levels. Unit tests also generate the periodic short-term and momentary checks from cases 9 and 12. Cases 3–7 specify integrated or multichannel checks outside this mono momentary/short-term suite. Pure-tone centroid and synthetic percussion probes are preliminary checks. Fixed external references, corpus and dataset targets, and expert agreement remain pending.
