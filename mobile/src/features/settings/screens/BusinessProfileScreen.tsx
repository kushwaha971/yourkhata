import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbChips, UbEmptyState, UbField, UbFormBody, UbScreen, UbSearchInput, UbSelectField, UbSheetOption, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { SignatureSection } from '../components/SignatureSection';
import { snackbarShown } from '../../../store/snackbarSlice';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { GST_STATES } from '../../setup/view-model/gstStates';
import { getProfile, GST_TYPES, saveProfile, type BusinessProfile, type GstType } from '../api/profileService';

type Field = Exclude<keyof BusinessProfile, 'gstType' | 'stateCode' | 'bankMasked'>;
const SECTIONS: readonly { head: string; fields: readonly Field[] }[] = [
  { head: 'settings.profile.section.identity', fields: ['name', 'legalName'] },
  { head: 'settings.profile.section.address', fields: ['addressLine1', 'addressLine2', 'city', 'pincode'] },
  { head: 'settings.profile.section.contact', fields: ['phone', 'email'] },
  { head: 'settings.profile.section.bank', fields: ['accountName', 'accountNumber', 'ifsc', 'bankName', 'branch', 'upiVpa'] },
];
const WIRE: Readonly<Record<string, Field>> = { name: 'name', legal_name: 'legalName', gstin: 'gstin', pan: 'pan', phone: 'phone', email: 'email', upi_vpa: 'upiVpa' };

/**
 * Business details, dev's `/settings/profile`: what prints at the top of
 * every bill — the name, GST status, GSTIN, PAN and state, the address, the
 * phone and email on bills, the bank and UPI — read from and saved to
 * `/tenants/current` with dev's body. A role that may not see the bank
 * details is told so and they are never sent back.
 */
