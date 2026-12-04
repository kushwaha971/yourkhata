import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbEmptyState, UbListRow, UbScreen, UbSearchInput, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { selectAuth } from '../../auth/redux/authSlice';
import { switchBusiness } from '../../auth/redux/authThunks';
import type { SessionTenant } from '../../auth/types';
import { fetchBusinessApps, openedOnWeb, placeChanged, selectBusinesses } from '../redux/businessesSlice';
import { appOf, filterByName, groupBusinesses, needsSearch, APPS_ON_PHONE, WEB_HOME } from '../view-model/businessDisplay';

/** Where "Start another business" goes: setup is on the website until the phone has it. */
const START_URL = 'https://yourkhata.com/onboarding/step/1';

/**
 * The Apps hub, as the canvas draws it (Sign in and setup, screen 15) and the
 * web's chooser at `/switch` behaves: your businesses with your role and the
 * app each one is, the open one marked Current, then where you work, then
 * Personal — your own Money Book, which follows you and belongs to no shop.
 *
 * Opening a business is a switch on the SERVER first (a new token pair scoped
 * to it), and only then a move: a row that changed the screen before the
 * server agreed would show one shop's name over another shop's book.
 * Invitations are listed and never switched to; a suspended business is shown
 * greyed with the reason, as the web does (EC-6).
 */
