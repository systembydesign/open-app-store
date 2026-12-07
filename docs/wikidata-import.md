# Wikidata Catalog Importer

`npm run wikidata:production` imports mobile apps and games (Apple App Store and Google Play Store) from [Wikidata](https://www.wikidata.org/) into Open App Store and enriches existing Open App Store listings with missing mobile store links without creating duplicate records.

## SPARQL Query & Eligibility Criteria

The importer queries `https://query.wikidata.org/sparql` with the descriptive `User-Agent` header `OpenAppStoreWikidataImporter/1.0 (+https://github.com/systembydesign/open-app-store)` using four focused SPARQL queries (an entity allowlist filter, core fields, developer/publisher/license labels, and instance/genre labels) to avoid Blazegraph timeouts.

Items must satisfy:

1. At least one mobile store identifier: Apple App Store ID (`wdt:P3861`) and/or Google Play Store ID (`wdt:P3418`).
2. At least one image: icon (`wdt:P2910`) or logo image (`wdt:P154`), preferring `P2910` when both are present.
3. Instance-of (`wdt:P31/wdt:P279*`) belonging to software (`wd:Q7397`), video game (`wd:Q7889`), website (`wd:Q35127`), or service on Internet (`wd:Q1668024`) — excluding non-software entities such as cities, sports clubs, car brands, or governments that happen to attach an app's store ID.
4. A non-empty English `rdfs:label` that is not merely a Q-ID (`Q12345`).

### Metadata Mapping & Safety

- **Store URLs:**
  - `P3861` (strip optional leading `id`, digits only) -> `https://apps.apple.com/app/id<digits>` (`label: "App Store"`).
  - `P3418` (validated against Android package regex) -> `https://play.google.com/store/apps/details?id=<pkg>` (`label: "Google Play"`).
- **Icons / Logos:** Only `https:` URLs on `commons.wikimedia.org` or `upload.wikimedia.org` with `.png`, `.jpg`, `.jpeg`, `.webp`, or `.svg` extensions are accepted (`http://commons.wikimedia.org/wiki/Special:FilePath/...` is upgraded to `https://`). Non-image formats (`.pdf`, `.tiff`, `.ogg`, etc.) are rejected.
- **Pricing:** Always `"unknown"`.
- **Open Source:** `isOpenSource` is `true` only when **both** a valid `https:` repository URL (`wdt:P1324`) and a recognized open-source license (`wdt:P275`) are present; otherwise `false`.
- **Categories:** Games (`wdt:P31` / `wdt:P136`) map to `"games"`; other software maps to `APP_CATEGORIES` with `"other"` fallback.
- **Screenshots:** `[]`.

## External Image Linking & Attribution

Icons and logos are linked directly at their Wikimedia Commons URLs. The application never downloads, proxies, caches, or hosts image files or app binaries.

- Structured metadata sourced from Wikidata is CC0.
- External linking to Wikimedia Commons does **not** establish reuse rights or claim that images are rights-cleared.
- Attribution is rendered **only on the app detail page** (`/apps/[slug]`), never on catalog cards:
  - `mode: "imported"` shows Wikidata developer attribution (or states it was not supplied), notes it does not verify ownership, links to the Wikidata item, and notes Wikimedia Commons external linking does not grant reuse rights.
  - `mode: "enriched"` shows a short note listing the store link(s) matched from Wikidata with a link to the Wikidata item.

## Broken-Link Filtering

Before matching or importing, each candidate's links are checked with bounded concurrency (`max 5` concurrent requests), polite backoff on `429`/`503`, timeouts, and SSRF/HTTPS validation across redirects:

- If `iconUrl` returns a broken status (`4xx`/`404`/`410`), transient failure after retries, SSRF block, or non-image `Content-Type`, the candidate is excluded.
- If a store link (`ios` or `android`) returns `404`/`410` or fails verification (`429`/`5xx`/timeout), that platform link is dropped; if no working `ios` or `android` link remains, the candidate is excluded.
- If `websiteUrl` or `repoUrl` is broken or unverified, it is dropped to `null` (and `isOpenSource` becomes `false` if `repoUrl` is dropped) without excluding the app.
- The dry-run report distinguishes confirmed broken (`404`/`410`) from transient/rate-limited (`429`/`5xx`/timeout) outcomes.

## 3-Tier Cross-Platform Matching & Write Guarantees

Existing `apps` documents are matched in strict priority order:

1. **Tier 1 — Exact Identifier Match (auto-enrich):**
   - `wikidata.qid` matches existing `doc.wikidata?.qid`
   - `P3418` matches `doc.fdroid?.packageId` or package ID parsed from `doc.platforms?.android?.url`
   - `P3861` matches App Store ID parsed from `doc.platforms?.ios?.url`
   - `P9117` (F-Droid ID) matches `doc.fdroid?.packageId` or `doc.platforms?.android?.url`
2. **Tier 2 — Exact Normalized URL / Domain Match (auto-enrich if unique):**
   - Normalized `repoUrl` matches `doc.repoUrl`
   - Normalized app-specific `websiteUrl` matches `doc.websiteUrl`, `doc.ownerVerifiedDomain`, `doc.platforms?.pwa?.url`, or `doc.platforms?.web?.url` (ignoring shared/generic hosts such as `github.com`, `google.com`, `apple.com`, `wikipedia.org`, social networks, etc.)
   - Conflicting store IDs (both records specify Android package IDs or Apple App Store IDs and they differ) block Tier 2/3 matching so sibling products from the same vendor (e.g., `Ente Auth` vs `ente Photos`, `Element X` vs `Element`, `Tor VPN` vs `Tor Browser`) never merge.
   - Bare root-domain `websiteUrl` matches (no path) without conflicting store IDs require meaningful name overlap to auto-enrich; otherwise they are routed to `manualReviewMatches`.
   - Multiple matches are classified as `ambiguousMatches` and never auto-merged.
3. **Tier 3 — Normalized Name Match (guardrailed):**
   - **Name + Developer match** (single confirmed match) -> auto-enrich.
   - **Name-only match** (no Tier 1, Tier 2, or developer confirmation) -> never auto-merged and never duplicated; recorded in `manualReviewMatches`.

### Transactional Write Rules

- **Enrichments** run inside per-app Firestore transactions and **only add missing `platforms.ios` / `platforms.android` links**, write/merge `wikidata` (`mode: "enriched"`), and update `updatedAt`. Existing platform links (such as F-Droid `android` links), listing copy, icons, `fdroid`, `ownerId`, and verification fields are never overwritten.
- **Creates** use deterministic IDs (`wikidata-<qid>`), collision-safe unique slugs, server-only `slugs/<slug>` reservations, `status: "approved"`, `featured: false`, `ownerId: "system-wikidata-import"`, `importedFrom: "wikidata"`, and `wikidata.mode: "imported"`.
- In `firebase/firestore.rules`, `'wikidata'` is server-controlled and immutable for non-admin clients alongside `'fdroid'`.

## Dry-Run & Apply Guardrails

By default, `npm run wikidata:production` runs in **read-only dry-run** mode and writes the full audit report to `.local/wikidata-dry-run.json`:

```sh
# Dry-run (read-only; connects read-only to Firestore if FIREBASE_PROJECT_ID is configured)
FIREBASE_PROJECT_ID=<project-id> npm run wikidata:production

# Optional manual match resolution file (JSON mapping QID -> existingAppId or "create")
npm run wikidata:production -- --approve-matches .local/approved-matches.json

# Production apply (explicit confirmation required; rejects demo/emulator projects)
FIREBASE_PROJECT_ID=<project-id> npm run wikidata:production -- --apply --confirm-project "$FIREBASE_PROJECT_ID"
```
