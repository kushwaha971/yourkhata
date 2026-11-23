import { memo, useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppDispatch, useAppSelector } from '../store/hooks';
import { snackbarDismissed } from '../store/snackbarSlice';
import { radius, space, useColours } from '../theme';

import { UbText } from './UbText';

const SHOW_MS = 4000;

/** Mounted once in `App`; shows the latest `snackbarShown` for four seconds, or until tapped. */
function UbSnackbarBase() {
  const snackbar = useAppSelector((state) => state.snackbar);
  const dispatch = useAppDispatch();
  const colours = useColours();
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
      style={[styles.bar, { bottom: insets.bottom + space[20], backgroundColor: colours.surfaceNav }]}
    >
      <UbText variant="bodySm" tone="inverse">
        {snackbar.message}
      </UbText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: space[4],
    right: space[4],
    padding: space[4],
    borderRadius: radius.md,
    elevation: 8,
  },
});

export const UbSnackbar = memo(UbSnackbarBase);
