import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbEmptyState, UbField, UbScreen, UbSkeleton, UbText, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { PhotoSourceSheet } from '../../../components/PhotoSourceSheet';
import { asFormFile, canPickPhoto } from '../../../native/media';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { refreshSession } from '../../auth/redux/authThunks';
import { useBusinessNav } from '../../business/navigation';
import {
  APP_NAME_MAX,
  BRAND_SWATCHES,
  DOC_FOOTER_MAX,
  DOC_HEADER_MAX,
  getBranding,
  saveBranding,
  TERMS_MAX,
  type Branding,
  type BrandingChanges,
  type BrandingKey,
} from '../api/brandingService';
import { getSettings, saveSection, type TenantSettings } from '../api/settingsService';

const HEX = /^#[0-9A-Fa-f]{6}$/;
type Form = { primaryHex: string; appName: string; docHeader: string; docFooter: string };
const toForm = (b: Branding): Form => ({ primaryHex: b.primaryHex, appName: b.appName, docHeader: b.docHeader, docFooter: b.docFooter });
const KEY: Readonly<Record<keyof Form, BrandingKey>> = { primaryHex: 'primary_hex', appName: 'app_name', docHeader: 'doc_header', docFooter: 'doc_footer' };

/**
 * Branding, dev's `/settings/branding`: the logo, "On every bill" (terms and
 * the UPI QR, from the business settings), and — closed, under More — the
 * colour, app name, bill header and footer. Each shows where its value comes
 * from, with Reset when the business set its own. The owner and admin change
 * it; the accountant reads it. The logo comes from the phone's own camera or
 * photo picker (ADR-065) and saves on its own.
 */
