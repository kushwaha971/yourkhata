import { memo, type ReactNode } from 'react';
import { StatusBar, StyleSheet, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { space, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * A screen's frame — the web's `UbPageShell` + `UbPageHeader` on a phone:
 * the canvas, the safe areas, a 16 pt gutter, and the page title. Content
 * that scrolls (a list) is passed as `children` and owns its own scrolling,
 * so a FlatList is never nested inside a ScrollView.
 */
function UbScreenBase({
  title,
  testID,
  children,
  overlay,
}: Readonly<{ title?: string; testID?: string; children: ReactNode; overlay?: ReactNode }>) {
  const colours = useColours();
  const dark = useColorScheme() === 'dark';
  return (
    <SafeAreaView testID={testID} edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colours.canvas }]}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      {title ? (
        <View style={styles.header}>
          <UbText variant="title" accessibilityRole="header" numberOfLines={2}>
            {title}
          </UbText>
        </View>
      ) : null}
      <View style={styles.fill}>{children}</View>
      {overlay}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: space[2] },
});

export const UbScreen = memo(UbScreenBase);
