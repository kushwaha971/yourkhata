import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbField, UbListRow, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { refreshSession } from '../../auth/redux/authThunks';
import { useBusinessNav } from '../../business/navigation';
import { getSettings, saveSection, type TenantSettings } from '../api/settingsService';

type Stored = Readonly<Record<string, Readonly<Record<string, string>>>>;
interface MessageDef {
  readonly key: string;
  readonly standardId?: string;
}
/** Dev's MESSAGES_BY_FEATURE: only a feature that sends messages of its own adds rows. */
export const MESSAGES_BY_FEATURE: Readonly<Record<string, readonly MessageDef[]>> = {
  jewellery: [
    { key: 'order_ready', standardId: 'sales.customOrder.readyMessageTodayRate' },
    { key: 'payment_reminder' },
    { key: 'todays_rate', standardId: 'stock.rates.shareText' },
  ],
};
export const fillMessage = (text: string, vars: Readonly<Record<string, string>>): string =>
  text.replace(/\{\s*(\w+)\s*\}/g, (whole, name: string) => vars[name] ?? whole);
const KEEP = { name: '{name}', what: '{what}', number: '{number}', shop: '{shop}', rates: '{rates}' };

/**
 * Messages, dev's `/settings/messages`: the WhatsApp words a jeweller's
 * features send — order ready, payment reminder, today's rate — each with a
 * preview filled with a sample customer, edited in the open language and
 * saved to the business settings (the reminder to the ledger's templates,
 * the rest to `shop.messages`). "Use standard words" clears the shop's own.
 * Below, what the printed bill carries.
 */
