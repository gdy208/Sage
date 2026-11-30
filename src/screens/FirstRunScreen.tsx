import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { SqlDriver } from '../db/driver';
import { createWallet, listWallets, WalletValidationError, type NewWallet } from '../db/repositories/wallets';
import type { Wallet } from '../domain/balances';
import { formatFcfa, formatFrenchDate } from '../domain/format';
import { toIsoTimestamp } from '../domain/time';
import { validateLocalDate, type LocalDate } from '../domain/validation';
import { frenchStrings } from '../strings/fr';
import {
  buildWalletInput,
  firstRunMessage,
  NAME_SUGGESTIONS,
  parseOpeningAmount,
  validateDraftDate,
  validateDrafts,
  type FirstRunIssueCode,
  type WalletDraft,
} from './firstRunLogic';

export interface FirstRunScreenProps {
  readonly driver: SqlDriver;
  /** Device-local reference date: today's default and the future-date limit. */
  readonly today: LocalDate;
  /** Called with the stored wallets once creation succeeds. */
  readonly onCreated: (wallets: readonly Wallet[]) => void;
}

let draftSequence = 0;

function emptyDraft(today: LocalDate): WalletDraft {
  draftSequence += 1;
  return {
    key: `draft-${draftSequence}`,
    name: '',
    emoji: '',
    amountText: '',
    openingDateText: today,
  };
}

/**
 * First-run screen (issue #10, #36): build several wallets in one pass, each
 * with a name (free text or one of the suggestion chips), an emoji, an
 * integer FCFA starting balance and an editable opening date (today by
 * default, never in the future), then hand the stored wallets back to the
 * caller. Every message is French; invalid rows are reported inline after
 * the first submission attempt. Nothing is ever created without an explicit
 * submission of this screen.
 */
