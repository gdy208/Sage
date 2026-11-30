# Sage TODO

## Current status

Expo scaffold, README, PR CI, EAS configuration, domain docs, and the Android APK release switch (PR #29) are on `main`; no release tag or EAS build has been run, and issue #5 stays open pending a real release test. Closed so far: #3 (contributor guide), #7 (SQLite schema and migrations, device run done), #8 (balance and totals functions), #9 (validation and French formatting), #10 (first-run wallet setup), #11 (income/expense entry form) — merged through PRs #30, #32, #33, #34 and #35, all CI green, 184 tests. The app opens its database, shows the first-run screen when no wallets exist, and the domain layer covers calculations, validation, and French formatting. Not built yet: movement list, totals and balance screens, charts, transfer UI.

## Confirmed product decisions

- Platform: mobile application with TypeScript and Expo (React Native).
- Storage: local SQLite through `expo-sqlite`.
- No server, account system, automatic bank connection, or authentication in the MVP.
- Currency: FCFA, stored as integers and displayed as `10 000 F`.
- Movement types: income, expense, and transfer.
- Transfers are included in the schema from the beginning; their UI is a later task.
- Wallet balances are derived from movements and are never stored separately.
- Balance and totals logic will use pure functions with unit tests.
- Future-dated movements are not allowed in the MVP.
- Used wallets and categories are archived; unused ones may be permanently deleted.
- Starting balances affect wallet balances but not income statistics.
- Repository content is in English; the application UI is in French.

## Planned build order

1. Define and test the data model and financial calculation functions.
2. Build the income and expense form plus the movement list.
3. Add monthly totals and category breakdowns.
4. Add charts after the underlying numbers are verified.
5. Add the transfer UI as a separate focused task.

## Completed tasks

- Initialized repository documentation and ignore rules.
- Added project contribution and agent guidelines.
- Created the public GitHub repository, milestone plan, issues, and project board.
- Settled the schema decisions in `docs/domain-model.md` (`type` columns, `archived_at` timestamps, UTC ISO-8601 stamps, migration mechanics) and committed them separately as `docs(db)`.
- Added the initial SQLite schema (`migrations/001_init.ts`), `openConnection()`, the migration runner with its `schema_migrations` ledger, the `SqlDriver` interface with expo-sqlite and node:sqlite adapters, and `updateWallet()`.
- Covered the schema with 30 unit tests: repeatable initialization, rollback on failure, schema shape with forbidden columns absent, every `CHECK` plus the DDL text itself, the exact index list, and `updated_at` stamping on edits.
- Pinned Node with `.nvmrc` (22) and a `pretest` guard that fails clearly below Node 22.13.

## Blocked or open decisions

- Expo SDK 58 and the Expo-supported Node.js ranges are recorded in `package.json` (`^22.13.0 || ^24.3.0 || ^26.0.0 || >=27.0.0`). Your Node 22.23.2 meets this requirement; this environment's shell used Node 26.12.1 to run checks.
- Expo Doctor's remote schema check could not complete because `exp.host` timed out from this environment; local config validation, dependency compatibility, and Metro bundle compilation succeeded.
- EAS project `@gdy208/sage` is linked to app ID `3d40b224-f825-4d98-9f1a-3ac85f39278a`. The release target is Android APK only; no iOS build or app-store submission is planned. The v0.0.1 pipeline test (2026-11-30) verified the workflow down to the EAS API call — tag/version match, EXPO_TOKEN presence, Node 22, eas-cli — then failed with `Entity Not Authorized: AppEntity[3d40b224-…] (viewer = RobotViewerContext[…], action = READ)`: the stored `EXPO_TOKEN` cannot read the app (likely minted under the other account, `gdys-team`; `eas whoami` shows both). Replace it with a token created under `gdy208` with access to the Sage app, then re-run the workflow. The failure took 1m16s (below the 3-minute billing threshold), so no Android build quota was consumed (0/15 used).
- Jest runs migrations through `node:sqlite` and never exercises `expo-sqlite`. The issue #7 device run is done (2026-11-30, Android 34 emulator + Expo Go 58.0.6, KVM): tables created, ledger `1 init`, second open replayed nothing, `foreign_keys = 1`, RESTRICT blocked the probe delete. Future native-only changes need their own device run.
- `expo-sqlite` does not set `PRAGMA foreign_keys`; `openConnection()` sets it explicitly on every connection. Never remove it or trust driver defaults (`node:sqlite` defaults ON, other frontends OFF).
- Run tests with `npm test`, not `npx jest`, so the Node guard fires. The system shell defaults to Node 20.19.2: use `nvm use` (`.nvmrc` = 22) or put the Node 26.12.1 toolchain first on PATH.
- Decided 2026-11-30: default categories — expense: Alimentation, Transport, Logement, Frais, Divers; income: Salaire, Freelance, Remboursement, Divers (`Divers` exists in both kinds). Names live in `strings/fr.ts`, seeding is idempotent and runs once (issue #37). No wallet is ever seeded: the first-launch flow offers suggestion chips Espace, Orange Money, Max it, Wave, Espèces and asks for the opening amount and opening date (issue #36).
- CI and required PR checks are enabled on `main`; EAS release automation is tracked separately in issue #5.

## Planned maintenance

- Improve the README with a clearer overview, Quick Start, development commands, project structure, testing, and release instructions (issue #1).
- Write a detailed `CONTRIBUTING.md` (issue #3).

## Next step

Replace `EXPO_TOKEN` and re-run the `v0.0.1` release workflow to finish the #5 pipeline test (tag already pushed, workflow verified to the EAS call). Then take on #12 (wallet and category customization sheets) and #13 (movement list grouped by day, integrating the #11 form). `v0.1.0` stays reserved for after #13 and #14.
