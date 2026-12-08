import { memo, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BRAND, radius, space, useColours } from '../theme';

import { UbIcon } from './UbIcon';
import { UbSnackbar } from './UbSnackbar';
import { UbText } from './UbText';

/**
 * The canvas's bottom sheet (Shared components): rises over a 48% scrim,
 * 24 pt top corners, a 40×5 grabber, a 19 pt title, then its rows. Closed by
 * the scrim or Android's back button (`onRequestClose`).
 *
 * It rises with the keyboard and its rows scroll: a sheet with a search box
 * (expense category, 5 Dec) had every result hidden under the keyboard, and a
 * long list (units, parties) ran off the top of the screen.
 */
function UbActionSheetBase({
  open,
  onClose,
  title,
  closeLabel,
  children,
  footer,
}: Readonly<{ open: boolean; onClose: () => void; title: string; closeLabel: string; children: ReactNode; footer?: ReactNode }>) {
  const colours = useColours();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={[styles.fill, { backgroundColor: BRAND.scrim }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} style={styles.fill} onPress={onClose} />
        <View testID="action-sheet" style={[styles.sheet, { backgroundColor: colours.surface, paddingBottom: insets.bottom + 30 }]}>
          <View style={[styles.grabber, { backgroundColor: colours.strong }]} />
          <UbText variant="sheetTitle" accessibilityRole="header" style={styles.title}>
            {title}
          </UbText>
          <ScrollView style={styles.rows} contentContainerStyle={styles.rowsInner} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" overScrollMode="never">
            {children}
          </ScrollView>
          {/* A form's action stays in reach over the keyboard rather than scrolling away under it. */}
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
        {/* A Modal draws over the app's own snackbar: a refusal said while a sheet is open
            was invisible (a scheme's 400, 6 Dec). The same snackbar is drawn inside it too. */}
        <UbSnackbar />
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** One choice in a sheet: 52 tall, 12 corners; the current one is tinted teal with a tick. */
export const UbSheetOption = memo(function UbSheetOptionBase({
  label,
  selected,
  onPress,
  testID,
}: Readonly<{ label: string; selected: boolean; onPress: () => void; testID?: string }>) {
  const colours = useColours();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, { backgroundColor: selected ? colours.tealBg : pressed ? colours.line : colours.fill }]}
    >
      <UbText variant={selected ? 'rowTitle' : 'input'} tone={selected ? 'teal' : 'ink'} style={styles.optionText}>
        {label}
      </UbText>
      {selected ? (
        <View style={[styles.tick, { backgroundColor: BRAND.teal }]}>
          <UbIcon name="check" size={14} color={BRAND.white} strokeWidth={3.2} />
        </View>
      ) : (
        <View style={[styles.ring, { borderColor: colours.strong }]} />
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  rows: { flexGrow: 0 },
  rowsInner: { gap: space[2] },
  footer: { paddingTop: space[3], gap: space[2] },
  fill: { flex: 1 },
  sheet: { maxHeight: '88%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 10, paddingHorizontal: space[4], gap: 8 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3 },
  title: { marginTop: 14, marginBottom: 6, marginHorizontal: 4 },
  // Components v2 (item 24): each choice a pill; the chosen one light teal with a round tick.
  option: { minHeight: 56, borderRadius: 28, paddingLeft: 20, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  tick: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 24, height: 24, borderRadius: 12, borderWidth: 2 },
  optionText: { flex: 1 },
});

export const UbActionSheet = memo(UbActionSheetBase);
