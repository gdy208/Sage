# Sage TODO

## Current status

Repository initialization is in progress. No application code or dependencies have been added.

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

## Completed in this task

- Initialized the repository documentation and ignore rules.
- Added the project contribution and agent guidelines.

## Blocked or open decisions

- Choose the exact Expo SDK and project template when application scaffolding begins.
- Define the SQLite schema and migration approach in the data-model task.
- Define the initial default wallets and categories before implementing first-run setup.
- Configure GitHub Actions for CI and automated releases once the Expo project exists.
- Decide the GitHub project board structure and default branch protection settings.

## Planned maintenance

- Improve the README with a clearer overview, Quick Start, development commands, project structure, testing, and release instructions.
- Track the README improvement as a GitHub issue and milestone after the public repository is created.

## Next step

Create the initial commit and public GitHub repository, then configure project tracking.
