import { memo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

/**
 * The UPI QR, painted from the module matrix the server's own encoder sends
 * (`qr.modules`, rows of '0'/'1'), as the website's UbQrCode: no QR library on
 * either side (ADR-021), one path of unit squares inside a four-module quiet
 * zone, black on white whatever the theme, so a phone camera reads it.
 */
const QUIET = 4;

function UbQrCodeBase({ modules, size, label, testID = 'upi-qr' }: Readonly<{ modules: readonly string[]; size: number; label: string; testID?: string }>) {
  const count = modules.length + QUIET * 2;
  let d = '';
  modules.forEach((row, r) => {
    for (let c = 0; c < row.length; c += 1) if (row[c] === '1') d += `M${c + QUIET},${r + QUIET}h1v1h-1z`;
  });
  return (
    <Svg testID={testID} accessible accessibilityRole="image" accessibilityLabel={label} width={size} height={size} viewBox={`0 0 ${count} ${count}`}>
      <Rect width={count} height={count} fill="#fff" />
      <Path d={d} fill="#000" />
    </Svg>
  );
}

export const UbQrCode = memo(UbQrCodeBase);
