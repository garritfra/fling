import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Household, Invite, WithId } from '../../../schema';
import { changeLanguage, languages, useI18n, type Language } from '../../i18n';
import { useLegacyImport } from '../../legacy/LegacyImport';
import { modules } from '../../modules';
import { Button, Chip, CommitInput, Input, Section } from '../../ui/components';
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
  renamePerson,
  setModuleActive,
} from '../household';
import { useReadySession } from '../session';

/** Each language is listed under its own name, so it can be found in any setting. */
const languageNames: Record<Language, string> = { en: 'English', de: 'Deutsch' };

export function HouseholdScreen() {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { user, households, household, setActiveHousehold, me, people } = useReadySession();
  const legacy = useLegacyImport();
  const [guestName, setGuestName] = useState('');
  const [invite, setInvite] = useState<WithId<Invite> | null>(null);
  const [inviting, setInviting] = useState(false);
  const [newName, setNewName] = useState('');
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

  const nextHousehold = households.find((h) => h.id !== household.id);

  function confirmLeave(next: WithId<Household>) {
    Alert.alert(
      t('household.leaveTitle', { name: household.name }),
      household.memberUids.length === 1
        ? t('household.leaveLast')
        : t('household.leaveText'),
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

  function role(person: (typeof people)[number]): string {
    if (person.id === me.id) return t('household.roleYou');
    if (!person.uid) return t('household.roleGuest');
    return household.memberUids.includes(person.uid) ? t('household.roleMember') : t('household.roleFormer');
  }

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
              <Pressable
                key={h.id}
                style={styles.householdRow}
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
          {people.map((person) => (
            <View key={person.id} style={styles.personRow}>
              <CommitInput
                style={styles.personName}
                value={person.displayName}
                onCommit={(name) => renamePerson(household.id, person.id, name)}
              />
              <Text style={styles.badge}>{role(person)}</Text>
            </View>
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
            </View>
          ) : (
            <Button title={t('invite.create')} loading={inviting} onPress={invitePerson} />
          )}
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
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text, marginBottom: spacing.l },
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
  badge: { color: colors.muted, minWidth: 64, textAlign: 'right' },
  invite: { alignItems: 'center', gap: spacing.m, padding: spacing.l, backgroundColor: colors.surface, borderRadius: 10 },
  code: { fontSize: 40, fontWeight: '700', letterSpacing: 6, color: colors.text, fontVariant: ['tabular-nums'] },
  muted: { color: colors.muted },
  footer: { color: colors.muted, textAlign: 'center', fontSize: 12 },
}));
