import { memo, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { radius, space, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * The web's `UbOtpInput`: N cells that fill as the code is typed, and the
 * last digit IS the submit (`onComplete`).
 *
 * Underneath it is ONE hidden text box, not N, for the reason the platform
 * autofill gives: iOS's "From Messages" chip and Android's SMS/WhatsApp
 * code suggestion paste the whole code into one field, and six separate boxes
 * would receive it in the first one and drop the rest.
 */
export interface UbOtpInputProps {
  readonly length: number;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onComplete: (value: string) => void;
  readonly label: string;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly autoFocus?: boolean;
  readonly testID?: string;
}

function UbOtpInputBase({
  length,
  value,
  onChange,
  onComplete,
  label,
  invalid,
  disabled,
  autoFocus,
  testID,
}: Readonly<UbOtpInputProps>) {
  const colours = useColours();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (!autoFocus) return undefined;
    // After the screen's own transition, or the keyboard opens and closes.
    const timer = setTimeout(() => input.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  const change = (raw: string): void => {
    const digits = raw.replace(/\D/g, '').slice(0, length);
    onChange(digits);
    if (digits.length === length) onComplete(digits);
  };

  return (
    <Pressable
      onPress={() => input.current?.focus()}
      accessible={false}
      style={styles.row}
      disabled={disabled}
    >
      {Array.from({ length }, (_, i) => {
        const active = i === Math.min(value.length, length - 1);
        return (
          <View
            key={i}
            style={[
              styles.cell,
              {
                backgroundColor: colours.surfaceCard,
                borderColor: invalid ? colours.formError : active ? colours.borderFocus : colours.borderStrong,
              },
              invalid || active ? styles.thick : styles.thin,
            ]}
          >
            <UbText variant="figure" tabular importantForAccessibility="no">
              {value[i] ?? ''}
            </UbText>
          </View>
        );
      })}
      <TextInput
        ref={input}
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={change}
        editable={!disabled}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        caretHidden
        style={styles.hidden}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space[2], justifyContent: 'space-between' },
  cell: {
    flex: 1,
    maxWidth: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thin: { borderWidth: 1 },
  thick: { borderWidth: 2 },
  // Kept on screen and sized, because an off-screen input does not receive autofill on iOS.
  hidden: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.011, color: 'transparent' },
});

export const UbOtpInput = memo(UbOtpInputBase);
