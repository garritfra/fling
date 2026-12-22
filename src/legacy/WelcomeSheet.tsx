import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Section } from '../ui/components';
import { colors, spacing } from '../ui/theme';
import { importLegacyHouseholds } from './api';
import { describeLegacyHousehold, type LegacyHousehold } from './data';

const features: { icon: ComponentProps<typeof Ionicons>['name']; title: string; text: string; invite?: boolean }[] = [
  {
    icon: 'cart-outline',
    title: 'Eine Einkaufsliste für alles',
    text: 'Listen wie „Supermarkt“ zeigen, was ihr im jeweiligen Laden braucht. Auch ohne Empfang.',
  },
  {
    icon: 'restaurant-outline',
    title: 'Rezepte',
    text: 'Selbst schreiben oder per Link importieren. Die Zutaten kommen auf die Einkaufsliste.',
  },
  {
    icon: 'people-outline',
    title: 'Gemeinsamer Haushalt',
    text: 'Im Haushalt-Tab lädst du andere mit einem Code ein.',
    invite: true,
  },
];

/**
 * Einmalige Begrüßung, die die neue App vorstellt und dabei anbietet, Listen und Vorlagen aus der
 * alten zu übernehmen. Ohne `intro` nur die Übernahme (aus dem Haushalt-Tab).
 */
export function WelcomeSheet({
  intro,
  householdId,
  personId,
  legacy,
  onImported,
  onClose,
}: {
  intro: boolean;
  householdId: string;
  personId: string;
  legacy: LegacyHousehold[];
  onImported: (legacyIds: string[]) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Was ein anderes Mitglied schon übernommen hat, gehört nicht ungefragt ein zweites Mal übernommen.
  const [selected, setSelected] = useState(() => legacy.filter((h) => !h.importedElsewhere).map((h) => h.id));
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const hasLegacy = legacy.length > 0;

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]));
  }

  async function submit() {
    setLoading(true);
    setFailed(false);
    try {
      await importLegacyHouseholds(householdId, personId, legacy.filter((h) => selected.includes(h.id)));
      if (Platform.OS === 'android') ToastAndroid.show('Alte Listen übernommen', ToastAndroid.SHORT);
      onImported(selected);
    } catch (error) {
      console.warn('Übernahme fehlgeschlagen', error);
      setFailed(true);
      setLoading(false);
    }
  }

  function close() {
    if (!loading) onClose();
  }

  function join() {
    if (loading) return;
    onClose();
    router.push('/join');
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={[styles.backdrop, { paddingTop: insets.top + spacing.l }]}>
        <View style={styles.sheet}>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            <Text style={styles.title}>
              {!intro ? 'Alte Listen übernehmen' : hasLegacy ? 'Fling ist neu' : 'Willkommen bei Fling'}
            </Text>
            {intro && (
              <View style={styles.features}>
                {features.map((feature) => (
                  <View key={feature.title} style={styles.feature}>
                    <Ionicons name={feature.icon} size={24} color={colors.primary} />
                    <View style={styles.featureText}>
                      <Text style={styles.featureTitle}>{feature.title}</Text>
                      <Text style={styles.muted}>{feature.text}</Text>
                      {feature.invite && (
                        <Text style={styles.link} accessibilityRole="link" onPress={join}>
                          Ich habe einen Einladungscode
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {hasLegacy && (
              <Section title="Aus der alten App">
                {legacy.map((household) => (
                  <Pressable
                    key={household.id}
                    style={styles.row}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected.includes(household.id) }}
                    disabled={loading}
                    onPress={() => toggle(household.id)}
                  >
                    <Ionicons
                      name={selected.includes(household.id) ? 'checkbox' : 'square-outline'}
                      size={24}
                      color={colors.primary}
                    />
                    <View style={styles.featureText}>
                      <Text style={styles.rowTitle}>{household.name}</Text>
                      <Text style={styles.muted}>{describeLegacyHousehold(household)}</Text>
                      {household.importedElsewhere && (
                        <Text style={styles.warning}>
                          Schon in einen anderen Haushalt übernommen. Wenn ihr zusammen einkauft, lass dich dorthin
                          einladen, statt alles doppelt anzulegen.
                        </Text>
                      )}
                    </View>
                  </Pressable>
                ))}
                <Text style={styles.muted}>
                  Listen bleiben Listen, Vorlagen werden zu Rezepten. In der alten App ändert sich nichts.
                </Text>
              </Section>
            )}
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: spacing.l + insets.bottom }]}>
            {failed && (
              <Text style={styles.error}>
                Die Übernahme hat nicht geklappt. Prüfe deine Internetverbindung und versuche es noch einmal.
              </Text>
            )}
            {hasLegacy && (
              <Button title="Alte Listen übernehmen" loading={loading} disabled={selected.length === 0} onPress={submit} />
            )}
            <Button
              title={!intro ? 'Abbrechen' : hasLegacy ? 'Ohne alte Listen starten' : 'Los geht’s'}
              variant={hasLegacy ? 'secondary' : 'primary'}
              disabled={loading}
              onPress={close}
            />
            {intro && hasLegacy && <Text style={styles.hint}>Das geht auch später im Haushalt-Tab.</Text>}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: {
    flexShrink: 1,
    backgroundColor: colors.background,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  scroll: { flexGrow: 0 },
  content: { padding: spacing.xl, paddingBottom: spacing.l },
  title: { fontSize: 24, fontWeight: '700', color: colors.text, marginBottom: spacing.l },
  features: { gap: spacing.l, marginBottom: spacing.xl },
  feature: { flexDirection: 'row', gap: spacing.m },
  featureText: { flex: 1, gap: 2 },
  featureTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  row: {
    flexDirection: 'row',
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  rowTitle: { fontSize: 16, color: colors.text },
  muted: { color: colors.muted, lineHeight: 20 },
  warning: { color: colors.danger, lineHeight: 20, marginTop: spacing.xs },
  link: { color: colors.primary, paddingVertical: spacing.xs },
  footer: { padding: spacing.l, gap: spacing.s, borderTopWidth: 1, borderTopColor: colors.border },
  error: { color: colors.danger },
  hint: { color: colors.muted, textAlign: 'center', fontSize: 13 },
});