export default function FirstRunScreen({ driver, today, onCreated }: FirstRunScreenProps) {
  const [drafts, setDrafts] = useState<readonly WalletDraft[]>(() => [emptyDraft(today)]);
  const [showIssues, setShowIssues] = useState(false);
  const [globalMessage, setGlobalMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function updateDraft(key: string, patch: Partial<Omit<WalletDraft, 'key'>>): void {
    setDrafts((previous) =>
      previous.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)),
    );
    setGlobalMessage(null);
  }

  function addDraft(): void {
    setDrafts((previous) => [...previous, emptyDraft(today)]);
    setGlobalMessage(null);
  }

  function removeDraft(key: string): void {
    setDrafts((previous) => previous.filter((draft) => draft.key !== key));
    setGlobalMessage(null);
  }

  async function submit(): Promise<void> {
    setGlobalMessage(null);
    if (drafts.length === 0) {
      setGlobalMessage(firstRunMessage('noWallets'));
      return;
    }
    setShowIssues(true);
    if (validateDrafts(drafts, today).length > 0) {
      return;
    }
    const dateValidity = validateLocalDate(today);
    if (!dateValidity.ok) {
      setGlobalMessage(firstRunMessage(dateValidity.code));
      return;
    }
    const inputs = drafts
      .map((draft) => buildWalletInput(draft, today))
      .filter((input): input is NewWallet => input !== undefined);
    const now = toIsoTimestamp(new Date());
    setBusy(true);
    try {
      for (const input of inputs) {
        await createWallet(driver, input, now);
      }
      onCreated(await listWallets(driver));
    } catch (error) {
      const code: FirstRunIssueCode =
        error instanceof WalletValidationError ? error.code : 'saveError';
      setGlobalMessage(firstRunMessage(code));
    } finally {
      setBusy(false);
    }
  }

  const issues = showIssues ? validateDrafts(drafts, today) : [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>{frenchStrings.firstRun.title}</Text>
      <Text style={styles.subtitle}>{frenchStrings.firstRun.subtitle}</Text>
      {globalMessage !== null && <Text style={styles.error}>{globalMessage}</Text>}
      {drafts.length === 0 && (
        <Text style={styles.error}>{frenchStrings.firstRun.emptyList}</Text>
      )}
      {drafts.map((draft) => {
        const issue = issues.find((candidate) => candidate.key === draft.key);
        const parsed = parseOpeningAmount(draft.amountText);
        const dateProblem = validateDraftDate(draft, today);
        const datePreview =
          dateProblem === undefined ? formatFrenchDate(draft.openingDateText.trim()) : null;
        const dateIssue = showIssues ? dateProblem : undefined;
        return (
          <View key={draft.key} style={styles.card}>
            <Text style={styles.label}>{frenchStrings.firstRun.nameLabel}</Text>
            <TextInput
              style={styles.input}
              value={draft.name}
              onChangeText={(text) => updateDraft(draft.key, { name: text })}
              placeholder={frenchStrings.firstRun.namePlaceholder}
              autoCapitalize="sentences"
            />
            <Text style={styles.label}>{frenchStrings.firstRun.nameSuggestionsLabel}</Text>
            <View style={styles.chipRow}>
              {NAME_SUGGESTIONS.map((suggestion) => (
                <Pressable
                  key={suggestion}
                  onPress={() => updateDraft(draft.key, { name: suggestion })}
                  style={styles.chip}
                >
                  <Text style={styles.chipLabel}>{suggestion}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>{frenchStrings.firstRun.emojiLabel}</Text>
            <TextInput
              style={styles.input}
              value={draft.emoji}
              onChangeText={(text) => updateDraft(draft.key, { emoji: text })}
              placeholder={frenchStrings.firstRun.emojiPlaceholder}
              maxLength={8}
            />
            <Text style={styles.label}>{frenchStrings.firstRun.openingAmountLabel}</Text>
            <TextInput
              style={styles.input}
              value={draft.amountText}
              onChangeText={(text) => updateDraft(draft.key, { amountText: text })}
              placeholder={frenchStrings.firstRun.openingAmountPlaceholder}
              keyboardType="number-pad"
            />
            {parsed.ok && <Text style={styles.preview}>{formatFcfa(parsed.amount)}</Text>}
            <Text style={styles.label}>{frenchStrings.firstRun.openingDateLabel}</Text>
            <TextInput
              style={styles.input}
              value={draft.openingDateText}
              onChangeText={(text) => updateDraft(draft.key, { openingDateText: text })}
              placeholder={frenchStrings.firstRun.openingDatePlaceholder}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {datePreview !== null && <Text style={styles.preview}>{datePreview}</Text>}
            {issue !== undefined && issue.code !== dateIssue && (
              <Text style={styles.error}>{firstRunMessage(issue.code)}</Text>
            )}
            {dateIssue !== undefined && <Text style={styles.error}>{firstRunMessage(dateIssue)}</Text>}
            <Pressable onPress={() => removeDraft(draft.key)} style={styles.removeButton}>
              <Text style={styles.removeLabel}>{frenchStrings.firstRun.removeRow}</Text>
            </Pressable>
          </View>
        );
      })}
      <Pressable onPress={addDraft} style={styles.secondaryButton}>
        <Text style={styles.secondaryLabel}>{frenchStrings.firstRun.addRow}</Text>
      </Pressable>
      <Pressable onPress={() => void submit()} disabled={busy} style={styles.primaryButton}>
        <Text style={styles.buttonLabel}>{frenchStrings.firstRun.submit}</Text>
      </Pressable>
    </ScrollView>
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
  subtitle: {
    fontSize: 16,
    color: '#444',
  },
  card: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 12,
    padding: 16,
    gap: 6,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: '#20693b',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#f2f7f4',
  },
  chipLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#20693b',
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
  error: {
    fontSize: 14,
    color: '#b00020',
  },
  primaryButton: {
    backgroundColor: '#20693b',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#20693b',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  removeButton: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  removeLabel: {
    fontSize: 14,
    color: '#b00020',
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  secondaryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#20693b',
  },
});
