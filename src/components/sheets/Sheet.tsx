/**
 * Shared bottom-sheet shell for the management flow (issue #12): one native
 * `Modal` with a transparent, tappable backdrop, a rounded-top panel docked
 * to the bottom of the screen, a scrollable body and fixed cancel/submit
 * actions. Titles and labels arrive as props — this component holds no rule,
 * only presentation (render tests are not possible in this repo, so every
 * decision lives in `src/screens/manageLogic.ts`, covered by unit tests).
 */
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { frenchStrings } from '../../strings/fr';

export interface SheetProps {
  /** Whether the sheet is on screen; hiding it never resets the caller's data. */
  readonly visible: boolean;
  readonly title: string;
  /** Label of the primary action, for example `Créer` or `Enregistrer`. */
  readonly submitLabel: string;
  readonly onSubmit: () => void;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

export default function Sheet({
  visible,
  title,
  submitLabel,
  onSubmit,
  onClose,
  children,
}: SheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={styles.backdropTouch}
          onPress={onClose}
          accessibilityLabel={frenchStrings.manage.close}
        />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button">
              <Text style={styles.closeLabel}>{frenchStrings.manage.close}</Text>
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
          >
            {children}
          </ScrollView>
          <View style={styles.actions}>
            <Pressable onPress={onClose} style={styles.secondaryButton}>
              <Text style={styles.secondaryLabel}>{frenchStrings.formCancel}</Text>
            </Pressable>
            <Pressable onPress={onSubmit} style={styles.primaryButton}>
              <Text style={styles.buttonLabel}>{submitLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  backdropTouch: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 24,
    maxHeight: '86%',
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#ddd',
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 8,
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
  },
  closeLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#20693b',
  },
  content: {
    gap: 8,
    paddingBottom: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    paddingTop: 4,
  },
  secondaryButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#20693b',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#20693b',
  },
  primaryButton: {
    flex: 1,
    backgroundColor: '#20693b',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
});
