# Contribution and agent guidelines

## Project scope

Sage is a personal local-first mobile application built with TypeScript and Expo (React Native). It tracks income, expenses, transfers, categories, and wallets in FCFA.

The application has no server, account system, automatic bank connection, or authentication requirement in the MVP.

## Language rules

- Repository content is written in English: code, identifiers, comments, commit messages, branch names, README files, and documentation.
- The application UI is written in French: labels, buttons, messages, placeholders, errors, default names, and other user-facing strings.
- Keep user-facing strings outside business logic in a central French strings/i18n structure.
- Display integer FCFA amounts in French format, such as `10 000 F`.

## Financial data rules

- Store amounts as integers. FCFA has no decimal amounts.
- Include income, expense, and transfer types in the data model from the start.
- Transfers move money between wallets and do not affect income or expense totals.
- Wallet balances must always be computed from the starting balance and movements. Never store a derived balance as a separate value.
- Put balance and totals calculations in pure functions and cover them with unit tests.
- Reject future-dated movements in the MVP.
- Used wallets and categories are archived rather than deleted. Permanent deletion is allowed only when an item is unused.
- Starting balances set wallet balances but are excluded from income statistics.

## Git workflow

- Never work directly on `main`.
- Use a dedicated branch for every task: `feat/<topic>`, `fix/<topic>`, `docs/<topic>`, `refactor/<topic>`, or `chore/<topic>`.
- Keep tasks small and focused. Do not add unrequested features.
- Use one commit for one logical, verified change.
- Never use `git add .` blindly. Stage only intended files.
- Before committing, inspect `git diff --staged`, run relevant checks, and verify that no unrelated changes are included.
- Show the staged diff and proposed commit message before committing.
- Never force-push or rewrite pushed history.

## Commit messages

Use Conventional Commits in English:

```text
type(scope): summary
```

Allowed types are `feat`, `fix`, `docs`, `test`, `refactor`, and `chore`.

For this project, scopes include `wallets`, `transactions`, `categories`, `db`, `stats`, and `ui`.

The summary must be imperative, lowercase, without a period, and under 72 characters.

## Privacy and repository hygiene

Never commit:

- secrets or credentials;
- real personal financial data;
- SQLite database files;
- CSV exports containing personal data;
- screenshots showing balances;
- generated build artifacts or dependency directories.

Keep the README short and up to date. Update `todo.md` at the end of each task with completed work, blockers, and the next step.

## Verification expectations

Do not claim that a check passed unless it was actually run. Compilation is not sufficient proof of business correctness. Financial calculations require unit tests and explicit edge-case coverage.
