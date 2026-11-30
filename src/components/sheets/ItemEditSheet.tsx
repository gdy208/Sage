/**
 * Single-field edit bottom sheet (issue #12): rename an item or change its
 * emoji, for wallets and categories alike. A thin view — the name and
 * exactly-one-emoji rules live in `src/screens/manageLogic.ts`
 * (`validateEditValue` / `buildEditValue`). The sheet emits one trimmed
 * value; the caller routes it to `updateWallet`, `renameCategory` or
 * `setCategoryEmoji`. The category kind is never editable here: no field
 * for it, no operation behind it.
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';

import { frenchStrings } from '../../strings/fr';
import {
  buildEditValue,
  manageMessage,
  validateEditValue,
  type EditField,
} from '../../screens/manageLogic';
import Sheet from './Sheet';

export interface ItemEditSheetProps {
  readonly visible: boolean;
  /** Which single field this opening edits. */
  readonly field: EditField;
  readonly title: string;
  /** Current name, shown when `field` is `name`. */
  readonly initialName: string;
  /** Current emoji, shown when `field` is `emoji`. */
  readonly initialEmoji: string;
  readonly onClose: () => void;
  /** Called with the trimmed value; the repository write happens in the caller. */
  readonly onSave: (value: string) => void;
}

export default function ItemEditSheet({
  visible,
  field,
  title,
  initialName,
  initialEmoji,
  onClose,
  onSave,
}: ItemEditSheetProps) {
  // The caller mounts this sheet on every opening, so the state initializers
  // *are* the reset: the item's current value, never the previous edit.
  const [value, setValue] = useState(() => (field === 'name' ? initialName : initialEmoji));
  const [submitted, setSubmitted] = useState(false);

  const issue = submitted ? validateEditValue(field, value) : undefined;

  function submit(): void {
    setSubmitted(true);
    const next = buildEditValue(field, value);
    if (next !== undefined) {
      onSave(next);
    }
  }

  return (
    <Sheet
      visible={visible}
      title={title}
      submitLabel={frenchStrings.manage.save}
      onSubmit={submit}
      onClose={onClose}
    >
      <Text style={styles.label}>
        {field === 'name' ? frenchStrings.manage.nameLabel : frenchStrings.firstRun.emojiLabel}
      </Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={setValue}
        placeholder={
          field === 'name'
            ? frenchStrings.firstRun.namePlaceholder
            : frenchStrings.firstRun.emojiPlaceholder
        }
        autoCapitalize={field === 'name' ? 'sentences' : 'none'}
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
  error: {
    fontSize: 14,
    color: '#b00020',
  },
});
