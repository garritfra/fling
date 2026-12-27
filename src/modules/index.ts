import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import type { TranslationKey } from '../i18n/core';

/**
 * Module convention: a module has a folder under src/modules/, its own collections under
 * households/{id}/ and an entry in household.activeModules. This file maps tabs to modules.
 * The core (sign-in, household, people, navigation) is always active.
 */
export interface ModuleDefinition {
  id: string;
  /** Route under src/app/(tabs)/ */
  route: string;
  titleKey: TranslationKey;
  icon: ComponentProps<typeof Ionicons>['name'];
}

/** The tab of the shopping list also has the household's other lists (src/modules/checklists). It is always active. */
export const modules: ModuleDefinition[] = [
  { id: 'shopping', route: '(lists)', titleKey: 'module.lists', icon: 'list-outline' },
  { id: 'mealplan', route: 'plan', titleKey: 'module.mealplan', icon: 'calendar-outline' },
  { id: 'recipes', route: 'recipes', titleKey: 'module.recipes', icon: 'restaurant-outline' },
];
