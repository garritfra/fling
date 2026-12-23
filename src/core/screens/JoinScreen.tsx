import { useState } from 'react';
import { Text, View } from 'react-native';
import { useIngredients } from '../../catalog/api';
import { useI18n } from '../../i18n';
import { useRecipes } from '../../modules/recipes/api';
import { useShoppingItems } from '../../modules/shopping/api';
import { Button, Input } from '../../ui/components';
import { Alert } from '../../ui/messages';
import { createStyles, spacing } from '../../ui/theme';
import { JoinError, joinHousehold, leaveHousehold, normalizeInviteCode } from '../household';
import { useReadySession } from '../session';

export function JoinScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { user, households, household, setActiveHousehold, people } = useReadySession();
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);

  // The household created automatically on first sign-in is silently discarded on joining if it is
  // still empty. Users with several households created them on purpose.
  const items = useShoppingItems(household.id, true);
  const ingredients = useIngredients(household.id, true);
  const recipes = useRecipes(household.id, true);
  const discardCurrent =
    households.length === 1 &&
    [items, ingredients, recipes].every((q) => q.loaded && !q.fromCache && q.data.length === 0) &&
    people.length === 1 &&
    household.memberUids.length === 1;

  async function join() {
    setJoining(true);
    try {
      // The session then switches the household, and the route guards in the root layout
      // navigate on their own (e.g. to the "who am I" screen).
      const joinedId = await joinHousehold(normalizeInviteCode(code), user.uid, households);
      setActiveHousehold(joinedId);
      if (discardCurrent) leaveHousehold(household, user.uid);
    } catch (error) {
      Alert.alert(t('join.failed'), error instanceof JoinError ? error.message : String(error));
    } finally {
      setJoining(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.text}>{t('join.text')}</Text>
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
        title={t('join.submit')}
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
