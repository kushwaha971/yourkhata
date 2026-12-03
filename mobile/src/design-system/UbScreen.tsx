import { memo, type ReactNode } from 'react';
import {
  Pressable,
  StatusBar,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColours } from '../theme';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * A screen's frame, the canvas's phone template: a white header holding the
 * title (and, beneath it, whatever the screen puts there — tiles, search,
 * chips), then the screen's body on the grey canvas.
 *
 * `kind="form"` is the sign-in / form look: white all the way down, no
 * header rule, a 28 pt title. A tab's own screen has a 26 pt title; a pushed
 * screen has a back (or close) arrow and a 20 pt title.
 */
export interface UbScreenProps {
  readonly title?: string;
  readonly titleTestID?: string;
  readonly sub?: string;
  readonly kind?: 'tab' | 'pushed' | 'form';
  readonly back?: {
    label: string;
    onPress: () => void;
    close?: boolean;
    testID?: string;
  };
  readonly action?: { label: string; onPress: () => void; testID?: string };
  /** Drawn inside the header, under the title: tiles, search, chips. */
  readonly header?: ReactNode;
  /** No rule under the title: the content below continues the white header (a list whose own header scrolls). */
  readonly seamless?: boolean;
  readonly testID?: string;
  readonly children: ReactNode;
  /** Drawn over the body, e.g. a floating button. */
  readonly overlay?: ReactNode;
  /** The tab bar, below everything. */
  readonly footer?: ReactNode;
}

function UbScreenBase({
  title,
  titleTestID,
  sub,
  kind = 'tab',
  back,
  action,
  header,
  seamless,
  testID,
  children,
  overlay,
  footer,
}: Readonly<UbScreenProps>) {
  const colours = useColours();
  const dark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const form = kind === 'form';
  return (
    <View
      testID={testID}
      style={[
        styles.fill,
        { backgroundColor: form ? colours.surface : colours.canvas },
      ]}
    >
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <View
        style={[
          styles.header,
          { paddingTop: insets.top + 8, backgroundColor: colours.surface },
          !form && !seamless && { borderBottomWidth: 1, borderBottomColor: colours.line },
        ]}
      >
        {back || title || action ? (
          <View style={styles.titleRow}>
            {back ? (
              <Pressable
                testID={back.testID}
                accessibilityRole="button"
                accessibilityLabel={back.label}
                onPress={back.onPress}
                hitSlop={8}
                style={styles.back}
              >
                <UbIcon
                  name={back.close ? 'close' : 'back'}
                  size={24}
                  strokeWidth={2.2}
                  color={colours.ink}
                />
              </Pressable>
            ) : null}
            {title ? (
              <View style={styles.titleText}>
                <UbText
                  testID={titleTestID}
                  variant={
                    form ? 'largeTitle' : back ? 'screenTitle' : 'pageTitle'
                  }
                  accessibilityRole="header"
                  style={form && { marginTop: back ? 8 : 24 }}
                >
                  {title}
                </UbText>
                {sub ? (
                  <UbText variant="caption" tone="muted">
                    {sub}
                  </UbText>
                ) : null}
              </View>
            ) : (
              <View style={styles.titleText} />
            )}
            {action ? (
              <Pressable
                testID={action.testID}
                accessibilityRole="button"
                onPress={action.onPress}
                style={[styles.action, { backgroundColor: colours.fill }]}
              >
                <UbText variant="action" tone="teal">
                  {action.label}
                </UbText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {header}
      </View>
      <View style={styles.fill}>
        {children}
        {overlay}
      </View>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
  },
  back: {
    width: 40,
    height: 44,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: { flex: 1, minWidth: 0 },
  action: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    justifyContent: 'center',
  },
  formTitle: { gap: 2, marginTop: 8, marginBottom: 4 },
  formTitleFirst: { marginTop: 24 },
});

export const UbScreen = memo(UbScreenBase);

/**
 * A form's 28 pt title and its line, drawn INSIDE the form's ScrollView so it
 * scrolls away when the keyboard opens. Fixed above the form, on a 720x1280
 * phone the title and line took 460 pt and left the field and its button
 * under the keyboard — found on the emulator.
 */
export const UbFormTitle = memo(function UbFormTitleBase({
  title,
  sub,
  testID,
  first,
}: Readonly<{
  title: string;
  sub?: string;
  testID?: string;
  first?: boolean;
}>) {
  return (
    <View style={[styles.formTitle, first && styles.formTitleFirst]}>
      <UbText testID={testID} variant="largeTitle" accessibilityRole="header">
        {title}
      </UbText>
      {sub ? (
        <UbText variant="caption" tone="muted">
          {sub}
        </UbText>
      ) : null}
    </View>
  );
});
