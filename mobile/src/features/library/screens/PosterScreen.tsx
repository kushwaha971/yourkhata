import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbQrCode, UbScreen, UbSkeleton, UbStatusBanner, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppSelector } from '../../../store/hooks';
import { useColours } from '../../../theme';
import { getPoster, type Poster } from '../api/libraryService';
import { useLibraryNav } from '../navigation';
import { rupees } from '../view-model/libraryDisplay';

/**
 * Fee poster with QR, dev's FeePoster (I7): the library's name, each shift's
 * monthly fee and the UPI QR the server encodes, for the wall. Without a UPI
 * ID there is no QR — the screen says so and, for the owner, opens Settings —
 * never a poster with nothing to pay to. A phone has no printer, so the
 * website's Print is Share here: the same words, to send or to print elsewhere.
 */
export function PosterScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useLibraryNav();
  const role = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role);
  const canManage = role === 'owner' || role === 'admin';
  const [poster, setPoster] = useState<Poster | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    getPoster(c.signal).then((p) => { setPoster(p); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [nonce]);

  const fee = (amount: string) => (Number(amount) > 0 ? rupees(amount) : '—');
  const share = () => {
    if (!poster) return;
    const lines = [poster.name, t('library.poster.monthlyFees'), ...poster.shifts.map((s) => `${s.name}: ${fee(s.monthlyFee)}`)];
    if (poster.qr) lines.push('', t('library.poster.qr', { upi: poster.upiId }));
    void Share.share({ message: lines.join('\n') });
  };

  const body = (() => {
    if (!poster && failed) return <UbEmptyState testID="poster-error" icon="wifi" tone="give" alert title={t('app.common.errorBody')} description="" action={<UbButton fullWidth onPress={reload}>{t('library.common.tryAgain')}</UbButton>} />;
    if (!poster) return <UbSkeleton count={4} label={t('library.common.loading')} />;
    return (
      <>
        {!poster.qr ? (
          <UbStatusBanner testID="poster-no-upi" tone="teal" description={t('library.poster.noUpi')}
            action={canManage ? { label: t('library.poster.addUpi'), onPress: () => nav.push({ name: 'settings' }), testID: 'poster-add-upi' } : undefined} />
        ) : null}
        <View testID="library-poster" style={[styles.sheet, { backgroundColor: colours.surface }]}>
          <UbText testID="poster-name" variant="screenTitle" weight="bold" align="center">{poster.name}</UbText>
          <UbText variant="body" tone="ink2" align="center">{t('library.poster.monthlyFees')}</UbText>
          <View style={styles.fees}>
            {poster.shifts.map((s) => (
              <View key={s.name} testID="poster-shift" style={[styles.fee, { borderBottomColor: colours.line }]}>
                <UbText variant="body" style={styles.grow}>{s.name}</UbText>
                <UbText testID="poster-shift-fee" variant="body" weight="bold" tabular>{fee(s.monthlyFee)}</UbText>
              </View>
            ))}
          </View>
          {poster.qr ? (
            <View style={styles.qr}>
              <UbQrCode modules={poster.qr} size={208} label={t('library.poster.qr', { upi: poster.upiId })} />
              <UbText testID="poster-upi" variant="body" weight="semibold" tabular align="center">{poster.upiId}</UbText>
              <UbText variant="caption" tone="muted" align="center">{t('library.poster.scan')}</UbText>
            </View>
          ) : null}
        </View>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-library-poster" kind="pushed" title={t('library.fees.poster')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'screen-library-poster-back' }}
      footer={poster ? <View style={[styles.footer, { backgroundColor: colours.surface, borderTopColor: colours.line }]}><UbButton testID="poster-share" fullWidth onPress={share}>{t('library.poster.share')}</UbButton></View> : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>{body}</ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12 },
  // Stretched, centred by the text itself: Devanagari sized to itself is drawn narrower than it is ("महीने की फ़ीस" lost its last word at 720 px).
  sheet: { borderRadius: 24, padding: 20, gap: 10 },
  fees: { alignSelf: 'stretch', gap: 2, paddingHorizontal: 8 },
  fee: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  grow: { flex: 1, minWidth: 0 },
  qr: { alignItems: 'center', gap: 6, paddingTop: 8 },
  footer: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
