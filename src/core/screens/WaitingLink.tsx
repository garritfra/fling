import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useI18n } from '../../i18n';
import type { FlingLink } from '../../lib/links';
import { loadSharedRecipe } from '../../modules/recipes/shareApi';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { loadInvite } from '../household';
import { usePendingLink } from '../pendingLink';

type Waiting = { link: FlingLink; name: string; household?: string };

async function describe(link: FlingLink): Promise<Waiting | undefined> {
  if (link.type === 'recipe') {
    const { recipe } = await loadSharedRecipe(link.id);
    return recipe && { link, name: recipe.name };
  }
  const { invite, problem } = await loadInvite(link.code);
  if (problem || !invite?.inviterName || !invite.householdName) return undefined;
  return { link, name: invite.inviterName, household: invite.householdName };
}

/**
 * On the way to an account: what the link leads to, so that nobody wonders why they have to sign in. `signIn`: this
 * is the screen where that happens, not a step after it.
 */
export function WaitingLink({ signIn = false }: { signIn?: boolean }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const link = usePendingLink();
  const [waiting, setWaiting] = useState<Waiting>();

  useEffect(() => {
    if (!link) return;
    let active = true;
    // Without a connection, or if the link no longer works, the screen stays as it is.
    describe(link).then(
      (result) => active && setWaiting(result),
      (error) => console.warn('Could not read the link', error),
    );
    return () => {
      active = false;
    };
  }, [link]);

  if (!waiting || waiting.link !== link) return null;
  const { name, household } = waiting;
  return (
    <View style={styles.card}>
      <Ionicons name={household ? 'people-outline' : 'restaurant-outline'} size={26} color={colors.primary} />
      <View style={styles.texts}>
        <Text style={styles.title}>{household ? t('invitation.title', { name, household }) : name}</Text>
        <Text style={styles.text}>
          {t(signIn ? (household ? 'waiting.signInToJoin' : 'waiting.signInToSave') : 'waiting.afterThis')}
        </Text>
      </View>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: 12,
    backgroundColor: colors.surface,
    marginBottom: spacing.s,
  },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  text: { fontSize: 14, lineHeight: 20, color: colors.muted },
}));
