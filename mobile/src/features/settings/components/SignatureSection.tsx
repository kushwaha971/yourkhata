import { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { UbButton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { PhotoSourceSheet } from '../../../components/PhotoSourceSheet';
import { useTranslation } from '../../../i18n/useTranslation';
import { asFormFile, canPickPhoto } from '../../../native/media';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { getBranding, saveBranding, type BrandingChanges } from '../api/brandingService';

/**
 * Dev's Profile → Signature (PLT-07): the signature printed on bills. It lives
 * on the branding endpoint, as on the website, and saves on its own so the
 * profile form's unsaved typing is untouched. Owner and admin change it; any
 * other role sees it. The photo comes from the camera or the phone's photos
 * (ADR-065), so the app asks for no permission.
 */
export function SignatureSection({ canEdit }: { readonly canEdit: boolean }): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const say = useCallback((message: string) => dispatch(snackbarShown({ message })), [dispatch]);

  useEffect(() => {
    const c = new AbortController();
    getBranding(c.signal).then((b) => setUrl(b.signatureUrl), () => undefined);
    return () => c.abort();
  }, []);

  const save = async (changes: BrandingChanges, done: string) => {
    setBusy(true);
    try {
      setUrl((await saveBranding(changes)).signatureUrl);
      say(t(done));
    } catch (thrown) {
      const e = toApiError(thrown);
      if (e.code === 'file_too_large' || e.code === 'image_too_large') say(t('branding.logo.tooLarge'));
      else if (e.code === 'unsupported_file_type') say(t('branding.logo.wrongType'));
      else say(e.status === 0 ? t('common.network.offline') : e.message || t('branding.saveError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.section}>
      <UbText variant="sectionHead">{t('settings.profile.signature.label')}</UbText>
      <View style={styles.row}>
        {url ? (
          <Image testID="profile-signature" source={{ uri: url }} style={[styles.box, { borderColor: colours.line }]} resizeMode="contain" accessibilityLabel={t('settings.profile.signature.alt')} />
        ) : (
          <View testID="profile-signature-none" style={[styles.box, styles.centre, { borderColor: colours.line }]}>
            <UbText variant="caption" tone="muted">{t('settings.profile.signature.none')}</UbText>
          </View>
        )}
        <UbText variant="caption" tone="muted" style={styles.grow}>{t('settings.profile.signature.hint')}</UbText>
      </View>
      {canEdit && canPickPhoto() ? (
        <UbButton testID="profile-signature-change" variant="outline" fullWidth busy={busy} onPress={() => setPicking(true)}>
          {url ? t('settings.profile.signature.replace') : t('settings.profile.signature.upload')}
        </UbButton>
      ) : null}
      <PhotoSourceSheet testID="profile-signature" open={picking} title={t('settings.profile.signature.label')} onClose={() => setPicking(false)}
        onPicked={(p) => void save({ signature: asFormFile(p) }, 'settings.profile.signature.saved')}
        onFailed={() => say(t('app.photo.unreadable'))}
        remove={url ? { label: t('settings.profile.signature.remove'), onPress: () => void save({ removeSignature: true }, 'settings.profile.signature.removed') } : undefined} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: { width: 120, height: 72, borderRadius: 12, borderWidth: 1 },
  centre: { alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
});
