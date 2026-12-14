1. Baseline genre eval (AST AudioSet model, first 8 s, 60 clips, 9 families): top-1 family accuracy 68% (41/60), top-3 93% (56/60).
2. Most confused pairs: Pop ↔ Hip hop & R&B (4 clips), Electronic ↔ Ambient (3), Pop ↔ Country & Folk (2).
3. Classical (5/5) and Jazz & Blues (9/10) are strongest; Pop and Ambient got 0/5 top-1 each, though Pop always lands in the top 3.
4. GTZAN clips score 74% top-1 vs 40% for the FMA Electronic/Ambient clips; with 5 clips per family, one clip moves a family by 20 points.
5. Surprise: the model never picked Ambient once, not even for the 5 ambient tracks (3 were called Electronic), and 12 of 60 clips scored below the app's 0.05 "unclear" genre threshold.
