# Sage

Sage is a mobile app for tracking income, expenses, transfers, and balances across FCFA wallets. It is built with TypeScript and Expo (React Native); the interface is in French, and data is intended to stay on the device in SQLite.

> **Status:** the repository currently contains the app scaffold only. Money tracking and SQLite storage are not implemented yet.

## Quick Start

### Requirements

- Node.js: `^22.13.0 || ^24.3.0 || ^26.0.0 || >=27.0.0` (see [`package.json`](./package.json)).
- npm, included with Node.js.
- Expo Go on a physical phone, or a configured platform emulator.

### Run the app

```sh
git clone https://github.com/gdy208/Sage.git
cd Sage
npm ci
npm start
```

Open Expo Go on your phone and scan the QR code shown by Expo. For a phone on the same Wi-Fi network, leave Expo's default LAN connection enabled. If the connection cannot reach your computer, consult the [Expo device setup guide](https://docs.expo.dev/get-started/set-up-your-environment/).

## Development commands

| Command | Purpose |
| --- | --- |
| `npm start` | Start the Expo development server. |
| `npm run android` | Start Expo and open the Android target (requires Android tooling or a connected device). |
| `npm run ios` | Start Expo and open the iOS target (requires macOS and an iOS simulator). |
| `npm run typecheck` | Run the TypeScript type-check without emitting files. |
| `npm run lint` | Run Expo's ESLint checks. |
| `npm test` | Run the Jest test suite once. |
| `npm run test:watch` | Run Jest in watch mode. |

## Project structure

```text
App.tsx                  App entry screen
src/strings/fr.ts        French user-facing scaffold strings
__tests__/               Jest tests
app.json                 Expo app configuration
```

## Product and data rules

- All user-facing app text is in French; repository code and documentation are in English.
- Amounts are integer FCFA values, displayed like `10 000 F`.
- Income, expenses, and transfers are movement types. Transfers do not count toward income or expense totals.
- Wallet balances are derived from starting balances and movements, never stored separately.
- Storage is planned to be local SQLite. The app has no planned server, account system, or automatic bank connection.

These are product requirements; implementation is tracked in the [Sage issues](https://github.com/gdy208/Sage/issues).

## Testing

Run the current local checks with:

```sh
npm run typecheck
npm run lint
npm test
```

Financial calculations will require pure-function unit tests before totals or balances are considered ready.

## CI and releases

Pull requests targeting `main` and pushes to `main` run GitHub Actions checks for type-checking, lint, tests, and Expo dependency compatibility. A `v*` tag will trigger an Android-only EAS APK build and attach the APK to a GitHub Release; it does not build iOS or submit to an app store. Install the attached APK on your Android device to use Sage. See [`.github/workflows/release.yml`](./.github/workflows/release.yml) and [`eas.json`](./eas.json).

Before the first release, ensure the repository Actions secret `EXPO_TOKEN` is set and confirm the rotated Android keystore is configured in EAS. Do not share or commit signing credentials. The first release build has not yet been tested; EAS builds consume build quota, so create a version tag only when Sage is ready to build and install.

## Privacy

Never commit secrets, real financial information, SQLite database files, personal CSV exports, or screenshots that reveal balances. Generated build output and dependency folders should stay out of Git; see [`.gitignore`](./.gitignore).
