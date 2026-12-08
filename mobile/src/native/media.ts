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
  canScan(): Promise<boolean>;
  scan(): Promise<string | null>;
  pickPhoto(source: 'library' | 'camera'): Promise<PickedPhoto | null>;
}

/** Read on each call: only the Android build registers `YkMedia`, so on iOS it is simply absent. */
const mod = (): YkMediaNative | undefined => NativeModules.YkMedia as YkMediaNative | undefined;

/** The server refuses images over 2 MB; the module scales to 1600 px JPEG, which stays well under. */
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

let scanKnown: boolean | undefined;
export const canScan = async (): Promise<boolean> => {
  const native = mod();
  if (!native) return false;
  if (scanKnown === undefined) scanKnown = await native.canScan().catch(() => false);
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
