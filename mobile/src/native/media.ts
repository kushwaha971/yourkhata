import { NativeModules } from 'react-native';

/**
 * ADR-065: the phone's own scanner and photo picker, through `YkMedia`
 * (android/app/src/main/java/in/yourkhata/app/YkMediaModule.kt). Android only;
 * on iOS, or a phone without Play services, `canScan` is false and the code is
 * typed by hand, exactly as before. A cancelled scan or pick resolves null.
 */
export interface PickedPhoto {
  readonly uri: string;
  readonly name: string;
  readonly type: string;
  readonly size: number;
}

interface YkMediaNative {
  canScan?(): Promise<boolean>;
  scan(): Promise<string | null>;
  pickPhoto(source: 'library' | 'camera'): Promise<PickedPhoto | null>;
  pickContact?(): Promise<{ name: string; phone: string } | null>;
  pickDocument?(): Promise<PickedPhoto | null>;
  printHtml?(html: string, jobName: string, paper: 'labels50' | 'a4'): Promise<boolean>;
  shareFile?(text: string, filename: string, mime: string): Promise<boolean>;
}

/** Read on each call: only the Android build registers `YkMedia`, so on iOS it is simply absent. */
const mod = (): YkMediaNative | undefined => NativeModules.YkMedia as YkMediaNative | undefined;

/** The server refuses images over 2 MB; the module scales to 1600 px JPEG, which stays well under. */
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

let scanKnown: boolean | undefined;
export const canScan = async (): Promise<boolean> => {
  const native = mod();
  if (!native) return false;
  if (scanKnown === undefined) scanKnown = native.canScan ? await native.canScan().catch(() => false) : false;
  return scanKnown;
};

/** The scanned text, trimmed, or null when the shopkeeper backed out. */
export const scanCode = async (): Promise<string | null> => {
  const native = mod();
  if (!native) return null;
  const raw = await native.scan();
  const code = raw?.trim();
  return code ? code : null;
};

export const canPickPhoto = (): boolean => !!mod();

export const pickPhoto = async (source: 'library' | 'camera'): Promise<PickedPhoto | null> =>
  mod()?.pickPhoto(source) ?? null;

/** The value React Native's FormData sends as a file part. */
export const asFormFile = (p: PickedPhoto): { uri: string; name: string; type: string } => ({ uri: p.uri, name: p.name, type: p.type });

/**
 * Hands text to the share sheet as a FILE (a real `.csv` for exports). False
 * when the native side is absent (iOS, tests) so the caller can fall back to
 * sharing the text itself.
 */
export const shareFile = async (text: string, filename: string, mime = 'text/csv'): Promise<boolean> => {
  const native = mod();
  if (!native?.shareFile) return false;
  return native.shareFile(text, filename, mime);
};

export const canPickContact = (): boolean => !!mod()?.pickContact;

/**
 * One contact from the phone's own picker (no contacts permission): the name
 * and the Indian ten-digit mobile, "+91 98765-43210" and "098765 43210" both
 * read as 9876543210. `mobile` is '' when the number is not an Indian mobile,
 * so the form keeps its own check.
 */
export const pickContact = async (): Promise<{ name: string; mobile: string } | null> => {
  const picked = await mod()?.pickContact?.();
  if (!picked) return null;
  const digits = picked.phone.replace(/\D/g, '');
  // Only a country code or a trunk zero is dropped: a landline's STD code must not leave a fake mobile behind.
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return { name: picked.name.trim(), mobile: /^[6-9]\d{9}$/.test(ten) ? ten : '' };
};

export const canPickDocument = (): boolean => !!mod()?.pickDocument;

/** A CSV or Excel file from Android's own picker, copied to the cache; null when backed out. */
export const pickDocument = async (): Promise<PickedPhoto | null> => (await mod()?.pickDocument?.()) ?? null;

export const canPrint = (): boolean => !!mod()?.printHtml;

/** Android's print sheet for a page the app drew; false when there is no print (iOS, tests). */
export const printHtml = async (html: string, jobName: string, paper: 'labels50' | 'a4'): Promise<boolean> =>
  (await mod()?.printHtml?.(html, jobName, paper)) ?? false;
