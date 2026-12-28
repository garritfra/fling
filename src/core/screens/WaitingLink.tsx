import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState, type ComponentProps } from 'react';
import { Text, View } from 'react-native';
import { useI18n } from '../../i18n';
import type { Translate, TranslationKey } from '../../i18n/core';
import type { FlingLink } from '../../lib/links';
import { loadListLink } from '../../modules/checklists/shareApi';
import { loadSharedRecipe } from '../../modules/recipes/shareApi';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { loadInvite } from '../household';
import { usePendingLink } from '../pendingLink';

type Waiting = { link: FlingLink; title: string; text: TranslationKey; icon: ComponentProps<typeof Ionicons>['name'] };

async function describe(link: FlingLink, t: Translate): Promise<Waiting | undefined> {
  switch (link.type) {
    case 'recipe': {
      const { recipe } = await loadSharedRecipe(link.id);
      return recipe && { link, title: recipe.name, text: 'waiting.signInToSave', icon: 'restaurant-outline' };
    }
    case 'join': {
      const { invite, problem } = await loadInvite(link.code);
      if (problem || !invite?.inviterName || !invite.householdName) return undefined;
      const title = t('invitation.title', { name: invite.inviterName, household: invite.householdName });
      return { link, title, text: 'waiting.signInToJoin', icon: 'people-outline' };
    }
    case 'joinList': {
      const list = (await loadListLink(link.token)).link;
      if (!list) return undefined;
      const title = t('shareList.title', { name: list.inviterName, list: list.listName });
      return { link, title, text: 'waiting.signInToOpenList', icon: 'people-outline' };
    }
    // Its address says nothing to someone who is not signed in.
    case 'list':
      return undefined;
  }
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
    describe(link, t).then(
      (result) => active && setWaiting(result),
      (error) => console.warn('Could not read the link', error),
    );
    return () => {
      active = false;
    };
  }, [link, t]);

  if (!waiting || waiting.link !== link) return null;
  return (
    <View style={styles.card}>
      <Ionicons name={waiting.icon} size={26} color={colors.primary} />
      <View style={styles.texts}>
        <Text style={styles.title}>{waiting.title}</Text>
        <Text style={styles.text}>{t(signIn ? waiting.text : 'waiting.afterThis')}</Text>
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
    borderRadius: 16,
    backgroundColor: colors.surface,
    marginBottom: spacing.s,
  },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  text: { fontSize: 14, lineHeight: 20, color: colors.muted },
}));
