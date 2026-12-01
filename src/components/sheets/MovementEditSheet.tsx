/**
 * Movement edit bottom sheet (issue #14): amount, date, note and wallet /
 * category selection on the shared `Sheet` shell. A thin view — parsing,
 * defaults, the active-only pickers and every rule live in
 * `src/domain/movementEdit.ts`, which reuses the creation draft and
 * `validateMovement`, so the domain and repository tests are the
 * executable evidence (render tests are not possible in this repo).
 *
 * The movement type is immutable on edit: it renders as a fixed label, no
 * field carries it, and no payload does either. Chips list ACTIVE wallets
 * and categories only (§4.11); an archived reference the movement already
 * keeps is shown as a read-only notice instead of an option.
 */
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Category } from '../../db/repositories/categories';
import type { Wallet } from '../../domain/balances';
import {
  categoriesForKind,
  formatAmountText,
  selectableWallets,
} from '../../domain/movementDraft';
import {
  categoryOptions,
  editDraftFromRow,
  keptArchivedRef,
  submitMovementEdit,
  walletOptions,
  type EditableMovement,
  type MovementEdit,
  type MovementEditDraft,
  type StoredMovementType,
} from '../../domain/movementEdit';
import type { LocalDate, ValidationErrorCode } from '../../domain/validation';
import { frenchStrings } from '../../strings/fr';
import Sheet from './Sheet';

export interface MovementEditSheetProps {
  readonly visible: boolean;
  /** The movement being edited; its type is fixed for the whole session. */
  readonly movement: EditableMovement;
  /** Every wallet from `listWallets`, archived included: the sheet filters. */
  readonly wallets: readonly Wallet[];
  /** Every category from `listCategories`, archived included: the sheet filters. */
  readonly categories: readonly Category[];
  /** Device-local today: date default and future-date limit (never the clock). */
  readonly today: LocalDate;
  readonly onClose: () => void;
  /** Called with the validated payload only; the repository write is the caller's. */
  readonly onSave: (edit: MovementEdit) => void;
}

/** French sheet titles, keyed by the fixed movement type (issue #14). */
const TITLES: Readonly<Record<StoredMovementType, string>> = {
  income: frenchStrings.edit.titleIncome,
  expense: frenchStrings.edit.titleExpense,
  transfer: frenchStrings.edit.titleTransfer,
};

/** French type labels: displayed, never editable. */
const TYPE_LABELS: Readonly<Record<StoredMovementType, string>> = {
  income: frenchStrings.homeTypeIncome,
  expense: frenchStrings.homeTypeExpense,
  transfer: frenchStrings.homeTypeTransfer,
};

/** One selectable row shared by wallet and category chips. */
interface ChipOption {
  readonly id: string;
  readonly label: string;
}

