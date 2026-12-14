# Chord dataset sources

| Dataset | Licence | Citation | Use in SeeSound |
| --- | --- | --- | --- |
| [McGill Billboard Project v2.0](https://ddmal.ca/research/The_McGill_Billboard_Project_%28Chord_Analysis_Dataset%29/) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) for the released annotations and metadata | John Ashley Burgoyne, Jonathan Wild and Ichiro Fujinaga. “An Expert Ground Truth Set for Audio Chord Recognition and Music Analysis.” ISMIR 2011, pp. 633–638. | Train and evaluate on annotations, and redistribute derived counts, triad sequences, titles and artists. The licence covers the annotations and metadata. |
| [Chordonomicon](https://huggingface.co/datasets/ailsntua/Chordonomicon) | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) for the published data | [Kantarelis et al., “CHORDONOMICON: A Dataset of 666,000 Songs and their Chord Progressions,” arXiv:2410.22046](https://arxiv.org/abs/2410.22046). | Excluded. The published data terms restrict use to noncommercial purposes. |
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
