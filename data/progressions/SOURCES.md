# Chord dataset sources

| Dataset | Licence | Citation | Use in SeeSound |
| --- | --- | --- | --- |
| [McGill Billboard Project v2.0](https://ddmal.ca/research/The_McGill_Billboard_Project_%28Chord_Analysis_Dataset%29/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) for the released annotations and metadata | John Ashley Burgoyne, Jonathan Wild and Ichiro Fujinaga. “An Expert Ground Truth Set for Audio Chord Recognition and Music Analysis.” ISMIR 2011, pp. 633–638. | Train and evaluate on annotations, and redistribute derived counts, triad sequences, titles and artists. The licence covers the annotations and metadata. Also the source of the live chord detector's learned chord-quality and chord-change probabilities (`src/sound/harmony/chordPrior.json`, `npm run build:chord-prior`). |
| [Chordonomicon](https://huggingface.co/datasets/ailsntua/Chordonomicon) | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) for the published data | [Kantarelis et al., “CHORDONOMICON: A Dataset of 666,000 Songs and their Chord Progressions,” arXiv:2410.22046](https://arxiv.org/abs/2410.22046). | Excluded from the app data: the terms restrict use to noncommercial purposes. SeeSound is non-commercial, so `npm run fetch:chord-training` downloads it (pinned, SHA-256 checked) for experiments with the chord prior; `node scripts/build-chord-prior.js --chordonomicon …` can add it. The shipped prior does not use it (see below). |
| [Isophonics Reference Annotations](https://isophonics.net/content/reference-annotations.html) | The original reference annotation page does not specify a licence. [ChoCo's provenance table](https://pmc.ncbi.nlm.nih.gov/articles/PMC10511441/) also records the original licence as unspecified. | [Mauch et al., “OMRAS2 Metadata Project 2009,” ISMIR 2009](https://ismir2009.ismir.net/proceedings/LBD-18.pdf). | Excluded because redistribution permission for the original annotations could not be verified. |

Download the [official complete annotations archive](https://www.dropbox.com/s/2lvny9ves8kns4o/billboard-2.0-salami_chords.tar.gz?dl=1) from the McGill release page and
extract it into `data/progressions/raw/`, leaving the top-level `McGill-Billboard/`
directory intact. The archive used for the report has SHA-256
`a22e32bf24c8a18859ce18427c6501a7a72520185cddd6d882ceb3c61d02ec75`.
The repo ignores the download and extracted annotations. The
generated files contain triads and selected metadata. McGill's original annotations
cover US Billboard chart entries from 1958–1991.

## Additional releases

The [distributed notices](../../public/progression-credits.txt) credit the authors and describe the adaptations.

- [POP909](https://github.com/music-x-lab/POP909-Dataset/tree/d83e6edba6872a704f5d3b8b32f5cb540088dae6), Music X Lab, MIT. Wang et al., [POP909: A Pop-song Dataset for Music Arrangement Generation](https://arxiv.org/abs/2008.07142), ISMIR 2020. Redistribution and adaptation with the MIT notice. Use the song index and audio-derived key and chord labels.
- [MPB Corpus](https://github.com/ProjetoMPB/mpb-corpus/tree/e6dcf1f93e7f013e34e830f9d7f4332fa8e5394e), CC BY 4.0. Almada, de Carvalho and Martins, [The MPB Corpus](https://doi.org/10.5334/tismir.357), 2026. Adapt and redistribute with attribution. Match by composition and credited composer. Other recordings may use different artists or arrangements.
- [ChoCo, RWC-Pop subset](https://github.com/smashub/choco/tree/5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a/partitions/rwc-pop/choco), [CC BY 4.0](https://github.com/smashub/choco/blob/main/LICENSE.md). Cho, chord annotations. de Berardinis et al., [ChoCo](https://doi.org/10.1038/s41597-023-02410-w), 2023. Adapt and redistribute ChoCo JAMS with attribution. The [RWC catalog](https://staff.aist.go.jp/m.goto/RWC-MDB/rwc-mdb-p-j.html) describes 80 Japanese and 20 English originals. ChoCo uses romanized metadata.
- [Hindi Chords](https://github.com/offxronit121/hindi-chords/tree/bd0d1ca0ca6c79fa2ae79208c57ef6d6442a76ee), offxronit121, MIT per the project README. Adapt and redistribute with notice. Only ordered chord events from selected guitar excerpts are retained, with manually supplied singer and title aliases. Partial versions support alignment without negative match checks or model training.
- Excluded [rubato Bollywood](https://github.com/helloparthshah/rubato), helloparthshah, because permissions for the underlying guitar sheets are unclear. Excluded [idol-songs-jp](https://huggingface.co/datasets/imprt/idol-songs-jp), imprt, because its custom use restrictions do not establish general redistribution rights for this use.

After extracting Billboard, run `npm run fetch:progressions` to fetch the additional pinned releases into the ignored raw directory. Then run the build and evaluation commands from the README.

### Other sources reviewed

- [U-FRET](https://www.ufret.jp/kiyaku.php), U-FRET service terms, articles 10 and 12. The published terms reserve content rights and do not establish a licence for redistribution of a bulk chord catalog. Excluded pending permission.
- The [Chordonomicon benchmark repository](https://github.com/spyroskantarelis/chordonomicon) lists Apache 2.0. The separate published data release above carries a noncommercial restriction and supplies IDs in place of readable song and artist names.

### Additional ChoCo partitions

The [pinned ChoCo distribution](https://github.com/smashub/choco/tree/5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a/partitions) explicitly releases the following JAMS annotations under [CC BY 4.0](https://github.com/smashub/choco/blob/5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a/LICENSE.md). SeeSound adapts them into triads, song lookups, loop examples and transition statistics with attribution. Citation for each partition is de Berardinis et al., [ChoCo](https://doi.org/10.1038/s41597-023-02410-w), 2023.

- [Isophonics via ChoCo](https://github.com/smashub/choco/tree/main/partitions/isophonics/choco), C4DM. The separate original release above is excluded.
- [USpop2002 via ChoCo](https://github.com/smashub/choco/tree/main/partitions/uspop2002/choco), Taemin Cho.
- [Robbie Williams via ChoCo](https://github.com/smashub/choco/tree/main/partitions/robbie-williams/choco), Robbie Williams chord annotations.

### Japanese and Hindi song references

- [ChoCo Wikifonia 4466](https://github.com/smashub/choco/blob/5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a/partitions/wikifonia/choco/jams/wikifonia_4466.jams), de Berardinis et al. (2023), [CC BY 4.0](https://github.com/smashub/choco/blob/main/LICENSE.md). Adapt the lead-sheet harmony to triads with attribution. [Kyu Sakamoto’s discography](https://www.manasepro.co.jp/sukiyaki/songs/singlerecord.html) identifies the Japanese and international titles. The score is a reference arrangement.
- [Solaris Studio](https://github.com/SharathK4/Solaris_Studio/tree/31aed6b617c54469c9a8d82d15ee23e2c7140748), Sharath Koppu (2026), [MIT](https://github.com/SharathK4/Solaris_Studio/blob/31aed6b617c54469c9a8d82d15ee23e2c7140748/LICENSE). Adapt the author's measured chord events from the Channa Mereya demo with the MIT notice. Retain only the reduced chord sequence. The release describes this as an excerpt.
- Hindi Chords and POP909 use the licences above. Additional singer spellings and Japanese song links are curated by hand. [Cover references](https://wangqingzi.com/guoyu-riyu-gequ.html) and [Japanese titles](https://xiapi.quotsoft.net/collect/36/362707120/) inform the links. Only the open POP909 arrangements supply chords for these links. A linked cover requires an exact recent match and cannot trigger a mismatch warning.
- [Solaris Studio](https://github.com/SharathK4/Solaris_Studio) and Wikifonia references are used for lookup only. [JSMel](https://zenodo.org/records/20078158) provides public-domain melodies without the required chord charts. [EzChords](https://github.com/aniketjadhav25000/EzChords-react) has a copyright notice without an open redistribution grant. Both are excluded.

### Real-song chord benchmark

`npm run eval:songs` renders 40 s excerpts of the four ChoCo partitions above (Isophonics, USpop2002, RWC-Pop, Robbie Williams; CC BY 4.0) as a synthesized band and scores the live chord detector on them. Songs whose title also appears in McGill Billboard are left out, so the benchmark never tests on songs the chord prior learned from. A stable hash puts about a third of the songs in the `dev` split used for tuning; the rest form the held-out `test` split. Only scores are written to `eval/sound/`; no rendered audio or chart is redistributed.

### Chord prior training data

`npm run fetch:chord-training` then `npm run build:chord-prior` rebuild `src/sound/harmony/chordPrior.json`, the chord-quality and chord-change probabilities the live detector uses. The recipe (`RECIPE` in `scripts/build-chord-prior.js`) mixes one prior per style so that large jazz collections do not dominate a pop-focused detector:

| Group | Weight | Sources |
| --- | ---: | --- |
| Pop | 70 % | McGill Billboard v2.0 (CC0, 890 songs), POP909 (MIT, 909 songs), ChoCo Rock Corpus (200) |
| Lead sheets and folk | 20 % | ChoCo Wikifonia (6,114), Band-in-a-Box internet corpus (4,990), Nottingham (1,002) |
| Jazz | 5 % | ChoCo iReal Pro (35,888), Real Book (2,846), Weimar Jazz Database (456), jazz-corpus (76) |
| Classical | 5 % | ChoCo When in Rome (449), Schubert Winterreise (240) |

All ChoCo partitions come from the [pinned release](https://github.com/smashub/choco/tree/5fe168fd55be5c84512abcfbc4e6f1b1f8f0092a) as its converted Harte annotations, under [CC BY 4.0](https://github.com/smashub/choco/blob/main/LICENSE.md). Left out on purpose: Chordify, Mozart piano sonatas and JAAH (CC BY-NC-SA: share-alike would bind the shipped statistics) and the four partitions the real-song benchmark tests on. Only aggregate probabilities are shipped, about 9 kB; no chart, title or artist from these collections.

### Chord model fine-tuning (candidate, not shipped)

Used by `scripts/chord-model/` and reported in `eval/reports/chord_finetune.md`. No recording is in the repository.

- [GuitarSet](https://zenodo.org/records/3371780), Xi et al. (ISMIR 2018), CC BY 4.0: accompaniment takes and performed chords. Its solo takes are used to measure sheet music practice (`eval/score_guitar_real.mjs`).
- [Schubert Winterreise Dataset v2.1](https://zenodo.org/records/10839767), Weiß et al., CC BY 3.0 for the dataset. Performance HU33 is public domain and was trained on. Performance SC06 (Randall Scarlata and Jeremy Denk, Isabella Stewart Gardner Museum) is CC BY-NC-ND 3.0 in its licence file and was only tested on.
- The four ChoCo partitions of the real-song benchmark above, CC BY 4.0, rendered as a synthesized band.
- [RWC Music Database: Popular Music](https://zenodo.org/records/18656623), Goto et al., CC BY-NC 4.0: 62 recordings tested on, 37 used in the second round.
  [Chord annotations](https://github.com/rwc-music/rwc-annotations), Cho and Bello, CC BY-NC 4.0.

## Sheet music in the app

`public/sheets/` holds ten guitar pieces by Ferdinando Carulli (1770-1841), Fernando Sor (1778-1839), Dionisio Aguado (1784-1849) and Matteo Carcassi (1792-1853). The music is in the public domain. The editions are from [Music for Classical Guitar](https://music4classicalguitar.github.io), unchanged, under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): credit them, share them under the same licence, and do not use them commercially. The credit is in `public/sheets/CREDITS.txt`, which the app links to.
