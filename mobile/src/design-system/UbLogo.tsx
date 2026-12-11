import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { LOCKUP_XML } from './brandLockup';

/**
 * The full YourKhata logo, exactly as the website draws it: the mark and the
 * wordmark (docs/DESIGN-SYSTEM.md §7). Only on our own screens (sign-in), never
 * on anything a merchant's customer receives.
 */
export function UbLogo({ height = 44, testID }: Readonly<{ height?: number; testID?: string }>): React.JSX.Element {
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel="YourKhata">
      <SvgXml xml={LOCKUP_XML} width={(height * 228) / 64} height={height} />
    </View>
  );
}
