import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { signInAsGuest } from '../../../core/auth';
import { rememberLink } from '../../../core/pendingLink';
import { PrivacyLink } from '../../../core/screens/PrivacyLink';
import { useSession } from '../../../core/session';
import { useLoaded } from '../../../core/useLoaded';
import { useI18n } from '../../../i18n';
import { authErrorKey } from '../../../lib/authErrors';
import { serverErrorText } from '../../../lib/serverErrors';
import { Button, Card, Centered, Input, Row } from '../../../ui/components';
import { notify } from '../../../ui/confirm';
import { useDocumentTitle } from '../../../ui/documentTitle';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { joinList, loadListLink, useSharedLists } from '../shareApi';
import { ListMessage } from './ListMessage';

const MAX_NAME_LENGTH = 40;

/**
 * Where the link of a list leads. A name is all it takes, whoever is signed in does not even need that. Opening the link
 * changes nothing yet. Whoever is on the list already gets there right away.
 */
export function JoinListScreen() {
  const { t } = useI18n();
  const colors = useColors();
  const { token } = useLocalSearchParams<{ token: string }>();
  const { status, user, me, households } = useSession();
  const { loaded, retry } = useLoaded(loadListLink, token);
  const lists = useSharedLists(user?.uid);
  const link = loaded?.link;
  useDocumentTitle(link?.listName ?? t('nav.sharedList'));

  // By the link as well: it leads back to the list even after it was turned off for everyone else.
  const joined = user ? lists.data.find((list) => list.id === link?.checklistId || list.share.guests[user.uid]?.link === token) : undefined;
  const ownId = link && households.some((household) => household.id === link.householdId) ? link.checklistId : undefined;
  const listId = ownId ?? joined?.id;
  useEffect(() => {
    if (listId) router.replace({ pathname: '/lists/[id]', params: { id: listId } });
  }, [listId]);

  if (listId || !loaded || (user && !lists.loaded)) {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }
  if (!link) {
    const failed = loaded.problem === 'failed';
    return (
      <ListMessage
        icon="alert-circle-outline"
        title={failed ? serverErrorText(loaded.error) : t('shareList.gone')}
        text={failed ? undefined : t('shareList.askForLink')}
      >
        {failed && <Button title={t('crash.retry')} onPress={retry} />}
        {status === 'ready' && <Button title={t('common.close')} variant="secondary" onPress={() => router.dismissTo('/')} />}
      </ListMessage>
    );
  }
  const account = !!user && status !== 'guest';
  const ownName = account ? (me?.displayName ?? user.displayName?.split(' ')[0]) : undefined;
  return <JoinForm link={link} account={account} ownName={ownName} />;
}

function JoinForm({
  link,
  account,
  ownName,
}: {
  link: NonNullable<Awaited<ReturnType<typeof loadListLink>>['link']>;
  account: boolean;
  /** Missing for whoever has no account yet. */
  ownName?: string;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const [typed, setTyped] = useState('');
  const [joining, setJoining] = useState(false);
  const name = ownName ?? typed.trim();

  /** `returning`: the guest they already are, on another device. The screen moves on once the list arrives. */
  async function join(returning?: { id: string; name: string }) {
    if (joining || !(returning ?? name)) return;
    setJoining(true);
    try {
      const uid = await signInAsGuest();
      await joinList(link, uid, { name: returning?.name ?? name, account, returningId: returning?.id });
    } catch (error) {
      console.warn('Could not join the list', error);
      const key = authErrorKey(error);
      notify(t('shareList.joinFailed'), key ? t(key) : serverErrorText(error));
      setJoining(false);
    }
  }

  return (
    <ListMessage
      icon="people-outline"
      title={t('shareList.title', { name: link.inviterName, list: link.listName })}
      text={t('shareList.joinText')}
    >
      {!ownName && (
        <Input
          value={typed}
          onChangeText={setTyped}
          placeholder={t('shareList.yourName')}
          accessibilityLabel={t('shareList.yourName')}
          maxLength={MAX_NAME_LENGTH}
          autoCapitalize="words"
          autoComplete="given-name"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => void join()}
        />
      )}
      <Button title={t('shareList.open')} loading={joining} disabled={!name} onPress={() => void join()} />
      {!account && link.guests.length > 0 && (
        <View style={styles.returning}>
          <Text style={styles.question}>{t('shareList.hereAlready')}</Text>
          <Text style={styles.muted}>{t('shareList.hereAlreadyText')}</Text>
          <Card>
            {link.guests.map((guest) => (
              <Row key={guest.id} title={guest.name} chevron disabled={joining} onPress={() => void join(guest)} />
            ))}
          </Card>
        </View>
      )}
      {!account && (
        <>
          <Pressable
            style={styles.link}
            accessibilityRole="link"
            disabled={joining}
            onPress={() => {
              // Leads back here after signing in.
              rememberLink({ type: 'joinList', token: link.id });
              router.push('/sign-in');
            }}
          >
            <Text style={styles.linkText}>{t('shareList.haveAccount')}</Text>
          </Pressable>
          <PrivacyLink />
        </>
      )}
    </ListMessage>
  );
}

const useStyles = createStyles((colors) => ({
  returning: { gap: spacing.xs, marginTop: spacing.xl },
  question: { fontSize: 16, fontWeight: '600', color: colors.text },
  muted: { fontSize: 14, color: colors.muted, marginBottom: spacing.s },
  link: { alignSelf: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: spacing.m, marginTop: spacing.s },
  linkText: { fontSize: 16, color: colors.primary },
}));
