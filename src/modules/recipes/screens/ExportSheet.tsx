import { useState } from 'react';
import { Linking } from 'react-native';
import type { Recipe, WithId } from '../../../../schema';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { serverErrorText } from '../../../lib/serverErrors';
import { offerUndo } from '../../../lib/undo';
import { formatNumber } from '../../../lib/units';
import { notify } from '../../../ui/confirm';
import { saveFile } from '../../../ui/files';
import { showToast } from '../../../ui/messages';
import { shareLink, shareText } from '../../../ui/share';
import { ActionRows, Sheet, type MenuAction } from '../../../ui/sheets';
import { sourceHost } from '../importRecipe';
import { safeFileName, toJson, toMarkdownZip, toZip } from '../recipeFiles';
import { toRecipeMd, type RecipeMdLabels } from '../recipeMd';
import { RecipeTooLongError, pageLink, recipeLink, shareRecipe, stopSharing } from '../shareApi';
import { isFromWebsite } from '../sharing';

/** One recipe: as a link, as text or as a file. Several: always as one archive. The rows say what each is good for. */
export function ExportSheet({
  recipes,
  onBack,
  onClose,
  onDone = onClose,
}: {
  /** As they are now: sharing a link changes the recipe while the sheet is open. */
  recipes: WithId<Recipe>[];
  onBack?: () => void;
  onClose: () => void;
  /** Instead of `onClose` after something was chosen, not only closed. */
  onDone?: () => void;
}) {
  const { t, language } = useI18n();
  const { household, me } = useReadySession();
  const [recipe] = recipes;
  const single = recipes.length === 1;
  const { share } = recipe;
  const [sending, setSending] = useState(false);

  const labels = ({ ext: { servings } }: Recipe): RecipeMdLabels => ({
    servings: servings === 1 ? t('recipe.oneServing') : t('recipe.servingsCount', { amount: formatNumber(servings, language) }),
    time: t('form.time'),
    source: t('form.source'),
  });

  async function save(name: string, mimeType: string, content: Uint8Array | string) {
    try {
      if (await saveFile(name, mimeType, content)) showToast(t('export.saved', { name }));
    } catch {
      showToast(t('export.failed', { name }));
    }
  }

  /** The sheet stays open until the link is sent, because the browser may want another tap for that. */
  async function sendLink() {
    if (sending) return;
    setSending(true);
    try {
      const { id } = await shareRecipe(household.id, recipe, me.id);
      const sent = await shareLink(recipe.name, recipeLink(id)).catch((error) => {
        console.warn('Could not open the share sheet', error);
        return false;
      });
      if (sent) onDone();
      else showToast(t('export.linkReady'));
    } catch (error) {
      console.warn('Could not share the recipe', error);
      notify(t('export.linkFailed'), error instanceof RecipeTooLongError ? t('export.linkTooLong') : serverErrorText(error));
    } finally {
      setSending(false);
    }
  }

  const host = isFromWebsite(recipe) ? sourceHost(recipe.isBasedOn) : undefined;
  const linkDetail = [
    t('export.linkDetail'),
    host ? t('export.linkForeign', { host }) : recipe.description && t('export.linkNote'),
  ];
  const linkActions: MenuAction[] = share
    ? [
        {
          title: t('export.linkAgain'),
          detail: t('export.linkAgainDetail'),
          icon: 'link-outline',
          disabled: sending,
          staysOpen: true,
          onPress: () => void sendLink(),
        },
        {
          title: t('export.viewPage'),
          detail: t('export.sharedOn', {
            date: new Date(share.sharedAt.toMillis()).toLocaleDateString(language === 'de' ? 'de-DE' : 'en-GB', {
              day: 'numeric',
              month: 'long',
            }),
          }),
          icon: 'globe-outline',
          onPress: () => void Linking.openURL(pageLink(share.id)),
        },
        {
          title: t('export.stop'),
          detail: t('export.stopDetail'),
          icon: 'close-circle-outline',
          danger: true,
          onPress: () => offerUndo(t('export.stopped', { name: recipe.name }), stopSharing(household.id, recipe)),
        },
      ]
    : [
        {
          title: t('export.link'),
          detail: linkDetail.filter(Boolean).join(' '),
          icon: 'link-outline',
          disabled: sending,
          staysOpen: true,
          onPress: () => void sendLink(),
        },
      ];

  const actions: MenuAction[] = single
    ? [
        ...linkActions,
        {
          title: t('export.text'),
          detail: t('export.textDetail'),
          icon: 'chatbubble-outline',
          onPress: () => void shareText(toRecipeMd(recipe, labels(recipe))),
        },
        {
          title: t('export.markdown'),
          detail: t('export.markdownDetail'),
          icon: 'document-text-outline',
          onPress: () => void save(`${safeFileName(recipe.name)}.md`, 'text/markdown', toRecipeMd(recipe, labels(recipe))),
        },
        {
          title: t('export.json'),
          detail: t('export.jsonDetail'),
          icon: 'swap-horizontal-outline',
          onPress: () => void save(`${safeFileName(recipe.name)}.json`, 'application/json', toJson(recipe)),
        },
      ]
    : [
        {
          title: t('export.zip'),
          detail: t('export.zipDetail'),
          icon: 'archive-outline',
          onPress: () => void save(`${t('module.recipes')}.zip`, 'application/zip', toZip(recipes)),
        },
        {
          title: t('export.markdownZip'),
          detail: t('export.markdownZipDetail'),
          icon: 'document-text-outline',
          onPress: () => void save(`${t('module.recipes')} Markdown.zip`, 'application/zip', toMarkdownZip(recipes, labels)),
        },
      ];

  return (
    <Sheet
      title={single ? t('export.title') : t('export.titleCount', { count: recipes.length })}
      subtitle={single ? recipe.name : undefined}
      onBack={onBack}
      onClose={onClose}
    >
      <ActionRows
        actions={actions}
        onPress={(action) => {
          if (action.staysOpen) return action.onPress();
          // First, because the browser only shares and downloads right after a tap.
          action.onPress();
          onDone();
        }}
      />
    </Sheet>
  );
}
