# Open App Store

An open-source, editorial-style app store for **Progressive Web Apps (PWAs)** and **cross-platform software** — with direct official links, open-source license metadata, and zero store lock-in.

**[Live Catalog](https://open-app-store.web.app)** · **[Contributing](./CONTRIBUTING.md)** · **[Security Policy](./SECURITY.md)** · **[License (AGPL-3.0)](./LICENSE)**

---

## Overview

Open App Store catalogs software across **PWA, Web, iOS, Android, macOS, Windows, and Linux** in a clean, distraction-free gallery. Instead of acting as a gatekeeping binary distributor, every listing links directly to official releases, web apps, repositories, and platform stores, while helping users install Progressive Web Apps right from their browser.

## Features

- **Editorial Storefront (`/`):** Highlights a featured gallery slider, *Today's apps*, an index across all 12 categories, *Open source highlights*, and *Recently added* software — with light, dark, and system-aware themes.
- **Catalog Search & Filtering (`/browse`):** Filter approved apps by search query (name, tagline, description, platform, or license), platform (`PWA`, `iOS`, `Android`, `macOS`, `Windows`, `Linux`, `Web`), category, language (ISO 639-3), pricing (`Free`, `Freemium`, `Paid`, `Unknown`), and open-source availability, and sort by *Featured*, *Top Rated*, or *Newest*.
- **App Detail Pages & PWA Install Guides (`/apps/[slug]`):** Displays multi-platform action buttons, screenshot galleries, repository and license information, ownership verification status, community reviews, and interactive device-aware PWA install instructions for iOS Safari, Android Chrome, and Desktop browsers.
- **Developer Portal & PWA Auto-Fill (`/developer`, `/developer/submit`):** Authenticated developers can submit apps, auto-fill listing metadata from a live PWA URL (`POST /api/pwa/parse`), upload icons and screenshots, manage listing updates, and submit correction or removal requests.
- **Domain Ownership Verification (`/api/claims`):** Publishers can verify control of the official hostname linked on a listing using a short-lived DNS TXT record check.
- **Community Reviews & Favorite Lists (`/lists`):** Signed-in users can rate and review approved apps and organize bookmarks into personal favorite lists.
- **Moderation & Discovery:** Includes an administrator moderation queue (`/admin`), strict Firestore and Storage security rules, dynamic `sitemap.xml`, `robots.txt`, a Web App Manifest, and machine-readable `/llms.txt` and `/llms-full.txt` catalog endpoints.

## Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org/) (App Router), [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/)
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com/) and [Lucide Icons](https://lucide.dev/)
- **Backend & Auth:** [Firebase](https://firebase.google.com/) (Cloud Firestore, Firebase Authentication, Cloud Storage) & Firebase Emulator Suite
- **Validation & Testing:** [Zod](https://zod.dev/), [Vitest](https://vitest.dev/), `@firebase/rules-unit-testing`, and ESLint

## Getting Started

### Prerequisites

- **Node.js 22+** (CI runs on Node.js 22)
- **Java 21+** (required to run the local Firebase Emulator Suite)
- **npm** (the repository uses `package-lock.json`)
- **Podman** *(optional)* — if you prefer a containerized development setup

> The Firebase CLI does not need to be installed globally; the repository scripts invoke `firebase-tools` via `npx`.

### Local Setup (Node.js & Java)

1. **Clone the repository and install dependencies:**

   ```bash
   git clone https://github.com/systembydesign/open-app-store.git
   cd open-app-store
   npm install
   ```

2. **Configure local environment variables:**

   ```bash
   cp .env.example .env.local
   ```

   `.env.example` is preconfigured for the `demo-open-app-store` project ID so you can develop locally against the Firebase Emulator Suite without creating a cloud Firebase project or adding credentials.

3. **Start the Firebase Emulator Suite** (Auth, Firestore, Storage, and Emulator UI at `http://127.0.0.1:4000`):

   ```bash
   npm run emulators
   ```

4. **Start the Next.js development server** in a second terminal:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

To test admin moderation locally, sign up in the app and grant your emulator account the admin claim (pass the emulator environment variables explicitly so the script targets the emulator rather than cloud credentials):

```bash
FIREBASE_PROJECT_ID=demo-open-app-store \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
npm run admin:set -- --email you@example.com
```

### Podman development container

You can run both Next.js and the Firebase Emulator Suite inside an isolated Podman container while editing files locally.

1. Install [Podman](https://podman.io/docs/installation) and start its Linux machine. On Apple Silicon macOS:

   ```bash
   brew install podman
   podman machine init
   podman machine start
   ```

   > Intel Macs require the Podman 5.x release line because Podman 6 no longer supports x86_64 macOS; see the Podman installation docs for the appropriate installer.

2. Temporarily rename or remove any `.env`, `.env.local`, `.env.development`, or `.env.development.local` files in the checkout before starting — the container refuses to start if local env files exist so host configuration cannot leak into the demo emulator environment.

3. Build and start the container from the repository root:

   ```bash
   ./dev-container/dev.sh up
   ./dev-container/dev.sh logs
   ```

The first startup builds the image, installs dependencies, and downloads emulator binaries on first use (dependencies automatically reinstall when `package-lock.json` changes). Once ready:

- **App:** [http://localhost:23000](http://localhost:23000)
- **Emulator UI:** [http://localhost:24000](http://localhost:24000)
- **Container shell:** `./dev-container/dev.sh shell`
- **Stop container:** `./dev-container/dev.sh down`

The container binds to dedicated localhost ports (App `23000`, Emulator UI `24000`, Hub `24400`, Logging `24500`, Firestore `28080`, Auth `29099`, Storage `29199`, Firestore WebSocket `29150`), so it can run alongside standard Firebase emulator ports. Source files are mounted live and emulator data is ephemeral on shutdown; persistent dependency and build-cache volumes can be removed anytime with:

```bash
podman volume rm open-app-store-node-modules open-app-store-next open-app-store-emulator-cache
```

For `npm run test:rules`, use the local Node.js and Java setup described in [CONTRIBUTING.md](./CONTRIBUTING.md) (the rules test runner starts its own emulators on the standard ports).

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the production Next.js application |
| `npm run start` | Start the production Next.js server |
| `npm run lint` | Run ESLint across the repository |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run Vitest unit tests in `tests/unit` |
| `npm run test:watch` | Run Vitest unit tests in watch mode |
| `npm run test:rules` | Run Firestore & Storage security rules tests against Firebase Emulators |
| `npm run emulators` | Start the local Firebase Emulator Suite |
| `npm run admin:set` | Grant or revoke the admin custom claim (`-- --email <email>` or `-- --uid <uid>`, optional `--revoke`) |
| `npm run data:check` | Check catalog listings, slugs, ratings, and reviews for consistency (`-- --apply` to repair) |

## Project Structure

```text
├── dev-container/        # Podman Containerfile, emulator env, and helper scripts
├── firebase/             # Firestore & Storage security rules, indexes, and emulator configs
├── public/               # Static icons and sample catalog assets
├── scripts/              # CLI utilities for local admin setup and catalog checks
├── src/
│   ├── app/              # Next.js App Router pages, layouts, API routes, and SEO endpoints
│   ├── components/       # UI components (apps, admin, auth, developer, lists, reviews, theme)
│   ├── lib/              # Domain logic, Firebase SDK helpers, PWA parser, rate limiting, SEO
│   └── types/            # Shared TypeScript interfaces and Zod schemas
└── tests/
    ├── rules/            # Firebase Emulator Firestore & Storage security rules tests
    └── unit/             # Vitest unit tests
```

## Contributing & Security

Contributions of all sizes — bug fixes, documentation improvements, tests, and new features — are warmly welcomed!

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) for the full contributor workflow, branch conventions, and CI check instructions.
- Report security vulnerabilities privately as described in [SECURITY.md](./SECURITY.md) rather than opening a public issue.

## License

Open App Store is free software licensed under the **GNU Affero General Public License v3.0** (`AGPL-3.0-only`). See [LICENSE](./LICENSE) for the full license text.
