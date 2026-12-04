import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useColours } from '../theme';

import { UbIcon, type IconName } from './UbIcon';
import { UbText } from './UbText';

/**
 * Quick action circles, Components v2 (item 10): up to four 56 pt round
 * buttons with their word under each, laid out the way the UPI apps people
 * already use lay theirs out — the counter's jobs, one tap each.
 */
export interface UbQuickAction {
  readonly key: string;
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
}

function UbQuickActionsBase({ actions, testID }: Readonly<{ actions: readonly UbQuickAction[]; testID?: string }>) {
  const colours = useColours();
  return (
    <View testID={testID} style={styles.row}>
      {actions.map((a) => (
        <Pressable key={a.key} testID={`quick-${a.key}`} accessibilityRole="button" accessibilityLabel={a.label} onPress={a.onPress} style={styles.item}>
          {({ pressed }) => (
            <>
              <View style={[styles.circle, { backgroundColor: pressed ? colours.tealBg : colours.surface }]}>
                <UbIcon name={a.icon} size={24} color={colours.tealInk} />
              </View>
              {/* The column's whole width: Devanagari sized to itself is drawn narrower than it is. */}
              <UbText variant="small" weight="semibold" tone="ink2" align="center" numberOfLines={2} style={styles.label}>
                {a.label}
              </UbText>
            </>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  item: { flex: 1, alignItems: 'center', gap: 6, minWidth: 0 },
  circle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  label: { alignSelf: 'stretch' },
});

export const UbQuickActions = memo(UbQuickActionsBase);
