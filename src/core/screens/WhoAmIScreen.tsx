import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useI18n } from '../../i18n';
import { Button, Section } from '../../ui/components';
import { createStyles, spacing } from '../../ui/theme';
import { addPerson, claimPerson } from '../household';
import { useSession } from '../session';

/**
 * After joining: if the person already exists (e.g. added as a guest), the account is linked to them,
 * so all their previous entries belong to them. Otherwise a new person is created.
 */
export function WhoAmIScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { user, household, people } = useSession();
  if (!user || !household) return null;
  const guests = people.filter((p) => !p.uid && !p.removedAt);
  const ownName = user.displayName?.split(' ')[0] || t('whoAmI.me');

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t('whoAmI.welcome', { name: household.name })}</Text>
        {guests.length > 0 && (
          <Section title={t('whoAmI.alreadyThere')}>
            {guests.map((guest) => (
              <Button
                key={guest.id}
                title={t('whoAmI.iAm', { name: guest.displayName })}
                variant="secondary"
                onPress={() => claimPerson(household.id, guest.id, user.uid)}
              />
            ))}
          </Section>
        )}
        <Button
          title={t('whoAmI.new', { name: ownName })}
          onPress={() => addPerson(household.id, { displayName: ownName, uid: user.uid })}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.l },
  title: { fontSize: 24, fontWeight: '700', color: colors.text },
}));
