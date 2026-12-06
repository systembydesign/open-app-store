# F-Droid pilot (project item 122)

## Production import command

`npm run fdroid:production` is a separate operator command; `fdroid:pilot` remains locked to its local emulator and exactly 50 records. The production command defaults to a read-only dry run and selects every eligible package in the current main index without a fixed count cap. It enforces the strict 24-calendar-month cutoff anchored to the index timestamp. Eligibility also requires a valid package ID, a release in the main index, no anti-features on the newest release, English name/summary/description, declared license, HTTPS source repository, and valid external F-Droid icon and screenshot URLs. The report prints the index timestamp/hash, exact cutoff, full eligible/selected count, every selected package ID, and proposed listing name. The cutoff and selection are operational audit data and must not be surfaced in end-user UI.

The command imports metadata only. Icon and screenshot values remain external F-Droid URLs; the code never requests those URLs or downloads APKs, archives, or other binaries. Production writes are create-only and idempotent: existing document IDs, F-Droid package/source matches, Android URL matches, and URL matches are preserved without updates. Writes are individually transactional, so interruption can be safely retried; a retry skips already-created documents. No rollback deletes production data. If an import must be reversed, an operator must review the audit file and manually remove only documents proven to be created by that run, after checking claims, edits, moderation state, and references.

### Operator steps and verification

1. Use a reviewed checkout and install dependencies with `npm ci`; confirm CI is green and the target project ID with the Firebase administrator.
2. Set `FIREBASE_PROJECT_ID` to the intended production project and configure Firebase Admin credentials through the organization's approved credential mechanism. Do not set `FIRESTORE_EMULATOR_HOST`.
3. Run `npm run fdroid:production` and review the complete dry-run selection, timestamp, hash, and count. Confirm it is the intended project/data set before applying.
4. Apply explicitly with `npm run fdroid:production -- --apply --confirm-project "$FIREBASE_PROJECT_ID"`. The command rejects a missing/mismatched confirmation, emulator target, or demo project. Do not run this command during development or CI.
5. Retain the `.local/fdroid-production-<index-hash>.json` audit report. Verify its created/preserved counts against the dry-run selected count, then read the imported records from the intended project and confirm only metadata and remote image URLs were stored. Confirm existing claimed/edited documents are unchanged.

Prerequisites are a reviewed/approved PR, production project ID, authorized Firebase Admin credentials with read and create permissions on `apps`, and an operator-approved exact dry-run selection. The task implementation does not execute this command against production.

This opt-in pilot imports exactly 50 listings into the **local** `demo-fdroid-pilot` Firebase emulator. It does not import APKs, write production data, or enable recurring imports. The ordinary `seed:import` command remains disabled. The preview is accessible on Hakim's machine at **http://127.0.0.1:3122/browse** while its two Orca terminals remain running. It is not a public deployment.

## Run and inspect

1. `npm ci`
2. Copy `.env.pilot.example` to `.env.local` in an isolated checkout with no production credentials.
3. `npm run emulators:pilot` (requires Java 21+). It uses the pilot-only `firebase/firebase.pilot.json`, which points at the shared rules and indexes in `firebase/`. Firestore is on `127.0.0.1:8182`, Auth on `127.0.0.1:9192`, and its UI on `http://127.0.0.1:4102`.
4. `FIRESTORE_EMULATOR_HOST=127.0.0.1:8182 FIREBASE_PROJECT_ID=demo-fdroid-pilot npm run fdroid:pilot`.
5. `npm run dev -- --hostname 127.0.0.1 --port 3122`.

