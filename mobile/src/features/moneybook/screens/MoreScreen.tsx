import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbListRow, UbScreen, UbSheetOption, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { localeChanged } from '../../../store/appSlice';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { saveMyLocale } from '../../auth/api/authService';
import { signOut } from '../../auth/redux/authThunks';
import { placeChanged } from '../../businesses/redux/businessesSlice';
import { selectAuth } from '../../auth/redux/authSlice';
import { formatMobile } from '../../auth/view-model/authDisplay';
import { MoneyBookTabs } from '../components/MoneyBookTabs';

/**
 * More, as the canvas draws it — shared by Money Book and the Business app,
 * each passing its own tab bar: who is signed in, the app's language
 * (English · हिंदी), and Sign out in red at the bottom of the list.
 */
/**
 * `parts`: the business app's own rows (Expenses, Cashbook…), above the account rows.
 */
export function MoreScreen({ footer, parts }: Readonly<{ footer?: React.ReactNode; parts?: React.ReactNode }> = {}): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { session } = useAppSelector(selectAuth);
  const [leaving, setLeaving] = useState(false);
  const locale = useAppSelector((state) => state.app.locale);
  // Where Apps' Back returns: the app whose More this is.
  const current = useAppSelector((state) => state.businesses.place?.screen);
  const here = current === 'business' || current === 'library' || current === 'lending' ? current : 'moneybook';
  const [picking, setPicking] = useState(false);
  const mobile = session?.mobile ? formatMobile(session.mobile) : '';
  const who = session?.name || mobile;

  return (
    <UbScreen testID="screen-more" title={t('app.more.title')} footer={footer ?? <MoneyBookTabs />}>
      <ScrollView contentContainerStyle={styles.list}>
        <View>
          <UbListRow title={who} sub={session?.name ? mobile : undefined} avatar={session?.name ? who : undefined} icon={session?.name ? undefined : 'users'} tone="teal" first last />
        </View>
        {parts}
        <View>
          <UbListRow
            testID="more-apps"
            title={t('nav.apps')}
            sub={t('app.more.appsSub')}
            icon="apps"
            first
            last
            chevron
            onPress={() => dispatch(placeChanged({ screen: 'apps', from: here }))}
          />
        </View>
        <View>
          <UbListRow
            testID="more-language"
            title={t('app.more.language')}
            sub={locale === 'hi' ? 'हिंदी' : 'English'}
            icon="globe"
            first
            last
            chevron
            onPress={() => setPicking(true)}
          />
        </View>
        <UbButton testID="more-sign-out" variant="outlineGive" fullWidth busy={leaving} onPress={() => { setLeaving(true); void dispatch(signOut()); }}>
          {t('app.more.signOut')}
        </UbButton>
        <UbText variant="small" tone="muted" align="center">
          {t('app.more.version', { version: '1.0.0' })}
        </UbText>
      </ScrollView>
      <UbActionSheet open={picking} onClose={() => setPicking(false)} title={t('app.more.pickLanguage')} closeLabel={t('moneybook.common.close')}>
        {(['en', 'hi'] as const).map((l) => (
          <UbSheetOption
            key={l}
            testID={`lang-${l}`}
            label={l === 'en' ? 'English' : 'हिंदी (Hindi)'}
            selected={locale === l}
            onPress={() => {
              dispatch(localeChanged(l));
              // Saved to the account so a reload, and the website, keep it. Quietly: the screen
              // has already changed, and a failure (no signal) leaves the choice on this phone.
              if (session) void saveMyLocale(l).catch(() => undefined);
              setPicking(false);
            }}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 12, gap: 12 },
});
