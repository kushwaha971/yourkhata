import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { UbText } from './UbText';

/**
 * The YourKhata mark (docs/DESIGN-SYSTEM.md §7, K-c "Bandhan") and, beside it,
 * the name. Drawn only on our own screens (sign-in), never on anything a
 * merchant's customer receives. The mark keeps its own colours in every theme.
 */
export function UbLogo({ size = 44, testID }: Readonly<{ size?: number; testID?: string }>): React.JSX.Element {
  return (
    <View style={styles.row} testID={testID} accessible accessibilityRole="image" accessibilityLabel="YourKhata">
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Rect width={64} height={64} rx={15} fill="#0E7C86" />
        <Rect x={4.75} y={4.75} width={54.5} height={54.5} rx={11} fill="none" stroke="#6FBBC3" strokeWidth={1.5} />
        <Path fill="#FFFFFF" d="M13.43 38.5V10.5H18.23V22.05L28.82 10.5H34.77L24.43 21.61L34.52 37.7Q37.16 41.9 41.4 41.9H64V46.38H38.6Q34 46.38 30.6 40.9L21.01 25.32L18.23 28.29V38.5ZM0 41.9H20V46.38H0Z" />
        <Path d="M48 46L45 55M48 46L52 55" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" />
        <Circle cx={48} cy={44.1} r={4.6} fill="#0E7C86" />
        <Circle cx={48} cy={44.1} r={3.2} fill="#C8322B" />
      </Svg>
      <UbText variant="sheetTitle" tone="teal">YourKhata</UbText>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 10 } });
