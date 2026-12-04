import { memo, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { BRAND, radius, space, toneInk, useColours } from '../theme';

import { UbText, type UbTextTone } from './UbText';

/**
 * The canvas's buttons (Foundations › Buttons):
 * - `primary`: saffron, 52 tall, the one main action on a screen;
 * - `get` / `give` / `teal`: the money buttons, 54 tall, white text (dark text in dark mode);
 * - `outline`: the safe choice in a dialog, 48 tall;
 * - `outlineGive`: Sign out and other leaving actions, red text on a pale red edge, 52 tall;
 * - `text`: a teal text button, 44 tall.
 *
 * `busy` keeps the label (or `busyLabel`) beside a spinner, so the button
 * does not change width under the finger, and cannot be pressed twice.
 */
export type UbButtonVariant = 'primary' | 'get' | 'give' | 'teal' | 'outline' | 'outlineGive' | 'text';

const HEIGHT: Readonly<Record<UbButtonVariant, number>> = { primary: 52, get: 54, give: 54, teal: 54, outline: 48, outlineGive: 52, text: 44 };

export interface UbButtonProps {
  readonly children: string;
  readonly onPress: () => void;
  readonly variant?: UbButtonVariant;
  readonly busy?: boolean;
  readonly busyLabel?: string;
  readonly disabled?: boolean;
  readonly fullWidth?: boolean;
  readonly icon?: ReactNode;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
}

function UbButtonBase({
  children,
  onPress,
  variant = 'primary',
  busy = false,
  busyLabel,
  disabled = false,
  fullWidth = false,
  icon,
  testID,
  style,
}: Readonly<UbButtonProps>) {
  const colours = useColours();
  const inactive = disabled || busy;
  const fill =
    variant === 'primary'
      ? BRAND.saffron
      : variant === 'outline' || variant === 'outlineGive'
        ? colours.surface
        : variant === 'text'
          ? 'transparent'
          : toneInk(colours, variant);
  const textTone: UbTextTone = variant === 'primary' ? 'onSaffron' : variant === 'outline' ? 'ink' : variant === 'outlineGive' ? 'give' : variant === 'text' ? 'teal' : 'onTone';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      accessibilityLabel={busy && busyLabel ? busyLabel : children}
      onPress={onPress}
      disabled={inactive}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        { height: HEIGHT[variant], backgroundColor: fill, borderRadius: variant === 'outline' ? 12 : radius.button },
        variant === 'outline' && { borderWidth: 1.5, borderColor: colours.strong },
        variant === 'outlineGive' && { borderWidth: 1.5, borderColor: colours.giveLine },
        fullWidth && styles.full,
        pressed && styles.pressed,
        inactive && styles.inactive,
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={variant === 'primary' ? BRAND.onSaffron : colours.ink} /> : icon && <View>{icon}</View>}
      {/* A full-width button gives its words the whole row. Sized to its own measured
          width, Devanagari came out narrower than it draws: "नया व्यापार जोड़ें" wrapped
          its last word onto a second line that the button's height hid (emulator). */}
      <UbText variant={variant === 'text' ? 'textButton' : 'button'} tone={textTone} numberOfLines={2} align="center" style={fullWidth && !busy && !icon ? styles.fill : undefined}>
        {busy && busyLabel ? busyLabel : children}
      </UbText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingHorizontal: space[4] },
  full: { alignSelf: 'stretch' },
  fill: { flex: 1 },
  // Motion page: a press darkens one step and shrinks to 98%.
  pressed: { opacity: 0.88, transform: [{ scale: 0.98 }] },
  inactive: { opacity: 0.6 },
});

export const UbButton = memo(UbButtonBase);
