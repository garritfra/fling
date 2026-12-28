import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import type { Checklist, WithId } from '../../../../schema';
import { Avatar } from '../../../core/screens/Avatar';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { serverErrorText } from '../../../lib/serverErrors';
import { offerUndo } from '../../../lib/undo';
import { Button, Card, Row, SwitchRow } from '../../../ui/components';
import { notify } from '../../../ui/confirm';
import { showToast } from '../../../ui/messages';
import { shareLink } from '../../../ui/share';
import { ActionRows, SheetPage } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { createListLink, listLink, removeGuests, turnOffLink } from '../shareApi';
import { enumerate, guestsOf, isShared, memberNames, type Guest } from '../sharing';

/** Sharing a list by link: what others may do, who they are, and ending it. For everyone in the household. */
export function SharePage({
  checklist,
  onBack,
  onClose,
}: {
  checklist: WithId<Checklist>;
  onBack?: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { household, people, me } = useReadySession();
  const [working, setWorking] = useState(false);
  const shared = isShared(checklist) ? checklist : undefined;
  const members = memberNames(household, people);
  const guests = shared ? guestsOf(shared.share) : [];
  const names = enumerate(guests.map((guest) => guest.name), t('common.and'));

  /** The link, a new one if there is none. */
  async function link(): Promise<string | undefined> {
    if (shared?.share.link) return shared.share.link;
    setWorking(true);
    try {
      return await createListLink(household.id, checklist, me.id, members);
    } catch (error) {
      console.warn('Could not share the list', error);
      notify(t('export.linkFailed'), serverErrorText(error));
      return undefined;
    } finally {
      setWorking(false);
    }
  }

  async function send() {
    const token = await link();
    if (!token) return;
    const sent = await shareLink(t('shareList.message', { name: checklist.name }), listLink(token)).catch((error) => {
      console.warn('Could not open the share sheet', error);
      return false;
    });
    // The browser may want another tap for that.
    if (!sent) showToast(t('export.linkReady'));
  }

  function remove(guest: Guest) {
    if (shared) offerUndo(t('shareList.removed', { name: guest.name }), removeGuests(household.id, shared, guest.uids));
  }

  function stop() {
    if (!shared) return;
    offerUndo(t('shareList.stopped', { name: checklist.name }), removeGuests(household.id, shared, shared.share.guestUids));
    onClose();
  }

  const canSend = !shared || !!shared.share.link;
  return (
    <SheetPage
      title={t('shareList.action')}
      subtitle={checklist.name}
      onBack={onBack}
      onClose={onClose}
      footer={canSend && <Button title={t('shareList.send')} loading={working} onPress={() => void send()} />}
    >
      {shared ? (
        <>
          <View style={styles.cards}>
            <Card>
              <Row
                title={enumerate(Object.values(members), t('common.and'))}
                detail={t('shareList.household')}
                leading={
                  <Avatar>
                    <Ionicons name="home-outline" size={18} color={colors.primary} />
                  </Avatar>
                }
              />
              {guests.map((guest) => (
                <Row
                  key={guest.id}
                  title={guest.name}
                  detail={t(guest.account ? 'shareList.hasAccount' : 'shareList.noAccount')}
                  leading={<Avatar name={guest.name} />}
                  trailing={
                    <Pressable
                      style={styles.remove}
                      accessibilityRole="button"
                      accessibilityLabel={t('shareList.remove', { name: guest.name })}
                      onPress={() => remove(guest)}
                    >
                      <Ionicons name="close" size={20} color={colors.muted} />
                    </Pressable>
                  }
                />
              ))}
            </Card>
            <Card>
              {working && !shared.share.link ? (
                <Row title={t('shareList.link')} trailing={<ActivityIndicator color={colors.primary} />} />
              ) : (
                <SwitchRow
                  title={t('shareList.link')}
                  detail={t(shared.share.link ? 'shareList.linkOn' : 'shareList.linkOff')}
                  value={!!shared.share.link}
                  onChange={(on) => (on ? void link() : turnOffLink(household.id, checklist.id))}
                />
              )}
            </Card>
          </View>
          <ActionRows
            actions={[
              {
                title: t('shareList.stop'),
                detail: guests.length > 0 ? t('shareList.stopDetail', { names }) : t('shareList.stopLink'),
                icon: 'close-circle-outline',
                danger: true,
                onPress: stop,
              },
            ]}
          />
        </>
      ) : (
        <View style={styles.intro}>
          <Text style={styles.text}>{t('shareList.text')}</Text>
          <Text style={styles.muted}>{t('shareList.privacy')}</Text>
        </View>
      )}
    </SheetPage>
  );
}

const useStyles = createStyles((colors) => ({
  cards: { gap: spacing.m, marginBottom: spacing.m },
  intro: { gap: spacing.m },
  text: { fontSize: 17, lineHeight: 24, color: colors.text },
  muted: { fontSize: 15, lineHeight: 21, color: colors.muted },
  // As large as a finger, without making the row taller.
  remove: { width: 44, height: 44, marginVertical: -8, marginRight: -spacing.m, alignItems: 'center', justifyContent: 'center' },
}));
