/**
 * Standalone wallet and category management screen (issue #12).
 *
 * Lists every wallet and category with its archive state and offers the full
 * lifecycle: create (through the `WalletSheet` / `CategorySheet` bottom
 * sheets), rename, change emoji, archive, restore and delete. Rules are
 * enforced by the repositories and by `manageLogic` — archiving a wallet
 * whose computed balance is non-zero asks for a French confirmation showing
 * that balance (`computeBalance` + `formatFcfa`), and deleting a used item
 * surfaces the French refusal when the repository throws. Every successful
 * action reloads both lists, so a fresh item is selectable immediately.
 *
 * This screen is deliberately standalone: wiring a `Gérer` entry point into
 * the home navigation is a follow-up after the home-screen branch merges.
 * `movements` is a caller-supplied prop — the movement repository lives on
 * that branch, and this screen only reads it to compute balances (§6).
 *
 * Render tests are not possible in this repo, so every decision lives in
 * `src/screens/manageLogic.ts`, covered by unit tests; this file is the
 * view that binds those decisions to repositories and RN primitives.
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import CategorySheet from '../components/sheets/CategorySheet';
import ItemEditSheet from '../components/sheets/ItemEditSheet';
import WalletSheet from '../components/sheets/WalletSheet';
import type { SqlDriver } from '../db/driver';
import {
  archiveCategory,
  createCategory,
  deleteCategory,
  listCategories,
  renameCategory,
  restoreCategory,
  setCategoryEmoji,
  type Category,
  type NewCategory,
} from '../db/repositories/categories';
import {
  archiveWallet,
  createWallet,
  deleteWallet,
  listWallets,
  restoreWallet,
  updateWallet,
  WalletValidationError,
  type NewWallet,
} from '../db/repositories/wallets';
import type { Movement, Wallet } from '../domain/balances';
import { computeBalance } from '../domain/balances';
import { toIsoTimestamp } from '../domain/time';
import type { LocalDate } from '../domain/validation';
import { frenchStrings } from '../strings/fr';
import {
  archiveWalletWarning,
  deletionRefusalMessage,
  manageMessage,
  needsArchiveWarning,
  type EditField,
} from './manageLogic';

export interface ManageScreenProps {
  readonly driver: SqlDriver;
  /** Device-local reference date: balances and future-date limits use it. */
  readonly today: LocalDate;
  /** Every movement known to the caller, used to compute archive warnings (§6). */
  readonly movements: readonly Movement[];
}

/** Which item the edit sheet is open for. */
type EditTarget =
  | { readonly kind: 'wallet'; readonly walletId: string; readonly field: EditField }
  | { readonly kind: 'category'; readonly categoryId: string; readonly field: EditField };

/** Presentation may read the clock (unlike the domain). */
function stamp(): string {
  return toIsoTimestamp(new Date());
}

