# Contributing to Open App Store

Thanks for your interest in contributing. This guide explains how to run and test the project locally.

## Your first contribution

Thanks for helping improve Open App Store! Small fixes, documentation, and bug reports are welcome. If you are unsure about a larger change, consider opening an issue to discuss it first.

1. Fork [the repository](https://github.com/systembydesign/open-app-store) on GitHub, then clone your fork and create a branch:

   ```bash
   git clone https://github.com/YOUR-USERNAME/open-app-store.git
   cd open-app-store
   git switch -c my-change
   ```

   Replace `YOUR-USERNAME` with your GitHub username and choose a descriptive branch name. Start from the latest `main` and keep each pull request focused on one change.

2. Choose a local development setup:

   - **Podman:** follow the [Podman development container instructions](README.md#podman-development-container). The app and Firebase emulators run inside the container while you edit files on your computer.
   - **Node.js and Java:** follow [Run locally](#run-locally) below. This uses the same demo Firebase project and emulators.

3. Make your changes, then run the checks in [Test](#test). Add or update tests for behavior you change. If you use the Podman setup, `./dev-container/dev.sh shell` opens a shell for lint, typecheck, unit tests and build. The rules tests start their own emulators on the standard ports, which the container does not use; run them using the Node.js and Java setup below.

4. Review your changes with `git status` and `git diff`. Never commit credentials, real Firebase configuration, or other secrets. Use the demo emulator configuration for development, and report vulnerabilities privately as described in [SECURITY.md](./SECURITY.md).

5. Commit and push your branch to your fork:

   ```bash
   git add <changed-files>
   git commit -m "Describe the change"
   git push -u origin my-change
   ```

   Open your fork on GitHub, select **Compare & pull request**, and target `systembydesign/open-app-store`'s `main` branch. Describe the problem, your changes, and how you tested them; link any relevant issue.

6. GitHub runs CI on the pull request. Check the results and respond to review feedback. Push further commits to the same branch to update the pull request. A maintainer can help if a check fails or a review comment is unclear.

## Prerequisites

- Node.js 22+ (CI uses Node.js 22)
- Java 21+ (needed by the Firebase Emulator Suite)
- npm (the repository uses `package-lock.json`)

The Firebase CLI does not need to be installed globally; the npm scripts run it through `npx firebase-tools`.

## Run locally

```bash
git clone https://github.com/systembydesign/open-app-store.git
cd open-app-store
npm install
cp .env.example .env.local
```

`.env.example` points at the `demo-open-app-store` emulator project, so no cloud Firebase project or credentials are needed.

Start the Firebase Emulator Suite (Auth, Firestore, Storage, and the Emulator UI at `http://127.0.0.1:4000`):

```bash
npm run emulators
```

In a second terminal, start the Next.js development server and open `http://localhost:3000`:

```bash
npm run dev
```

To try admin features locally, sign up in the app and then grant the admin claim in the emulator. The script does not read `.env.local`, so pass the emulator hosts explicitly; without them it uses real Firebase credentials:

```bash
FIREBASE_PROJECT_ID=demo-open-app-store \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
npm run admin:set -- --email you@example.com
```

## Test

CI runs these checks on every pull request to `main`; run them before opening one:

```bash
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm test            # Vitest unit tests in tests/unit
npm run test:rules  # Firestore and Storage rules tests in tests/rules (starts the emulators itself)
npm run build       # production Next.js build
```

`npm run test:rules` starts its own Firestore and Storage emulators, so stop `npm run emulators` first if the ports are in use.

## Pull requests

- Branch from the latest `main` and keep each pull request focused on one change.
- Add or update tests for behavior you change.
- Describe what changed and how you verified it in the pull request.
- Do not commit secrets. `.env.local` is ignored by git; never commit real Firebase service account credentials.

Report security vulnerabilities privately as described in [SECURITY.md](./SECURITY.md), not in a public issue.

## License

Open App Store is licensed under the GNU Affero General Public License v3.0 (`AGPL-3.0-only`). By contributing, you agree that your contributions are licensed under the same license. See [LICENSE](./LICENSE).
