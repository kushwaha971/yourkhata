import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbEmptyState, UbListRow, UbScreen, UbSearchInput, UbText, type IconName } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppSelector } from '../../../store/hooks';
import { useBusinessNav, type BusinessRoute } from '../../business/navigation';

/**
 * Reports, dev's `/reports` hub: each report's name beside the question it
 * answers (a shopkeeper knows the question before the name), with a search
 * over both. Lists the reports the phone has; each opens its screen.
 */
const REPORTS: readonly { key: string; icon: IconName; route: BusinessRoute; feature?: string }[] = [
  { key: 'dayBook', icon: 'book', route: { name: 'dayBook' } },
  { key: 'cashbook', icon: 'cash', route: { name: 'cashbook' } },
  { key: 'receivablesAging', icon: 'chart', route: { name: 'aging', kind: 'receivable' } },
  { key: 'payablesAging', icon: 'chart', route: { name: 'aging', kind: 'payable' } },
  { key: 'stockSummary', icon: 'box', route: { name: 'stockSummary' } },
  { key: 'lowStock', icon: 'box', route: { name: 'lowStock' } },
  { key: 'salesRegister', icon: 'bill', route: { name: 'register', book: 'sales' } },
  { key: 'purchaseRegister', icon: 'truck', route: { name: 'register', book: 'purchase' } },
  { key: 'profit', icon: 'chart', route: { name: 'profit' } },
  { key: 'gstSummary', icon: 'bill', route: { name: 'gst' } },
  // Dev's catalogue: only for a shop that keeps batches (a medical store).
  { key: 'scheduleH', icon: 'bill', route: { name: 'scheduleH' }, feature: 'batches' },
];

export function ReportsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const features = useAppSelector((st) => st.auth.session?.business?.features ?? []);
  const rows = REPORTS.filter((r) => !r.feature || features.includes(r.feature)).map((r) => ({ ...r, name: t(`reports.shell.hub.${r.key}.title`), question: t(`reports.shell.hub.${r.key}.question`) })).filter((r) => `${r.name} ${r.question}`.toLowerCase().includes(needle));
  return (
    <UbScreen testID="screen-reports" kind="pushed" title={t('reports.shell.hub.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'reports-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <UbText variant="body" tone="ink2">
          {t('reports.shell.hub.description')}
        </UbText>
        <UbSearchInput testID="reports-search" value={q} onChange={setQ} placeholder={t('reports.shell.hub.search')} clearLabel={t('moneybook.common.close')} />
        {rows.length === 0 ? (
          <UbEmptyState testID="reports-no-match" icon="search" tone="muted" title={t('reports.shell.hub.noMatch')} />
        ) : (
          <View>
            {rows.map((r, i) => (
              <UbListRow key={r.key} testID={`report-${r.key}`} icon={r.icon} title={r.name} sub={r.question} chevron first={i === 0} last={i === rows.length - 1} onPress={() => nav.push(r.route)} />
            ))}
          </View>
        )}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
});
