import { useState } from 'react';
import type { Household, Invite, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { serverErrorText } from '../../lib/serverErrors';
import { Card, Row } from '../../ui/components';
import { Alert } from '../../ui/messages';
import { Sheet } from '../../ui/sheets';
import { createInvite } from '../household';
import { useReadySession } from '../session';

/** The two ways to add someone: an invitation for people with the app, or a guest without it. */
export function AddPersonSheet({
  household,
  onInvited,
  onGuest,
  onClose,
}: {
  household: WithId<Household>;
  onInvited: (invite: WithId<Invite>) => void;
  onGuest: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { user, me } = useReadySession();
  const [inviting, setInviting] = useState(false);

  async function invitePerson() {
    setInviting(true);
    try {
      onInvited(await createInvite(household, user.uid, me.displayName));
    } catch (error) {
      console.warn('Could not create the invitation', error);
      Alert.alert(t('invite.failed'), serverErrorText(error));
    } finally {
      setInviting(false);
    }
  }

  return (
    <Sheet title={t('household.addSomeone')} onClose={onClose}>
      <Card>
        <Row
          title={t('household.invite')}
          detail={t('household.inviteText')}
          icon="mail-outline"
          chevron
          loading={inviting}
          onPress={invitePerson}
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
    </Sheet>
  );
}
