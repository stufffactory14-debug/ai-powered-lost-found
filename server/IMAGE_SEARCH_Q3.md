# Q3 photo retrieval check

## What the existing data tells us

At checkpoint `3fccbb7` the configured image collection contained five vectors of 3072 values. The configured threshold was 0.75. Chroma reported L2, and all 25 returned distances agreed with a local sum of squared coordinate differences within 0.00000012. Five sequential vector queries took 11.54–23.50 ms (median 17.45 ms), excluding collection lookup, MongoDB and embedding generation. No Gemini calls were needed.

Report labels below come from product words in titles. They do not establish physical identity. Distances count each unordered pair of reports once.

| Pair type | Squared L2 |
|---|---|
| Wallet to wallet | 0, 0.454871, 0.454871, 0.457064, 0.503637, 0.503637 |
| Wallet to phone | 0.680915, 0.680915, 0.738791, 0.744792 |

Only two wallet records with indistinguishable vectors and one phone were ACTIVE. Two wallets were RESOLVED. The same owner held all three active reports. Replaying each stored vector with the report owner's exclusion and a final limit of one, the old single candidate window yielded no eligible hits for any query. With six candidate slots both resolved-wallet probes surfaced an eligible active wallet (0.503637 and 0.454871). The other three probes still returned nothing. This replay tested retrieval eligibility by supplying cached vectors directly to the controller. It did not test authentication, uploads or same-object accuracy.

All four cross-product pairs pass 0.75 before eligibility checks. Only two involve two active records, and those share a wallet vector. A lower cutoff might also hide genuine second views. No threshold was fitted to this collection.

## Collect independent photographs

1. From the repository root run `New-Item -ItemType Directory -Force server/image-evaluation-local`. This folder, including its vector cache, is ignored by Git. Do not submit these photos as reports. Use objects you can photograph and send to Gemini without disclosing personal data. Remove cards, identifying tags, readable screens, faces and sensitive metadata.
2. Follow [the manifest](scripts/image-evaluation-manifest.json). Each ID means one specific physical object. Use 12 different objects. Pick similar-looking wallets and phones in each split, such as two distinct dark folded wallets. Note distinguishing details privately. Never reuse the physical object between splits, even under a different filename. Keep categories consistent with the ID prefix.
3. For each ID take three separate camera exposures. Use the ID followed by a hyphen and the view name, for example `wallet-01-reference.jpg`, `wallet-01-angle.jpg`, `wallet-01-close.jpg`. The reference is a full-object listing photo. For angle, change the viewpoint by about 45 degrees and use a different background and light source. For close, physically rotate the object and move the camera to a different distance, framing part of the object out of view. Vary surfaces across categories to avoid learning the background. Keep enough visible detail to identify the object.
4. Save all 36 images directly in the ignored directory as JPEG or PNG, at most 5 MB and 25 megapixels each. Check them side by side. Do not count digitally cropped, rotated, re-encoded or otherwise transformed copies as independent views. The script rejects duplicate bytes, but only a human can verify identity and provenance. Finish and label both splits before scoring. Do not inspect held-out results while choosing a cutoff.
5. The minimum set has six objects in each split. For better coverage add one or more independent example pairs per missing category to the manifest before measuring, up to 12 objects per split. Keep the ID format `category-01`. More objects help distinguish category resemblance from physical identity.

## Run from the repository root

These commands use the existing server dependencies. No database, Chroma server, backend or Cloudinary connection is needed.

```powershell
npm --prefix server run evaluate:image -- calibration
npm --prefix server run evaluate:image -- calibration --embed
npm --prefix server run evaluate:image -- calibration
```

The first command validates both splits and checks for cached vectors. Only `--embed` sends missing images from the selected split to Gemini using the existing server configuration. With the default manifest budget up to 18 logical calls per split. Existing deadline, transient retry and quota handling apply. The program stops on failure. Retry later with the same command to reuse completed entries. The cache key includes the model, dimension and file hash. Never share the cache. Offline runs report pending entries instead of scoring an incomplete dataset.

Compare the calibration grid with 0.75. Consider a lower candidate only if unrelated results and false alarms decrease without a meaningful loss of same-object hits. Check how many individual queries account for the difference. Record one candidate and decision rule before opening the held-out split. If no candidate qualifies, run held-out with the baseline only. The optional value below illustrates syntax, not a recommendation.

```powershell
npm --prefix server run evaluate:image -- held-out
npm --prefix server run evaluate:image -- held-out --embed --threshold=0.60
npm --prefix server run evaluate:image -- held-out --threshold=0.60
```

Omit `--threshold=0.60` from both commands for baseline only. Do not repeatedly tune against the held-out set. Changing the evaluation flag never changes production. Use more independently labelled objects before adopting a new production cutoff.

## Interpret the output

One reference per object forms the split's gallery. The other exposures are queries. The script calculates exact squared L2 locally, sorts by increasing distance and breaks ties by ID. It models an eligible gallery with no owner or location conflicts. It does not measure approximate index recall, browser latency or database filtering. Embedding timings cover fresh calls only. Retrieval timings cover local distance calculation and sorting only.

- Precision@1 counts queries with the correct first identity. Precision@3 uses three fixed slots and can reach only one third with one relevant reference.
- Recall@5 counts queries with the correct identity in five. False-negative rate is its complement. Same-object rate measures passing the cutoff regardless of rank.
- Each query also gets an absent-object trial by removing its true reference from the gallery. False-positive rate counts trials with any remaining hit. Unrelated-in-top-five counts ordinary queries with a different category in five. A different object of the same category is still a negative.
- Distance summaries show sample count, minimum, nearest-rank median, p95 and maximum for positives, all negatives and the same-category negative subset. The two exposures of one object are correlated. This small pilot cannot establish general production precision.
