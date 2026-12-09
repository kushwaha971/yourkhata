import { Linking, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbScreen } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { BusinessTabs } from '../components/BusinessTabs';

export const WEB_ORIGIN = 'https://yourkhata.com';

/**
 * A part of the business the phone does not have yet — Sales, Items,
 * Parties, or a Home row's list. It says so by name and opens that page on
 * the website, rather than a tab that does nothing (which teaches a merchant
 * the app is broken) or a screen that pretends.
 *
 * As a tab it keeps the tab bar; pushed from a Home row it has a back arrow.
 */
export function WebPartScreen({
  part,
  path,
  onBack,
  testID = 'screen-web-part',
}: Readonly<{
  part: string;
  path: string;
  onBack?: () => void;
  testID?: string;
}>): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <UbScreen
      testID={testID}
      kind={onBack ? 'pushed' : 'tab'}
      title={part}
      back={
        onBack
          ? {
              label: t('app.common.back'),
              onPress: onBack,
              testID: 'web-part-back',
            }
          : undefined
      }
      footer={onBack ? undefined : <BusinessTabs />}
    >
      <View style={styles.pad}>
        <UbEmptyState
          icon="globe"
          title={t('app.part.title', { part })}
          description={t('app.part.body', { part })}
          action={
            <UbButton
              testID="web-part-open"
              fullWidth
              onPress={() => void Linking.openURL(`${WEB_ORIGIN}${path}`)}
            >
              {t('app.web.open')}
            </UbButton>
          }
        />
      </View>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, padding: 16, paddingTop: 40 },
});
