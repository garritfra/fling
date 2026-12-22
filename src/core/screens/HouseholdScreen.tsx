import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Household, Invite, WithId } from '../../../schema';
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

export function HouseholdScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { user, households, household, setActiveHousehold, me, people } = useReadySession();
  const legacy = useLegacyImport();
  const [guestName, setGuestName] = useState('');
  const [invite, setInvite] = useState<WithId<Invite> | null>(null);
  const [inviting, setInviting] = useState(false);
  const [newName, setNewName] = useState('');
  /** Ein Wechsel wird gerade vorbereitet. */
  const [switching, setSwitching] = useState(false);

  /** Wechselt den aktiven Haushalt; `false`, wenn er sich gerade nicht öffnen lässt. */
  async function switchTo(target: WithId<Household>): Promise<boolean> {
    setSwitching(true);
    try {
      if (!(await canOpenHousehold(target.id, user.uid))) {
        Alert.alert(
          'Wechsel nicht möglich',
          `„${target.name}“ war auf diesem Gerät noch nie geöffnet. Beim ersten Mal wird Internet benötigt.`,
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
      `„${household.name}“ verlassen?`,
      household.memberUids.length === 1
        ? 'Du bist das letzte Mitglied. Der Haushalt wird mit allen Listen und Rezepten gelöscht.'
        : 'Du brauchst eine neue Einladung, um wieder beizutreten.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Verlassen',
          style: 'destructive',
          onPress: async () => {
            if (await switchTo(next)) leaveHousehold(household, user.uid);
          },
        },
      ],
    );
  }

  function role(person: (typeof people)[number]): string {
    if (person.id === me.id) return 'du';
    if (!person.uid) return 'Gast';
    return household.memberUids.includes(person.uid) ? 'Mitglied' : 'Ehemalig';
  }

  async function invitePerson() {
    setInviting(true);
    try {
      setInvite(await createInvite(household.id, user.uid));
    } catch {
      Alert.alert('Einladung fehlgeschlagen', 'Zum Einladen wird eine Internetverbindung benötigt.');
    } finally {
      setInviting(false);
    }
  }

  const expiresAt = invite
    ? new Date(invite.expiresAt.toMillis()).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Haushalt</Text>

        <Section title="Meine Haushalte">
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
              placeholder="Neuer Haushalt, z. B. Urlaub"
              returnKeyType="done"
              onSubmitEditing={create}
            />
            <Button title="Anlegen" variant="secondary" disabled={!newName.trim() || switching} onPress={create} />
          </View>
          <Button title="Mit Code beitreten" variant="secondary" onPress={() => router.push('/join')} />
        </Section>

        <Section title="Name">
          <CommitInput value={household.name} onCommit={(name) => renameHousehold(household.id, name)} />
        </Section>

        <Section title="Personen">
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
              placeholder="Gast ohne App hinzufügen"
            />
            <Button
              title="Hinzufügen"
              variant="secondary"
              disabled={!guestName.trim()}
              onPress={() => {
                addPerson(household.id, { displayName: guestName.trim() });
                setGuestName('');
              }}
            />
          </View>
        </Section>

        <Section title="Module">
          <View style={styles.modules}>
            {/* Die Einkaufsliste ist der Start-Tab und immer aktiv. */}
            {modules
              .filter((m) => m.route !== 'index')
              .map((m) => {
                const active = household.activeModules.includes(m.id);
                return (
                  <Chip
                    key={m.id}
                    label={m.title}
                    selected={active}
                    onPress={() => setModuleActive(household.id, m.id, !active)}
                  />
                );
              })}
          </View>
        </Section>

        <Section title="Einladen">
          {invite ? (
            <View style={styles.invite}>
              <Text style={styles.code} selectable>
                {invite.id}
              </Text>
              <Text style={styles.muted}>Gültig bis {expiresAt} Uhr, einmal verwendbar.</Text>
              <Button
                title="Code teilen"
                onPress={() =>
                  Share.share({
                    message: `Tritt unserem Haushalt in Fling bei: Code ${invite.id} (gültig bis ${expiresAt} Uhr)`,
                  })
                }
              />
            </View>
          ) : (
            <Button title="Einladungscode erstellen" loading={inviting} onPress={invitePerson} />
          )}
        </Section>

        <Section title="Haushalt verlassen">
          {nextHousehold ? (
            <Button
              title={`„${household.name}“ verlassen`}
              variant="danger"
              disabled={switching}
              onPress={() => confirmLeave(nextHousehold)}
            />
          ) : (
            <Text style={styles.muted}>
              Das ist dein einziger Haushalt. Um ihn zu verlassen, lege zuerst einen anderen an oder tritt einem bei.
            </Text>
          )}
        </Section>

        {legacy.available.length > 0 && (
          <Section title="Alte App">
            <Button title="Alte Listen übernehmen" variant="secondary" onPress={legacy.openImport} />
            <Text style={styles.muted}>Holt Listen und Vorlagen aus der bisherigen Fling-App in diesen Haushalt.</Text>
          </Section>
        )}

        <Section title="Konto">
          <Text style={styles.muted}>{user.email}</Text>
          <Button title="Abmelden" variant="danger" onPress={() => signOut()} />
        </Section>

        <Section title="Feedback">
          <Button
            title="Feedback geben"
            variant="secondary"
            onPress={() =>
              openFeedback().catch(() =>
                Alert.alert('Feedback', 'Die Seite konnte nicht geöffnet werden. Ist ein Browser installiert?'),
              )
            }
          />
          <Text style={styles.muted}>
            Öffnet auf GitHub ein neues Issue, vorausgefüllt mit App-Version und Gerät. Das Repository ist
            öffentlich: Achte bei Screenshots darauf, was darauf zu sehen ist.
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
