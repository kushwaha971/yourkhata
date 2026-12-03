import { memo } from 'react';
import { Text, type TextProps } from 'react-native';

import { useFont } from '../i18n/useFont';
import { BRAND, TYPE, useColours, type Palette, type TypeVariant, type Weight } from '../theme';

/**
 * Every word on screen goes through this: a named variant for the size (the
 * canvas's text styles) and a named tone for the ink, so no screen writes a
 * font size or a hex value of its own.
 *
 * `tabular` lines figures up digit for digit, so two amounts compare at a glance.
 */
export type UbTextTone =
  | 'ink'
  | 'ink2'
  | 'muted'
  | 'ph'
  | 'get'
  | 'give'
  | 'teal'
  | 'warn'
  | 'info'
  | 'onTone'
  | 'onSaffron'
  | 'white'
  | 'tealSub'
  | 'snackAction';

const ink = (p: Palette, tone: UbTextTone): string => {
  switch (tone) {
    case 'teal':
      return p.tealInk;
    case 'onSaffron':
      return BRAND.onSaffron;
    case 'white':
      return BRAND.white;
    case 'tealSub':
      return BRAND.tealHeaderSub;
    case 'snackAction':
      return BRAND.snackAction;
    default:
      return p[tone];
  }
};

export interface UbTextProps extends TextProps {
  readonly variant?: TypeVariant;
  readonly tone?: UbTextTone;
  readonly tabular?: boolean;
  readonly align?: 'left' | 'center' | 'right';
  /** Overrides the variant's weight (e.g. bold initials in a row-title size). */
  readonly weight?: Weight;
}

function UbTextBase({ variant = 'body', tone = 'ink', tabular, align, weight, style, ...rest }: Readonly<UbTextProps>) {
  const colours = useColours();
  const type = TYPE[variant];
  const { font, lineScale } = useFont();
  return (
    <Text
      // The canvas's "largest text" preview is ×1.3; allow a little more, never unbounded.
      maxFontSizeMultiplier={1.6}
      // Android's default breaker wrapped Devanagari a few points early and hid
      // the rest of the line ("देने हैं" drawn as "देने"); `simple` measures it right.
      textBreakStrategy="simple"
      {...rest}
      style={[
        { fontFamily: font(weight ?? type.weight), fontSize: type.fontSize, lineHeight: Math.round(type.lineHeight * lineScale), color: ink(colours, tone) },
        tabular && { fontVariant: ['tabular-nums'] },
        align && { textAlign: align },
        style,
      ]}
    />
  );
}

export const UbText = memo(UbTextBase);
