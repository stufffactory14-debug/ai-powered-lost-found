# Index coverage and text benchmark

Run commands from the repository root, with MongoDB and the configured Chroma collections available. The maintenance scripts load the server environment. They disable MongoDB automatic index and collection creation.

## Before any changes

```powershell
npm run diagnose:index-coverage --prefix server
npm run reconcile:legacy-text --prefix server -- --batch-size=5
```

The diagnostic reads 50 vectors at a time. Every active report needs text, and every active report with a nonblank photo URL needs an image vector. A valid vector has 3072 finite numbers, matches the MongoDB revision and has a successful or absent legacy index status. Missing counts absent IDs only. Invalid, stale and blocked counts apply to expected active records and may overlap. Coverage is valid / expected, or null if there are no expected records. Orphans have no corresponding MongoDB report. Inactive reports with vectors are counted separately. This is a point-in-time check across two systems without a shared snapshot. Rerun during a quiet period if reports change during the scan.

Reconciliation defaults to a read-only preview. It scans active reports with no stored text status and skips **every** existing ID, even if the vector requires manual review. The preview counts all candidates, with `selected` capped by the execution budget. No Gemini key is needed for either read-only command.

## Only after approval

```powershell
npm run reconcile:legacy-text --prefix server -- --execute --batch-size=5
npm run diagnose:index-coverage --prefix server
npm run reconcile:legacy-text --prefix server -- --batch-size=5
```

The cap is 1–50 selected reports per invocation, default 5. Execution can stop scanning once that cap is reached. A conflict consumes a slot. The command stops on the first provider failure. Check provider health before repeating anything. Existing PENDING and FAILED operations belong to `retry:item-indexing`, which can also process unrelated image and text work. Review that scope before running it. INSERT_MISSING work retains insert-only behavior on retry. A timed-out write may have reached Chroma, so recovery first checks for an existing vector.

For future drift, add `--include-succeeded` to preview legacy reports plus ACTIVE reports whose stored status says SUCCEEDED but whose text ID is missing. Use that expanded scope only with separate approval. Neither option resets exhausted retry counters. Investigate stale or malformed vectors separately.

## Repeat the 28-query benchmark

Use the same report snapshot as the evaluation at `1d82bdd`. Only run the post-recovery benchmark after approved repairs and a coverage check. Each live query can consume Gemini quota.

1. Check that the original 17 reports, including 9 active reports, are unchanged apart from indexing fields. The original anonymous labels R1–R17 are the one-based positions of **all** reports sorted by `createdAt` descending, then `_id` descending. Map IDs privately to aliases. R9 is the active blue water bottle, R10 the black Samsung phone, R11 the red school bag, and R13–R15 the active black wallet reports. Count reports separately even when photos repeat. If the snapshot differs, verify the labels manually and disclose the changed corpus.
2. Use AI Search → By description → All Locations. Submit each query once, in order, with no category filter. The equivalent request is `GET /api/items/search?q=<URL-encoded query>&limit=5`. Respect rate limits. In the browser Network panel, record only ranked aliases, mode and elapsed milliseconds. Never save raw responses or headers. If a response is degraded, rate-limited or fails, record it separately and rerun later. Do not score an outage as a semantic miss.
3. Compare the returned hybrid order at rank 1, 3 and 5. The original evaluation also took semantic ranks immediately before `mergeTextMatches` and ran the same function with an empty semantic list for the lexical baseline. To repeat those optional breakdowns, use a local debugger at that call in `searchItems` and record the aliases from `rankedItems` and `mergeTextMatches(query, candidates, [], limit)` respectively. Continue the same request. Do not infer pre-merge ranks from distances in the final list. Debugger pauses invalidate latency measurements.
4. For the 18 positive queries, average these per-query values. Precision@1 is 1 for a relevant first result and 0 otherwise. Precision@3 is relevant hits in the first three slots divided by 3, even for shorter responses. Recall@5 is distinct relevant hits in the top five divided by the number of labelled relevant reports. Reciprocal rank is 1 / first relevant rank or 0 on a miss. MRR is its mean. The false-negative query rate is the fraction with no relevant result in five.
5. For the seven negative queries, the false-positive query rate is the fraction returning any result. Exclude the three exploratory queries from all metrics. Report sample sizes. Keep browser latency separate from measurements using cached query embeddings.

| # | Exact query | Relevant reports |
|---|---|---|
| 1 | bottle | R9 |
| 2 | botle | R9 |
| 3 | water container | R9 |
| 4 | blue water bottle | R9 |
| 5 | I left a blue bottle for drinking water near the college library | R9 |
| 6 | wallet | R13, R14, R15 |
| 7 | walet | R13, R14, R15 |
| 8 | black wallet near library | R13, R14, R15 |
| 9 | phone | R10 |
| 10 | fone | R10 |
| 11 | black smartphone | R10 |
| 12 | mobile handset | R10 |
| 13 | red school bag | R11 |
| 14 | bag | R11 |
| 15 | I misplaced a red bag for school books near the college library | R11 |
| 16 | पानी की बोतल | R9 |
| 17 | meri blue bottle kho gayi | R9 |
| 18 | मेरा काला फोन खो गया | R10 |
| 19 | black bag | None |
| 20 | brown leather wallet | None |
| 21 | blue school bag | None |
| 22 | battle | None |
| 23 | purple saxophone | None |
| 24 | refrigerator | None |
| 25 | qzxv plmokn | None |
| 26 | purse | Exploratory |
| 27 | backpack | Exploratory |
| 28 | college bag | Exploratory |

The original hybrid baseline had 15/18 relevant first results, 21/54 relevant top-three slots, mean Recall@5 of 83.3%, MRR of 0.833, 3/18 misses and 2/7 false-positive queries. These labels cover a small local collection, not general product accuracy.
