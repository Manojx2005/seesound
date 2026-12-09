# SeeSound synthetic evaluation · 2026-12-09

48000 Hz mono · 77242 hops · 2048-sample capture blocks.

| Parameter | Synthetic metric | Clean | 20 dB SNR | 10 dB SNR | 5 dB SNR | RT60 0.6 s | RT60 1.5 s | RT60 3 s | -30 dB gain | -50 dB gain | Clipping | Phone mic | µs/hop | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| level.rms | Mean absolute dB error | 0.009 | 0.021 | 0.197 | 0.795 | 1.903 | 2.182 | 3.137 | 30.009 | 50.009 | 11.991 | 0.232 | 0.895 | tested |
| rhythm.beat | Beat F1 (±70 ms) | 0.931 | 0.899 | 0.881 | 0.861 | 0.861 | 0.857 | 0.931 | 0.916 | 0.899 | 0.916 | 0.931 | 1164.712 | tested |
| rhythm.tempo | Tempo Acc1 (±4%) | 0.667 | 0.667 | 0.667 | 0.667 | 0.667 | 0.667 | 0.667 | 0.667 | 0.667 | 0.667 | 0.667 | 1164.712 | unverified |
| harmony.chord | Exact triad accuracy | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1164.712 | tested |
| harmony.key | Exact key accuracy on cadences | 1.000 | 1.000 | 1.000 | 1.000 | 0.750 | 0.750 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1164.712 | tested |
| pitch.classes[12] | Correct top pitch classes | 0.976 | 0.976 | 0.976 | 0.976 | 1.000 | 1.000 | 0.952 | 0.976 | 0.976 | 0.976 | 0.976 | 12.079 | tested |
| style.genre | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| level.loudnessMomentary | Mean absolute LU error | 0.007 | 0.073 | 0.572 | 1.562 | 1.919 | 2.203 | 3.156 | 29.993 | 49.993 | 12.007 | 0.216 | 209.723 | tested |
| level.loudnessShortTerm | Mean absolute LU error | 0.007 | 0.060 | 0.526 | 1.480 | 1.919 | 2.192 | 3.132 | 29.993 | 49.993 | 12.007 | 0.216 | 209.723 | tested |
| level.accent | Step recall within 30 ms | 1.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 1.000 | 1.000 | 0.800 | 0.800 | 209.723 | tested |
| timbre.spectralCentroid | Mean relative error | 0.003 | 8.454 | 13.124 | 14.769 | 0.003 | 0.002 | 0.002 | 0.003 | 0.003 | 0.003 | 0.090 | 2.924 | tested |
| timbre.harmonicity | Mean absolute HNR error (dB) | 0.047 | 0.554 | 3.427 | 6.409 | 1.296 | 4.428 | 0.031 | 0.047 | 0.047 | 0.338 | 5.468 | 211.575 | tested |
| timbre.percussiveLoudness | Correlation with synthetic percussion stem ratio | 0.996 | 0.996 | 0.996 | 0.951 | 0.999 | 0.988 | 0.998 | 0.996 | 0.996 | 0.994 | 1.000 | 937.206 | tested |
| timbre.richness | Exact count accuracy | 1.000 | 0.667 | 0.000 | 0.000 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 | 0.000 | 0.000 | 223.344 | tested |
| rhythm.onsetRate | Mean relative rate error | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.170 | 0.854 | 0.000 | 0.000 | 0.000 | 0.000 | 68.542 | tested |
| tuning.offsetCents | Mean absolute tuning error (cents) | 1.167 | 1.193 | 1.104 | 0.971 | 1.238 | 1.652 | 0.794 | 1.167 | 1.167 | 1.167 | 1.129 | 22.797 | tested |
| notes.events | See the note evaluation | — | — | — | — | — | — | — | — | — | — | — | — | separate report |
| notes.name | See the note evaluation | — | — | — | — | — | — | — | — | — | — | — | — | separate report |
| pitch.height | See the note evaluation | — | — | — | — | — | — | — | — | — | — | — | 0.780 | separate report |
| mood.happy | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| mood.sad | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| mood.tender | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| mood.exciting | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| mood.angry | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| mood.scary | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| mood.funny | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.musicalInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.pluckedStringInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.guitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.electricGuitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.bassGuitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.acousticGuitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.steelGuitarSlideGuitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.banjo | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.sitar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.mandolin | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.zither | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.ukulele | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.keyboardMusical | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.piano | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.electricPiano | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.organ | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.electronicOrgan | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.hammondOrgan | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.synthesizer | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.sampler | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.harpsichord | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.percussion | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.drumKit | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.drumMachine | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.drum | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.snareDrum | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.bassDrum | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.timpani | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.tabla | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.cymbal | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.hiHat | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.woodBlock | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.tambourine | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.rattleInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.maraca | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.gong | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.tubularBells | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.malletPercussion | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.marimbaXylophone | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.glockenspiel | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.vibraphone | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.steelpan | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.orchestra | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.brassInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.frenchHorn | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.trumpet | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.trombone | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.bowedStringInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.stringSection | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.violinFiddle | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.cello | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.doubleBass | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.windInstrumentWoodwindInstrument | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.flute | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.saxophone | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.clarinet | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.harp | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.bell | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.churchBell | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.jingleBell | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.tuningFork | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.chime | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.windChime | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.harmonica | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.accordion | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.bagpipes | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.didgeridoo | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.shofar | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.theremin | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| instrument.singingBowl | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| voice.singing | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| voice.male | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| voice.female | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| voice.child | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| voice.choir | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| voice.rap | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| voice.speech | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |
| voice.humming | Requires annotated audio | — | — | — | — | — | — | — | — | — | — | — | 6.580 | unverified |

## CPU

| Operation | µs per hop |
| --- | --- |
| tracker merge | 0.973 |
| level.rms | 0.895 |
| pitch.classes[12] | 12.079 |
| shared | 555.858 |
| loudness | 209.723 |
| periodicity | 200.799 |
| tuning.offsetCents | 22.797 |
| rhythm.onsetRate | 68.542 |
| timbre.spectralCentroid | 2.924 |
| timbre.harmonicity | 10.776 |
| timbre.richness | 22.546 |
| timbre.percussiveLoudness | 937.206 |
| pitch.height spectral | 0.780 |
| tracker (shared) | 1164.712 |
| lens total | 2146.917 |
| ast mapping per result | 308.428 |
| ast mapping | 6.580 |

Lens total corresponds to approximately 10.06% of one core on this Node host. It includes frame construction and profiling overhead. The shared tracker is timed separately. Loudness CPU covers both windows and accent. Harmonicity and richness share the periodicity pass. AST inference adds no passes, and the reported label-mapping cost is amortised at one result per second.

## Interpretation

Errors use clean ground truth. Gain changes therefore increase absolute loudness error by design. A dash indicates missing observations or a parameter requiring annotated audio. Relative errors and accuracy are fractions. The machine-readable report contains case observations and failure categories.

Loudness uses generated mono equivalents of the [EBU Tech 3341](https://tech.ebu.ch/docs/tech/tech3341.pdf) case 1 and 2 levels. Unit tests also generate the periodic short-term and momentary checks from cases 9 and 12. Cases 3–7 specify integrated or multichannel checks outside this mono momentary/short-term suite. Pure-tone centroid and synthetic percussion probes are preliminary checks. Fixed external references, corpus and dataset targets, and expert agreement remain pending.
