import type { ReactNode } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Button } from './form';
import { breakpoint, color, radius, space, type, width } from './theme';
import { useReducedMotion } from './useReducedMotion';

const safeBottom = Platform.OS === 'web' ? ({ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' } as object) : null;

/**
 * Asks before doing something that matters. A sheet from the bottom on a phone, a centred box on a wide window.
 * Tapping outside or pressing Escape cancels; focus starts on Cancel.
 * - `visible`
 * - `title`: the question; `body`: what will happen; `children`: anything extra under the body
 * - `confirmLabel`: say the action ("Undo payment"), not "OK"
 * - `cancelLabel`: default "Cancel"
 * - `destructive`: red confirm button
 * - `confirmDisabled`: confirm can't be pressed yet, e.g. a box in `children` isn't ticked
 * - `busy`: spinner on confirm, and the sheet can't be closed
 * - `error`: shown above the buttons
 * - `onConfirm`, `onCancel`: the caller hides the sheet
 */
export function ConfirmSheet({
  visible,
  title,
  body,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive,
  confirmDisabled,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  body?: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  confirmDisabled?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const wide = useWindowDimensions().width >= breakpoint;
  const reduced = useReducedMotion();
  const cancel = () => {
    if (!busy) onCancel();
  };
  return (
    <Modal {...({ 'aria-label': title } as object)} visible={visible} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={cancel}>
      <View style={[styles.frame, wide && styles.frameWide]}>
        {/* A plain view, so it can be tapped but never takes keyboard focus. */}
        <View style={[StyleSheet.absoluteFill, styles.scrim]} onStartShouldSetResponder={() => true} onResponderRelease={cancel} />
        <View style={[styles.sheet, wide ? styles.sheetWide : safeBottom]}>
          {/* On a short screen or with large text the question scrolls and the buttons stay in view. */}
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            <Text accessibilityRole="header" aria-level={2} style={styles.title}>
              {title}
            </Text>
            {body ? <Text style={styles.body}>{body}</Text> : null}
            {children}
          </ScrollView>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          <View style={[styles.actions, wide && styles.actionsWide]}>
            <Button label={cancelLabel} variant="secondary" disabled={busy} onPress={cancel} style={wide && styles.half} />
            <Button label={confirmLabel} variant={destructive ? 'destructive' : 'primary'} busy={busy} disabled={confirmDisabled} onPress={onConfirm} style={wide && styles.half} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, justifyContent: 'flex-end' },
  frameWide: { justifyContent: 'center', alignItems: 'center' },
  scrim: { backgroundColor: color.scrim },
  sheet: { width: '100%', backgroundColor: color.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, paddingTop: space.xl, gap: space.sm, maxHeight: '100%' },
  scroll: { flexShrink: 1 },
  content: { gap: space.sm },
  sheetWide: { maxWidth: width.form, borderRadius: radius.lg, padding: space.xl },
  title: { ...type.heading, color: color.ink },
  body: { ...type.body, color: color.muted },
  error: { ...type.bodyStrong, color: color.error },
  // Cancel is first in the page so it gets focus first; on a phone it shows underneath.
  actions: { flexDirection: 'column-reverse', gap: space.sm, marginTop: space.lg },
  actionsWide: { flexDirection: 'row' },
  half: { flex: 1 },
});
