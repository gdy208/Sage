# Contributing to Sage

Thank you for helping improve Sage. Sage is a local-first mobile application for tracking income, expenses, transfers, and balances across FCFA wallets. The repository is written in English, while the application interface is written in French.

## Before you start

Read these documents first:

- [`README.md`](./README.md) for the project overview and local commands.
- [`AGENTS.md`](./AGENTS.md) for the project rules and financial invariants.
- [`docs/domain-model.md`](./docs/domain-model.md) for the domain model and planned calculation behavior.
- [`todo.md`](./todo.md) for the current implementation status and next steps.

The current repository is still under active construction. The app scaffold, SQLite schema and migration layer exist, but movement entry, balance/totals calculations, and most of the product UI do not exist yet. Do not document or implement future behavior as if it were already available.

## Language and product rules

- Write repository content in English: code, identifiers, comments, commit messages, branch names, and documentation.
- Write all user-facing application text in French. Keep those strings in the central French strings structure instead of scattering them through business logic.
- Store FCFA amounts as integers. Display them in French format, for example `10 000 F`.
- Model income, expenses, and transfers separately. Transfers move money between wallets and do not count as income or expenses.
- Derive wallet balances from opening balances and movements. Never store a calculated balance as authoritative data.
- Keep balance and totals calculations in pure functions and cover them with unit tests.
- Do not introduce a server, account system, automatic bank connection, or authentication into the MVP.

## Environment setup

### Requirements

- Node.js `^22.13.0 || ^24.3.0 || ^26.0.0 || >=27.0.0`.
- npm, included with Node.js.
- Expo Go on a physical device, or a configured Android emulator. iOS development requires macOS and an iOS simulator.

The repository pins the preferred major version in [`.nvmrc`](./.nvmrc). Use a Node version manager when available, then verify the version before installing dependencies:

```sh
node --version
npm --version
```

Install the locked dependency tree:

```sh
npm ci
```

Start the current Expo scaffold with:

```sh
npm start
```

Then scan the QR code with Expo Go. Use `npm run android` for an Android target, or `npm run ios` on macOS for an iOS target.

## Development workflow

### 1. Choose a focused task

Check the relevant issue and its latest comments before coding. Keep the change limited to that issue. If the work reveals a separate concern, record it as a separate issue instead of expanding the pull request.

### 2. Create a dedicated branch

Never work directly on `main`. Start from an up-to-date `main` branch:

```sh
git fetch origin
git switch main
git pull --ff-only origin main
git switch -c docs/short-description
```

Use one of these prefixes:

- `feat/<topic>` for a feature
- `fix/<topic>` for a bug fix
- `docs/<topic>` for documentation
- `refactor/<topic>` for restructuring
- `test/<topic>` for tests
- `chore/<topic>` for maintenance

Use a short, descriptive, lowercase topic.

### 3. Make the smallest complete change

Follow the existing architecture and preserve the project invariants. For financial behavior, write or update pure-function tests for normal cases and edge cases before considering the work complete. For native-only changes, add or perform the device verification needed to exercise the native path; Jest tests using `node:sqlite` do not test `expo-sqlite` itself.

Do not commit:

- secrets, access tokens, or signing credentials;
- real financial data;
- SQLite database files or personal CSV exports;
- screenshots containing balances or other private data;
- generated builds, native build directories, or dependency directories.

### 4. Run local validation

Run the checks relevant to the change. The complete current suite is:

```sh
npm run typecheck
npm run lint
npm test
```

Use `npm test`, not `npx jest`, so the repository's Node.js version guard runs. Before committing, inspect both the working tree and the staged diff:

```sh
git status --short
git diff
```

Stage only the intended files; do not use `git add .` blindly:

```sh
git add path/to/file1 path/to/file2
git diff --staged
```

The staged diff must contain only the task's change. If a check cannot run, report the command and the reason in the pull request instead of claiming success.

### 5. Commit one logical change

Use an English Conventional Commit message. The summary must be imperative, lowercase, without a period, and under 72 characters:

```text
docs(repo): explain contribution workflow
```

Allowed types are `feat`, `fix`, `docs`, `test`, `refactor`, and `chore`. Use a scope such as `wallets`, `transactions`, `categories`, `db`, `stats`, or `ui` when it adds useful context. Keep one logical, verified change per commit.