export function BusinessesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { session } = useAppSelector(selectAuth);
  const { apps, appsStatus, switchingId } = useAppSelector(selectBusinesses);
  const [query, setQuery] = useState('');
  const tenants = useMemo(() => session?.tenants ?? [], [session]);
  const groups = useMemo(() => groupBusinesses(tenants), [tenants]);
  const activeCount = groups.owned.length + groups.working.length;
  const owned = useMemo(() => filterByName(groups.owned, query), [groups.owned, query]);
  const working = useMemo(() => filterByName(groups.working, query), [groups.working, query]);
  const filtered = query.trim().length > 0;

  useEffect(() => {
    dispatch(fetchBusinessApps());
    markReady('hub');
  }, [dispatch]);

  const toMoneyBook = () => dispatch(placeChanged({ screen: 'moneybook' }));
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dispatch(placeChanged({ screen: 'moneybook' }));
      return true;
    });
    return () => sub.remove();
  }, [dispatch]);

  // One switch at a time: a second tap lands before the busy state renders.
  const opening = useRef(false);
  const open = async (tenant: SessionTenant): Promise<void> => {
    if (opening.current) return;
    if (tenant.id === session?.activeTenantId) {
      const app = appOf(tenant, apps[tenant.id]);
      if (APPS_ON_PHONE.has(app)) dispatch(placeChanged({ screen: 'moneybook' }));
      else dispatch(openedOnWeb({ path: WEB_HOME[app] ?? WEB_HOME.shop, name: tenant.name, app }));
      return;
    }
    opening.current = true;
    const result = await dispatch(switchBusiness({ tenantId: tenant.id })).finally(() => {
      opening.current = false;
    });
    if (switchBusiness.rejected.match(result)) {
      const offline = result.payload?.status === 0;
      dispatch(snackbarShown({ message: offline ? t('app.hub.offline') : t('app.hub.switchFailed', { name: tenant.name }) }));
    }
  };

  const roleOf = (role: string): string => {
    const key = `app.role.${role}`;
    const text = t(key);
    return text === key ? t('app.role.other') : text;
  };
  const appName = (tenant: SessionTenant): string => t(`app.name.${appOf(tenant, apps[tenant.id])}`);

  const businessRows = (list: readonly SessionTenant[]) =>
    list.map((tenant, index) => {
      const current = tenant.id === session?.activeTenantId;
      const busy = switchingId === tenant.id;
      return (
        <UbListRow
          key={tenant.id}
          testID={`hub-business-${index}`}
          title={tenant.name}
          sub={t('app.hub.rowSub', { role: roleOf(tenant.role), app: appName(tenant) })}
          avatar={tenant.name}
          tone="teal"
          first={index === 0}
          last={index === list.length - 1}
          accessibilityLabel={`${tenant.name}, ${roleOf(tenant.role)}${current ? `, ${t('app.hub.current')}` : ''}${tenant.isDefault ? `, ${t('app.hub.default')}` : ''}`}
          trailing={
            busy ? (
              <ActivityIndicator color={BRAND.teal} />
            ) : current ? (
              <UbBadge testID="hub-current" label={t('app.hub.current')} tone="teal" />
            ) : undefined
          }
          chevron={!current && !busy}
          onPress={switchingId ? undefined : () => void open(tenant)}
        />
      );
    });

  const listed = (list: readonly SessionTenant[], badge: string, tone: 'info' | 'warn') =>
    list.map((tenant, index) => (
      <UbListRow
        key={tenant.id}
        title={tenant.name}
        avatar={tenant.name}
        tone="muted"
        first={index === 0}
        last={index === list.length - 1}
        trailing={<UbBadge label={badge} tone={tone} />}
      />
    ));

  const nothingMatches = filtered && owned.length === 0 && working.length === 0;

  return (
    <UbScreen
      testID="screen-hub"
      kind="pushed"
      title={t('app.hub.title')}
      sub={t('app.hub.sub')}
      back={{ label: t('app.hub.moneybook'), onPress: toMoneyBook, testID: 'hub-back' }}
    >
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {needsSearch(activeCount) ? (
          <UbSearchInput testID="hub-search" value={query} onChange={setQuery} placeholder={t('app.hub.search')} clearLabel={t('app.hub.clear')} />
        ) : null}
        {nothingMatches ? (
          <UbEmptyState
            testID="hub-no-match"
            icon="search"
            tone="muted"
            title={t('app.hub.noMatch')}
            description={t('app.hub.noMatchBody')}
            action={
              <UbButton variant="outline" onPress={() => setQuery('')}>
                {t('app.hub.clear')}
              </UbButton>
            }
          />
        ) : null}
        {owned.length ? (
          <Section head={t('app.hub.owned')}>{businessRows(owned)}</Section>
        ) : null}
        {working.length ? (
          <Section head={t('app.hub.working')}>{businessRows(working)}</Section>
        ) : null}
        {groups.invited.length && !filtered ? (
          <Section head={t('app.hub.invitations')} note={t('app.hub.invitationsBody')}>
            {listed(groups.invited, t('app.hub.invited'), 'info')}
          </Section>
        ) : null}
        {groups.suspended.length && !filtered ? (
          <View style={styles.greyed}>
            <Section head={t('app.hub.suspended')} note={t('app.hub.suspendedBody')}>
              {listed(groups.suspended, t('app.hub.suspended'), 'warn')}
            </Section>
          </View>
        ) : null}
        {filtered ? null : (
          <Section head={t('app.hub.personal')}>
            <UbListRow
              testID="hub-moneybook"
              title={t('app.hub.moneybook')}
              sub={t('app.hub.moneybookSub')}
              icon="book"
              first
              last
              chevron
              onPress={toMoneyBook}
            />
          </Section>
        )}
        {appsStatus === 'loading' && activeCount > 0 ? <ActivityIndicator testID="hub-apps-loading" color={BRAND.teal} /> : null}
        <UbButton testID="hub-start" variant="text" fullWidth onPress={() => void Linking.openURL(START_URL)}>
          {t('app.hub.start')}
        </UbButton>
      </ScrollView>
    </UbScreen>
  );
}

function Section({ head, note, children }: Readonly<{ head: string; note?: string; children: React.ReactNode }>) {
  return (
    <View style={styles.section}>
      <UbText variant="sectionHead" tone="ink2" style={styles.head}>
        {head}
      </UbText>
      <View>{children}</View>
      {note ? (
        <UbText variant="caption" tone="muted" style={styles.head}>
          {note}
        </UbText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 12, gap: 16, paddingBottom: 32 },
  section: { gap: 8 },
  head: { marginHorizontal: 4, marginTop: 4 },
  greyed: { opacity: 0.6 },
});
