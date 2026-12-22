import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Modal, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SchemaOrgRecipe } from '../../../../schema';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { normalizeName } from '../../../lib/catalog';
import { formatNumber } from '../../../lib/units';
import { Button, Input, KeyboardAvoid } from '../../../ui/components';
import { colors, spacing } from '../../../ui/theme';
import { createDraft, usePendingDrafts, useRecipes } from '../api';
import { ImportError, buildDraftRecipe, fetchRecipe, normalizeUrl, sourceHost } from '../importRecipe';
import { matchesSearch } from '../search';

interface Row {
  id: string;
  name: string;
  image?: string;
  detail: string;
}

interface Section {
  title: string;
  draft: boolean;
  data: Row[];
}

export function RecipeListScreen() {
  const { household } = useReadySession();
  const hid = household.id;
  const recipes = useRecipes(hid);
  const drafts = usePendingDrafts(hid);
  const ingredients = useIngredients(hid);
  const [importOpen, setImportOpen] = useState(false);
  /** Auswahl für die Einkaufsliste; `null` heißt: keine Auswahl aktiv. */
  const [selection, setSelection] = useState<string[] | null>(null);
  const [search, setSearch] = useState('');

  const hasAny = recipes.data.length > 0 || drafts.data.length > 0;

  const sections = useMemo(() => {
    const result: Section[] = [];
    const catalog = new Map(ingredients.data.map((i) => [i.id, i]));
    // Entwürfe: nur Name und Zeilen. Rezepte: auch die Namen ihrer Artikel.
    const foundDrafts = drafts.data.filter((d) => matchesSearch(d.recipe, search));
    const foundRecipes = recipes.data.filter((r) => matchesSearch(r, search, catalog));
    if (foundDrafts.length > 0) {
      result.push({
        title: 'Zu prüfen',
        draft: true,
        data: [...foundDrafts]
          .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis())
          .map((d) => ({
            id: d.id,
            name: d.recipe.name,
            image: d.recipe.image,
            detail: ['Entwurf', sourceHost(d.recipe.isBasedOn)].filter(Boolean).join(' · '),
          })),
      });
    }
    if (foundRecipes.length > 0) {
      result.push({
        title: 'Rezepte',
        draft: false,
        data: [...foundRecipes]
          .sort((a, b) => a.name.localeCompare(b.name, 'de'))
          .map((r) => ({
            id: r.id,
            name: r.name,
            image: r.image,
            detail: [`${formatNumber(r.ext.servings)} Portionen`, sourceHost(r.isBasedOn)].filter(Boolean).join(' · '),
          })),
      });
    }
    return result;
  }, [recipes.data, drafts.data, ingredients.data, search]);

  function imported(recipe: SchemaOrgRecipe, url: string) {
    // Immer zuerst ein Entwurf – gespeichert wird erst nach dem Prüfen.
    const id = createDraft(hid, buildDraftRecipe(recipe, ingredients.data), { type: 'url', url });
    setImportOpen(false);
    router.push({ pathname: '/recipe-draft/[id]', params: { id } });
  }

  function toggleSelected(id: string) {
    const current = selection ?? [];
    setSelection(current.includes(id) ? current.filter((other) => other !== id) : [...current, id]);
  }

  function shopSelection() {
    if (!selection || selection.length === 0) return;
    router.push({ pathname: '/recipe-shopping', params: { ids: selection.join(',') } });
    setSelection(null);
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>{selection ? 'Rezepte wählen' : 'Rezepte'}</Text>
        {!selection && (
          <View style={styles.actions}>
            {recipes.data.length > 0 && (
              <Pressable hitSlop={12} accessibilityLabel="Rezepte einkaufen" onPress={() => setSelection([])}>
                <Ionicons name="cart-outline" size={26} color={colors.primary} />
              </Pressable>
            )}
            <Pressable hitSlop={12} accessibilityLabel="Neues Rezept" onPress={() => setImportOpen(true)}>
              <Ionicons name="add-circle-outline" size={28} color={colors.primary} />
            </Pressable>
          </View>
        )}
      </View>
      {hasAny && (
        <View style={styles.search}>
          <Input
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Rezept oder Zutat suchen"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {search !== '' && (
            <Pressable hitSlop={12} accessibilityLabel="Suche leeren" onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={22} color={colors.muted} />
            </Pressable>
          )}
        </View>
      )}
      {selection && <Text style={styles.hint}>Tippe die Rezepte an, deren Zutaten auf die Einkaufsliste sollen.</Text>}

      <SectionList
        sections={selection ? sections.filter((section) => !section.draft) : sections}
        keyExtractor={(row) => row.id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          recipes.loaded && drafts.loaded ? (
            <Text style={styles.empty}>
              {hasAny && normalizeName(search)
                ? 'Keine Treffer.'
                : 'Noch keine Rezepte. Über das Plus kannst du eins per Link importieren oder selbst schreiben.'}
            </Text>
          ) : undefined
        }
        renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
        renderItem={({ item, section }) => {
          const selected = selection?.includes(item.id) ?? false;
          return (
            <Pressable
              style={styles.row}
              onPress={() => {
                if (selection) toggleSelected(item.id);
                else
                  router.push({
                    pathname: section.draft ? '/recipe-draft/[id]' : '/recipe/[id]',
                    params: { id: item.id },
                  });
              }}
              onLongPress={() => !section.draft && !selection && setSelection([item.id])}
            >
              {selection && (
                <Ionicons
                  name={selected ? 'checkbox' : 'square-outline'}
                  size={24}
                  color={selected ? colors.primary : colors.muted}
                />
              )}
              {item.image ? (
                <Image source={{ uri: item.image }} style={styles.thumbnail} />
              ) : (
                <View style={[styles.thumbnail, styles.placeholder]}>
                  <Ionicons name="restaurant-outline" size={22} color={colors.muted} />
                </View>
              )}
              <View style={styles.rowText}>
                <Text style={styles.name} numberOfLines={2}>
                  {item.name}
                </Text>
                <Text style={styles.detail}>{item.detail}</Text>
              </View>
            </Pressable>
          );
        }}
      />

      {selection && (
        <View style={styles.footer}>
          <Button
            title="Abbrechen"
            variant="secondary"
            style={styles.footerButton}
            onPress={() => setSelection(null)}
          />
          <Button
            title={selection.length > 0 ? `Einkaufen (${selection.length})` : 'Einkaufen'}
            style={styles.footerButton}
            disabled={selection.length === 0}
            onPress={shopSelection}
          />
        </View>
      )}

      {importOpen && (
        <ImportSheet
          onClose={() => setImportOpen(false)}
          onImported={imported}
          onWriteManually={() => {
            setImportOpen(false);
            router.push('/recipe-new');
          }}
        />
      )}
    </SafeAreaView>
  );
}

