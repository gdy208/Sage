/**
 * Category creation bottom sheet (issue #12): the kind (income/expense),
 * a name and exactly one emoji. A thin view — validation and the repository
 * input live in `src/screens/manageLogic.ts`. The kind is chosen once here
 * and is immutable afterwards: no repository operation can change it
 * (docs/domain-model.md §4.13). The sheet emits a validated
 * {@link NewCategory} only; creation goes through `createCategory` in the
 * caller.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { NewCategory } from '../../db/repositories/categories';
import type { CategoryType } from '../../domain/validation';
import { frenchStrings } from '../../strings/fr';
import {
  buildCategorySheetInput,
  manageMessage,
  validateCategorySheetDraft,
  type CategorySheetDraft,
} from '../../screens/manageLogic';
import Sheet from './Sheet';

export interface CategorySheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  /** Called with a validated, trimmed input; creation happens in the caller. */
  readonly onCreate: (input: NewCategory) => void;
}

const KINDS: readonly CategoryType[] = ['income', 'expense'];

function emptyDraft(): CategorySheetDraft {
  return { type: 'income', name: '', emoji: '' };
}

function kindLabel(kind: CategoryType): string {
  return kind === 'income' ? frenchStrings.manage.typeIncome : frenchStrings.manage.typeExpense;
}

export default function CategorySheet({ visible, onClose, onCreate }: CategorySheetProps) {
  // The caller mounts this sheet on every opening, so the state initializers
  // *are* the reset: blank fields and the default kind, every time.
  const [draft, setDraft] = useState<CategorySheetDraft>(emptyDraft);
  const [submitted, setSubmitted] = useState(false);

  const issue = submitted ? validateCategorySheetDraft(draft) : undefined;

  function patch(partial: Partial<CategorySheetDraft>): void {
    setDraft((previous) => ({ ...previous, ...partial }));
  }

  function submit(): void {
    setSubmitted(true);
    const input = buildCategorySheetInput(draft);
    if (input !== undefined) {
      onCreate(input);
    }
  }

  return (
    <Sheet
      visible={visible}
      title={frenchStrings.manage.createCategory}
      submitLabel={frenchStrings.manage.create}
      onSubmit={submit}
      onClose={onClose}
    >
      <Text style={styles.label}>{frenchStrings.manage.typeLabel}</Text>
      <View style={styles.chipRow}>
        {KINDS.map((kind) => {
          const selected = draft.type === kind;
          return (
            <Pressable
              key={kind}
              onPress={() => patch({ type: kind })}
              style={selected ? styles.chipSelected : styles.chip}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={selected ? styles.chipLabelSelected : styles.chipLabel}>
                {kindLabel(kind)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>{frenchStrings.manage.nameLabel}</Text>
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
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipSelected: {
    borderWidth: 1,
    borderColor: '#20693b',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#f2f7f4',
  },
  chipLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#444',
  },
  chipLabelSelected: {
    fontSize: 15,
    fontWeight: '600',
    color: '#20693b',
  },
  error: {
    fontSize: 14,
    color: '#b00020',
  },
});
