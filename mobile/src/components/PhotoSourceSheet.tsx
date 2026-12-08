import { UbActionSheet, UbSheetOption } from '../design-system';
import { useTranslation } from '../i18n/useTranslation';
import { pickPhoto, type PickedPhoto } from '../native/media';

/**
 * ADR-065: "Take a photo" or "Choose from photos", then the phone's own camera
 * app or photo picker. The module hands back a JPEG already scaled to 1600 px,
 * so the caller only uploads it. `remove` adds a third option when there is
 * something to take away. Backing out of the picker changes nothing.
 */
export function PhotoSourceSheet({
  open,
  title,
  onClose,
  onPicked,
  onFailed,
  remove,
  testID = 'photo',
}: Readonly<{
  open: boolean;
  title: string;
  onClose: () => void;
  onPicked: (photo: PickedPhoto) => void;
  onFailed: () => void;
  remove?: { label: string; onPress: () => void };
  testID?: string;
}>): React.JSX.Element {
  const { t } = useTranslation();
  const choose = (source: 'camera' | 'library') => {
    onClose();
    pickPhoto(source)
      .then((p) => p && onPicked(p))
      .catch(onFailed);
  };
  return (
    <UbActionSheet open={open} onClose={onClose} title={title} closeLabel={t('moneybook.common.close')}>
      <UbSheetOption testID={`${testID}-camera`} label={t('app.photo.camera')} selected={false} onPress={() => choose('camera')} />
      <UbSheetOption testID={`${testID}-library`} label={t('app.photo.library')} selected={false} onPress={() => choose('library')} />
      {remove ? (
        <UbSheetOption testID={`${testID}-remove`} label={remove.label} selected={false} onPress={() => { onClose(); remove.onPress(); }} />
      ) : null}
    </UbActionSheet>
  );
}
