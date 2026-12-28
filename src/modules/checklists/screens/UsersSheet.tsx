import { router } from 'expo-router';
import { View } from 'react-native';
import { forgetGuest } from '../../../core/auth';
import { Avatar } from '../../../core/screens/Avatar';
import { useI18n } from '../../../i18n';
import { serverErrorText } from '../../../lib/serverErrors';
import { Card, Row } from '../../../ui/components';
import { confirm, notify } from '../../../ui/confirm';
import { showToast } from '../../../ui/messages';
import { ActionRows, Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { leaveList, useSharedLists } from '../shareApi';
import { enumerate, guestsOf, type SharedList } from '../sharing';
import type { Viewer } from './ChecklistScreen';

/** For guests: who uses the list, and leaving it. */
export function UsersSheet({ list, viewer, onClose }: { list: SharedList; viewer: Viewer; onClose: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { uid, personId, account } = viewer;
  const only = useSharedLists(uid).data.length < 2;
  const guests = guestsOf(list.share);
  const inviters = Object.values(list.share.members);

  async function leave() {
    try {
      await leaveList(list, uid);
      showToast(t('shareList.left', { name: list.name }));
      // Nothing is left that the name would be good for.
      if (!account && only) await forgetGuest();
      else router.dismissTo('/');
    } catch (error) {
      notify(t('shareList.leave'), serverErrorText(error));
    }
  }

  return (
    <Sheet title={t('shareList.people')} subtitle={list.name} onClose={onClose}>
      <View style={styles.people}>
        <Card>
          <Row
            title={enumerate(inviters, t('common.and'))}
            detail={t('shareList.inviters', { count: inviters.length })}
            leading={<Avatar name={list.share.members[list.share.sharedBy] ?? inviters[0] ?? '?'} />}
          />
          {guests.map((guest) => (
            <Row
              key={guest.id}
              title={guest.id === personId ? t('shareList.you', { name: guest.name }) : guest.name}
              detail={t(guest.account ? 'shareList.hasAccount' : 'shareList.noAccount')}
              leading={<Avatar name={guest.name} />}
            />
          ))}
        </Card>
      </View>
      <ActionRows
        actions={[
          {
            title: t('shareList.leave'),
            icon: 'exit-outline',
            danger: true,
            onPress: () =>
              // Cannot be undone: coming back takes a link.
              confirm({
                title: t('shareList.leaveTitle', { name: list.name }),
                text: t('shareList.leaveText'),
                action: t('shareList.leave'),
                onConfirm: () => {
                  onClose();
                  void leave();
                },
              }),
          },
        ]}
      />
    </Sheet>
  );
}

const useStyles = createStyles(() => ({ people: { marginBottom: spacing.m } }));
