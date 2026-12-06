# F-Droid pilot (project item 122)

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

## Per-material content rights gate

No description or artwork may enter an import batch unless `.local/fdroid-rights-clearance.json` contains complete per-package evidence for the name, tagline, description, icon and each selected screenshot. Each entry must link to the applicable permission or terms, include the attribution text to show on the detail page, and record the reviewer and review timestamp. The software license field, fdroiddata's repository license, index presence, and a source URL do not satisfy this gate. This private clearance file is gitignored; do not populate it without checking each material's rights and required credits. With no clearance entry the importer fails closed rather than publishing the material. The current reviewed index has no per-material rights clearance, so no listing content is cleared for publication.

Pricing is `unknown`: this index supplies no explicit pricing model, and a free-software license alone is not pricing evidence. This preserves the pricing behavior added to main in PR #30.

## Protection and removal

All writes are refused unless **both** the exact loopback emulator host and demo project ID match. Import writes use one transaction, `create` only, and match existing document IDs, package IDs and F-Droid source URLs (including Android links without a trailing slash). No existing app is updated, whether claimed, moderated, featured or edited. Newly imported records have zero ratings, no verified-owner fields, and the existing `system-seeder` identity so the established ownership-claim workflow still applies. Source attribution is server-controlled and immutable in client writes; legitimate owner edits retain it.

To remove the pilot, run the same environment-prefixed command with `-- --remove`. It deletes only tracked, byte-equivalent normalized originals. Claimed apps, changed timestamps, ratings and any other edits are preserved and counted for manual review. Other collections and apps are untouched. Keep the snapshot for repeatability; stopping the preview and removing this isolated emulator's export also removes the whole disposable environment. Never delete unrelated emulator or production data.

The emulator exports to `.local/emulators` on graceful exit and imports it on restart. An explicit export was also taken after this pilot import. The local app and emulator terminals are kept open for review. Restart them if the computer or Orca is closed.

## Content rights findings and publication restriction

Checked 2026-12-03 against these primary sources:

- [F-Droid data LICENSE](https://gitlab.com/fdroid/fdroiddata/-/blob/master/LICENSE), also available in the [official GitHub mirror](https://github.com/f-droid/fdroiddata/blob/master/LICENSE): the repository license is GNU AGPL version 3. Distribution of covered material requires preserving license/copyright notices and providing the applicable corresponding source; modified covered material needs modification notices, and network interaction with modified covered software has a source-offer requirement. This repository already carries AGPL-3.0-only and the full license. The preview labels the text conversion and links its code, source listing and license.
- [F-Droid description/graphics documentation](https://f-droid.org/docs/All_About_Descriptions_Graphics_and_Screenshots/): listing content can come from an application's upstream repository; graphics for the main repository come from upstream, and are not generally contributed to fdroiddata. Text has multiple sources and precedence rules. Consequently the fdroiddata repository license is **not evidence of a blanket artwork/description reuse grant for every index entry**.
- [Build Metadata Reference](https://f-droid.org/docs/Build_Metadata_Reference/#License): the per-app `License` field describes the app's license. It does not establish a separate license for screenshots, icons, brands or every piece of descriptive text.
- [GNU AGPL text](https://www.gnu.org/licenses/agpl-3.0.html), notably sections 4–6, 7 and 13, supplies the actual conditions; trademarks and third-party material can have additional restrictions.

The pilot stores and displays declared **software** licenses, source-code links and supplied developer attribution. It does not assert that F-Droid or an upstream author has verified ownership here, or that those licenses independently clear every asset. Remote hosting/hotlinking changes the delivery path and does **not** resolve copyright, trademark, consent or applicable license obligations. No universal grant for these 50 sets of artwork and upstream text was established. Before any public rollout, inspect the selected upstream assets/text and their actual license/notice files, retain required credits and corresponding source where applicable, obtain permission for unclear/excluded material, or omit it. No public catalog data import is enabled by this PR. The local preview is a review artifact, not content-rights clearance.

## Verification

`npm run lint`, `npm run typecheck`, `npm test`, `npm run test:rules`, and `npm run build` cover code, safe conversion/URL rejection, deterministic selection/caps, duplicate detection, idempotency, protection of owner edits on rerun/removal, and server-controlled attribution rules. `npm run test:a11y -- --page <Orca browser page ID>` runs axe WCAG 2.1 AA checks on a local preview tab through Orca. Inspect both Browse and app details, including narrow/mobile layout and actual image loading. The a11y helper temporarily serves the installed axe script and removes it afterward.

The index is HTTPS-fetched and SHA-256-pinned for reproducibility; this pilot does not verify its detached signature or assert release authenticity. It never installs or executes the listed apps. No APK, malware, device-compatibility or offline test is claimed.
