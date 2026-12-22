import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useIngredients } from '../../catalog/api';
import { useRecipes } from '../../modules/recipes/api';
import { useShoppingItems } from '../../modules/shopping/api';
import { Button, Input } from '../../ui/components';
import { createStyles, spacing } from '../../ui/theme';
import { JoinError, joinHousehold, leaveHousehold, normalizeInviteCode } from '../household';
import { useReadySession } from '../session';

export function JoinScreen() {
  const styles = useStyles();
  const { user, households, household, setActiveHousehold, people } = useReadySession();
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);

  // Der beim ersten Login automatisch angelegte, noch leere Haushalt wird beim Beitritt kommentarlos
  // verworfen. Wer schon mehrere hat, hat sie bewusst angelegt.
  const items = useShoppingItems(household.id);
  const ingredients = useIngredients(household.id);
  const recipes = useRecipes(household.id);
  const discardCurrent =
    households.length === 1 &&
    [items, ingredients, recipes].every((q) => q.loaded && !q.fromCache && q.data.length === 0) &&
    people.length === 1 &&
    household.memberUids.length === 1;

  async function join() {
    setJoining(true);
    try {
      // Danach wechselt die Session den Haushalt; die Routen-Guards im Root-Layout
      // führen automatisch weiter (z. B. zu „Wer bist du?“).
      const joinedId = await joinHousehold(normalizeInviteCode(code), user.uid, households);
      setActiveHousehold(joinedId);
      if (discardCurrent) leaveHousehold(household, user.uid);
    } catch (error) {
      Alert.alert('Beitritt nicht möglich', error instanceof JoinError ? error.message : String(error));
    } finally {
      setJoining(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.text}>Gib den Code ein, den du von einem Mitglied des Haushalts bekommen hast.</Text>
      <Input
        style={styles.code}
        value={code}
        onChangeText={setCode}
        placeholder="ABC123"
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        maxLength={8}
      />
      <Button
        title="Beitreten"
        loading={joining}
        disabled={normalizeInviteCode(code).length < 6}
        onPress={join}
      />
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background, padding: spacing.xl, gap: spacing.l },
  text: { fontSize: 16, color: colors.text },
  code: { fontSize: 28, letterSpacing: 6, textAlign: 'center', fontWeight: '700' },
}));
