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

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/systembydesign/open-app-store.git
   cd open-app-store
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

### Podman development container

Install [Podman](https://podman.io/docs/installation) and start its Linux machine. On Apple Silicon macOS, for example, run `brew install podman`, `podman machine init`, and `podman machine start`. Intel Macs require the Podman 5.x line because Podman 6 no longer supports them; see the Podman installation instructions for an appropriate installer. With the machine running, from the repository root:

```bash
./dev-container/dev.sh up
./dev-container/dev.sh logs
```

The first run builds the image and installs dependencies; emulator binaries are downloaded on first use. Wait for both Next.js and the emulators to be ready. Dependencies are reinstalled when the lockfile changes. Open <http://localhost:23000> and the emulator UI at <http://localhost:24000>. Source files are mounted live; edits are reflected by the development server. Use `./dev-container/dev.sh shell` for a shell with the demo emulator environment, and `./dev-container/dev.sh down` to stop. If changes are not picked up on your filesystem, restart the container.

This setup uses the `demo-open-app-store` project and empty, temporary emulator data; stopping the container discards it. Ports are published only on localhost. The container uses its own ports (app 23000, emulator UI 24000, Firestore 28080, Auth 29099, Storage 29199, plus 24400, 24500 and 29150 for the emulator hub, logs and UI), so it can run alongside a local setup or other projects on the standard Firebase ports; the local setup without the container is unchanged. The image contains no cloud credentials; the checkout is mounted into the container, so keep secrets out of it. Because Next.js automatically loads local environment files, the container refuses to start if `.env`, `.env.local`, `.env.development`, or `.env.development.local` exists in the checkout; temporarily rename these files first. The named dependency and build-cache volumes persist across restarts; remove them with `podman volume rm open-app-store-node-modules open-app-store-next open-app-store-emulator-cache` when no longer needed. For security rules tests, use the standard local commands in [CONTRIBUTING.md](./CONTRIBUTING.md); they use the standard ports, so the container can keep running.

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
| `npm run data:check` | Report listing, slug, rating, and review inconsistencies; writes nothing unless `-- --apply` is passed (uses real credentials unless the emulator variables are set) |
| `npm run seed:import` | Disabled; exits without harvesting or writing catalog records |
| `npm run admin:set` | Grant or revoke the admin claim for a Firebase Auth user (`-- --email <email>` or `-- --uid <uid>`, optional `--revoke`) |

## Moderation integrity

Changing a public field of an approved listing returns it to review, and changing its name or a link removes owner verification. Uploaded images cannot be replaced by their owner. Approval reserves the slug in the server-only `slugs` collection. Reviews and ratings are read and written only through the server, which never sends account IDs to visitors; public pages receive a listed subset of each app's fields.

## Abuse limits

Owners upload images under 50 fixed names per app folder, and folders cannot be listed. PWA lookups and review changes are rate limited per account. The PWA parser connects only to public addresses on ports 80 and 443.

## Catalog imports

The `seed:import` command is disabled and exits without harvesting or writing catalog records. Do not use the seeder to add listings; existing listings and their internal provenance are left unchanged.

An explicitly authorized, local-only [50-app F-Droid pilot](docs/fdroid-pilot.md) has its own `fdroid:pilot` command and isolated demo emulator. It cannot write to cloud Firestore. The owner has directed the pilot to import available listing metadata and link images from F-Droid; this decision and external linking do not establish reuse rights for any particular material.

## Ownership claims and policies

`importedFrom` remains an internal provenance signal for existing listings. Public cards and details show only “Owner unverified” until a domain-control claim succeeds; source provenance does not determine the claim state. A successful claim sets `ownerVerifiedAt` and `ownerVerifiedDomain`. Existing records need no bulk migration and no production data is rewritten. `ownerId` changes only in the server verification transaction after a one-time DNS TXT proof for the exact hostname already linked by the listing. Claim request collections and per-user rate-limit records are server-only under the Firestore default-deny rule.

The developer portal also lets a verified owner record a correction or removal request for review; administrators review private requests in the moderation area. PWA technical checks are separate from ownership labels and do not certify security. The app serves a Terms of Service (`/terms`), Privacy Policy (`/privacy`), and IP, Content and Takedown Policy (`/ip-policy`); their sources are in [`src/app/terms`](./src/app/terms/page.tsx), [`src/app/privacy`](./src/app/privacy/page.tsx), and [`src/app/ip-policy`](./src/app/ip-policy/page.tsx). These policies do not grant rights from source catalogs or app publishers. The operator contact email is info@systembydesign.se. The Privacy Policy lists the deployed resource regions and Cloud Logging retention periods; a retention period for user data (profiles, reviews, claims, requests, uploads) has not been defined yet.

## Project Structure

- `src/app/` — Next.js App Router layouts, pages, and Editorial Gallery global tokens
- `src/components/` — Reusable layout shell (`SiteHeader`, `SiteFooter`) and theme switcher (`ThemeProvider`, `ThemeToggle`)
- `src/lib/firebase/` — Client SDK (`client.ts`) and Admin SDK (`admin.ts`) with automatic emulator support
- `src/types/` — Core domain TypeScript types and Zod schemas (`apps`, `users`, `favoriteLists`, `reviews`)
- `firebase/` — Firebase security rules (`firestore.rules`, `storage.rules`), Firestore indexes (`firestore.indexes.json`) and the emulator-only configs used by the Podman environment (`firebase.dev-container.json`) and the local F-Droid pilot (`firebase.pilot.json`)
- `tests/unit/` & `tests/rules/` — Unit tests and Firebase Emulator security rules tests

## Contributing and security

See [CONTRIBUTING.md](./CONTRIBUTING.md) for a step-by-step guide to contributing, testing, and opening a pull request. Report security vulnerabilities privately as described in [SECURITY.md](./SECURITY.md).

## License

GNU Affero General Public License v3.0 (`AGPL-3.0-only`) — see [LICENSE](./LICENSE).
