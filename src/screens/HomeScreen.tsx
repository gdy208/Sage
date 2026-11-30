import { useEffect, useState } from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';

import type { SqlDriver } from '../db/driver';
import {
  listMovements,
  type MovementListRow,
  type MovementType,
} from '../db/repositories/movements';
import { formatFcfa, formatFrenchDate } from '../domain/format';
import type { LocalDate } from '../domain/validation';
import { frenchStrings } from '../strings/fr';
import { groupMovementsByDay } from './homeLogic';

export interface HomeScreenProps {
  readonly driver: SqlDriver;
}

/** One SectionList section: a local calendar day and the rows dated that day. */
interface DaySection {
  readonly day: LocalDate;
  readonly data: readonly MovementListRow[];
}

/** Boot state of the list itself: loading, failure, or loaded rows. */
type HomeState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly rows: readonly MovementListRow[] };

/** French movement type labels, keyed by the stored type (issue #13). */
const TYPE_LABELS: Readonly<Record<MovementType, string>> = {
  income: frenchStrings.homeTypeIncome,
  expense: frenchStrings.homeTypeExpense,
  transfer: frenchStrings.homeTypeTransfer,
};

/**
 * Signed display amount: income `+…`, expense `−…`, transfer both sides —
 * the source loses the amount and the destination gains the same amount
 * (invariant 18), so the row shows `−… / +…` next to the wallet route.
 */
function signedAmount(row: MovementListRow): string {
  if (row.type === 'income') {
    return `+${formatFcfa(row.amount)}`;
  }
  if (row.type === 'expense') {
    return `-${formatFcfa(row.amount)}`;
  }
  return `-${formatFcfa(row.amount)} / +${formatFcfa(row.amount)}`;
}

/**
 * Row context: the category name for income/expense, the wallet route
 * `source → destination` for transfers. Transfer wallet names come from the
 * joined data layer — no transfer-specific UI builds them.
 */
function contextText(row: MovementListRow): string {
  if (row.type === 'transfer') {
    const arrow = frenchStrings.homeTransferArrow;
    return `${row.sourceWalletName ?? ''} ${arrow} ${row.destinationWalletName ?? ''}`;
  }
  return row.categoryName ?? '';
}

/** One movement row: type + signed amount, context, wallet, optional note. */
function MovementRow({ row }: { readonly row: MovementListRow }) {
  const note = row.note === null || row.note === '' ? null : row.note;
  return (
    <View style={styles.row}>
      <View style={styles.rowHeader}>
        <Text style={styles.type}>{TYPE_LABELS[row.type]}</Text>
        <Text style={styles.amount}>{signedAmount(row)}</Text>
      </View>
      <Text style={styles.context}>{contextText(row)}</Text>
      {row.walletName !== null && <Text style={styles.wallet}>{row.walletName}</Text>}
      {note !== null && <Text style={styles.note}>{note}</Text>}
    </View>
  );
}

/**
 * Home movement list (issue #13): persisted movements grouped by local
 * calendar day with a French day header (`formatFrenchDate`), each row
 * showing type, signed amount, category or wallet route, wallet and an
 * optional note. Loading and empty states are French; transfers render
 * straight from the joined data layer, with no editing UI of their own.
 */
export default function HomeScreen({ driver }: HomeScreenProps) {
  const [state, setState] = useState<HomeState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const load = async (): Promise<void> => {
      try {
        const rows = await listMovements(driver);
        if (active) {
          setState({ status: 'ready', rows });
        }
      } catch {
        if (active) {
          setState({ status: 'error' });
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [driver]);

  if (state.status === 'loading') {
    return <StateScreen message={frenchStrings.homeLoading} />;
  }
  if (state.status === 'error') {
    return <StateScreen message={frenchStrings.homeLoadError} />;
  }

  const sections: DaySection[] = groupMovementsByDay(state.rows).map((group) => ({
    day: group.day,
    data: group.movements,
  }));

  return (
    <SectionList<MovementListRow, DaySection>
      style={styles.list}
      contentContainerStyle={sections.length === 0 ? styles.emptyList : undefined}
      sections={sections}
      keyExtractor={(item) => item.id}
      renderSectionHeader={({ section }) => (
        <Text style={styles.dayHeader}>{formatFrenchDate(section.day)}</Text>
      )}
      renderItem={({ item }) => <MovementRow row={item} />}
      ListEmptyComponent={<Text style={styles.empty}>{frenchStrings.homeEmpty}</Text>}
    />
  );
}

/** Single-message screen used while the list loads or when it fails. */
function StateScreen({ message }: { readonly message: string }) {
  return (
    <View style={styles.centered}>
      <Text style={styles.stateText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
    backgroundColor: '#fff',
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  dayHeader: {
    fontSize: 14,
    fontWeight: '700',
    color: '#20693b',
    backgroundColor: '#f2f7f4',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    gap: 2,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  type: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },
  amount: {
    fontSize: 15,
    fontWeight: '700',
    color: '#333',
  },
  context: {
    fontSize: 14,
    color: '#555',
  },
  wallet: {
    fontSize: 13,
    color: '#777',
  },
  note: {
    fontSize: 13,
    color: '#777',
    fontStyle: 'italic',
  },
  empty: {
    fontSize: 16,
    textAlign: 'center',
    color: '#555',
  },
  centered: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  stateText: {
    fontSize: 16,
    textAlign: 'center',
    color: '#333',
  },
});