/** Horizontal chip row: the only wallet/category interaction the sheet has. */
function ChipRow({
  options,
  selectedId,
  onSelect,
}: {
  readonly options: readonly ChipOption[];
  readonly selectedId: string;
  readonly onSelect: (id: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}
    >
      {options.map((option) => {
        const selected = option.id === selectedId;
        return (
          <Pressable
            key={option.id}
            onPress={() => onSelect(option.id)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export default function MovementEditSheet({
  visible,
  movement,
  wallets,
  categories,
  today,
  onClose,
  onSave,
}: MovementEditSheetProps) {
  // The caller mounts this sheet on every opening, so the state initializers
  // *are* the reset: the stored row's values, never the previous edit.
  const [draft, setDraft] = useState<MovementEditDraft>(() => editDraftFromRow(movement));
  const [errorCode, setErrorCode] = useState<ValidationErrorCode | null>(null);

  const walletList = useMemo(() => walletOptions(wallets), [wallets]);
  const categoryList = useMemo(() => categoryOptions(categories), [categories]);
  const activeWallets = useMemo(() => selectableWallets(walletList), [walletList]);
  const kind = movement.type === 'transfer' ? null : movement.type;
  const activeCategories = useMemo(
    () => (kind === null ? [] : categoriesForKind(categoryList, kind)),
    [categoryList, kind],
  );

  // Archived references the row already keeps: shown as a notice, never as
  // a selectable option — the chips only offer active items (§4.11).
  const keptWalletName = keptArchivedRef(wallets, draft.walletId);
  const keptSourceName = keptArchivedRef(wallets, draft.sourceWalletId);
  const keptDestinationName = keptArchivedRef(wallets, draft.destinationWalletId);
  const keptCategoryName = keptArchivedRef(categories, draft.categoryId);

  const patch = (changes: Partial<MovementEditDraft>): void => {
    setDraft((previous) => ({ ...previous, ...changes }));
    setErrorCode(null);
  };

  function submit(): void {
    const result = submitMovementEdit(movement, draft, wallets, categories, today);
    if (!result.ok) {
      setErrorCode(result.code);
      return;
    }
    onSave(result.edit);
  }

  return (
    <Sheet
      visible={visible}
      title={TITLES[movement.type]}
      submitLabel={frenchStrings.manage.save}
      onSubmit={submit}
      onClose={onClose}
    >
      {/* Fixed type display: the edit API accepts no type field at all. */}
      <Text style={styles.label}>{frenchStrings.manage.typeLabel}</Text>
      <Text style={styles.typeValue}>{TYPE_LABELS[movement.type]}</Text>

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

      {kind !== null ? (
        <>
          <Text style={styles.label}>{frenchStrings.formWalletLabel}</Text>
          {activeWallets.length === 0 ? (
            <Text style={styles.empty}>{frenchStrings.formWalletEmpty}</Text>
          ) : (
            <ChipRow
              options={activeWallets}
              selectedId={draft.walletId}
              onSelect={(id) => patch({ walletId: id })}
            />
          )}
          {keptWalletName !== null && (
            <Text style={styles.kept}>
              {frenchStrings.edit.keptArchivedRef.replace('{name}', keptWalletName)}
            </Text>
          )}

          <Text style={styles.label}>{frenchStrings.formCategoryLabel}</Text>
          {activeCategories.length === 0 ? (
            <Text style={styles.empty}>{frenchStrings.formCategoryEmpty}</Text>
          ) : (
            <ChipRow
              options={activeCategories}
              selectedId={draft.categoryId}
              onSelect={(id) => patch({ categoryId: id })}
            />
          )}
          {keptCategoryName !== null && (
            <Text style={styles.kept}>
              {frenchStrings.edit.keptArchivedRef.replace('{name}', keptCategoryName)}
            </Text>
          )}
        </>
      ) : (
        <>
          <Text style={styles.label}>{frenchStrings.edit.sourceWalletLabel}</Text>
          {activeWallets.length === 0 ? (
            <Text style={styles.empty}>{frenchStrings.formWalletEmpty}</Text>
          ) : (
            <ChipRow
              options={activeWallets}
              selectedId={draft.sourceWalletId}
              onSelect={(id) => patch({ sourceWalletId: id })}
            />
          )}
          {keptSourceName !== null && (
            <Text style={styles.kept}>
              {frenchStrings.edit.keptArchivedRef.replace('{name}', keptSourceName)}
            </Text>
          )}

          <Text style={styles.label}>{frenchStrings.edit.destinationWalletLabel}</Text>
          {activeWallets.length === 0 ? (
            <Text style={styles.empty}>{frenchStrings.formWalletEmpty}</Text>
          ) : (
            <ChipRow
              options={activeWallets}
              selectedId={draft.destinationWalletId}
              onSelect={(id) => patch({ destinationWalletId: id })}
            />
          )}
          {keptDestinationName !== null && (
            <Text style={styles.kept}>
              {frenchStrings.edit.keptArchivedRef.replace('{name}', keptDestinationName)}
            </Text>
          )}
        </>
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
    </Sheet>
  );
}

const styles = StyleSheet.create({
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
  typeValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#20693b',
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
  kept: {
    fontSize: 13,
    fontStyle: 'italic',
    color: '#8a6d3b',
    backgroundColor: '#fdf6e3',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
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
});
