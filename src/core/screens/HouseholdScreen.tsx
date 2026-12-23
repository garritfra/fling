import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Household, Invite, WithId } from '../../../schema';
import { changeLanguage, languages, useI18n, type Language } from '../../i18n';
import { useLegacyImport } from '../../legacy/LegacyImport';
import { nextAdmin, residentsOf, type Resident } from '../../lib/households';
import { modules } from '../../modules';
import { Button, Chip, CommitInput, Input, Section } from '../../ui/components';
import { MenuSheet, MoreButton, NameSheet } from '../../ui/sheets';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { signOut } from '../auth';
import { openFeedback } from '../feedback';
import {
  addPerson,
  canOpenHousehold,
  createHousehold,
  createInvite,
  leaveHousehold,
  renameHousehold,
  revokeInvite,
  setModuleActive,
} from '../household';
import { useNotificationPermission } from '../notifications';
import { useReadySession } from '../session';
import { PersonSheet } from './PersonSheet';

/** Each language is listed under its own name, so it can be found in any setting. */
const languageNames: Record<Language, string> = { en: 'English', de: 'Deutsch' };

export function HouseholdScreen() {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { user, households, household, setActiveHousehold, me, people } = useReadySession();
  const legacy = useLegacyImport();
  const notifications = useNotificationPermission();
  const [guestName, setGuestName] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [invite, setInvite] = useState<WithId<Invite> | null>(null);
  const [inviting, setInviting] = useState(false);
  const [newName, setNewName] = useState('');
  /** Household whose menu is open, or that is being renamed. */
  const [menuFor, setMenuFor] = useState<WithId<Household> | null>(null);
  const [renaming, setRenaming] = useState<WithId<Household> | null>(null);
  /** A switch is being prepared. */
  const [switching, setSwitching] = useState(false);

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

  function create() {
    const name = newName.trim();
    if (!name) return;
    setNewName('');
    setActiveHousehold(createHousehold(user.uid, me.displayName, name));
  }

  const residents = residentsOf(household, people, user.uid);
  const selected = residents.find((r) => r.key === selectedKey);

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

  /** Leaves a household that is not open. The members' names are only known for the open one. */
  function confirmLeaveOther(target: WithId<Household>) {
    Alert.alert(
      t('household.leaveTitle', { name: target.name }),
      target.memberUids.length === 1 ? t('household.leaveLast') : t('household.leaveText'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('household.leave'), style: 'destructive', onPress: () => leaveHousehold(target, user.uid) },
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
      setInvite(await createInvite(household.id, user.uid));
    } catch {
      Alert.alert(t('invite.failed'), t('invite.failedText'));
    } finally {
      setInviting(false);
    }
  }

  const expiresAt = invite
    ? new Date(invite.expiresAt.toMillis()).toLocaleTimeString(language === 'de' ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('nav.household')}</Text>

        <Section title={t('household.mine')}>
          {households.map((h) => {
            const active = h.id === household.id;
            return (
              <View key={h.id} style={styles.householdLine}>
                <Pressable
                  style={[styles.householdRow, styles.householdMain]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  disabled={active || switching}
                  onPress={() => switchTo(h)}
                >
                  <Text style={styles.householdName} numberOfLines={1}>
                    {h.name}
                  </Text>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={active ? colors.primary : colors.muted}
                  />
                </Pressable>
                <MoreButton label={t('common.more', { name: h.name })} onPress={() => setMenuFor(h)} />
              </View>
            );
          })}
          <View style={styles.personRow}>
            <Input
              style={styles.personName}
              value={newName}
              onChangeText={setNewName}
              placeholder={t('household.newPlaceholder')}
              returnKeyType="done"
              onSubmitEditing={create}
            />
            <Button title={t('common.create')} variant="secondary" disabled={!newName.trim() || switching} onPress={create} />
          </View>
          <Button title={t('household.joinWithCode')} variant="secondary" onPress={() => router.push('/join')} />
        </Section>

        <Section title={t('common.name')}>
          <CommitInput value={household.name} onCommit={(name) => renameHousehold(household.id, name)} />
        </Section>

        <Section title={t('household.people')}>
          {residents.map((resident) => (
            <Pressable
              key={resident.key}
              style={styles.householdRow}
              accessibilityRole="button"
              onPress={() => setSelectedKey(resident.key)}
            >
              <View style={styles.avatar}>
                {resident.person ? (
                  <Text style={styles.avatarText}>{[...resident.person.displayName][0]?.toUpperCase()}</Text>
                ) : (
                  <Ionicons name="person-outline" size={18} color={colors.muted} />
                )}
              </View>
              <View style={styles.personName}>
                <Text style={styles.residentName} numberOfLines={1}>
                  {residentName(resident)}
                </Text>
                <Text style={styles.muted}>{roleNames[resident.role]}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ))}
          <View style={styles.personRow}>
            <Input
              style={styles.personName}
              value={guestName}
              onChangeText={setGuestName}
              placeholder={t('household.guestPlaceholder')}
            />
            <Button
              title={t('common.add')}
              variant="secondary"
              disabled={!guestName.trim()}
              onPress={() => {
                addPerson(household.id, { displayName: guestName.trim() });
                setGuestName('');
              }}
            />
          </View>
        </Section>

        <Section title={t('invite.title')}>
          {invite ? (
            <View style={styles.invite}>
              <Text style={styles.code} selectable>
                {invite.id}
              </Text>
              <Text style={styles.muted}>{t('invite.validUntil', { time: expiresAt })}</Text>
              <Button
                title={t('invite.share')}
                onPress={() =>
                  Share.share({
                    message: t('invite.message', { code: invite.id, time: expiresAt }),
                  })
                }
              />
              <Button
                title={t('invite.revoke')}
                variant="danger"
                onPress={() => {
                  revokeInvite(invite.id);
                  setInvite(null);
                }}
              />
            </View>
          ) : (
            <Button title={t('invite.create')} loading={inviting} onPress={invitePerson} />
          )}
        </Section>

        <Section title={t('household.modules')}>
          <View style={styles.modules}>
            {/* The shopping list is the start tab and always active. */}
            {modules
              .filter((m) => m.route !== 'index')
              .map((m) => {
                const active = household.activeModules.includes(m.id);
                return (
                  <Chip
                    key={m.id}
                    label={t(m.titleKey)}
                    selected={active}
                    onPress={() => setModuleActive(household.id, m.id, !active)}
                  />
                );
              })}
          </View>
        </Section>

        <Section title={t('household.leaveSection')}>
          {nextHousehold ? (
            <Button
              title={t('household.leaveNamed', { name: household.name })}
              variant="danger"
              disabled={switching}
              onPress={() => confirmLeave(nextHousehold)}
            />
          ) : (
            <Text style={styles.muted}>
              {t('household.onlyOne')}
            </Text>
          )}
        </Section>

        {legacy.available.length > 0 && (
          <Section title={t('legacy.section')}>
            <Button title={t('legacy.import')} variant="secondary" onPress={legacy.openImport} />
            <Text style={styles.muted}>{t('legacy.importText')}</Text>
          </Section>
        )}

        <Section title={t('language.title')}>
          <View style={styles.modules}>
            {languages.map((code) => (
              <Chip
                key={code}
                label={languageNames[code]}
                selected={code === language}
                onPress={() => changeLanguage(code)}
              />
            ))}
          </View>
        </Section>

        <Section title={t('notifications.title')}>
          <Text style={styles.muted}>{t(notifications.allowed ? 'notifications.on' : 'notifications.off')}</Text>
          <Button
            title={t(notifications.allowed ? 'notifications.settings' : 'notifications.turnOn')}
            variant="secondary"
            onPress={() => void notifications.change()}
          />
        </Section>

        <Section title={t('account.title')}>
          <Text style={styles.muted}>{user.email}</Text>
          <Button title={t('account.signOut')} variant="secondary" onPress={() => signOut()} />
          <Button title={t('account.delete')} variant="danger" onPress={() => router.push('/delete-account')} />
        </Section>

        <Section title={t('feedback.title')}>
          <Button
            title={t('feedback.give')}
            variant="secondary"
            onPress={() =>
              openFeedback().catch(() =>
                Alert.alert(t('feedback.title'), t('feedback.failed')),
              )
            }
          />
          <Text style={styles.muted}>
            {t('feedback.text')}
          </Text>
        </Section>

        <Text style={styles.footer}>
          Fling {Constants.expoConfig?.version} · {String(Constants.expoConfig?.extra?.variant)}
        </Text>
      </ScrollView>
      {menuFor && (
        <MenuSheet
          title={menuFor.name}
          onClose={() => setMenuFor(null)}
          actions={[
            { title: t('common.rename'), icon: 'pencil-outline', onPress: () => setRenaming(menuFor) },
            {
              title: t('household.leaveSection'),
              detail: nextHousehold ? undefined : t('household.onlyOne'),
              icon: 'exit-outline',
              danger: true,
              disabled: !nextHousehold || switching,
              onPress: () => {
                if (menuFor.id !== household.id) confirmLeaveOther(menuFor);
                else if (nextHousehold) confirmLeave(nextHousehold);
              },
            },
          ]}
        />
      )}
      {renaming && (
        <NameSheet
          title={t('household.rename')}
          value={renaming.name}
          onSave={(name) => renameHousehold(renaming.id, name)}
          onClose={() => setRenaming(null)}
        />
      )}
      {selected && (
        <PersonSheet
          key={selected.key}
          household={household}
          resident={selected}
          ownUid={user.uid}
          onClose={() => setSelectedKey(null)}
        />
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text, marginBottom: spacing.l },
  householdLine: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 10 },
  householdMain: { flex: 1 },
  householdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  householdName: { flex: 1, fontSize: 17, color: colors.text },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  personName: { flex: 1 },
  modules: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  residentName: { fontSize: 17, color: colors.text },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  avatarText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  invite: { alignItems: 'center', gap: spacing.m, padding: spacing.l, backgroundColor: colors.surface, borderRadius: 10 },
  code: { fontSize: 40, fontWeight: '700', letterSpacing: 6, color: colors.text, fontVariant: ['tabular-nums'] },
  muted: { color: colors.muted },
  footer: { color: colors.muted, textAlign: 'center', fontSize: 12 },
}));
