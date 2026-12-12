import { useEffect } from 'react';
import { BackHandler, ScrollView, StyleSheet } from 'react-native';

import { UbListRow, UbScreen, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { markReady } from '../../../utils/perf';
import { AppsList } from '../components/AppsList';
import { placeChanged } from '../redux/businessesSlice';

/**
 * More › Apps (owner, 12 Dec 2026): the same list as the header's ▾ sheet,
 * full screen, as the website's rail row opens its Apps page. Back returns to
 * the Money Book, where More's row lives.
 */
export function AppsScreen({ from = 'moneybook' }: Readonly<{ from?: 'moneybook' | 'business' | 'library' | 'lending' }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const back = () => dispatch(placeChanged({ screen: from }));
  useEffect(() => {
    markReady('apps');
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dispatch(placeChanged({ screen: from }));
      return true;
    });
    return () => sub.remove();
  }, [dispatch, from]);
  return (
    <UbScreen testID="screen-apps" kind="pushed" title={t('nav.apps')} back={{ label: t('app.common.back'), onPress: back, testID: 'apps-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
        <UbText variant="body" tone="ink2">
          {t('tenant.apps.pageSubtitle')}
        </UbText>
        <AppsList />
        <UbListRow testID="apps-businesses" icon="users" title={t('app.hub.title')} chevron first last onPress={() => dispatch(placeChanged({ screen: 'hub' }))} />
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 16 },
});
