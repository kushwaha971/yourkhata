import { useMemo } from 'react';

import { useIntl } from 'react-intl';

/**
 * The same `t` the web's components call (`frontend/src/hooks/useTranslation.ts`),
 * same signature, same library — so a view-model ported from the web takes
 * this `t` unchanged. No component calls `useIntl()` directly.
 */
export type TranslateFn = (id: string, values?: Record<string, string | number | Date>) => string;

export interface UseTranslationResult {
  readonly t: TranslateFn;
  readonly locale: string;
}

export const useTranslation = (): UseTranslationResult => {
  const intl = useIntl();
  return useMemo(
    () => ({
      t: (id: string, values?: Record<string, string | number | Date>) =>
        id ? intl.formatMessage({ id, defaultMessage: id }, values) : '',
      locale: intl.locale,
    }),
    [intl]
  );
};
