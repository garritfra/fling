import type { Recipe, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { formatNumber } from '../../../lib/units';
import { saveFile } from '../../../ui/files';
import { showToast } from '../../../ui/messages';
import { shareText } from '../../../ui/share';
import { ActionRows, Sheet, type MenuAction } from '../../../ui/sheets';
import { safeFileName, toJson, toMarkdownZip, toZip } from '../recipeFiles';
import { toRecipeMd, type RecipeMdLabels } from '../recipeMd';

/** One recipe: as text or as a file. Several: always as one archive. The rows say what each is good for. */
export function ExportSheet({
  recipes,
  onBack,
  onClose,
}: {
  recipes: WithId<Recipe>[];
  onBack?: () => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const [recipe] = recipes;
  const single = recipes.length === 1;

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

  const actions: MenuAction[] = single
    ? [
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
          // First, because the browser only shares and downloads right after a tap.
          action.onPress();
          onClose();
        }}
      />
    </Sheet>
  );
}
