# Sage TODO

## Current status

Expo scaffold, README, PR CI, EAS project configuration, and domain-model documentation are merged on `main`. Android-only APK release changes are under review in PR #29; no release tag or EAS build has been run. Issue #5 remains open pending review and a real release test. No financial logic or SQLite database has been implemented.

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

## Blocked or open decisions

- Expo SDK 58 and the Expo-supported Node.js ranges are recorded in `package.json` (`^22.13.0 || ^24.3.0 || ^26.0.0 || >=27.0.0`). Your Node 22.23.2 meets this requirement; this environment's shell used Node 26.12.1 to run checks.
- Expo Doctor's remote schema check could not complete because `exp.host` timed out from this environment; local config validation, dependency compatibility, and Metro bundle compilation succeeded.
- EAS project `@gdy208/sage` is linked to app ID `3d40b224-f825-4d98-9f1a-3ac85f39278a`. The release target is Android APK only; no iOS build or app-store submission is planned. The repository has the `EXPO_TOKEN` secret. Verify the rotated Android keystore before the first tagged release.
- Define the SQLite schema and migration approach in the data-model task.
- Define the initial default wallets and categories before implementing first-run setup.
- CI and required PR checks are enabled on `main`; EAS release automation is tracked separately in issue #5.

## Planned maintenance

- Improve the README with a clearer overview, Quick Start, development commands, project structure, testing, and release instructions (issue #1).
- Write a detailed `CONTRIBUTING.md` (issue #3).

## Next step

Review the domain model, proposed SQLite shape, and balance-test plan in `docs/domain-model.md`; then resolve its remaining low-level implementation details before starting issues #7–#9.
