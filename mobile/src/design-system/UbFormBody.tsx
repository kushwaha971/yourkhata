import { memo, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardAwareScroll } from '../hooks/useKeyboardAwareScroll';
import { useColours } from '../theme';

/**
 * A form's body, as the canvas draws its forms: the fields scroll, and the
 * main button sits in a white footer at the bottom.
 *
 * While the keyboard is open the footer moves INTO the scrolling content,
 * right under the fields. Pinned, the header, the footer and the keyboard
 * took all of a 720x1280 phone and the code boxes were not on screen at all
 * (found on the emulator). Inline, the field being typed in and its button
 * share the room above the keyboard, and the scroll brings them into view.
 * `below` is what reads after the button then (a note), so it never pushes
 * the button under the keyboard.
 * Edge-to-edge Android does not resize for the keyboard, so the body is
 * padded by its height.
 */
function UbFormBodyBase({ children, footer, below }: Readonly<{ children: ReactNode; footer: ReactNode; below?: ReactNode }>) {
  const insets = useSafeAreaInsets();
  const colours = useColours();
  const keyboard = useKeyboardAwareScroll();
  const open = keyboard.inset > 0;
  return (
    <View style={[styles.fill, { paddingBottom: keyboard.inset }]}>
      <ScrollView ref={keyboard.ref} contentContainerStyle={styles.main} keyboardShouldPersistTaps="handled">
        {children}
        {open ? <View style={styles.inline}>{footer}</View> : null}
        {below}
      </ScrollView>
      {/* Above the phone's own bar: gesture line or the three buttons (owner, 12 Dec 2026: the Next button sat under them). */}
      {open ? null : <View style={[styles.footer, { backgroundColor: colours.surface, borderTopColor: colours.line, paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>{footer}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  main: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
  inline: { gap: 8, paddingTop: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8, borderTopWidth: 1 },
});

export const UbFormBody = memo(UbFormBodyBase);
