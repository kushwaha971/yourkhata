import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbEmptyState, UbScreen, UbSearchInput, UbText } from '../../../design-system';
import { useScanButton } from '../../../hooks/useScanButton';
import { useTranslation } from '../../../i18n/useTranslation';
import { useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { findSerial, type SerialFound } from '../api/serialService';

const monthsLeft = (until: string): number => {
  const end = new Date(until);
  const now = new Date();
  return Math.max((end.getFullYear() - now.getFullYear()) * 12 + end.getMonth() - now.getMonth(), 0);
};

/**
 * Find by IMEI, dev's `/items/imei` for a business with `serials`: type an
 * IMEI or serial number and see the phone, whether it is in stock, sold or
 * returned, who bought it on which bill, the warranty left and where it was
 * bought from; Open bill and Call customer follow. Scanning the sticker with
 * the camera goes through the phone's own scanner (ADR-065) and looks it up at once.
 */
export function FindImeiScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useBusinessNav();
  const today = todayIst();
  const [code, setCode] = useState('');
  const [found, setFound] = useState<SerialFound | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scan = useScanButton((c) => {
    setCode(c);
    void look(c);
  }, 'imei-scan');

  const look = async (from: string = code) => {
    const text = from.replace(/\s+/g, '');
    if (!text) return;
    setBusy(true);
    try {
      setFound(await findSerial(text));
      setMissing(null);
    } catch {
      setFound(null);
      setMissing(text);
    } finally {
      setBusy(false);
    }
  };
  const row = (label: string, value: string, testID?: string) => (
    <View style={styles.pair}>
      <UbText variant="body" tone="ink2" style={styles.label}>{label}</UbText>
      <UbText testID={testID} variant="body" style={styles.grow}>{value}</UbText>
    </View>
  );

  return (
    <UbScreen testID="screen-find-imei" kind="pushed" title={t('items.imei.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'imei-back' }}
      footer={found?.sale && !busy ? (
        <View style={[styles.foot, styles.pair, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="imei-open-bill" style={styles.grow} onPress={() => nav.push({ name: 'bill', id: found.sale?.id ?? '' })}>{t('items.imei.openBill')}</UbButton>
          {found.sale.customer?.mobile ? <UbButton testID="imei-call" variant="outline" style={styles.grow} onPress={() => void Linking.openURL(`tel:${found.sale?.customer?.mobile}`)}>{t('items.imei.call')}</UbButton> : null}
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <UbText variant="body" tone="ink2">{t('items.imei.subtitle')}</UbText>
        <UbSearchInput testID="imei-input" value={code} onChange={setCode} placeholder={t('items.imei.placeholder')} clearLabel={t('moneybook.common.close')} scan={scan} />
        <UbButton testID="imei-find" variant="outline" busy={busy} disabled={!code.trim()} onPress={() => void look()}>{t('items.imei.title')}</UbButton>
        {busy ? <UbText variant="caption" tone="muted">{t('items.imei.looking')}</UbText> : null}
        {missing && !busy ? <UbEmptyState testID="imei-none" icon="search" title={t('items.imei.none.title', { code: missing })} description={t('items.imei.none.body')} /> : null}
        {found && !busy ? (
          <View testID="imei-result" style={[styles.card, { backgroundColor: colours.surface }]}>
            <View style={styles.pair}>
              <UbText variant="rowTitle" style={styles.grow}>{found.item.name}</UbText>
              <UbBadge testID="imei-status" tone={found.status === 'sold' ? 'get' : found.status === 'returned' ? 'warn' : 'info'}
                label={t(found.status === 'sold' ? 'items.imei.sold' : found.status === 'returned' ? 'items.imei.returned' : 'items.imei.inStock')} />
            </View>
            <UbText variant="body" tone="ink2">{t('items.imei.code', { code: found.serial })}</UbText>
            {found.sale?.customer ? row(t('items.imei.soldTo'), [found.sale.customer.name, found.sale.customer.mobile].filter(Boolean).join(' · ')) : null}
            {found.sale ? row(t('items.imei.bill'), `${found.sale.number ?? ''} · ${shortDate(found.sale.date, today)}`, 'imei-bill') : null}
            {found.warrantyUntil ? row(t('items.imei.warranty'), t('items.imei.warrantyLeft', { date: shortDate(found.warrantyUntil, today), months: monthsLeft(found.warrantyUntil) })) : null}
            {found.returned ? row(t('items.imei.returnedOn'), [found.returned.number, shortDate(found.returned.date, today)].filter(Boolean).join(' · ')) : null}
            {found.purchase ? row(t('items.imei.boughtFrom'), [found.purchase.supplier?.name, found.purchase.number, shortDate(found.purchase.date, today)].filter(Boolean).join(' · '), 'imei-bought') : null}
          </View>
        ) : null}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { width: 110 },
  grow: { flex: 1, minWidth: 0 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
