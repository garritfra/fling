import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Household, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { adminsOf, type Resident } from '../../lib/households';
import { Button, CommitInput, Section } from '../../ui/components';
import { Alert } from '../../ui/messages';
import { SheetFrame } from '../../ui/sheets';
import { createStyles, spacing } from '../../ui/theme';
import { removeGuest, removeMember, renamePerson, setAdmin } from '../household';

/**
 * Everything about a person in the household: name, role and removing them. Any member can manage
 * guests, only admins can manage members. Removing yourself is "Leave household" on the screen below.
 */
export function PersonSheet({
  household,
  resident,
  ownUid,
  onClose,
}: {
  household: WithId<Household>;
  resident: Resident;
  ownUid: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { uid, person, role } = resident;
  const name = person?.displayName ?? t('household.unnamed');
  const isMe = uid === ownUid;
  const admins = adminsOf(household);
  const managesMembers = admins.includes(ownUid);

  function confirmRemove() {
    Alert.alert(
      t('household.removeTitle', { name }),
      uid ? t('household.removeMemberText') : t('household.removeGuestText'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('household.remove'),
          style: 'destructive',
          onPress: () => {
            if (uid) removeMember(household.id, uid);
            else if (person) removeGuest(household.id, person.id);
            onClose();
          },
        },
      ],
    );
  }

  return (
    <SheetFrame onClose={onClose}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {person ? (
          <Section title={t('common.name')}>
            <CommitInput
              value={person.displayName}
              onCommit={(text) => renamePerson(household.id, person.id, text)}
              accessibilityLabel={t('common.name')}
            />
          </Section>
        ) : (
          <Section title={name}>
            <Text style={styles.hint}>{t('household.unnamedText')}</Text>
          </Section>
        )}

        {uid && (
          <Section title={t('household.role')}>
            <Text style={styles.role}>{role === 'admin' ? t('household.roleAdmin') : t('household.roleMember')}</Text>
            <Text style={styles.hint}>{t('household.adminHint')}</Text>
            {managesMembers && role === 'member' && (
              <Button
                title={t('household.makeAdmin')}
                variant="secondary"
                onPress={() => setAdmin(household, uid, true)}
              />
            )}
            {/* One admin always remains. */}
            {managesMembers && role === 'admin' && admins.length > 1 && (
              <Button
                title={isMe ? t('household.resignAdmin') : t('household.revokeAdmin')}
                variant="secondary"
                onPress={() => setAdmin(household, uid, false)}
              />
            )}
          </Section>
        )}

        {!isMe && (!uid || managesMembers) && (
          <Button title={t('household.removeFrom')} variant="danger" onPress={confirmRemove} />
        )}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: spacing.l + insets.bottom }]}>
        <Button title={t('common.done')} onPress={onClose} />
      </View>
    </SheetFrame>
  );
}

const useStyles = createStyles((colors) => ({
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: spacing.xl, paddingBottom: spacing.l },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.m,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  role: { fontSize: 16, color: colors.text },
  hint: { color: colors.muted },
}));
