# Recovery Desk deployment runbook

**Release hold.** A MongoDB credential appeared in `server/.env.example` in commit `fd76c9e`. The owner declined rotation. Its revocation has not been established. Treat the credential as compromised. Do not reuse it, publish it, or assume that a separate database on the same cluster protects against a broadly privileged credential. No credentials or Git history were changed. Review credential scope, reuse and access logs. Revocation and replacement remain the recommended remediation under [GitHub's guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository). Until the target is demonstrably isolated from that access, keep the walkthrough local. There is no deployment or security sign-off.

The owner confirmed 14 visible text vectors and 5 visible image vectors on Atlas M0, both indexes READY and queryable, with no conflicts, invalid vectors or stale revisions. This is migration evidence only. Review historical report visibility before opening registration. **Do not rerun migration on deployment.**

## Before connecting a host

1. Use a production database isolated from the exposed credential. Verify that historical content and Cloudinary delivery URLs are appropriate for registered users to see. Keep development data and scripts separate. Review access to previous test accounts before enabling public registration.
2. Restrict the [Atlas database user](https://www.mongodb.com/docs/atlas/tutorial/create-mongodb-user-for-cluster/) to the production database and cluster. Use database-scoped `readWrite` and verify the app can list both search indexes. Keep cluster administration and index setup with the operator. Use TLS, a database name in the URI, and [IP restrictions](https://www.mongodb.com/docs/atlas/security/ip-access-list/). No unrestricted network entry.
3. Keep the [Vercel Hobby project personal and non-commercial](https://vercel.com/legal/terms). Check [Cloudinary Free](https://cloudinary.com/pricing) quotas and image visibility. Delivery URLs can be public. Keep sensitive details out of publicly visible report content.
4. Set `NODE_ENV=production` for the API and any maintenance commands against public data. Remove obsolete `DEMO_USER_IDS` and `DEMO_IMAGE_SHA256` settings. Use the same AI settings in the server and authorized maintenance shells. Keep development, live AI diagnostics and migration scripts away from public submissions.
5. Registration and login use regular email and password validation. A valid JWT is required for production data routes. Existing ownership checks, private verification answers, mutual contact consent and receipt permissions apply. Registration does not verify control of an email address.

### AI processing for placement demonstrations

1. Check the [Gemini terms](https://ai.google.dev/gemini-api/terms) and [supported regions](https://ai.google.dev/gemini-api/docs/available-regions) for the operator, hosting region and audience. Use the unpaid integration for eligible adult professional demonstrations. Google restricts API use to professional or business purposes, prohibits clients directed at or likely to be used by minors, and requires paid service for clients made available in the EEA, Switzerland or UK. Unpaid inputs and outputs can be reviewed and used for product improvement. Personal, sensitive and confidential inputs are prohibited.
2. In Google AI Studio, select a free project and check the [free quota](https://ai.google.dev/gemini-api/docs/pricing) for `gemini-3.8-flash` and `gemini-embedding-2`. Create a project key and store it only in Render. Set `AI_ENABLED=true` there. Verify both existing `recovery_vector` indexes on `text_vectors` and `image_vectors` are READY in the target database.
3. Any newly registered user can select the AI checkbox for an eligible report, description or object photo. Use synthetic examples for interviews. The confirmation applies to that content. Changing text or a photo resets the checkbox. When editing, only changed content is re-embedded. Existing unconfirmed reports are never automatically enrolled on a hosted retry.
4. Hosted requests require `aiConfirmed=true` for AI processing. Report creation uses the title and description for categorization and text embeddings. Text search sends the description query. Photos are decoded, oriented, resized if needed and re-encoded without metadata before Gemini processing. Cloudinary stores the uploaded report photo. No account fields, structured locations, claim messages, verification questions, answers or contact records are included in Gemini requests.
5. The backend skips common sensitive text patterns and document reports. Screening cannot reliably detect every name, address, language or private detail visible in pixels. Users can also mislabel submissions. The application does not verify age, geography or purpose. Open signup and a checkbox alone cannot ensure compliance. For an unrestricted consumer audience or uncertain eligibility, set `AI_ENABLED=false` and use an eligible supervised walkthrough for AI.
6. Production defaults to AI off when the flag or key is absent. Local development retains its existing key-based workflow if the flag is omitted. With AI off, ineligible inputs or no confirmation, users can save reports with a manual category and browse photos. Text search falls back to keyword and typo matching over the latest 200 active reports in scope. A photo request without confirmation receives 400 when enabled. An unavailable photo matcher returns 503 with a description-search alternative. Intentional skips use `SKIPPED` and consume no indexing attempts. Provider failures retain the existing bounded recovery mechanism.

## Production environment

Set these in the hosting dashboards. Never upload a local environment file.

| Host | Variable | Setting |
|---|---|---|
| Render | `NODE_ENV` | `production` required |
| Render | `NODE_VERSION` | `22.x` with a current patch at least 22.12, see [Node version](https://render.com/docs/node-version) |
| Render | `VECTOR_STORE_PROVIDER` | Explicitly set `atlas`, also the production default |
| Render | `MONGODB_URI` | Private TLS URI for the production database |
| Render | `CORS_ORIGINS` | Exact HTTPS production frontend origin without a path, no wildcard or preview patterns |
| Render | `JWT_SECRET`, `JWT_EXPIRES_IN` | Private unique random signing key of at least 32 bytes and a short lifetime such as `1h` |
| Render | `AI_ENABLED` | `true` for eligible AI use, `false` for local matching only |
| Render | `GEMINI_API_KEY` | Server-only Google AI Studio key for the free project |
| Render | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Backend settings for report photos |
| Vercel | `VITE_API_BASE_URL` | Public `https://<service>.onrender.com/api` in Production at build time |

Render supplies `RENDER` and `PORT`. Do not set Chroma variables in production. Vercel supplies `VERCEL`. Enable automatic system variables. [Vite exposes VITE_ variables in the bundle](https://vite.dev/guide/env-and-mode), so never put credentials there.

Leave `TRUSTED_PROXY_ADDRESSES` unset until the actual trusted inbound IPs/CIDRs and header rewriting are confirmed. Never trust arbitrary forwarded IPs or use Render outbound ranges here. Until verified, clients can share a rate limit and Express might not recognize HTTPS for HSTS. See [Express proxy guidance](https://expressjs.com/en/guide/behind-proxies/).

Additional optional backend settings with existing defaults are `GEMINI_TIMEOUT_MS`, `GEMINI_CATEGORIZATION_MODEL`, `ATLAS_VECTOR_TIMEOUT_MS`, `ITEM_INDEX_MAX_RETRIES`, `SEMANTIC_SEARCH_DEFAULT_LIMIT`, `SEMANTIC_SEARCH_MAX_LIMIT`, `SEMANTIC_SEARCH_MAX_QUERY_LENGTH`, `SEMANTIC_SEARCH_MAX_DISTANCE`, `IMAGE_SEARCH_DEFAULT_LIMIT`, `IMAGE_SEARCH_MAX_LIMIT`, `IMAGE_SEARCH_MAX_DISTANCE`, `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_SIGNUP_MAX`, `RATE_LIMIT_TEXT_SEARCH_MAX`, `RATE_LIMIT_IMAGE_SEARCH_MAX`, `RATE_LIMIT_ITEM_CREATE_MAX` and `RATE_LIMIT_ITEM_EDIT_MAX`. Keep the validated model and distance settings.

## Deployment order

Follow these steps only after the release gates above and separate deployment approval.

1. Review all changes including untracked Atlas adapter, migration scripts, production AI policy and frontend files. Ensure the reviewed revision is available in the connected Git repository before importing. Never include secrets, Chroma files or dependencies. Choose a stable Vercel project hostname for CORS in advance.
2. In Render choose **New → Web Service** and connect that repository and approved branch. Select Node, an eligible region close to Atlas and **Free**. Set Root Directory to `server`, Build Command to `npm ci --omit=dev`, Start Command to `npm start`, and Health Check Path to `/api/health`. Disable auto-deploy for controlled releases. Set the Render variables above. Do not use the repository root launcher.
3. Create the service. Under **Connect → Outbound**, copy the [service's outbound IP ranges](https://render.com/docs/outbound-ip-addresses) into Atlas Network Access. Restrict other access to approved operators. These ranges can be shared by services. If initial boot failed before the IPs were added, wait for network access to update and manually deploy the same revision. No Python, Chroma daemon, shell script, disk or migration command is needed. The [web service](https://render.com/docs/web-services) binds to `0.0.0.0` on Render's port after MongoDB connects.
4. Open `https://<service>.onrender.com/api/health`. Expect HTTP 200 and JSON with `success: true`. This is [liveness](https://render.com/docs/health-checks), not a test of index availability or provider quotas. Anonymous `/api/items` must return 401. Do not print tokens or database URIs when troubleshooting.
5. In Vercel choose **Add New → Project**, import the same revision into the personal Hobby project and select the agreed name. Set Root Directory to `client`, framework **Vite**, [Node 22.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), Install Command `npm ci`, Build Command `npm run build`, Output Directory `dist`. Set the Production API URL above. Deploy only on approval. If the assigned origin differs, update Render's `CORS_ORIGINS` to that exact origin and restart. Rebuild the client after any API URL change. No secrets or API proxy belong on Vercel.
6. Verify [filesystem-first SPA rewrites](https://vercel.com/docs/project-configuration/vercel-json#rewrites) using [client/vercel.json](client/vercel.json). Refresh `/dashboard`, `/search?tab=image`, `/my-items`, `/my-claims`, `/claims-received` and a real fixture detail path. Signed-out users should reach login. JS and CSS must have correct content types. Verify signup, login, arbitrary descriptions, report photos, keyword searches and rejection of unauthenticated reads even without an Origin header. For an eligible walkthrough, check the AI option on a new synthetic report with a non-identifying object photo. Verify the report is indexed, then use a second newly registered account to search by description and the same photo with confirmation enabled. Image search excludes the uploader. Repeat text search with confirmation off and verify the keyword fallback. Test `AI_ENABLED=false` in a separate rehearsal. Verify a second origin is rejected and check rate-limit separation. In a disposable authorized fixture test both accounts, contact consent and handover.
7. After 15 idle minutes, [Render Free](https://render.com/docs/free) may take about a minute to wake. The production client checks health on first use and after its ten-minute readiness cache expires. Requests share up to two 45-second probes with a two-second gap and visible feedback after 1.5 seconds. A 4xx stops probing. Only valid health JSON opens the gate. **Retry connection** checks health only. The user repeats a blocked action. Verify in DevTools that only one application request is dispatched. If an already-sent write times out, check My Items or claim history before retrying. Free instances share 750 monthly workspace hours plus network and build limits. Stop the service when access is no longer needed.

## Local release checks

Run from the repository root with installed lockfile dependencies. These checks exclude live providers, migration and maintenance writes.

```powershell
$suites = (Get-Content -Raw server/package.json | ConvertFrom-Json).scripts.PSObject.Properties.Name |
  Where-Object { $_ -like "test:*" -and $_ -notmatch '(:real$|^test:(gemini|chroma)$)' }
foreach ($suite in $suites) {
  npm --prefix server run $suite
  if ($LASTEXITCODE) { throw "Failed $suite" }
}
node --test client/test-server-wake.js
npm --prefix client run lint
npm --prefix client run build
foreach ($directory in @(".", "server", "client")) {
  npm --prefix $directory audit
  npm --prefix $directory audit --omit=dev
}
git diff --check
```

## Atlas migration

Reference only for an approved new target or rollback planning. Skip the copy for the migrated database.

[Atlas Vector Search limits](https://www.mongodb.com/docs/vector-search/deployment/compatibility-limitations/) allow three combined search/vector indexes per Free cluster and up to 8,192 dimensions. Check actual remaining slots. [Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) include 0.5 GB for uncompressed BSON and associated indexes across the cluster, 100 operations per second, 500 connections, 10 GB each direction per rolling week and shared resources. Check actual usage and headroom. A 3,072-element float32 payload alone is 12 KiB, while a BSON array of doubles also needs 24 KiB of values plus element names, types and metadata. Do not size from raw float32 bytes alone. Do not assume automatic backups. [Inactive Free clusters pause after 30 days](https://www.mongodb.com/docs/atlas/pause-terminate-cluster/).

### Operator runbook

**No automatic provisioning or dual writes.** Both providers use the same Gemini model and 3,072 dimensions. `VECTOR_STORE_PROVIDER` defaults to `atlas` locally and in production. The Atlas adapter uses the application's database connection, stringified report IDs as unique `_id` values, a numeric `embedding` array, `type`, `category`, optional `stateId`, `cityId`, text `location` and optional per-kind `revision`. Legacy reports retain missing revisions and unknown structured locations. No image bytes, account fields, claim answers or document text are copied.

#### 1. Provision only with owner approval

- In Atlas select the project and **Database → Clusters**. Verify the target is Free and check storage in the cluster metrics. Open **Search & Vector Search** and check all namespaces for two available slots. Avoid upgrades. Use an operator with search index management permissions. The app needs normal database operations and permission to list the two search indexes.
- For rehearsal, use a disposable database with synthetic data only. Keep private embeddings out of public deployments. For an approved private migration the destination is the same database as the source **reports** selected by `MONGODB_URI`. Confirm this independently. Do not select a different database just to create the vectors.
- In **Data Explorer**, create the ordinary collections `text_vectors` and `image_vectors` if absent. Stop on a naming collision until its contents have been reviewed.
- In **Search & Vector Search → Create Search Index**, choose **Vector Search**, JSON Editor and the target collection. Name the index `recovery_vector` on each collection. Use the same [definition](https://www.mongodb.com/docs/vector-search/indexes/vector-search-type/) twice.

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 3072, "similarity": "euclidean" },
    { "type": "filter", "path": "stateId" },
    { "type": "filter", "path": "cityId" },
    { "type": "filter", "path": "category" }
  ]
}
```

Wait for both to be ready. Run these from the repository root. The check requires MongoDB only. It verifies the actual index definitions and probes each stored vector against its current filters. Zero stored documents establishes readiness only. The preview also requires the two existing Chroma collections.

```powershell
npm --prefix server run test:vector-store
npm --prefix server run vectors:check
npm --prefix server run vectors:migrate -- --batch-size=5
```

#### 2. Copy only after separate approval

1. Freeze all writers including report creation, editing, deletion, claim/recovery transitions, backfills, retries and cleanup scripts. Leave Chroma running. Drain pending operations and inspect unresolved cleanup or index failures **before** freezing. Check the source and destination database, vector model provenance and current backup. No shared snapshot spans the two systems.
2. Repeat the preview while frozen. It pages through reports in ID order (default 20 per batch, range 1–50, all batches). Review missing ACTIVE coverage, inactive gaps, stale metadata or revisions, invalid rows, unmatched counts and conflicts. The command copies valid historical vectors too. Missing source vectors are never generated. The destination count is measured before insertion. Exit 2 indicates discrepancies requiring review. Inactive missing vectors alone are informational.
3. Only for an approved private target, replace the placeholder with the exact database name (not a URI). Execution requires both flags, matching database name and compatible indexes. Each record is inserted only if absent. A collision is reported, never overwritten. A provider error may leave a partial copy. Rerun the preview before resuming.

```powershell
npm --prefix server run vectors:migrate -- --batch-size=5 --execute --confirm-db=APPROVED_DATABASE_NAME
npm --prefix server run vectors:migrate -- --batch-size=5
npm --prefix server run vectors:check
```

4. Expect zero newly eligible rows, matching counts and no conflicts. Wait and repeat the check until visible equals total for each kind. It performs one bounded self-query per vector, so keep this operator check for small datasets. More than 100 identical vectors can obscure a self-hit. Search visibility can lag storage and this probe alone cannot prove exact index freshness. A failed visibility check is never a reason to regenerate embeddings.
5. In a separate PowerShell session, with writers still frozen, check primary coverage and run the application for read-only verification. Close the shell afterward to discard its temporary provider choice.

```powershell
$env:VECTOR_STORE_PROVIDER = "atlas"
npm --prefix server run diagnose:index-coverage
npm run dev
```

#### 3. Verify, cut over or roll back

- With AI enabled, Atlas mode uses exact [nearest neighbors](https://www.mongodb.com/docs/vector-search/query/aggregation-stages/vector-search-stage/) with the existing bounded candidate window and category/city/state prefilters. Check availability before each query. Reapply current document metadata and calculate the sum of squared differences in JavaScript to retain [Chroma L2](https://docs.trychroma.com/docs/collections/configure) semantics. Never compare the Atlas score to a distance cutoff. Report status, owner eligibility, index status and revision are still checked against MongoDB. A delayed index can temporarily omit new matches. On an outage, text retains lexical fallback and image matching returns 503.
- Compare the same approved cached query vectors for both stores. Check IDs, squared distances, threshold boundaries, filtered rankings and latency. Use [Q1 labels](server/INDEX_COVERAGE.md), [Q2 text checks](server/TEXT_SEARCH_Q2.md) and [Q3 photo guidance](server/IMAGE_SEARCH_Q3.md). Keep results private. On a disposable fixture verify that moving an item out of a city, replacing/removing a photo, changing a revision, starting handover and deleting the report do not return stale results. Test two users for owner exclusion. A synthetic parity pass does not calibrate photo accuracy.
- On approval, restart **all** application and maintenance processes with `VECTOR_STORE_PROVIDER=atlas`. Production uses `npm start` from `server`. The root `npm run dev` selects Atlas for its child server only. Independent scripts need the same provider setting. Chroma-specific diagnostics and legacy real-provider scripts are for Chroma only. Do not run them as Atlas checks.
- **Rollback before writes** — stop Atlas processes, restore `VECTOR_STORE_PROVIDER=chroma` and the original Chroma connection and collections, then run `npm run dev:chroma` and verify coverage and searches. Retain the original Chroma data privately.
- **After new writes** a provider flip is unsafe. Freeze writes again. Inventory every report and both stores, including deleted IDs, metadata changes, missing images, per-kind revisions, pending jobs and completed cleanups. Reconcile new and changed vectors back from Atlas with a separately reviewed reverse-copy procedure. Resolve orphaned/removed vectors under separate approval. Compare counts, content, revisions and filtered search parity before switching. The supplied command is one-way only. Stay on Atlas if parity cannot be established.

### Isolated compatibility evidence at 550ae14

The preflight used snapshot reads and cluster-wide inventory. A disposable database on the configured Atlas cluster accepted both definitions above. Both became READY and returned an exact self-hit with combined filters. The test database's two collections were removed afterward. At that earlier checkpoint the application database was previewed only.

To reproduce the synthetic comparison, zero-pad the following coordinate prefixes to 3,072 components. Use the same eight fixture IDs in a fresh disposable Atlas database and in-memory Chroma with default L2. Do not add them to application collections.

| ID | Prefix |
|---|---|
| 1 | [1] |
| 2 | [0.875, 0.25] |
| 3 | [0.5, 0.5, 0.5] |
| 4 | [0.75, 0.25] |
| 5 | [0.49, 0.5, 0.5] for text, [0.49, 0.48, 0.5] for image |
| 6 | [0.51, 0.5, 0.5] |
| 7 | [0.7, 0.11] |
| 8 | [-1] |

Use ID 1 as the text query and ID 3 for image, limit 10. Assign Bags, in-01 and sample to all except a different category on 2, city on 4 and state on 7. Compare unfiltered and combined-filter rankings. IDs 1 and 3 are exactly 0.75 apart in squared L2. Both stores agreed on all IDs and the inclusive cutoff.

| Probe | Order | Filtered order | Max absolute difference | First full Atlas result | Atlas warm median / p95 | In-memory Chroma median |
|---|---|---|---:|---:|---:|---:|
| Text | 1 2 7 4 6 3 5 8 | 1 6 3 5 8 | 2.62e-8 or less | 2.24 s | 419 / 1083 ms | 1.21 ms |
| Image | 3 6 5 4 7 2 1 8 | 3 6 5 1 8 | 1.16e-8 or less | 11.71 s | 436 / 444 ms | 1.09 ms |

These are ten sequential warm queries per kind. Atlas includes network and index readiness checks. Chroma used the local in-process Python client. First full result includes polling and request time after the last write acknowledgement. This is a compatibility check, not a production latency target or an image accuracy benchmark.

## Verification without a release

1. With the existing local backend available, run `npm --prefix client run dev`. Use the same browser profile and origin in two tabs. Sign in with a test account. Open My Items and Dashboard. Sign out once. Both protected tabs should show login. Back must not recover private data.
2. Sign in as another test account. Check both tabs and confirm only that account's reports appear. In a disposable local profile, replace the auth entry's token with a dummy invalid string using browser storage tools. Reload My Items. The authenticated 401 should send both protected tabs to login. Never copy a real token into a ticket.
3. For a race test, throttle a request from the invalid session, sign out and sign in as the second test user in the other tab before the 401 arrives. Confirm the new account stays signed in. An incorrect password on the login form must produce an error without a redirect loop.
4. Set the local build shell’s `VITE_API_BASE_URL` to `http://localhost:5000/api` for this isolated local preview only. Run `npm --prefix client run build` then `npm --prefix client run preview -- --port 5173 --strictPort` after stopping only the frontend dev server. Open and refresh `/dashboard`, `/search?tab=image`, `/my-items`, `/my-claims` and an accessible `/items/<id>`. Check the expected view and JS/CSS content types. Signed-out deep links should reach login. Vite preview checks the bundle, not the Vercel edge. Repeat after a separately approved deployment.
