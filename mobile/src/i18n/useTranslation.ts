import { useMemo } from 'react';

import { useIntl } from 'react-intl';
import { useSelector } from 'react-redux';

/**
 * The same `t` the web's components call (`frontend/src/hooks/useTranslation.ts`),
 * same signature, same library — so a view-model ported from the web takes
 * this `t` unchanged. No component calls `useIntl()` directly.
 *
 * It is also the web's `useBusinessTranslation`: the active business's own
 * word for an id (`active_tenant.words[locale]`, B2 / BP-22) wins over the
 * default, so a jeweller's or a cafe's screens say what that business says.
 * Screens never read the kind of business.
 */
export type TranslateFn = (id: string, values?: Record<string, string | number | Date>) => string;

export interface UseTranslationResult {
  readonly t: TranslateFn;
  readonly locale: string;
}

type WordsState = { auth?: { session?: { business?: { words?: Readonly<Record<string, Readonly<Record<string, string>>>> } | null } | null } };

const fill = (template: string, values?: Record<string, string | number | Date>): string =>
  values ? template.replace(/\{(\w+)\}/g, (all, key: string) => (values[key] != null ? String(values[key]) : all)) : template;

export const useTranslation = (): UseTranslationResult => {
  const intl = useIntl();
  const lang = intl.locale.startsWith('hi') ? 'hi' : 'en';
  const words = useSelector((s: WordsState) => s.auth?.session?.business?.words?.[lang]);
  return useMemo(
    () => ({
      t: (id: string, values?: Record<string, string | number | Date>) => {
        if (!id) return '';
        const own = words?.[id];
        return own ? fill(own, values) : intl.formatMessage({ id, defaultMessage: id }, values);
      },
      locale: intl.locale,
    }),
    [intl, words]
  );
};
