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
