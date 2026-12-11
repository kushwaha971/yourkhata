import { memo, useId } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { BRAND, mix } from '../theme';

/**
 * The brand gradient behind a teal surface (owner, 11 Dec: "keep that type of
 * colour instead of plain"): lighter at the top left, the brand colour in the
 * middle, deeper at the bottom right, with two soft circles. Drawn with
 * react-native-svg, which the app already ships, so no package is added. It
 * follows a business's own colour (WLB-01) the same way the flat teal did.
 * Lay it first inside a surface with `overflow: 'hidden'`; it fills it.
 */
function UbGradientBase({ base, circles = true }: Readonly<{ base?: string; circles?: boolean }>) {
  const id = useId().replace(/[^A-Za-z0-9]/g, '');
  const hex = base ?? BRAND.teal;
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={mix(hex, '#3ee0d2', 0.3)} />
          <Stop offset="0.45" stopColor={hex} />
          <Stop offset="1" stopColor={mix(hex, '#000000', 0.32)} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      {circles ? (
        <>
          <Circle cx="88%" cy="6%" r="110" fill="#ffffff" fillOpacity={0.08} />
          <Circle cx="72%" cy="72%" r="60" fill="#ffffff" fillOpacity={0.08} />
        </>
      ) : null}
    </Svg>
  );
}

export const UbGradient = memo(UbGradientBase);
