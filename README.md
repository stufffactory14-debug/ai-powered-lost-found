# Recovery Desk

Recovery Desk is a MERN lost-and-found portfolio project. Report a missing or found object, browse by location, search by description or photo, and manage a return. A possible match still requires human verification.

**Release is on hold.** A historical Atlas credential exposure remains unresolved. The owner declined rotation. This project has not been cleared for public use. Read the [deployment checks and operator instructions](DEPLOYMENT.md) before connecting a hosted service.

## How it works

- React, Vite, Tailwind and Motion provide the workspace. Express verifies JWTs and checks report ownership and claim participation.
- MongoDB holds reports, clarifications, contact consent and handover history. Cloudinary stores uploaded report photos.
- Production supports normal signup, login, report creation and editing, photo uploads, location filters, claims, clarification, contact consent and handover. Sign in to browse and search. Text search uses keyword and typo matching across up to 200 recent active reports in the selected scope. Browse can filter the entire active collection.
- Atlas is the default vector store. For an eligible placement walkthrough, configure `AI_ENABLED=true` and `GEMINI_API_KEY` on the backend. Any signed-in user can opt in per submission. Gemini categorizes new reports and creates 3,072-dimensional text and photo embeddings. Text search combines Atlas matches with keyword and spelling matches.
- Use only non-sensitive object details and object-only photos. Leave the AI checkbox clear to post normally or search by keyword. Use Browse to compare photos manually. See the [provider restrictions and production settings](DEPLOYMENT.md#ai-processing-for-placement-demonstrations) before enabling AI.

## Local setup

Use Node 22.12 or newer on the 22.x line and npm. From the repository root run these PowerShell commands.

```powershell
npm ci
npm ci --prefix server
npm ci --prefix client
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
```

Configure the ignored server file privately for a dedicated **development** database that supports transactions. Supply `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `GEMINI_API_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`. Use a unique random signing secret of at least 32 bytes. Keep local signup off public networks. Never use the historical credential or point development tools at public data. Keep the Gemini key on the server. Set `AI_ENABLED=false` to run without external AI processing.

For an Atlas development database with the [two vector indexes](DEPLOYMENT.md#atlas-migration), run `npm run dev` from the repository root to start the frontend and backend. `npm run dev:atlas` remains an alias. The client opens at http://localhost:5173 and the API health endpoint is http://localhost:5000/api/health. The development client uses the local API by default. Set `VITE_API_BASE_URL` only to change that public address.

For Chroma recovery on Windows, run `npm run dev:chroma` with the existing virtual environment and persistent `server/chroma-data`. Keep that directory private. The stores do not synchronize. Select the same provider in independent maintenance shells. Do not switch stores after writes without reconciliation.

## Verification

```powershell
npm --prefix server run test:deployment
npm --prefix server run test:vector-store
node --test client/test-server-wake.js
npm --prefix client run lint
npm --prefix client run build
git diff --check
```

See the [full safe regression commands](DEPLOYMENT.md#local-release-checks) and [Render and Vercel instructions](DEPLOYMENT.md#deployment-order). Do not run live tests, backfills or vector migration as part of a build.
