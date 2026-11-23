import { memo } from 'react';
import { Text, type TextProps } from 'react-native';

import { fontFamily, TYPE, useColours, type ColourName, type TypeVariant } from '../theme';

/**
 * Every word on screen goes through this, as the web's `UbText` does: a
 * named variant for the size and a named tone for the ink, so no screen
 * writes a font size or a hex value of its own.
 *
 * `tabular` is the web's `ds-num` — figures in a column line up digit for
 * digit, which is what lets a merchant compare two amounts at a glance.
 */
export type UbTextTone =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'accent'
  | 'inverse'
  | 'get'
  | 'give'
  | 'error'
  | 'onCta';

const TONE: Readonly<Record<UbTextTone, ColourName>> = {
  primary: 'textPrimary',
  secondary: 'textSecondary',
  tertiary: 'textTertiary',
  accent: 'textAccent',
  inverse: 'textInverse',
  get: 'amountGet',
  give: 'amountGive',
  error: 'formError',
  onCta: 'ctaForeground',
};

export interface UbTextProps extends TextProps {
  readonly variant?: TypeVariant;
  readonly tone?: UbTextTone;
  readonly tabular?: boolean;
  readonly align?: 'left' | 'center' | 'right';
}

function UbTextBase({
  variant = 'body',
  tone = 'primary',
  tabular,
  align,
  style,
  ...rest
}: Readonly<UbTextProps>) {
  const colours = useColours();
  const type = TYPE[variant];
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        {
          fontFamily: fontFamily(type.weight),
          fontSize: type.fontSize,
          lineHeight: type.lineHeight,
          color: colours[TONE[tone]],
        },
        tabular && { fontVariant: ['tabular-nums'] },
        align && { textAlign: align },
        style,
      ]}
    />
  );
}

export const UbText = memo(UbTextBase);
