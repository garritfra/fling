import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Household, WithId } from '../../schema';
import { useI18n } from '../i18n';
import type { TranslationKey } from '../i18n/core';
import { Button, Section } from '../ui/components';
import { createStyles, spacing, useColors } from '../ui/theme';
import { importLegacyHouseholds } from './api';
import { describeLegacyHousehold, importedElsewhereHint, type LegacyHousehold } from './data';

const features: { icon: ComponentProps<typeof Ionicons>['name']; title: TranslationKey; text: TranslationKey; invite?: boolean }[] = [
  {
    icon: 'cart-outline',
    title: 'welcome.listTitle',
    text: 'welcome.listText',
  },
  {
    icon: 'restaurant-outline',
    title: 'module.recipes',
    text: 'welcome.recipesText',
  },
  {
    icon: 'people-outline',
    title: 'welcome.householdTitle',
    text: 'welcome.householdText',
    invite: true,
  },
];

/**
 * One-time welcome that introduces the new app and offers to import lists and templates from the old
 * one. Without `intro`, only the import (from the Household tab).
 */
export function WelcomeSheet({
  intro,
  household: target,
  households,
  personId,
  legacy,
  onImported,
  onClose,
}: {
  intro: boolean;
  /** The active household, which the import goes into. */
  household: WithId<Household>;
  /** All households of the user. */
  households: WithId<Household>[];
  personId: string;
  legacy: LegacyHousehold[];
  onImported: (legacyIds: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  // What is already in another household should not be imported a second time without asking.
  const [selected, setSelected] = useState(() => legacy.filter((h) => h.importedInto.length === 0).map((h) => h.id));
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
      await importLegacyHouseholds(target.id, personId, legacy.filter((h) => selected.includes(h.id)));
      if (Platform.OS === 'android') ToastAndroid.show(t('legacy.imported'), ToastAndroid.SHORT);
      onImported(selected);
    } catch (error) {
      console.warn('Import failed', error);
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
              {!intro ? t('legacy.import') : hasLegacy ? t('welcome.newVersion') : t('welcome.title')}
            </Text>
            {intro && (
              <View style={styles.features}>
                {features.map((feature) => (
                  <View key={feature.title} style={styles.feature}>
                    <Ionicons name={feature.icon} size={24} color={colors.primary} />
                    <View style={styles.featureText}>
                      <Text style={styles.featureTitle}>{t(feature.title)}</Text>
                      <Text style={styles.muted}>{t(feature.text)}</Text>
                      {feature.invite && (
                        <Text style={styles.link} accessibilityRole="link" onPress={join}>
                          {t('welcome.haveCode')}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {hasLegacy && (
              <Section title={t('legacy.from')}>
                {households.length > 1 && (
                  <Text style={styles.muted}>{t('legacy.target', { name: target.name })}</Text>
                )}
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
                      {household.importedInto.length > 0 && (
                        <Text style={styles.warning}>{importedElsewhereHint(household, households)}</Text>
                      )}
                    </View>
                  </Pressable>
                ))}
                <Text style={styles.muted}>
                  {t('legacy.explain')}
                </Text>
              </Section>
            )}
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: spacing.l + insets.bottom }]}>
            {failed && (
              <Text style={styles.error}>
                {t('legacy.failed')}
              </Text>
            )}
            {hasLegacy && (
              <Button title={t('legacy.import')} loading={loading} disabled={selected.length === 0} onPress={submit} />
            )}
            <Button
              title={!intro ? t('common.cancel') : hasLegacy ? t('welcome.startWithout') : t('welcome.start')}
              variant={hasLegacy ? 'secondary' : 'primary'}
              disabled={loading}
              onPress={close}
            />
            {intro && hasLegacy && <Text style={styles.hint}>{t('welcome.later')}</Text>}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createStyles((colors) => ({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: {
    flexShrink: 1,
    backgroundColor: colors.sheet,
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
}));
