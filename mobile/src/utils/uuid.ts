/**
 * A random version-4 UUID. Some of dev's endpoints parse `client_key` as a
 * UUID and refuse anything else with "Missing key." (schemes, 6 Dec), so a
 * key they will see is minted here; no package, as ADR-021 asks.
 */
export const uuid4 = (): string => {
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
};
