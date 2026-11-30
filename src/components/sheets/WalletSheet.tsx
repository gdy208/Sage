/**
 * Wallet creation bottom sheet (issue #12): a name, exactly one emoji, an
 * opening amount and an opening date. A thin view — validation, parsing and
 * the repository input live in `src/screens/manageLogic.ts`, which reuses
 * the first-run parsers (`parseOpeningAmount` accepts grouped input such as
 * `'10 000'`; `validateDraftDate` defaults to today, accepts the past and
 * rejects the future). The sheet emits a validated {@link NewWallet} only;
 * creation itself goes through `createWallet` in the caller.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput } from 'react-native';

import type { NewWallet } from '../../db/repositories/wallets';
import { formatFcfa } from '../../domain/format';
import type { LocalDate } from '../../domain/validation';
import { frenchStrings } from '../../strings/fr';
import { parseOpeningAmount } from '../../screens/firstRunLogic';
import {
  buildWalletSheetInput,
  manageMessage,
  validateWalletSheetDraft,
  type WalletSheetDraft,
} from '../../screens/manageLogic';
import Sheet from './Sheet';

export interface WalletSheetProps {
  readonly visible: boolean;
  /** Device-local today: the date default, and the future-date limit. */
  readonly today: LocalDate;
  readonly onClose: () => void;
  /** Called with a validated, trimmed input; creation happens in the caller. */
  readonly onCreate: (input: NewWallet) => void;
}

function emptyDraft(today: LocalDate): WalletSheetDraft {
  return { name: '', emoji: '', amountText: '', openingDateText: today };
}

export default function WalletSheet({ visible, today, onClose, onCreate }: WalletSheetProps) {
  // The caller mounts this sheet on every opening, so the state initializers
  // *are* the reset: a cancelled sheet never leaks half-typed values.
  const [draft, setDraft] = useState<WalletSheetDraft>(() => emptyDraft(today));
  const [submitted, setSubmitted] = useState(false);

  const issue = submitted ? validateWalletSheetDraft(draft, today) : undefined;
  const parsed = parseOpeningAmount(draft.amountText);

  function patch(partial: Partial<WalletSheetDraft>): void {
    setDraft((previous) => ({ ...previous, ...partial }));
  }

  function submit(): void {
    setSubmitted(true);
    const input = buildWalletSheetInput(draft, today);
    if (input !== undefined) {
      onCreate(input);
    }
  }

  return (
    <Sheet
      visible={visible}
      title={frenchStrings.manage.createWallet}
      submitLabel={frenchStrings.manage.create}
      onSubmit={submit}
      onClose={onClose}
    >
      <Text style={styles.label}>{frenchStrings.firstRun.nameLabel}</Text>
      <TextInput
        style={styles.input}
        value={draft.name}
        onChangeText={(name) => patch({ name })}
        placeholder={frenchStrings.firstRun.namePlaceholder}
        autoCapitalize="sentences"
      />
      <Text style={styles.label}>{frenchStrings.firstRun.emojiLabel}</Text>
      <TextInput
        style={styles.input}
        value={draft.emoji}
        onChangeText={(emoji) => patch({ emoji })}
        placeholder={frenchStrings.firstRun.emojiPlaceholder}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Text style={styles.label}>{frenchStrings.firstRun.openingAmountLabel}</Text>
      <TextInput
        style={styles.input}
        value={draft.amountText}
        onChangeText={(amountText) => patch({ amountText })}
        placeholder={frenchStrings.firstRun.openingAmountPlaceholder}
        keyboardType="number-pad"
      />
      {parsed.ok && <Text style={styles.preview}>{formatFcfa(parsed.amount)}</Text>}
      <Text style={styles.label}>{frenchStrings.firstRun.openingDateLabel}</Text>
      <TextInput
        style={styles.input}
        value={draft.openingDateText}
        onChangeText={(openingDateText) => patch({ openingDateText })}
        placeholder={frenchStrings.firstRun.openingDatePlaceholder}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Pressable
        onPress={() => patch({ openingDateText: today })}
        style={styles.todayButton}
        accessibilityRole="button"
      >
        <Text style={styles.todayLabel}>{frenchStrings.formSetToday}</Text>
      </Pressable>
      {issue !== undefined && <Text style={styles.error}>{manageMessage(issue)}</Text>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  preview: {
    fontSize: 15,
    color: '#20693b',
    fontWeight: '600',
  },
  todayButton: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#20693b',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#f2f7f4',
  },
  todayLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#20693b',
  },
  error: {
    fontSize: 14,
    color: '#b00020',
  },
});
