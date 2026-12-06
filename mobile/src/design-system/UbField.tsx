import { forwardRef, memo, useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useFont } from '../i18n/useFont';
import { radius, space, TYPE, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * The canvas's text field (Foundations › Field states): a 14 pt label, a
 * 52-tall box with 14 corners, a 1.5 grey edge that turns 2 teal while
 * typing and 2 red when refused, an optional prefix behind a divider (the
 * `+91`), and a 13 pt hint or error underneath. The error is announced, and
 * the box turns red only once there IS one.
 */
export interface UbFieldProps extends Omit<TextInputProps, 'style'> {
  readonly label: string;
  /** The name stays for a screen reader; the row beside the field already shows it. */
  readonly labelHidden?: boolean;
  readonly error?: string;
  readonly hint?: string;
  readonly prefix?: string;
  readonly trailing?: ReactNode;
}

export type TextInputRef = React.ComponentRef<typeof TextInput>;

const UbFieldBase = forwardRef<TextInputRef, UbFieldProps>(function UbField(
  { label, labelHidden = false, error, hint, prefix, trailing, onFocus, onBlur, editable = true, ...input },
  ref
) {
  const colours = useColours();
  const [focused, setFocused] = useState(false);
  const { font } = useFont();
  // Components v2 (item 18): a soft grey pill at rest; a teal ring while typing, a red one when refused.
  const edge = error ? { borderWidth: 2, borderColor: colours.give, backgroundColor: colours.surface } : focused ? { borderWidth: 2, borderColor: colours.tealInk, backgroundColor: colours.surface } : { borderWidth: 2, borderColor: 'transparent', backgroundColor: colours.fill };
  return (
    <View style={styles.wrap}>
      {labelHidden ? null : (
        <UbText variant="fieldLabel" tone="ink2" style={styles.inset}>
          {label}
        </UbText>
      )}
      <View style={[styles.box, edge, !editable && styles.locked]}>
        {prefix ? (
          <>
            <UbText variant="inputValue" tone="muted">
              {prefix}
            </UbText>
            <View style={[styles.divider, { backgroundColor: colours.line }]} />
          </>
        ) : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          editable={editable}
          placeholderTextColor={colours.ph}
          selectionColor={colours.tealInk}
          maxFontSizeMultiplier={1.6}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, { color: colours.ink, fontFamily: font(input.value ? 'semibold' : 'regular') }]}
        />
        {trailing}
      </View>
      {error ? (
        <UbText variant="caption" tone="give" accessibilityLiveRegion="polite" style={styles.inset} testID={input.testID && `${input.testID}-error`}>
          {error}
        </UbText>
      ) : hint ? (
        <UbText variant="caption" tone="muted" style={styles.inset}>
          {hint}
        </UbText>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, borderRadius: radius.field, paddingLeft: 18, paddingRight: 8 },
  divider: { width: 1, height: 22 },
  input: { flex: 1, fontSize: TYPE.input.fontSize, paddingVertical: space[2] },
  locked: { opacity: 0.6 },
  inset: { paddingHorizontal: 16 },
});

export const UbField = memo(UbFieldBase);
