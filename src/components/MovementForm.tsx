/**
 * One parameterized entry form for both income and expense (issue #11).
 *
 * This is intentionally a thin view: every default, parsing step and
 * validation rule lives in `src/domain/movementDraft.ts`, which is covered
 * by unit tests (React Native render tests are not possible in this repo,
 * so the logic is kept out of the component on purpose).
 *
 * The component never reads the clock: `today` is an explicit prop and
 * seeds the date field. Transfers have no UI here (issue #11 explicitly
 * excludes them).
 */
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { CategoryType, LocalDate, ValidationErrorCode } from '../domain/validation';
import {
  buildValidationWorld,
  categoriesForKind,
  formatAmountText,
  selectableWallets,
  submitMovementDraft,
  type CategoryOption,
  type DraftMovementPayload,
  type MovementDraft,
  type WalletOption,
} from '../domain/movementDraft';
import { frenchStrings } from '../strings/fr';

export interface MovementFormProps {
  /** `income` and `expense` share this single form; transfers are out of scope. */
  readonly kind: CategoryType;
  /** Caller-supplied wallets (the form needs no repository). */
  readonly wallets: readonly WalletOption[];
  /** Caller-supplied categories; filtered by `kind` for the chips. */
  readonly categories: readonly CategoryOption[];
  /** Device-local today supplied by the caller — never read from the clock. */
  readonly today: LocalDate;
  /** Prefilled draft (edition or restored values); defaults are applied per field. */
  readonly initial?: Partial<MovementDraft>;
  /** Called with the validated payload only. */
  readonly onSubmit: (payload: DraftMovementPayload) => void;
  /** Optional dismissal action. */
  readonly onCancel?: () => void;
}

export function MovementForm({
  kind,
  wallets,
  categories,
  today,
  initial,
  onSubmit,
  onCancel,
}: MovementFormProps) {
  const [draft, setDraft] = useState<MovementDraft>(() => ({
    amountText: initial?.amountText ?? '',
    walletId: initial?.walletId ?? '',
    categoryId: initial?.categoryId ?? '',
    date: initial?.date ?? today,
    note: initial?.note ?? '',
  }));
  const [errorCode, setErrorCode] = useState<ValidationErrorCode | null>(null);

  const world = useMemo(() => buildValidationWorld(wallets, categories), [wallets, categories]);
  const walletOptions = useMemo(() => selectableWallets(wallets), [wallets]);
  const categoryOptions = useMemo(() => categoriesForKind(categories, kind), [categories, kind]);

  const title = kind === 'income' ? frenchStrings.formNewIncomeTitle : frenchStrings.formNewExpenseTitle;
  const submitLabel =
    kind === 'income' ? frenchStrings.formSubmitIncome : frenchStrings.formSubmitExpense;

  const patch = (changes: Partial<MovementDraft>): void => {
    setDraft((previous) => ({ ...previous, ...changes }));
    setErrorCode(null);
  };

  const handleSubmit = (): void => {
    const result = submitMovementDraft(kind, draft, world, today);
    if (!result.ok) {
      setErrorCode(result.code);
      return;
    }
    onSubmit(result.payload);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>

      <Text style={styles.label}>{frenchStrings.formAmountLabel}</Text>
      <TextInput
        style={styles.amountInput}
        value={draft.amountText}
        onChangeText={(text) => patch({ amountText: text })}
        keyboardType="numeric"
        placeholder={frenchStrings.formAmountPlaceholder}
        accessibilityLabel={frenchStrings.formAmountLabel}
      />
      <Text style={styles.amountPreview}>{formatAmountText(draft.amountText)}</Text>

      <View style={styles.labelRow}>
        <Text style={styles.label}>{frenchStrings.formDateLabel}</Text>
        <Pressable
          onPress={() => patch({ date: today })}
          accessibilityRole="button"
          accessibilityLabel={frenchStrings.formSetToday}
        >
          <Text style={styles.todayAction}>{frenchStrings.formSetToday}</Text>
        </Pressable>
      </View>
      <TextInput
        style={styles.input}
        value={draft.date}
        onChangeText={(text) => patch({ date: text })}
        placeholder={frenchStrings.formDatePlaceholder}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        accessibilityLabel={frenchStrings.formDateLabel}
      />

      <Text style={styles.label}>{frenchStrings.formWalletLabel}</Text>
      {walletOptions.length === 0 ? (
        <Text style={styles.empty}>{frenchStrings.formWalletEmpty}</Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {walletOptions.map((wallet) => {
            const selected = wallet.id === draft.walletId;
            return (
              <Pressable
                key={wallet.id}
                onPress={() => patch({ walletId: wallet.id })}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {wallet.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <Text style={styles.label}>{frenchStrings.formCategoryLabel}</Text>
      {categoryOptions.length === 0 ? (
        <Text style={styles.empty}>{frenchStrings.formCategoryEmpty}</Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {categoryOptions.map((category) => {
            const selected = category.id === draft.categoryId;
            return (
              <Pressable
                key={category.id}
                onPress={() => patch({ categoryId: category.id })}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {`${category.emoji} ${category.label}`}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <Text style={styles.label}>{frenchStrings.formNoteLabel}</Text>
      <TextInput
        style={[styles.input, styles.noteInput]}
        value={draft.note}
        onChangeText={(text) => patch({ note: text })}
        placeholder={frenchStrings.formNotePlaceholder}
        multiline
        accessibilityLabel={frenchStrings.formNoteLabel}
      />

      {errorCode !== null && (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {frenchStrings.validationErrors[errorCode]}
        </Text>
      )}

      <View style={styles.actions}>
        <Pressable
          onPress={handleSubmit}
          accessibilityRole="button"
          style={[styles.button, styles.primaryButton]}
        >
          <Text style={styles.primaryButtonText}>{submitLabel}</Text>
        </Pressable>
        {onCancel !== undefined && (
          <Pressable onPress={onCancel} accessibilityRole="button" style={styles.button}>
            <Text style={styles.buttonText}>{frenchStrings.formCancel}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#444',
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  todayAction: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563eb',
  },
  amountInput: {
    fontSize: 40,
    fontWeight: '700',
    textAlign: 'right',
    borderBottomWidth: 2,
    borderBottomColor: '#2563eb',
    paddingVertical: 4,
  },
  amountPreview: {
    fontSize: 16,
    textAlign: 'right',
    color: '#666',
  },
  input: {
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  noteInput: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  empty: {
    fontSize: 14,
    color: '#888',
    fontStyle: 'italic',
  },
  chipRow: {
    gap: 8,
    paddingVertical: 4,
  },
  chip: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#ccc',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#f5f5f5',
  },
  chipSelected: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  chipText: {
    fontSize: 14,
    color: '#333',
  },
  chipTextSelected: {
    color: '#fff',
    fontWeight: '600',
  },
  error: {
    fontSize: 14,
    color: '#b91c1c',
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  button: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ccc',
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButton: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  buttonText: {
    fontSize: 16,
    color: '#333',
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
});