export function MessagesScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const lang = locale.startsWith('hi') ? 'hi' : 'en';
  const tenant = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId));
  const features = useAppSelector((s) => s.auth.session?.business?.features) ?? [];
  const canEdit = tenant?.role === 'owner' || tenant?.role === 'admin';
  const shop = tenant?.name ?? '';
  const [data, setData] = useState<TenantSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    setFailed(false);
    getSettings(signal).then(setData, () => !signal?.aborted && setFailed(true));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (data) markReady('messages');
  }, [data]);

  const defs = features.flatMap((f) => MESSAGES_BY_FEATURE[f] ?? []);
  const stored = data?.values['shop.messages'] as Stored | undefined;
  const reminder = data?.values['ledger.reminder_templates'] as Readonly<Record<string, string>> | undefined;
  const terms = (data?.values['documents.terms'] as { text?: string } | undefined)?.text;
  const extraColumn = features.includes('jewellery') ? 'columnJewel' : features.includes('batches') ? 'columnBatch' : features.includes('serials') ? 'columnSerial' : features.includes('variants') ? 'columnSize' : features.includes('part_numbers') ? 'columnPart' : 'columnNone';
  const sample: Readonly<Record<string, string>> = {
    name: t('settings.messages.sample.name'), party_name: t('settings.messages.sample.name'), what: t('settings.messages.sample.what'),
    number: 'ORD-0042', shop, business_name: shop, rates: '22K ₹11,650 / g · 24K ₹12,710 / g · Silver ₹150 / g',
    amount: '₹25,000', due_date: '30/11/2026', upi_link: 'upi://pay?pa=shop@okaxis',
  };
  const wordsOf = (def: MessageDef): string =>
    def.key === 'payment_reminder' ? reminder?.[lang] ?? '' : stored?.[def.key]?.[lang] || t(def.standardId ?? '', KEEP);

  const save = async (def: MessageDef, text: string) => {
    if (!data) return;
    const patch = def.key === 'payment_reminder'
      ? { 'ledger.reminder_templates': { en: '', hi: '', ...reminder, [lang]: text } }
      : { 'shop.messages': { ...stored, [def.key]: { en: '', hi: '', ...stored?.[def.key], [lang]: text } } };
    setBusy(true);
    try {
      setData(await saveSection(data, patch));
      setOpen(null);
      void dispatch(refreshSession());
      dispatch(snackbarShown({ message: t('settings.saved') }));
    } catch (thrown) {
      const e = toApiError(thrown);
      dispatch(snackbarShown({ message: e.status === 0 ? t('common.network.offline') : e.status === 412 ? t('settings.conflict') : e.message || t('app.common.errorBody') }));
      if (e.status === 412) load();
    } finally {
      setBusy(false);
    }
  };

  const body = (() => {
    if (!data && failed)
      return (
        <UbEmptyState testID="messages-error" icon="wifi" tone="give" alert title={t('settings.error.title')} description={t('settings.error.body')}
          action={<UbButton testID="messages-retry" fullWidth onPress={() => load()}>{t('app.common.tryAgain')}</UbButton>} />
      );
    if (!data) return <UbSkeleton count={3} label={t('app.common.loading')} />;
    if (!defs.length) return <UbEmptyState testID="messages-none" icon="bell" title={t('settings.messages.none')} description={t('settings.messages.noneBody')} />;
    const shown = defs.find((d) => d.key === selected) ?? defs[0];
    const editing = open === shown.key;
    const card = { backgroundColor: colours.surface };
    return (
      <>
        <UbText variant="sectionHead">{t('settings.messages.heading')}</UbText>
        <UbText variant="caption" tone="muted">{t('settings.messages.note', { name: '{name}', amount: '{amount}' })}</UbText>
        <View>
          {defs.map((def, i) => (
            <UbListRow key={def.key} testID={`messages-row-${def.key}`} title={t(`settings.messages.${def.key}`)} sub={t(`settings.messages.${def.key}.when`)}
              first={i === 0} last={i === defs.length - 1} chevron={canEdit}
              accessibilityLabel={canEdit ? `${t('settings.messages.edit')} ${t(`settings.messages.${def.key}`)}` : undefined}
              onPress={() => {
                setSelected(def.key);
                if (canEdit) {
                  setDraft(wordsOf(def));
                  setOpen(def.key);
                }
              }} />
          ))}
        </View>
        <UbText variant="caption" tone="muted">{t('settings.messages.preview')} · {t(`settings.messages.${shown.key}`)}</UbText>
        <View style={styles.wall}>
          <View style={styles.bubble}>
            <UbText testID="messages-preview" variant="body" style={styles.bubbleText}>{fillMessage(editing ? draft : wordsOf(shown), sample)}</UbText>
          </View>
        </View>
        {editing ? (
          <View style={[styles.card, card]}>
            <UbField testID="messages-text" label={t('settings.messages.text')} value={draft} onChangeText={setDraft} multiline />
            <View style={styles.actions}>
              {shown.standardId ? (
                <UbButton testID="messages-standard" variant="text" disabled={busy} onPress={() => void save(shown, '')}>{t('settings.messages.standard')}</UbButton>
              ) : null}
              <UbButton testID="messages-save" busy={busy} onPress={() => void save(shown, draft)}>{t('settings.messages.save')}</UbButton>
            </View>
          </View>
        ) : null}
        <View style={[styles.card, card]}>
          <UbText variant="rowTitle">{t('settings.messages.print')}</UbText>
          <View style={styles.pair}>
            <UbText variant="body" tone="ink2">{t('settings.messages.print.name')}</UbText>
            <UbText variant="body" style={styles.right}>{shop}</UbText>
          </View>
          {terms ? (
            <View style={styles.pair}>
              <UbText variant="body" tone="ink2">{t('settings.messages.print.terms')}</UbText>
              <UbText variant="body" style={styles.right}>{terms}</UbText>
            </View>
          ) : null}
          <View style={styles.pair}>
            <UbText variant="body" tone="ink2">{t('settings.messages.print.column')}</UbText>
            <UbText testID="messages-column" variant="body" style={styles.right}>{t(`settings.messages.print.${extraColumn}`)}</UbText>
          </View>
        </View>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-messages" kind="pushed" title={t('settings.messages.title')}
      back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'messages-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 12 },
  // WhatsApp's own wallpaper and bubble, as dev draws them.
  wall: { borderRadius: 12, backgroundColor: '#ECE5DD', padding: 14 },
  bubble: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 8, backgroundColor: '#FFFFFF', padding: 10 },
  bubbleText: { color: '#111111' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' },
  pair: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  right: { flexShrink: 1, textAlign: 'right' },
});
