/**
 * Standalone monthly totals and balance summary (issue #15).
 *
 * Standalone like `ManageScreen`: props drive it — the `driver` plus the
 * injected device-local `today` — and it reads `listMovements` itself. Every
 * decision lives in `monthlySummaryLogic.ts` (pure, unit-tested), because
 * this repo cannot run render tests; this file is the view that binds those
 * decisions to the repository and RN primitives.
 *
 * The three rows show the selected month's revenus, dépenses and solde. The
 * balance row is the month's net movement (revenus − dépenses, §6) and is
 * deliberately labelled « Solde du mois » — never « Solde du portefeuille »,
 * which is the computed wallet balance of issue #16 (a different number,
 * built from opening amounts and transfers too). Transfers and starting
 * balances never reach these totals: `computeMonthTotals` excludes them
 * (invariants 19 and 20). The month switcher cannot move past the month of
 * `today`: `nextMonth` clamps every step, so a future month is unreachable.
 * Presentation may read the clock, so `today` is passed in as
 * a prop (HomeScreen reads it once when it mounts this screen, exactly like
 * the manage branch); this module itself never reads the clock.
 */
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { SqlDriver } from '../db/driver';
import { listMovements, type MovementListRow } from '../db/repositories/movements';
import type { YearMonth } from '../domain/balances';
import { formatFcfa, formatFrenchMonth } from '../domain/format';
import type { LocalDate } from '../domain/validation';
import { frenchStrings } from '../strings/fr';
import {
  computeMonthlySummary,
  hasMovementsInMonth,
  monthKeyOf,
  nextMonth,
  previousMonth,
} from './monthlySummaryLogic';

export interface MonthlySummaryScreenProps {
  readonly driver: SqlDriver;
  /** Device-local reference date: it bounds the month switcher (issue #15). */
  readonly today: LocalDate;
}

/** Boot state of the rows: loading, failure, or loaded rows. */
type SummaryState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly rows: readonly MovementListRow[] };

export default function MonthlySummaryScreen({ driver, today }: MonthlySummaryScreenProps) {
  const [state, setState] = useState<SummaryState>({ status: 'loading' });
  /** Selected month (`YYYY-MM`), initialised to — and clamped to — the current month. */
  const [month, setMonth] = useState<YearMonth>(monthKeyOf(today));

  // Initial load (App / ManageScreen pattern): async state only lands while
  // this screen is still mounted; event handlers never mutate rows.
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
    return <CenteredScreen text={frenchStrings.summary.loading} />;
  }
  if (state.status === 'error') {
    return <CenteredScreen text={frenchStrings.summary.loadError} />;
  }

  const currentMonth = monthKeyOf(today);
  const summary = computeMonthlySummary(state.rows, month);
  const isEmpty = !hasMovementsInMonth(state.rows, month);
  /** Forward navigation stops on the current month; `nextMonth` clamps again. */
  const canGoForward = month < currentMonth;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Text style={styles.title}>{frenchStrings.summary.title}</Text>

      <View style={styles.switcher}>
        <Pressable
          onPress={() => setMonth((current) => previousMonth(current, today))}
          style={styles.navButton}
          accessibilityRole="button"
        >
          <Text style={styles.navLabel}>{frenchStrings.summary.previousMonth}</Text>
        </Pressable>
        <Text style={styles.monthTitle}>{formatFrenchMonth(month)}</Text>
        <Pressable
          onPress={() => setMonth((current) => nextMonth(current, today))}
          disabled={!canGoForward}
          style={[styles.navButton, !canGoForward && styles.navButtonDisabled]}
          accessibilityRole="button"
        >
          <Text style={styles.navLabel}>{frenchStrings.summary.nextMonth}</Text>
        </Pressable>
      </View>

      {isEmpty && <Text style={styles.empty}>{frenchStrings.summary.empty}</Text>}

      <View style={styles.card}>
        <TotalRow label={frenchStrings.summary.incomeLabel} value={formatFcfa(summary.income)} />
        <TotalRow label={frenchStrings.summary.expenseLabel} value={formatFcfa(summary.expense)} />
        {/* « Solde du mois » = revenus − dépenses for the selected month (§6),
            computed by computeMonthTotals without transfers or opening
            amounts. It is intentionally NOT « Solde du portefeuille », the
            wallet balance of issue #16 (opening amount + all movements). */}
        <TotalRow
          label={frenchStrings.summary.balanceLabel}
          value={formatFcfa(summary.balance)}
          emphasis
        />
      </View>
    </ScrollView>
  );
}

/** One label/value line of the summary card; `emphasis` marks the balance. */
function TotalRow({
  label,
  value,
  emphasis = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly emphasis?: boolean;
}) {
  return (
    <View style={styles.totalRow}>
      <Text style={emphasis ? styles.totalLabelStrong : styles.totalLabel}>{label}</Text>
      <Text style={emphasis ? styles.totalValueStrong : styles.totalValue}>{value}</Text>
    </View>
  );
}

/** Single-message screen used while the rows load or when they fail. */
function CenteredScreen({ text }: { readonly text: string }) {
  return (
    <View style={styles.centered}>
      <Text style={styles.stateText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#fff',
  },
  container: {
    padding: 24,
    gap: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
  },
  switcher: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  navButton: {
    borderWidth: 1,
    borderColor: '#20693b',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#f2f7f4',
  },
  navButtonDisabled: {
    opacity: 0.4,
  },
  navLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#20693b',
  },
  monthTitle: {
    flexShrink: 1,
    fontSize: 17,
    fontWeight: '700',
    color: '#20693b',
    textAlign: 'center',
  },
  card: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  totalLabel: {
    fontSize: 15,
    color: '#333',
  },
  totalValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },
  totalLabelStrong: {
    fontSize: 16,
    fontWeight: '700',
    color: '#20693b',
  },
  totalValueStrong: {
    fontSize: 16,
    fontWeight: '700',
    color: '#20693b',
  },
  empty: {
    fontSize: 15,
    color: '#6b6b6b',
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
