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

import { UbAvatar } from './UbAvatar';
import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * A screen's frame, Components v2 (items 1 and 2): a white header holding the
 * title (and, beneath it, whatever the screen puts there — a balance card,
 * search), then the screen's body on the grey canvas.
 *
 * - A tab's own screen: an optional row of 48 pt round icon buttons
 *   (`icons`: e.g. Your businesses on the left), then the 26 pt title.
 * - A pushed screen: a round back button (← on every screen, owner 8 Dec — a
 *   writing screen keeps `close` only for its spoken label), the title CENTRED, and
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
export interface UbGreeting {
  readonly hello: string;
  readonly person: string;
  readonly personLabel: string;
  readonly onPerson: () => void;
  readonly title: string;
  readonly titleLabel: string;
  readonly onTitle: () => void;
  readonly bell?: { readonly label: string; readonly onPress: () => void; readonly dot: boolean; readonly testID?: string };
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
  /**
   * A tab's home header in place of `icons` and `title` (owner, 8 Dec): the
   * person's round avatar (opens their profile), a small greeting with their
   * name, the open business in bold (tap to switch), and the bell on the right
   * with a red dot while anything is unread.
   */
  readonly greeting?: UbGreeting;
  /**
   * A tab's other screens (Bills, Items, Customers): their own title stays, and
   * the top row carries the same avatar (profile) and bell as the greeting.
   */
  readonly account?: Pick<UbGreeting, 'person' | 'personLabel' | 'onPerson' | 'bell'> & { readonly icons?: readonly UbRoundIcon[] };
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
  greeting,
  account,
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
  // A tab screen's icons (Export, Edit…) sit on the title's own line, not a row of their own above it
  // (owner, 12 Dec 2026: "too much unused space" over Seats, Students, Borrowers).
  const iconsBesideTitle = !!icons && !icons.start && !back && !!title && !greeting && !account;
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
        {greeting ? <GreetingRow {...greeting} /> : null}
        {account && !greeting ? (
          <View style={[styles.iconRow, styles.accountRow]}>
            <Pressable testID="account-person" accessibilityRole="button" accessibilityLabel={account.personLabel} onPress={account.onPerson} hitSlop={4} style={({ pressed }) => pressed && styles.pressed}>
              <UbAvatar name={account.person} size={48} />
            </Pressable>
            {/* One row — avatar, the tab's title, bell — so the list keeps the height (mobile first, 8 Dec). */}
            <UbText testID={titleTestID} variant="pageTitle" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.accountTitle}>
              {title}
            </UbText>
            {(account.icons ?? []).map((b) => (
              <RoundButton key={b.label} {...b} />
            ))}
            {account.bell ? <BellButton {...account.bell} /> : <View style={styles.balance} />}
          </View>
        ) : null}
        {icons && !greeting && !account && !iconsBesideTitle ? (
          <View style={styles.iconRow}>
            {icons.start ? <RoundButton {...icons.start} /> : <View />}
            <View style={styles.iconEnd}>
              {(icons.end ?? []).map((b) => (
                <RoundButton key={b.label} {...b} />
              ))}
            </View>
          </View>
        ) : null}
        {!greeting && !(account && !back) && (back || title || action) ? (
          <View style={styles.titleRow}>
            {back ? <RoundButton icon="back" label={back.label} onPress={back.onPress} testID={back.testID} /> : null}
            {title ? (
              <View style={[styles.titleText, centred && styles.centred]}>
                <UbText
                  testID={titleTestID}
                  variant={form ? 'largeTitle' : back ? 'screenTitle' : 'pageTitle'}
                  accessibilityRole="header"
                  // A centred title that does not fit wraps to a second line rather than losing words
                  // to "…": "Schedule H register" on a 320 pt phone, a document number (8 Dec).
                  numberOfLines={centred ? 2 : undefined}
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
            ) : iconsBesideTitle ? (
              <View style={styles.ends}>
                {(icons?.end ?? []).map((b) => (
                  <RoundButton key={b.label} {...b} />
                ))}
              </View>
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
  accountRow: { gap: 12 },
  accountTitle: { flex: 1, minWidth: 0, marginLeft: 4 },
  greet: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  greetText: { flex: 1, minWidth: 0, gap: 2 },
  greetTitle: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
  bell: { borderWidth: 1 },
  dot: { position: 'absolute', top: 11, right: 12, width: 10, height: 10, borderRadius: 5, borderWidth: 2, backgroundColor: '#E5484D' },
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

/** The home header's one row: avatar · greeting over the business · bell. */
function GreetingRow({ hello, person, personLabel, onPerson, title, titleLabel, onTitle, bell, testID }: Readonly<UbGreeting>) {
  const colours = useColours();
  return (
    <View testID={testID} style={styles.greet}>
      <Pressable testID="greeting-person" accessibilityRole="button" accessibilityLabel={personLabel} onPress={onPerson} hitSlop={4} style={({ pressed }) => pressed && styles.pressed}>
        <UbAvatar name={person} size={48} />
      </Pressable>
      <Pressable testID="greeting-title" accessibilityRole="button" accessibilityLabel={`${title}, ${titleLabel}`} onPress={onTitle} style={({ pressed }) => [styles.greetText, pressed && styles.pressed]}>
        <UbText variant="caption" tone="muted" numberOfLines={1}>
          {hello}
        </UbText>
        <View style={styles.greetTitle}>
          <UbText variant="sectionHead" accessibilityRole="header" numberOfLines={2} style={styles.shrink}>
            {title}
          </UbText>
          <UbIcon name="down" size={18} strokeWidth={2.4} color={colours.ink2} />
        </View>
      </Pressable>
      {bell ? <BellButton {...bell} /> : null}
    </View>
  );
}

/** The bell: white, ringed, with a red dot while anything is unread. */
function BellButton({ label, onPress, dot, testID }: Readonly<NonNullable<UbGreeting['bell']>>) {
  const colours = useColours();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.round, styles.bell, { backgroundColor: colours.surface, borderColor: colours.line }, pressed && { backgroundColor: colours.fill }]}
    >
      <UbIcon name="bell" size={22} strokeWidth={2.2} color={colours.ink} />
      {dot ? <View testID="greeting-bell-dot" style={[styles.dot, { borderColor: colours.surface }]} /> : null}
    </Pressable>
  );
}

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