export default function ManageScreen({ driver, today, movements }: ManageScreenProps) {
  const [wallets, setWallets] = useState<readonly Wallet[]>([]);
  const [categories, setCategories] = useState<readonly Category[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [walletSheetOpen, setWalletSheetOpen] = useState(false);
  const [categorySheetOpen, setCategorySheetOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);

  /** Reload both lists; a failed reload is reported inline, never swallowed. */
  const refresh = useCallback(async (): Promise<void> => {
    try {
      const [nextWallets, nextCategories] = await Promise.all([
        listWallets(driver),
        listCategories(driver),
      ]);
      setWallets(nextWallets);
      setCategories(nextCategories);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [driver]);

  useEffect(() => {
    // Initial load (App.tsx pattern): the async closure only sets state
    // after the repository reads resolve, and an unmounted screen ignores
    // them. Post-mutation reloads go through `refresh` from event handlers.
    let active = true;
    const load = async (): Promise<void> => {
      try {
        const [nextWallets, nextCategories] = await Promise.all([
          listWallets(driver),
          listCategories(driver),
        ]);
        if (active) {
          setWallets(nextWallets);
          setCategories(nextCategories);
          setLoadFailed(false);
        }
      } catch {
        if (active) {
          setLoadFailed(true);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [driver]);

  /** Run one repository write; a failure shows the generic French message. */
  async function perform(action: () => Promise<void>): Promise<boolean> {
    try {
      await action();
      return true;
    } catch {
      Alert.alert(frenchStrings.manage.errorTitle, frenchStrings.manage.actionError);
      return false;
    }
  }

  /* ---------------- creation (through the sheets) ---------------- */

  async function handleCreateWallet(input: NewWallet): Promise<void> {
    try {
      await createWallet(driver, input, stamp());
      setWalletSheetOpen(false);
      await refresh();
    } catch (error) {
      Alert.alert(
        frenchStrings.manage.errorTitle,
        error instanceof WalletValidationError
          ? manageMessage(error.code)
          : frenchStrings.manage.actionError,
      );
    }
  }

  async function handleCreateCategory(input: NewCategory): Promise<void> {
    try {
      await createCategory(driver, input, stamp());
      setCategorySheetOpen(false);
      await refresh();
    } catch {
      Alert.alert(frenchStrings.manage.errorTitle, frenchStrings.manage.actionError);
    }
  }

  /* ---------------- wallet archive / restore / delete ---------------- */

  /** §4.15: a non-zero balance is confirmed in French with the amount shown. */
  function confirmArchiveWallet(wallet: Wallet): void {
    const balance = computeBalance(wallets, movements, wallet.id, today);
    if (!needsArchiveWarning(balance)) {
      void apply(() => archiveWallet(driver, wallet.id, stamp()));
      return;
    }
    Alert.alert(frenchStrings.manage.archiveWalletTitle, archiveWalletWarning(balance), [
      { text: frenchStrings.formCancel, style: 'cancel' },
      {
        text: frenchStrings.manage.archive,
        onPress: () => void apply(() => archiveWallet(driver, wallet.id, stamp())),
      },
    ]);
  }

  function confirmDeleteWallet(wallet: Wallet): void {
    Alert.alert(frenchStrings.manage.deleteWalletTitle, frenchStrings.manage.deleteConfirm, [
      { text: frenchStrings.formCancel, style: 'cancel' },
      {
        text: frenchStrings.manage.delete,
        style: 'destructive',
        onPress: () => void deleteWalletItem(wallet),
      },
    ]);
  }

  async function deleteWalletItem(wallet: Wallet): Promise<void> {
    try {
      await deleteWallet(driver, wallet.id);
    } catch (error) {
      // §4.12: a used wallet refuses deletion; show the mapped French text.
      Alert.alert(
        frenchStrings.manage.deleteRefusedTitle,
        deletionRefusalMessage(error) ?? frenchStrings.manage.actionError,
      );
      return;
    }
    await refresh();
  }

  /* ---------------- category archive / restore / delete ---------------- */

  function confirmDeleteCategory(category: Category): void {
    Alert.alert(frenchStrings.manage.deleteCategoryTitle, frenchStrings.manage.deleteConfirm, [
      { text: frenchStrings.formCancel, style: 'cancel' },
      {
        text: frenchStrings.manage.delete,
        style: 'destructive',
        onPress: () => void deleteCategoryItem(category),
      },
    ]);
  }

  async function deleteCategoryItem(category: Category): Promise<void> {
    try {
      await deleteCategory(driver, category.id);
    } catch (error) {
      Alert.alert(
        frenchStrings.manage.deleteRefusedTitle,
        deletionRefusalMessage(error) ?? frenchStrings.manage.actionError,
      );
      return;
    }
    await refresh();
  }

  /** One write followed by the immediate list refresh every action ends with. */
  async function apply(action: () => Promise<void>): Promise<void> {
    if (await perform(action)) {
      await refresh();
    }
  }

  /* ---------------- rename / emoji edit ---------------- */

  async function handleSaveEdit(value: string): Promise<void> {
    const target = editTarget;
    if (target === null) {
      return;
    }
    if (target.kind === 'wallet') {
      const patch = target.field === 'name' ? { name: value } : { emoji: value };
      if (await perform(() => updateWallet(driver, target.walletId, patch, stamp()))) {
        setEditTarget(null);
        await refresh();
      }
      return;
    }
    const action =
      target.field === 'name'
        ? () => renameCategory(driver, target.categoryId, value, stamp())
        : () => setCategoryEmoji(driver, target.categoryId, value, stamp());
    if (await perform(action)) {
      setEditTarget(null);
      await refresh();
    }
  }

  /* ---------------- rendering ---------------- */

  const editingWallet =
    editTarget !== null && editTarget.kind === 'wallet'
      ? wallets.find((wallet) => wallet.id === editTarget.walletId)
      : undefined;
  const editingCategory =
    editTarget !== null && editTarget.kind === 'category'
      ? categories.find((category) => category.id === editTarget.categoryId)
      : undefined;

  function openEdit(kind: EditTarget['kind'], id: string, field: EditField): void {
    setEditTarget(
      kind === 'wallet'
        ? { kind: 'wallet', walletId: id, field }
        : { kind: 'category', categoryId: id, field },
    );
  }

  function statusBadge(archived: boolean): string {
    return archived ? frenchStrings.manage.statusArchived : frenchStrings.manage.statusActive;
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>{frenchStrings.manage.title}</Text>
      {loadFailed && <Text style={styles.error}>{frenchStrings.manage.loadError}</Text>}

      <Text style={styles.section}>{frenchStrings.manage.walletsSection}</Text>
      {wallets.length === 0 && (
        <Text style={styles.empty}>{frenchStrings.manage.emptyWallets}</Text>
      )}
      {wallets.map((wallet) => {
        const archived = wallet.archivedAt !== null;
        return (
          <View key={wallet.id} style={styles.card}>
            <View style={styles.rowHeader}>
              <Text style={styles.emoji}>{wallet.emoji}</Text>
              <Text style={styles.name}>{wallet.name}</Text>
              <Text style={archived ? styles.badgeArchived : styles.badgeActive}>
                {statusBadge(archived)}
              </Text>
            </View>
            <View style={styles.actions}>
              <ActionButton
                label={frenchStrings.manage.rename}
                onPress={() => openEdit('wallet', wallet.id, 'name')}
              />
              <ActionButton
                label={frenchStrings.manage.changeEmoji}
                onPress={() => openEdit('wallet', wallet.id, 'emoji')}
              />
              {archived ? (
                <ActionButton
                  label={frenchStrings.manage.restore}
                  onPress={() => void apply(() => restoreWallet(driver, wallet.id, stamp()))}
                />
              ) : (
                <ActionButton
                  label={frenchStrings.manage.archive}
                  onPress={() => confirmArchiveWallet(wallet)}
                />
              )}
              <ActionButton
                label={frenchStrings.manage.delete}
                danger
                onPress={() => confirmDeleteWallet(wallet)}
              />
            </View>
          </View>
        );
      })}
      <Pressable
        onPress={() => setWalletSheetOpen(true)}
        style={styles.primaryButton}
        accessibilityRole="button"
      >
        <Text style={styles.primaryLabel}>{frenchStrings.manage.createWallet}</Text>
      </Pressable>

      <Text style={styles.section}>{frenchStrings.manage.categoriesSection}</Text>
      {categories.length === 0 && (
        <Text style={styles.empty}>{frenchStrings.manage.emptyCategories}</Text>
      )}
      {categories.map((category) => {
        const archived = category.archivedAt !== null;
        return (
          <View key={category.id} style={styles.card}>
            <View style={styles.rowHeader}>
              <Text style={styles.emoji}>{category.emoji}</Text>
              <Text style={styles.name}>{category.name}</Text>
              <Text style={styles.kind}>
                {category.type === 'income'
                  ? frenchStrings.manage.typeIncome
                  : frenchStrings.manage.typeExpense}
              </Text>
              <Text style={archived ? styles.badgeArchived : styles.badgeActive}>
                {statusBadge(archived)}
              </Text>
            </View>
            <View style={styles.actions}>
              <ActionButton
                label={frenchStrings.manage.rename}
                onPress={() => openEdit('category', category.id, 'name')}
              />
              <ActionButton
                label={frenchStrings.manage.changeEmoji}
                onPress={() => openEdit('category', category.id, 'emoji')}
              />
              {archived ? (
                <ActionButton
                  label={frenchStrings.manage.restore}
                  onPress={() => void apply(() => restoreCategory(driver, category.id, stamp()))}
                />
              ) : (
                <ActionButton
                  label={frenchStrings.manage.archive}
                  onPress={() => void apply(() => archiveCategory(driver, category.id, stamp()))}
                />
              )}
              <ActionButton
                label={frenchStrings.manage.delete}
                danger
                onPress={() => confirmDeleteCategory(category)}
              />
            </View>
          </View>
        );
      })}
      <Pressable
        onPress={() => setCategorySheetOpen(true)}
        style={styles.primaryButton}
        accessibilityRole="button"
      >
        <Text style={styles.primaryLabel}>{frenchStrings.manage.createCategory}</Text>
      </Pressable>

      {/* Sheets mount on every opening, which resets their drafts by construction. */}
      {walletSheetOpen && (
        <WalletSheet
          visible
          today={today}
          onClose={() => setWalletSheetOpen(false)}
          onCreate={(input) => void handleCreateWallet(input)}
        />
      )}
      {categorySheetOpen && (
        <CategorySheet
          visible
          onClose={() => setCategorySheetOpen(false)}
          onCreate={(input) => void handleCreateCategory(input)}
        />
      )}
      {editTarget !== null && editTarget.kind === 'wallet' && editingWallet !== undefined && (
        <ItemEditSheet
          visible
          field={editTarget.field}
          title={
            editTarget.field === 'name'
              ? frenchStrings.manage.rename
              : frenchStrings.manage.changeEmoji
          }
          initialName={editingWallet.name}
          initialEmoji={editingWallet.emoji}
          onClose={() => setEditTarget(null)}
          onSave={(value) => void handleSaveEdit(value)}
        />
      )}
      {editTarget !== null && editTarget.kind === 'category' && editingCategory !== undefined && (
        <ItemEditSheet
          visible
          field={editTarget.field}
          title={
            editTarget.field === 'name'
              ? frenchStrings.manage.rename
              : frenchStrings.manage.changeEmoji
          }
          initialName={editingCategory.name}
          initialEmoji={editingCategory.emoji}
          onClose={() => setEditTarget(null)}
          onSave={(value) => void handleSaveEdit(value)}
        />
      )}
    </ScrollView>
  );
}

/** One small action button inside a row; `danger` marks a destructive action. */
function ActionButton({
  label,
  danger = false,
  onPress,
}: {
  readonly label: string;
  readonly danger?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.actionButton, danger && styles.actionDanger]}
      accessibilityRole="button"
    >
      <Text style={[styles.actionLabel, danger && styles.actionLabelDanger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#fff',
  },
  container: {
    padding: 24,
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
  },
  section: {
    fontSize: 18,
    fontWeight: '700',
    color: '#20693b',
    marginTop: 8,
  },
  card: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  emoji: {
    fontSize: 22,
  },
  name: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  kind: {
    fontSize: 13,
    fontWeight: '600',
    color: '#444',
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeActive: {
    fontSize: 13,
    fontWeight: '600',
    color: '#20693b',
    backgroundColor: '#f2f7f4',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeArchived: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6b6b6b',
    backgroundColor: '#eee',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionButton: {
    borderWidth: 1,
    borderColor: '#20693b',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  actionDanger: {
    borderColor: '#b00020',
  },
  actionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#20693b',
  },
  actionLabelDanger: {
    color: '#b00020',
  },
  primaryButton: {
    backgroundColor: '#20693b',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  empty: {
    fontSize: 15,
    color: '#6b6b6b',
  },
  error: {
    fontSize: 14,
    color: '#b00020',
  },
});
