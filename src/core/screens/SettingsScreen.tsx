import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { changeLanguage, languages, useI18n, type Language } from '../../i18n';
import { useLegacyImport } from '../../legacy/LegacyImport';
import { Card, Row, Section } from '../../ui/components';
import { Sheet } from '../../ui/sheets';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { signOut } from '../auth';
import { hasNotifications, useNotificationPermission } from '../notifications';
import { useReadySession } from '../session';
import { FeedbackSheet } from './FeedbackSheet';

/** Each language is listed under its own name, so it can be found in any setting. */
const languageNames: Record<Language, string> = { en: 'English', de: 'Deutsch' };

/** What belongs to this device or the user's account rather than to a household. */
export function SettingsScreen() {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { user, me } = useReadySession();
  const legacy = useLegacyImport();
  const notifications = useNotificationPermission();
  const [choosingLanguage, setChoosingLanguage] = useState(false);
  const [givingFeedback, setGivingFeedback] = useState(false);

  return (
    <>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + insets.bottom }]}
      >
        <Section title={t('settings.device')}>
          <Card>
            <Row
              title={t('language.title')}
              icon="language-outline"
              value={languageNames[language]}
              chevron
              onPress={() => setChoosingLanguage(true)}
            />
            {hasNotifications && (
              <Row
                title={t('notifications.title')}
                detail={t(notifications.allowed ? 'notifications.on' : 'notifications.off')}
                icon="notifications-outline"
                value={notifications.allowed === undefined ? undefined : t(notifications.allowed ? 'common.on' : 'common.off')}
                chevron
                onPress={() => void notifications.change()}
              />
            )}
          </Card>
        </Section>

        <Section title={t('account.title')}>
          <Card>
            <Row title={me.displayName} detail={user.email ?? undefined} icon="person-circle-outline" />
            <Row title={t('account.signOut')} icon="log-out-outline" onPress={() => signOut()} />
          </Card>
        </Section>

        <Section title={t('settings.app')}>
          <Card>
            <Row
              title={t('feedback.give')}
              detail={t('feedback.text')}
              icon="chatbubble-ellipses-outline"
              chevron
              onPress={() => setGivingFeedback(true)}
            />
            <Row
              title={t('privacy.title')}
              icon="shield-checkmark-outline"
              chevron
              onPress={() => router.push('/privacy')}
            />
            {legacy.available.length > 0 && (
              <Row
                title={t('legacy.import')}
                detail={t('legacy.importText')}
                icon="download-outline"
                chevron
                onPress={legacy.openImport}
              />
            )}
          </Card>
        </Section>

        <Card>
          <Row
            title={t('account.delete')}
            icon="trash-outline"
            tone="danger"
            chevron
            onPress={() => router.push('/delete-account')}
          />
        </Card>

        <Text style={styles.footer}>
          Pudding {Constants.expoConfig?.version} · {String(Constants.expoConfig?.extra?.variant)}
        </Text>
      </ScrollView>

      {givingFeedback && <FeedbackSheet onClose={() => setGivingFeedback(false)} />}
      {choosingLanguage && (
        <Sheet title={t('language.title')} onClose={() => setChoosingLanguage(false)}>
          <Card>
            {languages.map((code) => (
              <Row
                key={code}
                title={languageNames[code]}
                accessibilityRole="radio"
                checked={code === language}
                trailing={code === language ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : undefined}
                onPress={() => {
                  changeLanguage(code);
                  setChoosingLanguage(false);
                }}
              />
            ))}
          </Card>
        </Sheet>
      )}
    </>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l },
  footer: { color: colors.muted, textAlign: 'center', fontSize: 12, marginTop: spacing.xl },
}));