## Pull requests

Push the dedicated branch and open a pull request against `main`:

```sh
git push --set-upstream origin HEAD
gh pr create --base main --title "docs(repo): explain contribution workflow" --body-file /path/to/pr-body.md
```

A pull request should include:

- a concise summary of the problem and approach;
- `Closes #<issue-number>` when the pull request fully delivers that issue;
- the files or areas changed;
- the exact validation commands run and their results;
- device verification details when relevant;
- known limitations, risks, or intentionally deferred work.

Keep the pull request focused and reviewable. Do not mix unrelated cleanup, formatting churn, or speculative features into it. Respond to review comments with a new commit; do not rewrite pushed history or force-push.

Before asking for a merge, verify the pull request's target branch, changed files, and checks:

```sh
gh pr view --web
gh pr diff
gh pr checks
```

An empty check list does not mean that CI passed. The repository's CI workflow currently runs type-checking, lint, unit tests, and Expo dependency compatibility checks for pull requests targeting `main`.

## Review and merge policy

Reviewers check correctness, scope, maintainability, privacy, and consistency with `AGENTS.md` and the domain model. For financial calculations, compilation is not sufficient: unit tests must cover the behavior and relevant edge cases.

The author should not merge their own pull request unless the repository maintainers explicitly agree otherwise. A maintainer merges an approved pull request into `main` after required checks pass, usually using squash merge, and deletes the remote topic branch afterward.

## Testing expectations

### Current tests

The current test suite covers the database connection, migration runner, schema, and wallet repository. Run it with:

```sh
npm test
```

Run the full static checks with:

```sh
npm run typecheck
npm run lint
```

### Financial functions (future implementation)

When balance and totals functions are implemented, they must remain pure: pass wallets, movements, and an explicit as-of date as inputs; do not read SQLite, the device clock, or Expo from the calculation layer. Tests must cover at least:

- opening balances and the opening-date boundary;
- income and expenses affecting only the correct wallet;
- negative balances without clamping;
- transfers subtracting from the source and adding to the destination;
- transfer validation against both wallets' opening dates;
- as-of cutoffs and multiple wallets;
- same-day ordering and stable tie-breaking;
- opening-amount/date edits;
- archived records remaining in historical calculations;
- exclusion of opening amounts and transfers from income/expense totals;
- conservation of value across valid transfers.

Validation work must separately cover positive integer amounts, safe integers, valid local `YYYY-MM-DD` dates, the injected local “today,” and rejection of future or pre-opening movements.

## Privacy and security

Sage is designed to keep financial data on the device. Treat all financial information as private, including local SQLite files, exports, logs, screenshots, emulator data, and copied test fixtures.

Never commit credentials or signing material. In particular, do not commit `.env` files, Expo tokens, Android keystores, certificates, private keys, or personal data. If sensitive data is accidentally staged, unstage it, remove it from the working tree, and notify a maintainer; do not publish it in a pull request.

## CI, releases, and project tracking

GitHub Actions runs the CI checks on pull requests to `main` and pushes to `main`. The workflow is defined in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml). Reproduce its checks locally before pushing whenever possible.

A tag matching `v*` starts the Android release workflow in [`.github/workflows/release.yml`](./.github/workflows/release.yml). The tag must match the version in `app.json`; the workflow builds an Android APK with EAS and attaches it to a GitHub Release. It does not build iOS or submit to an app store. Do not create a release tag until Sage is ready for a real build and installation test. The repository's `EXPO_TOKEN` Actions secret and Android signing configuration must remain managed through the appropriate services, never committed to Git.

Issues are the source of truth for planned work. Keep implementation issues focused and link pull requests to them. Use the GitHub project board to track work from planned to completed. Update [`todo.md`](./todo.md) when a task changes the repository status, decisions, blockers, or next step.

## Current versus future workflow

**Current and verified:** Expo development server, TypeScript type-checking, ESLint, Jest tests, SQLite migrations and repositories, pull-request CI, and Android-only EAS release automation are present in the repository.

**Future and not yet available:** movement entry screens, pure balance/totals functions, amount/date validation, complete French formatting, charts, and the remaining product UI. Check the linked issue and `todo.md` before relying on any of these behaviors.

If a documented command or workflow becomes inaccurate, update this guide in the same pull request that changes the workflow, or open a focused documentation issue.
