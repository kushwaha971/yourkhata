import { UbButton } from '../design-system';
import { useTranslation } from '../i18n/useTranslation';
import { canPickContact, pickContact } from '../native/media';

/**
 * "Pick from contacts" for every form that asks for a name and a mobile
 * (owner, 12 Dec 2026: "why not everywhere, like the website"). Android's own
 * contact picker, no permission asked; the name and the ten digits come back,
 * and a landline comes back with no mobile so the form's own check speaks.
 * Draws nothing where the phone cannot pick (tests, an old build).
 */
export function ContactPickButton({ onPick, testID }: Readonly<{ onPick: (contact: { name: string; mobile: string }) => void; testID: string }>): React.JSX.Element | null {
  const { t } = useTranslation();
  if (!canPickContact()) return null;
  return (
    <UbButton
      testID={testID}
      variant="outline"
      fullWidth
      onPress={() =>
        void pickContact().then((c) => {
          if (c) onPick(c);
        })
      }
    >
      {t('app.add.fromContacts')}
    </UbButton>
  );
}
