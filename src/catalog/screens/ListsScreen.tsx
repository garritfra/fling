import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReadySession } from '../../core/session';
import { ALL_LIST_ID, ALL_LIST_NAME, customLists, listLabelIds } from '../../lib/lists';
import { Input, KeyboardAvoid } from '../../ui/components';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { createList, useLabels, useLists } from '../api';

export function ListsScreen() {
  const styles = useStyles();
  const { household } = useReadySession();
  const headerHeight = useHeaderHeight();
  const hid = household.id;
  const lists = useLists(hid);
  const labels = useLabels(hid);
  const [newName, setNewName] = useState('');

  if (!lists.loaded || !labels.loaded) return null;

  const labelNames = new Map(labels.data.map((label) => [label.id, label.name]));

  function open(id: string) {
    router.push({ pathname: '/list/[id]', params: { id } });
  }

  function create() {
    const name = newName.trim();
    if (!name) return;
    setNewName('');
    // Die ID steht sofort fest, der Editor kann direkt aufgehen.
    open(createList(hid, name));
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <KeyboardAvoid offset={headerHeight}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>
            Eine Liste zeigt die Einträge der Einkaufsliste, die zu ihren Labels passen, in deiner Reihenfolge – z. B.
            eine Liste pro Laden.
          </Text>

          <View style={styles.rows}>
            <ListRow name={ALL_LIST_NAME} detail="Eingebaut · enthält alle Labels" onPress={() => open(ALL_LIST_ID)} />
            {customLists(lists.data).map((list) => {
              const names = listLabelIds(list.id, list, labels.data).map((id) => labelNames.get(id) ?? '');
              return (
                <ListRow
                  key={list.id}
                  name={list.name}
                  detail={names.length > 0 ? names.join(' → ') : 'Noch keine Labels'}
                  onPress={() => open(list.id)}
                />
              );
            })}
          </View>

          <Input
            value={newName}
            onChangeText={setNewName}
            placeholder="Neue Liste, z. B. dm"
            returnKeyType="done"
            onSubmitEditing={create}
          />

          <Text style={styles.link} onPress={() => router.push('/labels')}>
            Labels verwalten
          </Text>
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}

function ListRow({ name, detail, onPress }: { name: string; detail: string; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.detail} numberOfLines={2}>
          {detail}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  intro: { color: colors.muted, lineHeight: 20, marginBottom: spacing.l },
  rows: { gap: spacing.xs, marginBottom: spacing.l },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  rowText: { flex: 1 },
  name: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  link: { color: colors.primary, textAlign: 'center', marginTop: spacing.xl },
}));
