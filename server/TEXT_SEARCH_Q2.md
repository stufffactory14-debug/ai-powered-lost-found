# Q2 text search evaluation

Use the [original labels and scoring instructions](INDEX_COVERAGE.md#repeat-the-28-query-benchmark). Keep these two sets separate. This is a regression check on one small local collection. It measures report relevance, not whether two people own the same object.

## Conditions

- At `b403b6f`, the coverage diagnostic found 9/9 valid ACTIVE text vectors and 3/3 valid ACTIVE image vectors. Five inactive text vectors remained in Chroma. The evaluation checked the corpus size (17), target aliases, active statuses and product words. This does not establish byte-for-byte identity with the older snapshot.
- The post-Q1 and Q2 runs used the real search controller, MongoDB and Chroma. The evaluator embedded 44 unique queries in one Gemini batch and held the 3072-dimensional vectors in memory. It supplied cached vectors to the controller, first with the original merge and then with the revised merge. Both runs used All Locations, no category and `limit=5`. No writes, item re-embedding or scoring of degraded responses.
- To repeat a paired comparison, keep an in-memory map keyed by the exact query, batch only the query strings once, and validate the response count and each vector. In the evaluation process only, inject the cached lookup before loading each controller. Record ranked aliases and elapsed controller time, never credentials, report bodies or vectors. For a simpler manual check use the linked browser procedure, which consumes fresh quota and includes network and embedding time.

## Original set

18 positives, 7 negatives, 3 exploratory. Precision@3 always uses three slots per positive. The pre-Q1 row comes from the recorded evaluation. The old incomplete index was not recreated.

| Hybrid search | P@1 | P@3 | Recall@5 | MRR | False positives | Misses |
|---|---:|---:|---:|---:|---:|---:|
| Pre-Q1 | 83.33% | 38.89% | 83.33% | 0.833 | 2/7 | 3/18 |
| Post-Q1 | 83.33% | 38.89% | 83.33% | 0.833 | 4/7 | 3/18 |
| Q2 | 83.33% | 38.89% | 83.33% | 0.833 | 3/7 | 3/18 |

The pre-Q2 lexical matcher accepted `battle` as a substitution for `bottle` even though the nearest vector was at 0.9315. Q2 no longer returns that lexical hit. The remaining negative queries each had just one eligible semantic result. A ranking penalty cannot remove the sole candidate.

| Query | Returned report | Distance |
|---|---|---:|
| black bag | R15 | 0.7270 |
| brown leather wallet | R15 | 0.7494 |
| blue school bag | R11 | 0.7111 |

The nearest relevant reports for `water container` (0.7824), `mobile handset` (0.8772) and `मेरा काला फोन खो गया` (0.7796) remained beyond 0.75 without a lexical match. Across positives, both versions returned nine off-target results in 30 slots filled. The two long descriptions accounted for eight of them. The exploratory `purse` query broadened from three wallets to those wallets followed by R11 and R7. This is a potential loss of precision outside the scored set.

## Additional holdout

These labels were chosen before editing. Results were first inspected after the ranking rules were set. Reuse as regression examples, not as a new independent test set for future tuning.

| Query | Relevant reports | Post-Q1 and Q2 |
|---|---|---|
| Samsung phone | R10 | All relevant retrieved, first relevant at 1 |
| water botttle | R9 | All relevant retrieved, first relevant at 1 |
| a school satchel | R11 | All relevant retrieved, first relevant at 1 |
| black walet | R13, R14, R15 | All relevant retrieved, first relevant at 1 |
| my mobile phone | R10 | All relevant retrieved, first relevant at 1 |
| library wallet | R13, R14, R15 | All relevant retrieved, first relevant at 1 |
| पानी की नीली बोतल | R9 | Miss |
| bag for class | R11 | Miss |
| a blue drinking flask | R9 | Miss |
| black phne | R10 | All relevant retrieved, first relevant at 1 |
| yellow backpack | None | Empty |
| green water bottle | None | Empty |
| wallop | None | Empty |
| red telephone | None | Empty |
| cooking pot | None | Empty |
| table lamp | None | Empty |

For both versions, P@1 and Recall@5 were 70%, P@3 was 11/30 (36.67%), MRR was 0.700, false positives were 0/6 and misses were 3/10. No scored query lost a relevant hit in either set. The holdout uses the same items and cannot establish generalization to a larger catalog.

## Cost and timing

The single evaluation embedding batch took 2,078 ms. Production still performs one logical embedding lookup per query, subject to the existing retry policy. No generated vectors were persisted. With cached embeddings the 28-query controller median/p95 was 142.6/180.1 ms before edits and 134.6/162.5 ms after. A repeat of the original Q1 controller in the same process measured 130.3/151.2 ms. Variation exceeds the observed median difference. These are nearest-rank timings, excluding HTTP transport and embedding generation.

Inactive records occupied 44 of 140 initial neighbor slots. Across three paired passes of the same 28 queries, alternating which window ran first, Chroma-only median latency for 5 versus 10 neighbors was 11.46 vs 12.27 ms, 12.29 vs 12.76 ms and 10.78 vs 11.34 ms. The respective p95 pairs were 26.94 vs 101.58 ms, 50.33 vs 27.64 ms and 16.69 vs 15.25 ms. The additional candidates recovered no new labelled positives at limit 5 on this snapshot. An isolated location regression test verifies recovery at limit 1 behind four ineligible hits. A bounded window can still be exhausted.

For an offline check, run `npm --prefix server run test:item-text-matching` and `npm --prefix server run test:item-location-discovery`. The latter simulates provider failures and stale matches without touching real records.
