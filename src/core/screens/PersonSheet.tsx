import { Text } from 'react-native';
import type { Household, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { adminsOf, type Resident } from '../../lib/households';
import { CommitInput, Section } from '../../ui/components';
import { confirm } from '../../ui/confirm';
import { ActionRows, Sheet, type MenuAction } from '../../ui/sheets';
import { createStyles, spacing } from '../../ui/theme';
import { removeGuest, removeMember, renamePerson, setAdmin } from '../household';

/**
 * Everything about a person in the household: name, role and removing them. Any member can manage
 * guests, only admins can manage members. Changes apply immediately. Removing yourself is "Leave household" on the screen below.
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
  const { uid, person, role } = resident;
  const name = person?.displayName ?? t('household.unnamed');
  const isMe = uid === ownUid;
  const admins = adminsOf(household);
  const managesMembers = admins.includes(ownUid);
  const roleNames: Record<Resident['role'], string> = {
    admin: t('household.roleAdmin'),
    member: t('household.roleMember'),
    guest: t('household.roleGuest'),
  };

  function confirmRemove() {
    confirm({
      title: t('household.removeTitle', { name }),
      text: uid ? t('household.removeMemberText') : t('household.removeGuestText'),
      action: t('household.remove'),
      onConfirm: () => {
        if (uid) removeMember(household.id, uid);
        else if (person) removeGuest(household.id, person.id);
        onClose();
      },
    });
  }

  const actions: MenuAction[] = [];
  if (uid && managesMembers && role === 'member') {
    actions.push({
      title: t('household.makeAdmin'),
      detail: t('household.adminHint'),
      icon: 'shield-checkmark-outline',
      onPress: () => setAdmin(household, uid, true),
    });
  }
  // One admin always remains.
  if (uid && managesMembers && role === 'admin' && admins.length > 1) {
    actions.push({
      title: isMe ? t('household.resignAdmin') : t('household.revokeAdmin'),
      detail: t('household.adminHint'),
      icon: 'shield-outline',
      onPress: () => setAdmin(household, uid, false),
    });
  }
  if (!isMe && (!uid || managesMembers)) {
    actions.push({ title: t('household.removeFrom'), icon: 'person-remove-outline', danger: true, onPress: confirmRemove });
  }

  return (
    <Sheet title={name} subtitle={roleNames[role]} onClose={onClose}>
      {person ? (
        <Section title={t('common.name')}>
          <CommitInput
            value={person.displayName}
            onCommit={(text) => renamePerson(household.id, person.id, text)}
            accessibilityLabel={t('common.name')}
          />
        </Section>
      ) : (
        <Text style={styles.hint}>{t('household.unnamedText')}</Text>
      )}
      <ActionRows actions={actions} />
    </Sheet>
  );
}

const useStyles = createStyles((colors) => ({
  hint: { color: colors.muted, marginBottom: spacing.l },
}));
