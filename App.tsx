import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { SqlDriver } from './src/db/driver';
import { listWallets } from './src/db/repositories/wallets';
import { openAppDatabase } from './src/db/openAppDatabase';
import { seedDefaultCategories } from './src/db/seedDefaultCategories';
import type { Wallet } from './src/domain/balances';
import { toIsoTimestamp } from './src/domain/time';
import FirstRunScreen from './src/screens/FirstRunScreen';
import { isFirstRunRequired, toLocalDate } from './src/screens/firstRunLogic';
import { frenchStrings } from './src/strings/fr';

/** Boot state: one database open, then either first run or the home screen. */
type AppState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly driver: SqlDriver; readonly wallets: readonly Wallet[] };

export default function App() {
  const [state, setState] = useState<AppState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const open = async (): Promise<void> => {
      try {
        const driver = await openAppDatabase();
        await seedDefaultCategories(driver, toIsoTimestamp(new Date()));
        const wallets = await listWallets(driver);
        if (active) {
          setState({ status: 'ready', driver, wallets });
        }
      } catch {
        if (active) {
          setState({ status: 'error' });
        }
      }
    };
    void open();
    return () => {
      active = false;
    };
  }, []);

  if (state.status === 'loading') {
    return <StatusScreen message={frenchStrings.firstRun.loading} />;
  }
  if (state.status === 'error') {
    return <StatusScreen message={frenchStrings.firstRun.databaseError} />;
  }
  // First run only when NO wallet exists — archived rows count as existing
  // wallets, so `listWallets` (which returns every row) drives the check.
  if (isFirstRunRequired(state.wallets)) {
    return (
      <FirstRunScreen
        driver={state.driver}
        today={toLocalDate(new Date())}
        onCreated={(wallets) => setState({ status: 'ready', driver: state.driver, wallets })}
      />
    );
  }
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{frenchStrings.appName}</Text>
      <Text style={styles.message}>{frenchStrings.scaffoldMessage}</Text>
      <StatusBar style="auto" />
    </View>
  );
}

/** Single-message screen used while the database opens or when it fails. */
function StatusScreen({ message }: { readonly message: string }) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{frenchStrings.appName}</Text>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    marginBottom: 8,
    fontSize: 32,
    fontWeight: '700',
  },
  message: {
    fontSize: 16,
    textAlign: 'center',
  },
});
