import { useEffect, useMemo } from 'react';
import { useIngredients, useLabels, useLists } from '../catalog/api';
import { useReadySession, useSession } from '../core/session';
import { useI18n } from '../i18n';
import { useChecklistItems, useChecklists } from '../modules/checklists/api';
import { useShoppingItems } from '../modules/shopping/api';
import { widgetData } from './data';
import { hasWidget, showInWidget } from './native';

/** Changes often come in groups, e.g. from several collections after the start. */
const DELAY_MS = 300;

/** Keeps the widget on the home screen up to date while the app is running. Renders nothing. */
export function WidgetSync() {
  const { status } = useSession();
  const empty = status !== 'ready' && status !== 'loading';
  useEffect(() => {
    if (empty) showInWidget(null);
  }, [empty]);
  return hasWidget && status === 'ready' ? <HouseholdWidget /> : null;
}

function HouseholdWidget() {
  const { household, households } = useReadySession();
  const { language } = useI18n();
  const ingredients = useIngredients(household.id);
  const labels = useLabels(household.id);
  const shops = useLists(household.id);
  const shoppingItems = useShoppingItems(household.id);
  const checklists = useChecklists(household.id);
  const checklistItems = useChecklistItems(household.id);

  const sources = [ingredients, labels, shops, shoppingItems, checklists, checklistItems];
  const loaded = sources.every((source) => source.loaded);
  const severalHouseholds = households.length > 1;
  const data = useMemo(
    () =>
      loaded
        ? widgetData({
            household,
            severalHouseholds,
            ingredients: ingredients.data,
            labels: labels.data,
            shops: shops.data,
            shoppingItems: shoppingItems.data,
            checklists: checklists.data,
            checklistItems: checklistItems.data,
          })
        : undefined,
    // The texts change with the language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, household, severalHouseholds, ingredients.data, labels.data, shops.data, shoppingItems.data, checklists.data, checklistItems.data, language],
  );

  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(() => showInWidget(data), DELAY_MS);
    return () => clearTimeout(timer);
  }, [data]);

  return null;
}
