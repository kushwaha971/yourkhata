import type { TranslateFn } from '../i18n/useTranslation';

/**
 * Dev's `taxRateLabel`: the zero-rate codes read as words in the reader's
 * language ("शून्य दर", not the server's "Nil rated"); a rate keeps its
 * server name ("GST 18%"), which reads the same in both.
 */
const TRANSLATED = new Set(['EXEMPT', 'NIL', 'NONGST']);
export const taxRateLabel = (rate: { readonly code: string; readonly name: string }, t: TranslateFn): string => (TRANSLATED.has(rate.code) ? t(`tax.rate.${rate.code}`) : rate.name);
