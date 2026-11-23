import { memo, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius, space, useColours, type ColourName, type Palette } from '../theme';

import { UbText, type UbTextTone } from './UbText';

/**
 * The web's `UbButton` (`mlPrimitives.tsx` BUTTON_VARIANT / BUTTON_SIZE):
 * primary is the CTA fill, outlineNeutral a hairline card, ghost plain ink,
 * link accent ink. Heights are the web's — 32 / 40 / 46 — and a small button
 * still gets a 44 pt hit area through `hitSlop`, because a thumb is not a
 * mouse pointer.
 *
 * `busy` keeps the label (or `busyLabel`) beside a spinner rather than
 * replacing it, so the button does not change width under the finger.
 */
export type UbButtonVariant = 'primary' | 'outlineNeutral' | 'ghost' | 'link';
export type UbButtonSize = 'sm' | 'md' | 'lg';

const HEIGHT: Readonly<Record<UbButtonSize, number>> = { sm: 32, md: 40, lg: 46 };
const PAD: Readonly<Record<UbButtonSize, number>> = { sm: 10, md: space[4], lg: space[5] };

const FILL: Readonly<Record<UbButtonVariant, { bg?: ColourName; pressed?: ColourName; border?: ColourName; ink: UbTextTone }>> = {
  primary: { bg: 'cta', pressed: 'ctaPress', ink: 'onCta' },
  outlineNeutral: { bg: 'surfaceCard', pressed: 'surfaceActive', border: 'borderSubtle', ink: 'primary' },
  ghost: { pressed: 'surfaceActive', ink: 'primary' },
  link: { ink: 'accent' },
};

export interface UbButtonProps {
  readonly children: string;
  readonly onPress: () => void;
  readonly variant?: UbButtonVariant;
  readonly size?: UbButtonSize;
  readonly busy?: boolean;
  readonly busyLabel?: string;
  readonly disabled?: boolean;
  readonly fullWidth?: boolean;
  readonly icon?: ReactNode;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
}

const background = (colours: Palette, fill: (typeof FILL)[UbButtonVariant], pressed: boolean) => {
  const name = pressed ? fill.pressed ?? fill.bg : fill.bg;
  return name ? colours[name] : 'transparent';
};

function UbButtonBase({
  children,
  onPress,
  variant = 'primary',
  size = 'md',
  busy = false,
  busyLabel,
  disabled = false,
  fullWidth = false,
  icon,
  testID,
  style,
}: Readonly<UbButtonProps>) {
  const colours = useColours();
  const fill = FILL[variant];
  const inactive = disabled || busy;
  const slop = Math.max(0, (44 - HEIGHT[size]) / 2);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      accessibilityLabel={busy && busyLabel ? busyLabel : children}
      onPress={onPress}
      disabled={inactive}
      hitSlop={slop}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        { height: HEIGHT[size], paddingHorizontal: PAD[size], backgroundColor: background(colours, fill, pressed) },
        fill.border && { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colours[fill.border] },
        fullWidth && styles.full,
        disabled && !busy && styles.disabled,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={variant === 'primary' ? colours.ctaForeground : colours.textPrimary} />
      ) : (
        icon && <View>{icon}</View>
      )}
      <UbText
        variant={size === 'lg' ? 'buttonLg' : 'button'}
        tone={fill.ink}
        numberOfLines={1}
        style={variant === 'link' && styles.underline}
      >
        {busy && busyLabel ? busyLabel : children}
      </UbText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    borderRadius: radius.md,
  },
  full: { alignSelf: 'stretch' },
  disabled: { opacity: 0.5 },
  underline: { textDecorationLine: 'underline' },
});

export const UbButton = memo(UbButtonBase);