export function BusinessProfileScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const role = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role);
  const [p, setP] = useState<BusinessProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field | 'stateCode', string>>>({});
  const [saving, setSaving] = useState(false);
  const [statePick, setStatePick] = useState(false);
  const [find, setFind] = useState('');

  const load = useCallback((signal?: AbortSignal) => {
    getProfile(signal).then(
      (x) => {
        setP(x);
        setFailed(false);
      },
      () => !signal?.aborted && setFailed(true)
    );
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (p) markReady('business-profile');
  }, [p]);

  const set = <K extends keyof BusinessProfile>(k: K, v: BusinessProfile[K]) => {
    setP((x) => (x ? { ...x, [k]: v } : x));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const save = async () => {
    if (!p) return;
    if (!p.name.trim()) return setErrors({ name: t('settings.profile.field.name.placeholder') });
    setSaving(true);
    try {
      await saveProfile(p);
      dispatch(snackbarShown({ message: t('settings.profile.saved') }));
      nav.pop();
    } catch (thrown) {
      const e = toApiError(thrown);
      const f = (e.details ?? {}) as Record<string, string[]>;
      const next: typeof errors = {};
      for (const [wire, field] of Object.entries(WIRE)) if (f[wire]?.[0]) next[field] = f[wire][0];
      if (f.state_code?.[0]) next.stateCode = f.state_code[0];
      setErrors(next);
      if (!Object.keys(next).length) dispatch(snackbarShown({ message: e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody') }));
    } finally {
      setSaving(false);
    }
  };

  const field = (k: Field) => (
    <UbField
      key={k}
      testID={`profile-${k}`}
      label={t(`settings.profile.field.${k}`)}
      placeholder={t(`settings.profile.field.${k}.placeholder`)}
      hint={k === 'phone' ? t('settings.profile.field.phone.hint') : undefined}
      value={p?.[k] ?? ''}
      onChangeText={(x) => set(k, x)}
      error={errors[k]}
      keyboardType={k === 'phone' || k === 'pincode' || k === 'accountNumber' ? 'number-pad' : k === 'email' ? 'email-address' : 'default'}
      autoCapitalize={k === 'gstin' || k === 'pan' || k === 'ifsc' ? 'characters' : k === 'email' || k === 'upiVpa' ? 'none' : 'words'}
    />
  );
  const stateName = (code: string) => {
    const st = GST_STATES.find((x) => x.code === code);
    return st ? (locale.startsWith('hi') ? st.hi : st.en) : undefined;
  };

  return (
    <UbScreen testID="screen-business-profile" kind="form" back={{ label: t('moneybook.common.close'), onPress: nav.pop, close: true, testID: 'profile-close' }}>
      {!p && failed ? (
        <UbEmptyState
          testID="profile-error"
          icon="wifi"
          tone="give"
          alert
          title={t('settings.profile.error.title')}
          description={t('settings.profile.error.body')}
          action={
            <UbButton testID="profile-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      ) : !p ? (
        <UbSkeleton count={6} label={t('app.common.loading')} />
      ) : (
        <UbFormBody
          footer={
            <UbButton testID="profile-save" fullWidth busy={saving} onPress={() => void save()}>
              {t(saving ? 'settings.action.saving' : 'settings.action.save')}
            </UbButton>
          }
        >
          <UbText variant="screenTitle">{t('settings.profile.title')}</UbText>
          <UbText variant="body" tone="ink2">
            {t('settings.profile.subtitle')}
          </UbText>
          {SECTIONS.slice(0, 1).map((sec) => (
            <View key={sec.head} style={styles.section}>
              <UbText variant="sectionHead">{t(sec.head)}</UbText>
              {sec.fields.map(field)}
            </View>
          ))}
          <View style={styles.section}>
            <UbText variant="sectionHead">{t('settings.profile.section.gst')}</UbText>
            <UbChips<GstType> testID="profile-gst" chips={GST_TYPES.map((g) => ({ value: g, label: t(`onboarding.gst.${g}`) }))} selected={p.gstType} onSelect={(g) => set('gstType', g)} />
            {p.gstType !== 'unregistered' ? field('gstin') : null}
            {p.bankMasked ? null : field('pan')}
            <UbSelectField
              testID="profile-state"
              label={t('settings.profile.field.stateCode')}
              value={stateName(p.stateCode)}
              placeholder={t('settings.profile.field.stateCode.placeholder')}
              error={errors.stateCode}
              onPress={() => {
                setFind('');
                setStatePick(true);
              }}
            />
          </View>
          {SECTIONS.slice(1).map((sec) => (
            <View key={sec.head} style={styles.section}>
              <UbText variant="sectionHead">{t(sec.head)}</UbText>
              {sec.head === 'settings.profile.section.bank' && p.bankMasked ? (
                <UbText testID="profile-bank-masked" variant="body" tone="ink2">
                  {t('settings.profile.bank.masked')}
                </UbText>
              ) : (
                sec.fields.map(field)
              )}
              {sec.head === 'settings.profile.section.bank' && p.bankMasked ? field('upiVpa') : null}
            </View>
          ))}
          <SignatureSection canEdit={role === 'owner' || role === 'admin'} />
        </UbFormBody>
      )}
      <UbActionSheet open={statePick} onClose={() => setStatePick(false)} title={t('settings.profile.field.stateCode')} closeLabel={t('moneybook.common.close')}>
        <UbSearchInput testID="profile-state-search" value={find} onChange={setFind} placeholder={t('settings.profile.field.stateCode.placeholder')} clearLabel={t('moneybook.common.close')} />
        {GST_STATES.filter((st) => `${st.en} ${st.hi} ${st.code}`.toLowerCase().includes(find.trim().toLowerCase())).map((st) => (
          <UbSheetOption
            key={st.code}
            testID={`profile-state-${st.code}`}
            label={locale.startsWith('hi') ? st.hi : st.en}
            selected={p?.stateCode === st.code}
            onPress={() => {
              set('stateCode', st.code);
              setStatePick(false);
            }}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
});