export function BrandingScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const role = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role);
  const canEdit = role === 'owner' || role === 'admin';
  const [data, setData] = useState<Branding | null>(null);
  const [settings, setSettings] = useState<TenantSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [terms, setTerms] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    setFailed(false);
    Promise.all([getBranding(signal), getSettings(signal)]).then(
      ([b, s]) => {
        setData(b);
        setForm(toForm(b));
        setSettings(s);
        setTerms(null);
      },
      () => !signal?.aborted && setFailed(true),
    );
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (data) markReady('branding');
  }, [data]);

  const say = (message: string) => dispatch(snackbarShown({ message }));
  const fail = (thrown: unknown, fallback: string) => {
    const e = toApiError(thrown);
    say(e.status === 0 ? t('common.network.offline') : e.status === 412 ? t('settings.conflict') : e.message || t(fallback));
  };
  const locked = (k: BrandingKey) => !!data?.lockedKeys.includes(k);
  const save = async (changes: BrandingChanges, done = 'branding.saved') => {
    setBusy(true);
    try {
      const b = await saveBranding(changes);
      setData(b);
      setForm(toForm(b));
      say(t(done));
      // A new colour is painted from the session, as the website re-reads /auth/me.
      if (changes.primaryHex !== undefined || changes.reset?.includes('primary_hex')) void dispatch(refreshSession());
    } catch (thrown) {
      fail(thrown, 'branding.saveError');
    } finally {
      setBusy(false);
    }
  };
  /** The logo saves on its own, so a half-typed footer is not thrown away by it. */
  const saveLogo = async (changes: BrandingChanges, done: string) => {
    setBusy(true);
    try {
      setData(await saveBranding(changes));
      say(t(done));
    } catch (thrown) {
      const e = toApiError(thrown);
      if (e.code === 'file_too_large' || e.code === 'image_too_large') say(t('branding.logo.tooLarge'));
      else if (e.code === 'unsupported_file_type') say(t('branding.logo.wrongType'));
      else fail(thrown, 'branding.saveError');
    } finally {
      setBusy(false);
    }
  };
  const saveSettings = async (patch: Record<string, unknown>) => {
    if (!settings) return;
    setBusy(true);
    try {
      setSettings(await saveSection(settings, patch));
      setTerms(null);
      say(t('branding.saved'));
    } catch (thrown) {
      fail(thrown, 'branding.saveError');
      if (toApiError(thrown).status === 412) load();
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    if (!data || !form) return;
    const next: Partial<Record<keyof Form, string>> = {};
    if (!HEX.test(form.primaryHex)) next.primaryHex = t('branding.validation.hex');
    if (form.appName.trim().length < 2) next.appName = t('branding.appName.required');
    setErrors(next);
    if (Object.keys(next).length) {
      setMore(true);
      return;
    }
    const before = toForm(data);
    const changes: Record<string, string> = {};
    (Object.keys(KEY) as (keyof Form)[]).forEach((f) => {
      if (form[f] !== before[f] && !locked(KEY[f])) changes[f] = form[f];
    });
    if (Object.keys(changes).length) void save(changes);
  };

  const badge = (k: BrandingKey, lockable = true) => {
    if (!data) return null;
    if (lockable && locked(k)) return <UbText variant="caption" tone="muted">{t('branding.locked', { partner: data.partnerName })}</UbText>;
    if (data.sources[k] === 'tenant')
      return canEdit ? (
        <UbButton testID={`branding-reset-${k}`} variant="text" disabled={busy} onPress={() => void save({ reset: [k] }, 'branding.resetDone')}>
          {t('branding.reset')}
        </UbButton>
      ) : null;
    return <UbBadge label={t('branding.usingDefault', { source: data.sources[k] === 'partner' ? data.partnerName : t('app.name') })} />;
  };
  const head = (title: string, k: BrandingKey, lockable = true) => (
    <View style={styles.head}>
      <UbText variant="rowTitle" style={styles.grow}>{title}</UbText>
      {badge(k, lockable)}
    </View>
  );
  const card = { backgroundColor: colours.surface };

  const values = settings?.values ?? {};
  const savedTerms = ((values['documents.terms'] as { text?: string } | undefined)?.text ?? '').trim();
  const showQr = Boolean((values['documents.show_upi_qr'] as { value?: boolean } | undefined)?.value ?? true);
  const termsNow = terms ?? savedTerms;
  const dirty = !!data && !!form && (Object.keys(KEY) as (keyof Form)[]).some((f) => form[f] !== toForm(data)[f]);

  const body = (() => {
    if (!data && failed)
      return (
        <UbEmptyState testID="branding-error" icon="wifi" tone="give" alert title={t('branding.error.title')} description={t('branding.error.body')}
          action={<UbButton testID="branding-retry" fullWidth onPress={() => load()}>{t('app.common.tryAgain')}</UbButton>} />
      );
    if (!data || !form || !settings) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    const set = (f: keyof Form) => (x: string) => {
      setForm({ ...form, [f]: x });
      setErrors((e) => ({ ...e, [f]: undefined }));
    };
    return (
      <>
        <View style={[styles.card, card]}>
          {head(t('branding.logo.label'), 'logo')}
          <View style={styles.row}>
            {data.logoUrl ? (
              <Image testID="branding-logo" source={{ uri: data.logoUrl }} style={[styles.logo, { borderColor: colours.line }]} resizeMode="contain" accessibilityLabel={t('branding.logo.alt')} />
            ) : (
              <View style={[styles.logo, styles.centre, { borderColor: colours.line }]}>
                <UbText variant="caption" tone="muted">{t('branding.logo.none')}</UbText>
              </View>
            )}
            <UbText variant="caption" tone="muted" style={styles.grow}>{t('branding.logo.hint')}</UbText>
          </View>
          {canEdit && canPickPhoto() && !locked('logo') ? (
            <UbButton testID="branding-logo-change" variant="outline" fullWidth busy={busy} onPress={() => setPicking(true)}>
              {data.logoUrl ? t('branding.logo.replace') : t('branding.logo.upload')}
            </UbButton>
          ) : null}
        </View>

        <View style={[styles.card, card]}>
          <UbText variant="sectionHead">{t('branding.bill.title')}</UbText>
          <UbField testID="branding-terms" label={t('branding.bill.terms')} placeholder={t('branding.bill.termsPlaceholder')} value={termsNow}
            onChangeText={setTerms} maxLength={TERMS_MAX} multiline editable={canEdit} hint={t('branding.bill.termsHint')} />
          {canEdit ? (
            <UbButton testID="branding-terms-save" variant="outline" fullWidth busy={busy} disabled={termsNow.trim() === savedTerms}
              onPress={() => void saveSettings({ 'documents.terms': { text: termsNow } })}>
              {t('branding.bill.save')}
            </UbButton>
          ) : null}
          <UbToggleRow testID="branding-qr" label={t('branding.bill.qr')} hint={t('branding.bill.qrHint')} value={showQr}
            onChange={(on) => canEdit && !busy && void saveSettings({ 'documents.show_upi_qr': { value: on } })} />
        </View>

        <Pressable testID="branding-more" accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore((m) => !m)}
          style={[styles.card, card]}>
          <UbText variant="rowTitle">{t('branding.more.title')}</UbText>
          <UbText variant="caption" tone="muted">{t('branding.more.hint')}</UbText>
        </Pressable>
        {more ? (
          <>
            <View style={[styles.card, card]}>
              {head(t('branding.colour.label'), 'primary_hex')}
              <View style={styles.swatches} accessibilityLabel={t('branding.colour.swatches')}>
                {BRAND_SWATCHES.map((hex) => (
                  <Pressable key={hex} testID={`branding-swatch-${hex.slice(1)}`} accessibilityRole="radio"
                    accessibilityState={{ selected: form.primaryHex.toUpperCase() === hex, disabled: !canEdit || locked('primary_hex') }}
                    accessibilityLabel={t('branding.colour.swatch', { hex })} disabled={!canEdit || locked('primary_hex')}
                    onPress={() => set('primaryHex')(hex)} hitSlop={4}
                    style={[styles.swatch, { backgroundColor: hex, borderColor: form.primaryHex.toUpperCase() === hex ? colours.ink : 'transparent' }]} />
                ))}
              </View>
              <UbField testID="branding-hex" label={t('branding.colour.hex')} placeholder={t('branding.colour.placeholder')} value={form.primaryHex}
                onChangeText={set('primaryHex')} autoCapitalize="characters" maxLength={7} editable={canEdit && !locked('primary_hex')} error={errors.primaryHex} />
            </View>
            <View style={[styles.card, card]}>
              {head(t('branding.appName.label'), 'app_name')}
              <UbField testID="branding-app-name" label={t('branding.appName.label')} placeholder={t('branding.appName.placeholder')} hint={t('branding.appName.hint')}
                value={form.appName} onChangeText={set('appName')} maxLength={APP_NAME_MAX} editable={canEdit && !locked('app_name')} error={errors.appName} />
            </View>
            <View style={[styles.card, card]}>
              {head(t('branding.docHeader.label'), 'doc_header', false)}
              <UbField testID="branding-doc-header" label={t('branding.docHeader.label')} placeholder={t('branding.docHeader.placeholder')}
                value={form.docHeader} onChangeText={set('docHeader')} maxLength={DOC_HEADER_MAX} multiline editable={canEdit}
                hint={t('branding.counter', { count: form.docHeader.length, max: DOC_HEADER_MAX })} />
            </View>
            <View style={[styles.card, card]}>
              {head(t('branding.docFooter.label'), 'doc_footer')}
              <UbField testID="branding-doc-footer" label={t('branding.docFooter.label')} placeholder={t('branding.docFooter.placeholder')}
                value={form.docFooter} onChangeText={set('docFooter')} maxLength={DOC_FOOTER_MAX} multiline editable={canEdit && !locked('doc_footer')}
                hint={[data.legalFooter ? t('branding.docFooter.legalHint') : '', t('branding.counter', { count: form.docFooter.length, max: DOC_FOOTER_MAX })].filter(Boolean).join(' · ')} />
            </View>
          </>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen testID="screen-branding" kind="pushed" title={t('branding.title')}
      back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'branding-back' }}
      footer={canEdit && dirty ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="branding-save" fullWidth busy={busy} onPress={submit}>
            {busy ? t('settings.action.saving') : t('settings.action.save')}
          </UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <UbText variant="body" tone="ink2">{t('branding.subtitle')}</UbText>
        {body}
      </ScrollView>
      <PhotoSourceSheet testID="branding-logo" open={picking} title={t('branding.logo.label')} onClose={() => setPicking(false)}
        onPicked={(p) => void saveLogo({ logo: asFormFile(p) }, 'branding.logo.saved')}
        onFailed={() => say(t('app.photo.unreadable'))}
        remove={data?.logoUrl ? { label: t('branding.logo.remove'), onPress: () => void saveLogo({ removeLogo: true }, 'branding.logo.removed') } : undefined} />
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 72, height: 72, borderRadius: 12, borderWidth: 1 },
  centre: { alignItems: 'center', justifyContent: 'center', padding: 4 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 3 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
