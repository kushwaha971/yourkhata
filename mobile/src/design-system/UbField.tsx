import { forwardRef, memo, useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { fontFamily, radius, space, TYPE, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * A labelled text box with its error underneath — the web's `UbField` +
 * `UbTextInput` + `UbFieldError` in one, because on a phone the three are
 * never used apart. The error is announced (`accessibilityLiveRegion`) and
 * the box turns error-red only once there IS one: the web shipped a field
 * that opened red before anybody touched it, and that is not repeated here.
 *
 * `prefix` is drawn inside the box, left of the text (the `+91` of a phone).
 */
export interface UbFieldProps extends Omit<TextInputProps, 'style'> {
  readonly label: string;
  readonly error?: string;
  readonly prefix?: string;
  readonly trailing?: ReactNode;
}

export type TextInputRef = React.ComponentRef<typeof TextInput>;

const UbFieldBase = forwardRef<TextInputRef, UbFieldProps>(function UbField(
  { label, error, prefix, trailing, onFocus, onBlur, editable = true, ...input },
  ref
) {
  const colours = useColours();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colours.formError : focused ? colours.borderFocus : colours.borderStrong;
  return (
    <View style={styles.wrap}>
      <UbText variant="label" tone="secondary" nativeID={`${input.testID ?? label}-label`}>
        {label}
      </UbText>
      <View
        style={[
          styles.box,
          { borderColor, backgroundColor: colours.surfaceCard, },
          focused || error ? styles.thick : styles.thin,
          !editable && { backgroundColor: colours.surfaceSunken },
        ]}
      >
        {prefix && (
          <UbText variant="body" tone="secondary" style={styles.prefix}>
            {prefix}
          </UbText>
        )}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error}
          editable={editable}
          placeholderTextColor={colours.textTertiary}
          selectionColor={colours.primary500}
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
          style={[styles.input, { color: colours.textPrimary }]}
        />
        {trailing}
      </View>
      {error ? (
        <UbText variant="caption" tone="error" accessibilityLiveRegion="polite" testID={input.testID && `${input.testID}-error`}>
          {error}
        </UbText>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: space[1] + 2 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    borderRadius: radius.md,
    paddingHorizontal: space[3],
  },
  thin: { borderWidth: 1 },
  thick: { borderWidth: 2 },
  prefix: { marginRight: space[2] },
  input: {
    flex: 1,
    fontFamily: fontFamily('regular'),
    fontSize: TYPE.body.fontSize,
    paddingVertical: space[2],
  },
});

export const UbField = memo(UbFieldBase);
