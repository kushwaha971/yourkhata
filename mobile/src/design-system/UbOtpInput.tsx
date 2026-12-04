import { memo, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { radius, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * The canvas's code boxes: six 56-tall cells with 12 corners and a 2 pt
 * edge — teal on the box being typed into, red with a red tint when the code
 * was refused — and the last digit IS the submit (`onComplete`).
 *
 * Underneath it is ONE hidden text box, not six: iOS's "From Messages" chip
 * and Android's code suggestion paste the whole code into one field.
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

function UbOtpInputBase({ length, value, onChange, onComplete, label, invalid, disabled, autoFocus, testID }: Readonly<UbOtpInputProps>) {
  const colours = useColours();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (!autoFocus) return undefined;
    const timer = setTimeout(() => input.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  const change = (raw: string): void => {
    const digits = raw.replace(/\D/g, '').slice(0, length);
    onChange(digits);
    if (digits.length === length) onComplete(digits);
  };

  return (
    <Pressable onPress={() => input.current?.focus()} accessible={false} style={styles.row} disabled={disabled}>
      {Array.from({ length }, (_, i) => {
        const current = !invalid && i === Math.min(value.length, length - 1);
        return (
          <View
            key={i}
            style={[
              styles.cell,
              {
                // Components v2 (item 20): grey tiles; the one being typed is teal-ringed, filled ones white.
                backgroundColor: invalid ? colours.giveBg : current || value[i] ? colours.surface : colours.fill,
                borderColor: invalid ? colours.give : current ? colours.tealInk : value[i] ? colours.line : 'transparent',
              },
            ]}
          >
            <UbText variant="otpDigit" tabular importantForAccessibility="no">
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
  row: { flexDirection: 'row', gap: 8 },
  cell: { flex: 1, height: 60, borderRadius: radius.otp, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  // Kept on screen and sized, because an off-screen input does not receive autofill on iOS.
  hidden: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.011, color: 'transparent' },
});

export const UbOtpInput = memo(UbOtpInputBase);
