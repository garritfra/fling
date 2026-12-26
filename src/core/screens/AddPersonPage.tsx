import { useI18n } from '../../i18n';
import { Card, Row } from '../../ui/components';
import { SheetPage } from '../../ui/sheets';

/** The two ways to add someone: an invitation for people with the app, or a guest without it. */
export function AddPersonPage({
  inviting,
  onInvite,
  onGuest,
  onClose,
}: {
  /** The invitation is being created. */
  inviting: boolean;
  onInvite: () => void;
  onGuest: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <SheetPage title={t('household.addSomeone')} onClose={onClose}>
      <Card>
        <Row
          title={t('household.invite')}
          detail={t('household.inviteText')}
          icon="mail-outline"
          chevron
          loading={inviting}
          onPress={onInvite}
        />
        <Row
          title={t('household.addGuest')}
          detail={t('household.addGuestText')}
          icon="person-add-outline"
          chevron
          disabled={inviting}
          onPress={onGuest}
        />
      </Card>
    </SheetPage>
  );
}