function ImportSheet({
  onClose,
  onImported,
  onWriteManually,
}: {
  onClose: () => void;
  onImported: (recipe: SchemaOrgRecipe, url: string) => void;
  onWriteManually: () => void;
}) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setError('Das ist keine gültige Adresse.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      onImported(await fetchRecipe(normalized), normalized);
    } catch (e) {
      setError(e instanceof ImportError ? e.message : 'Der Import ist fehlgeschlagen.');
      setLoading(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoid style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Neues Rezept</Text>
          <Text style={styles.sheetText}>Füge den Link zu einer Rezeptseite ein, z. B. von Chefkoch.</Text>
          <Input
            value={url}
            onChangeText={setUrl}
            placeholder="https://…"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            editable={!loading}
            onSubmitEditing={submit}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Button title="Importieren" loading={loading} disabled={!url.trim()} onPress={submit} />
          <Button
            title="Ohne Link: selbst schreiben"
            variant="secondary"
            disabled={loading}
            onPress={onWriteManually}
          />
          <Button title="Abbrechen" variant="secondary" onPress={onClose} />
        </View>
      </KeyboardAvoid>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.l,
    paddingTop: spacing.m,
  },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.l },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    paddingHorizontal: spacing.l,
    marginTop: spacing.m,
  },
  searchInput: { flex: 1 },
  hint: { color: colors.muted, paddingHorizontal: spacing.l, marginTop: spacing.s },
  footer: {
    flexDirection: 'row',
    gap: spacing.m,
    padding: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  footerButton: { flex: 1 },
  list: { paddingHorizontal: spacing.l, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
    textTransform: 'uppercase',
    marginTop: spacing.l,
    marginBottom: spacing.s,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    padding: spacing.s,
  },
  thumbnail: { width: 56, height: 56, borderRadius: 8, backgroundColor: colors.border },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: {
    backgroundColor: colors.background,
    padding: spacing.xl,
    gap: spacing.l,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  sheetText: { color: colors.muted },
  error: { color: colors.danger },
});
