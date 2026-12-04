import { memo, useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppDispatch, useAppSelector } from '../store/hooks';
import { snackbarDismissed } from '../store/snackbarSlice';
import { BRAND } from '../theme';

import { UbText } from './UbText';

const SHOW_MS = 4000;
/** Above a tab bar (56 pt + its padding), never over it. */
const ABOVE_TABS = 96;

/** Mounted once in `App`: the canvas's dark snackbar, 14 corners, for four seconds or until tapped. */
function UbSnackbarBase() {
  const snackbar = useAppSelector((state) => state.snackbar);
  const dispatch = useAppDispatch();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!snackbar) return undefined;
    const timer = setTimeout(() => dispatch(snackbarDismissed()), SHOW_MS);
    return () => clearTimeout(timer);
  }, [snackbar, dispatch]);

  if (!snackbar) return null;
  return (
    <Pressable
      testID="snackbar"
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      onPress={() => dispatch(snackbarDismissed())}
      style={[styles.bar, { bottom: insets.bottom + ABOVE_TABS }]}
    >
      <UbText variant="snack" tone="white" style={styles.text}>
        {snackbar.message}
      </UbText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    // Components v2 (item 13): a dark pill.
    minHeight: 56,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 28,
    backgroundColor: BRAND.snackBg,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  text: { flex: 1 },
});

export const UbSnackbar = memo(UbSnackbarBase);
