import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Household, Invite, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { nextAdmin, openInvites, residentsOf, type Resident } from '../../lib/households';
import { modules } from '../../modules';
import { Button, Card, Row, Section } from '../../ui/components';
import { Alert } from '../../ui/messages';
import { shareText } from '../../ui/share';
import { afterClosing, NameSheet, Sheet } from '../../ui/sheets';
import { createStyles, spacing, useColors } from '../../ui/theme';
import {
  addPerson,
  canOpenHousehold,
  createHousehold,
  createInvite,
  INVITE_VALIDITY_HOURS,
  leaveHousehold,
  renameHousehold,
  revokeInvite,
  setModuleActive,
  useOwnInvites,
} from '../household';
import { useReadySession } from '../session';
import { useNow } from '../useNow';
import { PersonSheet } from './PersonSheet';

/** What is open above the screen. Only one at a time. */
type Open =
  | { sheet: 'households' | 'newHousehold' | 'add' | 'guest' | 'rename' }
  | { sheet: 'person'; key: string }
  | { sheet: 'invite'; invite: WithId<Invite> };

/**
 * Everything about the open household: who belongs to it and what it uses. Its name at the top
 * switches to another household. What belongs to the device or the account is in the settings.
 */
export function HouseholdScreen() {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { user, households, household, setActiveHousehold, me, people } = useReadySession();
  const invites = openInvites(useOwnInvites(user.uid).data, household.id, useNow());
  const [open, setOpen] = useState<Open | null>(null);
  const [inviting, setInviting] = useState(false);
  /** A switch is being prepared. */
  const [switching, setSwitching] = useState(false);

  const close = () => setOpen(null);
  /** Replaces the open sheet with another one. */
  const follow = (next: Open) => {
    close();
    afterClosing(() => setOpen(next));
  };

  /** Switches the active household; `false` if it cannot be opened right now. */
  async function switchTo(target: WithId<Household>): Promise<boolean> {
    setSwitching(true);
    try {
      if (!(await canOpenHousehold(target.id, user.uid))) {
        Alert.alert(
          t('household.switchFailed'),
          t('household.switchFailedText', { name: target.name }),
        );
        return false;
      }
      setActiveHousehold(target.id);
      return true;
    } finally {
      setSwitching(false);
    }
  }

  const residents = residentsOf(household, people, user.uid);
  const selected = open?.sheet === 'person' ? residents.find((r) => r.key === open.key) : undefined;
  const guests = residents.filter((r) => r.role === 'guest').length;
  const summary = [
    t('household.members', { count: residents.length - guests }),
    guests > 0 && t('household.guests', { count: guests }),
  ]
    .filter(Boolean)
    .join(' · ');

  const nextHousehold = households.find((h) => h.id !== household.id);

  function confirmLeave(next: WithId<Household>) {
    const successor = nextAdmin(household, user.uid);
    const successorName = people.find((p) => p.uid === successor)?.displayName ?? t('household.unnamed');
    Alert.alert(
      t('household.leaveTitle', { name: household.name }),
      household.memberUids.length === 1
        ? t('household.leaveLast')
        : [t('household.leaveText'), successor ? t('household.leaveSuccessor', { name: successorName }) : '']
            .filter(Boolean)
            .join('\n\n'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('household.leave'),
          style: 'destructive',
          onPress: async () => {
            if (await switchTo(next)) leaveHousehold(household, user.uid);
          },
        },
      ],
    );
  }

  function residentName({ uid, person }: Resident): string {
    const name = person?.displayName ?? t('household.unnamed');
    return uid === user.uid ? t('household.you', { name }) : name;
  }

  const roleNames: Record<Resident['role'], string> = {
    admin: t('household.roleAdmin'),
    member: t('household.roleMember'),
    guest: t('household.roleGuest'),
  };

  async function invitePerson() {
    setInviting(true);
    try {
      const invite = await createInvite(household.id, user.uid);
      follow({ sheet: 'invite', invite });
    } catch {
      Alert.alert(t('invite.failed'), t('invite.failedText'));
    } finally {
      setInviting(false);
    }
  }

  const time = (invite: Invite) =>
    new Date(invite.expiresAt.toMillis()).toLocaleTimeString(language === 'de' ? 'de-DE' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    });

  const initial = (name: string) => [...name.trim()][0]?.toUpperCase();

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.switcher, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('household.switch', { name: household.name })}
            onPress={() => setOpen({ sheet: 'households' })}
          >
            <Text style={styles.title} numberOfLines={1}>
              {household.name}
            </Text>
            <Ionicons name="chevron-down" size={22} color={colors.muted} />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.settings, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('nav.settings')}
            onPress={() => router.push('/settings')}
          >
            <Ionicons name="settings-outline" size={24} color={colors.text} />
          </Pressable>
        </View>
        <Text style={styles.summary}>{summary}</Text>

        <Section title={t('household.people')}>
          <Card>
            {residents.map((resident) => (
              <Row
                key={resident.key}
                title={residentName(resident)}
                detail={roleNames[resident.role]}
                leading={
                  <View style={styles.avatar}>
                    {resident.person ? (
                      <Text style={styles.avatarText}>{initial(resident.person.displayName)}</Text>
                    ) : (
                      <Ionicons name="person-outline" size={18} color={colors.muted} />
                    )}
                  </View>
                }
                chevron
                onPress={() => setOpen({ sheet: 'person', key: resident.key })}
              />
            ))}
            {invites.map((invite) => (
              <Row
                key={invite.id}
                title={t('invite.code', { code: invite.id })}
                detail={t('invite.open', { time: time(invite) })}
                leading={
                  <View style={styles.avatar}>
                    <Ionicons name="mail-outline" size={18} color={colors.muted} />
                  </View>
                }
                chevron
                onPress={() => setOpen({ sheet: 'invite', invite })}
              />
            ))}
            <Row
              title={t('household.addSomeone')}
              tone="accent"
              leading={
                <View style={styles.avatar}>
                  <Ionicons name="add" size={22} color={colors.primary} />
                </View>
              }
              onPress={() => setOpen({ sheet: 'add' })}
            />
          </Card>
        </Section>

        <Section title={t('household.modules')}>
          <Card>
            {/* The shopping list is the start tab and always active. */}
            {modules
              .filter((m) => m.route !== 'index')
              .map((m) => {
                const active = household.activeModules.includes(m.id);
                return (
                  <Row
                    key={m.id}
                    title={t(m.titleKey)}
                    detail={t('household.moduleText', { name: t(m.titleKey) })}
                    icon={m.icon}
                    accessibilityRole="switch"
                    checked={active}
                    // The row is the switch. The control only shows its state.
                    trailing={
                      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
                        <Switch
                          value={active}
                          trackColor={{ true: colors.primary, false: colors.muted }}
                          thumbColor="#FFFFFF"
                          // react-native-web has its own color for the thumb of a switch that is on.
                          {...(Platform.OS === 'web' && { activeThumbColor: '#FFFFFF' })}
                        />
                      </View>
                    }
                    onPress={() => setModuleActive(household.id, m.id, !active)}
                  />
                );
              })}
          </Card>
        </Section>

        <Card>
          <Row title={t('household.rename')} icon="pencil-outline" chevron onPress={() => setOpen({ sheet: 'rename' })} />
          <Row
            title={t('household.leaveNamed', { name: household.name })}
            detail={nextHousehold ? undefined : t('household.onlyOne')}
            icon="exit-outline"
            tone="danger"
            disabled={!nextHousehold || switching}
            onPress={() => nextHousehold && confirmLeave(nextHousehold)}
          />
        </Card>
      </ScrollView>

      {open?.sheet === 'households' && (
        <Sheet title={t('household.mine')} onClose={close}>
          <View style={styles.sheetRows}>
            <Card>
              {households.map((h) => {
                const active = h.id === household.id;
                return (
                  <Row
                    key={h.id}
                    title={h.name}
                    leading={
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{initial(h.name)}</Text>
                      </View>
                    }
                    trailing={active ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : undefined}
                    accessibilityRole="radio"
                    checked={active}
                    disabled={switching}
                    onPress={async () => {
                      if (active || (await switchTo(h))) close();
                    }}
                  />
                );
              })}
            </Card>
            <Card>
              <Row
                title={t('household.new')}
                icon="add"
                tone="accent"
                onPress={() => follow({ sheet: 'newHousehold' })}
              />
              <Row
                title={t('household.joinWithCode')}
                icon="enter-outline"
                tone="accent"
                onPress={() => {
                  close();
                  afterClosing(() => router.push('/join'));
                }}
              />
            </Card>
          </View>
        </Sheet>
      )}
      {open?.sheet === 'newHousehold' && (
        <NameSheet
          title={t('household.new')}
          value=""
          onSave={(name) => setActiveHousehold(createHousehold(user.uid, me.displayName, name))}
          onClose={close}
        />
      )}
      {open?.sheet === 'add' && (
        <Sheet title={t('household.addSomeone')} onClose={close}>
          <Card>
            <Row
              title={t('household.inviteWithCode')}
              detail={t('household.inviteWithCodeText', { hours: INVITE_VALIDITY_HOURS })}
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
              onPress={() => follow({ sheet: 'guest' })}
            />
          </Card>
        </Sheet>
      )}
      {open?.sheet === 'guest' && (
        <NameSheet
          title={t('household.addGuest')}
          value=""
          onSave={(displayName) => addPerson(household.id, { displayName })}
          onClose={close}
        />
      )}
      {open?.sheet === 'invite' && (
        <Sheet title={t('invite.sheetTitle')} onClose={close}>
          <View style={styles.invite}>
            <Text style={styles.code} selectable>
              {open.invite.id}
            </Text>
            <Text style={styles.muted}>{t('invite.validUntil', { time: time(open.invite) })}</Text>
          </View>
          <View style={styles.sheetRows}>
            <Button
              title={t('invite.share')}
              onPress={() => shareText(t('invite.message', { code: open.invite.id, time: time(open.invite) }))}
            />
            <Button
              title={t('invite.revoke')}
              variant="danger"
              onPress={() => {
                revokeInvite(open.invite.id);
                close();
              }}
            />
          </View>
        </Sheet>
      )}
      {open?.sheet === 'rename' && (
        <NameSheet
          title={t('household.rename')}
          value={household.name}
          onSave={(name) => renameHousehold(household.id, name)}
          onClose={close}
        />
      )}
      {selected && (
        <PersonSheet key={selected.key} household={household} resident={selected} ownUid={user.uid} onClose={close} />
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  switcher: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 48 },
  title: { flexShrink: 1, fontSize: 28, fontWeight: '700', color: colors.text },
  settings: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -spacing.m },
  pressed: { opacity: 0.6 },
  summary: { color: colors.muted, fontSize: 15, marginBottom: spacing.xl },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  avatarText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  sheetRows: { gap: spacing.m },
  invite: { alignItems: 'center', gap: spacing.s, paddingVertical: spacing.xl },
  code: { fontSize: 40, fontWeight: '700', letterSpacing: 6, color: colors.text, fontVariant: ['tabular-nums'] },
  muted: { color: colors.muted },
}));
