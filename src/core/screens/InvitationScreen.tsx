import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useI18n } from '../../i18n';
import type { TranslationKey } from '../../i18n/core';
import { serverErrorText } from '../../lib/serverErrors';
import { Button, Centered } from '../../ui/components';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { canOpenHousehold, loadInvite, type InviteProblem } from '../household';
import { useReadySession } from '../session';
import { useLoaded } from '../useLoaded';
import { useJoin } from './useJoin';

const problemTexts: Record<Exclude<InviteProblem, 'failed'>, TranslationKey> = {
  unknown: 'invitation.unknown',
  used: 'invitation.used',
  expired: 'invitation.expired',
};

/** Where the link of an invitation leads. Opening it changes nothing, only "Join" uses it up. */
export function InvitationScreen() {
  const { t } = useI18n();
  const colors = useColors();
  const { code } = useLocalSearchParams<{ code: string }>();
  const { user, households, household, setActiveHousehold } = useReadySession();
  const { join, joining, discardCurrent } = useJoin();
  const { loaded, retry } = useLoaded(loadInvite, code);

  const close = () => router.dismissTo('/');

  if (!loaded) {
    return (
      <Centered>
        <ActivityIndicator color={colors.primary} />
      </Centered>
    );
  }
  const { invite, problem, error } = loaded;
  const existing = households.find((h) => h.id === invite?.householdId);

  // First, because whoever has joined with this link should not read that it was used already.
  if (existing) {
    return (
      <Message icon="checkmark-circle-outline" title={t('invitation.member', { name: existing.name })}>
        <Button
          title={t('invitation.open', { name: existing.name })}
          onPress={async () => {
            if (existing.id === household.id || (await canOpenHousehold(existing.id, user.uid)).canOpen) setActiveHousehold(existing.id);
            close();
          }}
        />
      </Message>
    );
  }
  if (problem || !invite) {
    return (
      <Message
        icon="alert-circle-outline"
        title={problem === 'failed' ? serverErrorText(error) : t(problemTexts[problem ?? 'unknown'])}
        text={
          problem === 'failed'
            ? undefined
            : invite?.inviterName
              ? t('invitation.askName', { name: invite.inviterName })
              : t('invitation.ask')
        }
      >
        {problem === 'failed' && <Button title={t('crash.retry')} onPress={retry} />}
        <Button title={t('common.close')} variant="secondary" onPress={close} />
      </Message>
    );
  }
  return (
    <Message
      icon="people-outline"
      title={
        invite.inviterName && invite.householdName
          ? t('invitation.title', { name: invite.inviterName, household: invite.householdName })
          : t('invitation.unnamed')
      }
      text={[t('invitation.text'), !discardCurrent && t('invitation.keep', { name: household.name })].filter(Boolean).join(' ')}
    >
      <Button title={t('join.submit')} loading={joining} onPress={() => void join(code)} />
      <Button title={t('common.notNow')} variant="secondary" disabled={joining} onPress={close} />
    </Message>
  );
}

function Message({
  icon,
  title,
  text,
  children,
}: {
  icon: 'people-outline' | 'checkmark-circle-outline' | 'alert-circle-outline';
  title: string;
  text?: string;
  children: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Ionicons name={icon} size={56} color={colors.primary} style={styles.icon} />
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {text && <Text style={styles.text}>{text}</Text>}
      <View style={styles.actions}>{children}</View>
    </ScrollView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.m, maxWidth: 480, width: '100%', alignSelf: 'center' },
  icon: { textAlign: 'center' },
  title: { fontSize: 24, lineHeight: 31, fontWeight: '700', textAlign: 'center', color: colors.text },
  text: { fontSize: 16, lineHeight: 23, textAlign: 'center', color: colors.muted },
  actions: { gap: spacing.s, marginTop: spacing.l },
}));
