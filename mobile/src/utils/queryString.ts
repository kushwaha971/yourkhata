/** Dev's `toQueryString`: `?a=1&b=x`, leaving out undefined, null and empty values. */
export const toQueryString = (params: Readonly<Record<string, string | number | boolean | null | undefined>>): string => {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};