The importer fetches only the [documented index-v2 JSON](https://f-droid.org/docs/All_our_APIs/), over HTTPS without redirects. `--index-file <path>` supports a previously downloaded index. It never follows APK, archive or source-download links. Images remain external F-Droid PNG/JPEG URLs loaded directly by the browser; this discloses the browser's IP to F-Droid and depends on that host's availability. No image proxy/cache or binary hosting is added.

The first successful selection is pinned in `.local/fdroid-pilot-50-v1.json`. The index timestamp, SHA-256, full selected records, package IDs and source URLs are retained there. The private snapshot and emulator export are gitignored, so third-party descriptions and artwork are not published in the PR. A corresponding server-only `importBatches/fdroid-pilot-50-v1` document pins the selection hash. Reruns reuse the snapshot and never refresh existing records or expand the selection. A different selection with this batch ID is refused atomically.

The selection uses package-ID order within categories and round-robin category order. The main repository index is the only index read, so archive-only packages are excluded. Entries must have an English name/summary/description, declared license, HTTPS source repository, F-Droid icon and screenshot, a release in the main index, an update no earlier than exactly 24 calendar months before the index timestamp, and no anti-feature entries on the newest release. These checks are internal selection logic only and do not support any public freshness, maintenance, support or safety claim. Category mapping is intentionally approximate; original F-Droid categories are also displayed. Missing author names remain null. Source authors never become verified owners.

## Content source, attribution and external images

The owner has directed this pilot to import available app names, descriptions, developer attribution and other listing metadata from F-Droid, and to link icons and screenshots at their existing F-Droid URLs. The detail page links to the F-Droid app listing and labels developer information as supplied by F-Droid; that source attribution never verifies ownership. Browse cards do not show an F-Droid/imported badge. The icon and screenshot URLs are external: the app does not download, proxy, cache, or store those images or any APK/binary.

This import decision does not establish that F-Droid, fdroiddata, or an upstream publisher granted reuse rights for any particular text or image. Linking to a remote image does not itself grant a license or resolve copyright, trademark, consent, attribution, or other applicable obligations. The public UI identifies the source without claiming the content is rights-cleared. The per-app software license is stored as supplied metadata; it is not treated as an asset/text license or as evidence that all listing content is covered.

Pricing is `unknown`: this index supplies no explicit pricing model, and a free-software license alone is not pricing evidence. This preserves the pricing behavior added to main in PR #30.

## Protection and removal

All writes are refused unless **both** the exact loopback emulator host and demo project ID match. Import writes use one transaction, `create` only, and match existing document IDs, package IDs and F-Droid source URLs (including Android links without a trailing slash). No existing app is updated, whether claimed, moderated, featured or edited. Newly imported records have zero ratings, no verified-owner fields, and the existing `system-seeder` identity so the established ownership-claim workflow still applies. Source attribution is server-controlled and immutable in client writes; legitimate owner edits retain it.

To remove the pilot, run the same environment-prefixed command with `-- --remove`. It deletes only tracked, byte-equivalent normalized originals. Claimed apps, changed timestamps, ratings and any other edits are preserved and counted for manual review. Other collections and apps are untouched. Keep the snapshot for repeatability; stopping the preview and removing this isolated emulator's export also removes the whole disposable environment. Never delete unrelated emulator or production data.

The emulator exports to `.local/emulators` on graceful exit and imports it on restart. An explicit export was also taken after this pilot import. The local app and emulator terminals are kept open for review. Restart them if the computer or Orca is closed.

## Content rights findings and owner decision

Checked 2026-12-03 against these primary sources:

- [F-Droid data LICENSE](https://gitlab.com/fdroid/fdroiddata/-/blob/master/LICENSE), also available in the [official GitHub mirror](https://github.com/f-droid/fdroiddata/blob/master/LICENSE): the repository license is GNU AGPL version 3. Distribution of covered material requires preserving license/copyright notices and providing the applicable corresponding source; modified covered material needs modification notices, and network interaction with modified covered software has a source-offer requirement. This repository carries AGPL-3.0-only, but that license does not by itself establish the rights status of F-Droid's upstream listing text and artwork.
- [F-Droid description/graphics documentation](https://f-droid.org/docs/All_About_Descriptions_Graphics_and_Screenshots/): listing content can come from an application's upstream repository; graphics for the main repository come from upstream, and are not generally contributed to fdroiddata. Text has multiple sources and precedence rules. Consequently the fdroiddata repository license is **not evidence of a blanket artwork/description reuse grant for every index entry**.
- [Build Metadata Reference](https://f-droid.org/docs/Build_Metadata_Reference/#License): the per-app `License` field describes the app's license. It does not establish a separate license for screenshots, icons, brands or every piece of descriptive text.
- [GNU AGPL text](https://www.gnu.org/licenses/agpl-3.0.html), notably sections 4–6, 7 and 13, supplies the actual conditions; trademarks and third-party material can have additional restrictions.

The pilot stores and displays declared **software** licenses, source-code links and developer attribution supplied by F-Droid. The content-rights review did not establish item-specific grants for the selected text and artwork. The owner has directed the pilot to import that listing content, with source attribution on detail pages and images linked from F-Droid. This documents the selected product behavior; it is not a finding that those uses are licensed or otherwise rights-cleared. External hosting does not itself grant reuse rights. No public deployment or production import is enabled by this pilot; imported records remain limited to the isolated local emulator.

## Verification

`npm run lint`, `npm run typecheck`, `npm test`, `npm run test:rules`, and `npm run build` cover code, safe conversion/URL rejection, deterministic selection/caps, duplicate detection, idempotency, protection of owner edits on rerun/removal, and server-controlled attribution rules. `npm run test:a11y -- --page <Orca browser page ID>` runs axe WCAG 2.1 AA checks on a local preview tab through Orca. Inspect both Browse and app details, including narrow/mobile layout and actual image loading. The a11y helper temporarily serves the installed axe script and removes it afterward.

The index is HTTPS-fetched and SHA-256-pinned for reproducibility; this pilot does not verify its detached signature or assert release authenticity. It never installs or executes the listed apps. No APK, malware, device-compatibility or offline test is claimed.
