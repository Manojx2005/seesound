
from datasets import load_dataset, Audio

print("Loading GTZAN...")

dataset = load_dataset(
    "ParitKansal/marsyas-gtzan",
    split="train"
)

# Disable automatic audio decoding
dataset = dataset.cast_column(
    "audio",
    Audio(decode=False)
)

print("\nSUCCESS!")
print("Total clips:", len(dataset))

print("\nColumns:")
print(dataset.column_names)

print("\nGenres:")
genres = dataset.features["genre"].names
print(genres)

print("\nFirst 10 samples:")

for i in range(10):
    sample = dataset[i]

    print(
        i,
        sample["audio"]["path"],
        genres[sample["genre"]]
    )
