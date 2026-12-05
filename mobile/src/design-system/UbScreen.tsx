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

import type { IconName } from './UbIcon';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * A screen's frame, Components v2 (items 1 and 2): a white header holding the
 * title (and, beneath it, whatever the screen puts there — a balance card,
 * search), then the screen's body on the grey canvas.
 *
 * - A tab's own screen: an optional row of 48 pt round icon buttons
 *   (`icons`: e.g. Your businesses on the left), then the 26 pt title.
 * - A pushed screen: a round back (or close) button, the title CENTRED, and
 *   the screen's one action on the right (an equal space when there is none,
 *   so the title stays in the middle).
 * - `kind="form"`: white all the way down, a round back button, and the
 *   28 pt title in the form itself (UbFormTitle).
 *
 * An icon alone is used only where its meaning is plain (back, close, the
 * businesses grid); a new or unclear action keeps its word (`action`).
 */
export interface UbRoundIcon {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly testID?: string;
}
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
  /** A pushed screen's one action as a round icon on the right (Call, Edit, Share). */
  readonly endIcon?: UbRoundIcon;
  /** More round icons before `endIcon` on a pushed screen (Edit beside Call). */
  readonly endIcons?: readonly UbRoundIcon[];
  /** Round icon buttons above a tab screen's title: `start` on the left, `end` on the right. */
  readonly icons?: { readonly start?: UbRoundIcon; readonly end?: readonly UbRoundIcon[] };
  /** Drawn inside the header, under the title: tiles, search, chips. */
  readonly header?: ReactNode;
  /** Kept for callers; v2 headers have no rule under them, so every header is seamless. */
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
  icons,
  endIcon,
  endIcons,
  header,
  testID,
  children,
  overlay,
  footer,
}: Readonly<UbScreenProps>) {
  const colours = useColours();
  const dark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const form = kind === 'form';
  // A pushed screen's title sits in the middle, between back and its action.
  const centred = !!back && !form && !!title;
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
        ]}
      >
        {icons ? (
          <View style={styles.iconRow}>
            {icons.start ? <RoundButton {...icons.start} /> : <View />}
            <View style={styles.iconEnd}>
              {(icons.end ?? []).map((b) => (
                <RoundButton key={b.label} {...b} />
              ))}
            </View>
          </View>
        ) : null}
        {back || title || action ? (
          <View style={styles.titleRow}>
            {back ? <RoundButton icon={back.close ? 'close' : 'back'} label={back.label} onPress={back.onPress} testID={back.testID} /> : null}
            {title ? (
              <View style={[styles.titleText, centred && styles.centred]}>
                <UbText
                  testID={titleTestID}
                  variant={form ? 'largeTitle' : back ? 'screenTitle' : 'pageTitle'}
                  accessibilityRole="header"
                  numberOfLines={centred ? 1 : undefined}
                  align={centred ? 'center' : undefined}
                  style={form && !back ? styles.formTop : undefined}
                >
                  {title}
                </UbText>
                {sub ? (
                  <UbText variant="caption" tone="muted" align={centred ? 'center' : undefined}>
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
            ) : endIcon || endIcons?.length ? (
              <View style={styles.ends}>
                {(endIcons ?? []).map((b) => (
                  <RoundButton key={b.label} {...b} />
                ))}
                {endIcon ? <RoundButton {...endIcon} /> : null}
              </View>
            ) : centred ? (
              <View style={styles.balance} />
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
  ends: { flexDirection: 'row', gap: 8 },
  fill: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
  },
  iconRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  iconEnd: { flexDirection: 'row', gap: 8 },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  balance: { width: 48, height: 48 },
  titleText: { flex: 1, minWidth: 0 },
  centred: { alignItems: 'center' },
  formTop: { marginTop: 24 },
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

/** A 48 pt round icon button, filled grey on the white header. */
function RoundButton({ icon, label, onPress, testID }: Readonly<UbRoundIcon>) {
  const colours = useColours();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { backgroundColor: pressed ? colours.line : colours.fill }]}
    >
      <UbIcon name={icon} size={22} strokeWidth={2.2} color={colours.ink} />
    </Pressable>
  );
}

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
