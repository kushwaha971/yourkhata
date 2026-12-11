import { useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { LOGO_XML } from './brandLogo';

/**
 * The YourKhata logo artwork (docs/DESIGN-SYSTEM.md §7): the mark and the
 * name, drawn as the logo rather than typed. `onBrand` sets the name in white
 * for the teal sign-in header. Only on our own screens, never on what a
 * merchant's customer receives.
 */
export function UbLogo({ size = 48, onBrand, testID }: Readonly<{ size?: number; onBrand?: boolean; testID?: string }>): React.JSX.Element {
  const xml = useMemo(() => (onBrand ? LOGO_XML.replace(/#1B1E24/g, '#FFFFFF').replace('r="92" fill="#FFFFFF"', 'r="92" fill="#0E7C86"') : LOGO_XML), [onBrand]);
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel="YourKhata">
      <SvgXml xml={xml} width={(size * 228) / 64} height={size} />
    </View>
  );
}
