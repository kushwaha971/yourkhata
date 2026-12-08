import { useEffect, useState } from 'react';

import { useTranslation } from '../i18n/useTranslation';
import { canScan, scanCode } from '../native/media';

/**
 * ADR-065: the scan button a search box or field carries, or undefined on a
 * phone that cannot scan (no Play services, or iOS), so the box looks as it did.
 */
export function useScanButton(onCode: (code: string) => void, testID: string): { label: string; onPress: () => void; testID: string } | undefined {
  const { t } = useTranslation();
  const [able, setAble] = useState(false);
  useEffect(() => {
    let live = true;
    void canScan().then((ok) => live && setAble(ok));
    return () => {
      live = false;
    };
  }, []);
  if (!able) return undefined;
  return {
    label: t('items.scan.camera'),
    testID,
    onPress: () => {
      void scanCode().then((code) => code && onCode(code)).catch(() => undefined);
    },
  };
}
