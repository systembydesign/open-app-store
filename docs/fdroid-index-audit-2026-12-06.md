# F-Droid main index eligibility and rights audit

Fetched `https://f-droid.org/repo/index-v2.json` on 2026-12-06. The index's own timestamp is `2026-12-04T20:37:02.837Z`; its SHA-256 is `c5e66a7cb787653bfef2046af588fad652a4e8ff7068525e5e2aaece7b38bfd7`. The response was 76,521,253 bytes and contained 5,094 package records.

Using the main-index-only rule, a package with a release and no anti-feature on its newest release, and `lastUpdated` on or after exactly 24 calendar months before that index timestamp, 3,017 packages passed the internal date/release eligibility filter. This number is not shown to visitors and is not a maintenance, support, freshness or safety claim. The archive index was not requested or read; archive-only listings therefore cannot be selected.

No package had documented item-level rights evidence in the local clearance registry. **0 packages / 0 materials were cleared; 24,210 individual text and image materials were omitted** (eligible entries' non-empty English name, summary and description, safe F-Droid icon URL, and up to six safe English screenshot URLs). This count records content withheld because rights were not established; it is not permission evidence. No index descriptions or image URLs were placed into a public catalog, and no APK or other binary was downloaded, stored or distributed.

The audit used the repository's `auditIndex` function with an empty rights registry. A future review must add item-specific permission/terms evidence and required credits to the private `.local/fdroid-rights-clearance.json` file before any content is eligible for a batch. F-Droid's repository license and an app's software license are not accepted as asset/text clearance.
