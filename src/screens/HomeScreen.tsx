import { useEffect, useState } from 'react';
import { Alert, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import MovementEditSheet from '../components/sheets/MovementEditSheet';
import type { SqlDriver } from '../db/driver';
import { listCategories, type Category } from '../db/repositories/categories';
import {
  deleteMovement,
  listMovements,
  MovementValidationError,
  toDomainMovement,
  updateMovement,
  type MovementListRow,
  type MovementType,
} from '../db/repositories/movements';
import { listWallets } from '../db/repositories/wallets';
import type { Wallet } from '../domain/balances';
import { formatFcfa, formatFrenchDate } from '../domain/format';
import type { MovementEdit } from '../domain/movementEdit';
import { toIsoTimestamp } from '../domain/time';
import type { LocalDate } from '../domain/validation';
import { frenchStrings } from '../strings/fr';
import { toLocalDate } from './firstRunLogic';
import { groupMovementsByDay } from './homeLogic';
import ManageScreen from './ManageScreen';
import MonthlySummaryScreen from './MonthlySummaryScreen';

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

/** Which top-level view is on screen: the list, the manage screen, or the monthly summary. */
type HomeView = 'list' | 'manage' | 'summary';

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

/**
 * One movement row (issue #14 row actions): tapping the row opens the edit
 * sheet, the trailing `Supprimer` button asks for the French confirmation.
 * The inner `Pressable` claims the touch, so the delete action never also
 * triggers the row press.
 */
function MovementRow({
  row,
  onEdit,
  onDelete,
}: {
  readonly row: MovementListRow;
  readonly onEdit: (row: MovementListRow) => void;
  readonly onDelete: (row: MovementListRow) => void;
}) {
  const note = row.note === null || row.note === '' ? null : row.note;
  return (
    <Pressable
      onPress={() => onEdit(row)}
      accessibilityRole="button"
      style={styles.row}
    >
      <View style={styles.rowHeader}>
        <Text style={styles.type}>{TYPE_LABELS[row.type]}</Text>
        <Text style={styles.amount}>{signedAmount(row)}</Text>
      </View>
      <Text style={styles.context}>{contextText(row)}</Text>
      {row.walletName !== null && <Text style={styles.wallet}>{row.walletName}</Text>}
      {note !== null && <Text style={styles.note}>{note}</Text>}
      <Pressable
        onPress={() => onDelete(row)}
        accessibilityRole="button"
        hitSlop={8}
        style={styles.rowDelete}
      >
        <Text style={styles.rowDeleteLabel}>{frenchStrings.edit.deleteAction}</Text>
      </Pressable>
    </Pressable>
  );
}

/**
 * Home movement list (issue #13) wired to the management screen (issue #12)
 * and to row editing/deletion (issue #14) and to the monthly summary
 * (issue #15): movements grouped by local
 * calendar day with French day headers (`formatFrenchDate`), each row
 * showing type, signed amount, category or wallet route, wallet and an
 * optional note.
 *
 * Navigation is deliberately minimal (no navigation library): the top bar's
 * `Gérer` button opens `ManageScreen` and its `Résumé` button opens
 * `MonthlySummaryScreen`, each under a wrapper header whose `Fermer` button
 * closes it. Closing bumps a reload token, so the list re-reads the
 * repository and renamed wallet or category names appear immediately. The
 * same reload token refreshes the list after a movement is edited or
 * deleted. Loading and empty states are French; transfers render straight
 * from the joined data layer.
 */
export default function HomeScreen({ driver }: HomeScreenProps) {
  const [state, setState] = useState<HomeState>({ status: 'loading' });
  const [view, setView] = useState<HomeView>('list');
  /** Bumped when a subscreen (manage or summary) closes: rows reload under it. */
  const [reloadToken, setReloadToken] = useState(0);
  /**
   * Movement the edit sheet is open for, with the picker data it needs
   * (issue #14): loaded when a row is pressed, cleared on close/save.
   */
  const [editSession, setEditSession] = useState<{
    readonly row: MovementListRow;
    readonly wallets: readonly Wallet[];
    readonly categories: readonly Category[];
  } | null>(null);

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
  }, [driver, reloadToken]);

  function closeManage(): void {
    setView('list');
    setReloadToken((token) => token + 1);
  }

  function closeSummary(): void {
    setView('list');
    setReloadToken((token) => token + 1);
  }

  /* ---------------- row actions: edit / delete (issue #14) ---------------- */

  /** Open the edit sheet: the pickers load first so the session is complete. */
  async function openEdit(row: MovementListRow): Promise<void> {
    try {
      const [wallets, categories] = await Promise.all([
        listWallets(driver),
        listCategories(driver),
      ]);
      setEditSession({ row, wallets, categories });
    } catch {
      Alert.alert(frenchStrings.manage.errorTitle, frenchStrings.manage.actionError);
    }
  }

  /** Validate through the repository, close the sheet and reload the list. */
  async function saveEdit(edit: MovementEdit): Promise<void> {
    const session = editSession;
    if (session === null) {
      return;
    }
    try {
      // Presentation reads the clock here, the same pattern ManageScreen
      // uses: validation receives today explicitly, the stamp is injected.
      await updateMovement(
        driver,
        session.row.id,
        edit,
        toLocalDate(new Date()),
        toIsoTimestamp(new Date()),
      );
    } catch (error) {
      Alert.alert(
        frenchStrings.manage.errorTitle,
        error instanceof MovementValidationError
          ? frenchStrings.validationErrors[error.code]
          : frenchStrings.manage.actionError,
      );
      return;
    }
    setEditSession(null);
    setReloadToken((token) => token + 1);
  }

  /** French confirmation first (issue #14), then the hard delete. */
  function confirmDeleteMovement(row: MovementListRow): void {
    Alert.alert(frenchStrings.edit.deleteTitle, frenchStrings.edit.deleteMessage, [
      { text: frenchStrings.formCancel, style: 'cancel' },
      {
        text: frenchStrings.edit.deleteAction,
        style: 'destructive',
        onPress: () => void deleteMovementRow(row),
      },
    ]);
  }

  async function deleteMovementRow(row: MovementListRow): Promise<void> {
    try {
      await deleteMovement(driver, row.id);
    } catch {
      Alert.alert(frenchStrings.manage.errorTitle, frenchStrings.manage.actionError);
      return;
    }
    setReloadToken((token) => token + 1);
  }

  if (state.status === 'loading') {
    return <StateScreen message={frenchStrings.homeLoading} />;
  }
  if (state.status === 'error') {
    return <StateScreen message={frenchStrings.homeLoadError} />;
  }

  if (view === 'manage') {
    // Presentation reads the clock here (the same pattern App uses for the
    // first-run screen) and maps the already-loaded rows to domain movements
    // so the manage screen can compute archive warnings (§6).
    return (
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Text style={styles.topTitle}>{frenchStrings.manage.title}</Text>
          <Pressable
            onPress={closeManage}
            style={styles.manageButton}
            accessibilityRole="button"
          >
            <Text style={styles.manageLabel}>{frenchStrings.manage.close}</Text>
          </Pressable>
        </View>
        <View style={styles.manageBody}>
          <ManageScreen
            driver={driver}
            today={toLocalDate(new Date())}
            movements={state.rows.map(toDomainMovement)}
          />
        </View>
      </View>
    );
  }

  if (view === 'summary') {
    // Same wrapper pattern as the manage branch: presentation reads the
    // clock once and passes the local "today" down, so the summary screen
    // can clamp its month switcher without ever reading a clock itself (§4.5).
    return (
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Text style={styles.topTitle}>{frenchStrings.summary.title}</Text>
          <Pressable
            onPress={closeSummary}
            style={styles.manageButton}
            accessibilityRole="button"
          >
            <Text style={styles.manageLabel}>{frenchStrings.summary.close}</Text>
          </Pressable>
        </View>
        <View style={styles.manageBody}>
          <MonthlySummaryScreen driver={driver} today={toLocalDate(new Date())} />
        </View>
      </View>
    );
  }

  const sections: DaySection[] = groupMovementsByDay(state.rows).map((group) => ({
    day: group.day,
    data: group.movements,
  }));

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Text style={styles.topTitle}>{frenchStrings.appName}</Text>
        <View style={styles.topActions}>
          <Pressable
            onPress={() => setView('manage')}
            style={styles.manageButton}
            accessibilityRole="button"
          >
            <Text style={styles.manageLabel}>{frenchStrings.manage.title}</Text>
          </Pressable>
          <Pressable
            onPress={() => setView('summary')}
            style={styles.manageButton}
            accessibilityRole="button"
          >
            <Text style={styles.manageLabel}>{frenchStrings.summary.title}</Text>
          </Pressable>
        </View>
      </View>
      <SectionList<MovementListRow, DaySection>
        style={styles.list}
        contentContainerStyle={sections.length === 0 ? styles.emptyList : undefined}
        sections={sections}
        keyExtractor={(item) => item.id}
        renderSectionHeader={({ section }) => (
          <Text style={styles.dayHeader}>{formatFrenchDate(section.day)}</Text>
        )}
        renderItem={({ item }) => (
          <MovementRow
            row={item}
            onEdit={(row) => void openEdit(row)}
            onDelete={confirmDeleteMovement}
          />
        )}
        ListEmptyComponent={<Text style={styles.empty}>{frenchStrings.homeEmpty}</Text>}
      />
      {/* Mounts on every opening, so its draft initializers are the reset. */}
      {editSession !== null && (
        <MovementEditSheet
          visible
          movement={editSession.row}
          wallets={editSession.wallets}
          categories={editSession.categories}
          today={toLocalDate(new Date())}
          onClose={() => setEditSession(null)}
          onSave={(edit) => void saveEdit(edit)}
        />
      )}
    </View>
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
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  topTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#20693b',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  manageButton: {
    borderWidth: 1,
    borderColor: '#20693b',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: '#f2f7f4',
  },
  manageLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#20693b',
  },
  manageBody: {
    flex: 1,
  },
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
  rowDelete: {
    alignSelf: 'flex-end',
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#b00020',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#fdf2f4',
  },
  rowDeleteLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#b00020',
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
