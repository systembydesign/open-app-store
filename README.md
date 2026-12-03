# Open App Store

An open-source, editorial-style app store for Progressive Web Apps (PWAs) and cross-platform software (iOS, Android, macOS, Windows, Linux, and Web).

## Stack

- **Framework:** Next.js (App Router) + React + TypeScript
- **Styling:** Tailwind CSS (Editorial Gallery design system with system-aware light & dark themes)
- **Backend:** Firebase (Firestore, Firebase Auth, Firebase Storage) + Firebase Emulator Suite
- **Validation & Testing:** Zod, Vitest, and `@firebase/rules-unit-testing`

## Getting Started

### Prerequisites

- Node.js 22+
- Java 21+ (required for running the local Firebase Emulator Suite)

### Local Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example environment file for emulator-first local development:

   ```bash
   cp .env.example .env.local
   ```

   The default `.env.example` uses the placeholder `demo-open-app-store` project ID so you can develop locally against the Firebase Emulator Suite without creating a cloud Firebase project.

3. Start the Firebase Emulator Suite (Auth, Firestore, Storage, and Emulator UI):

   ```bash
   npm run emulators
   ```

   Emulator UI runs at `http://127.0.0.1:4000`.

4. In a second terminal, start the Next.js development server:

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production Next.js build |
| `npm run start` | Run the production Next.js server |
| `npm run lint` | Run ESLint across the repository |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit tests (`tests/unit`) |
| `npm run test:rules` | Run Firestore & Storage security rules tests against Firebase Emulators |
| `npm run emulators` | Start the local Firebase Emulator Suite |
| `npm run seed:import` | Harvest, enrich, and idempotently seed PWAs into Firestore |

## Catalog Seeding CLI (`seed:import`)

Populate the catalog with verified, freshly enriched PWAs harvested from `pwa.directory`, `pwastore.io`, and `openappstore.openflip.in`:

```bash
# Preview harvested & enriched apps without writing to Firestore (no credentials required)
npm run seed:import -- --dry-run --limit 10

# Seed up to 25 apps from a specific directory source
npm run seed:import -- --source pwa-directory --limit 25 --concurrency 4
```

### Supported Flags

| Flag | Default | Description |
| --- | --- | --- |
| `--dry-run` | `false` | Runs harvesting and live metadata enrichment without writing to Firestore or requiring Firebase credentials |
| `--limit <n>` | none | Caps the number of deduplicated candidate URLs processed |
| `--source <name>` | `all` | Selects one or all directory sources: `pwa-directory`, `pwastore`, `openappstore`, or `all` |
| `--concurrency <n>` | `4` | Concurrent network fetches (`1..10`) |

Re-running `npm run seed:import` is idempotent: existing apps are matched by canonical URL or slug, and manually curated or featured apps (`ownerId !== "system-seeder"` or `featured === true`) are never overwritten.

## Ownership claims and policies

`importedFrom` remains the provenance signal for existing catalog imports. The UI treats a record with `importedFrom` and no server-written `ownerVerifiedAt` as imported and owner-unverified; it displays the recorded source. A successful claim sets `ownerVerifiedAt` and `ownerVerifiedDomain`. Existing records need no bulk migration and no production data is rewritten. `ownerId` changes only in the server verification transaction after a one-time DNS TXT proof for the exact hostname already linked by the listing. Claim request collections and per-user rate-limit records are server-only under the Firestore default-deny rule.

The developer portal also lets a verified owner record a correction or removal request for review; administrators review private requests in the moderation area. PWA technical checks are separate from ownership labels and do not certify security. Read the [Terms of Service](/terms), [Privacy Policy](/privacy), and [IP, Content and Takedown Policy](/ip-policy). These policies do not grant rights from source catalogs or app publishers. Before production launch, fill the clearly marked operator identity/contact, jurisdiction, resource-region, log-retention, and privacy-retention decisions in those pages.

## Project Structure

- `src/app/` — Next.js App Router layouts, pages, and Editorial Gallery global tokens
- `src/components/` — Reusable layout shell (`SiteHeader`, `SiteFooter`) and theme switcher (`ThemeProvider`, `ThemeToggle`)
- `src/lib/firebase/` — Client SDK (`client.ts`) and Admin SDK (`admin.ts`) with automatic emulator support
- `src/types/` — Core domain TypeScript types and Zod schemas (`apps`, `users`, `favoriteLists`, `reviews`)
- `firestore.rules` & `storage.rules` — Firebase security rules
- `tests/unit/` & `tests/rules/` — Unit tests and Firebase Emulator security rules tests

## License

GNU Affero General Public License v3.0 (`AGPL-3.0-only`) — see [LICENSE](./LICENSE).
