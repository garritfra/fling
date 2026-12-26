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

export const modules: ModuleDefinition[] = [
  { id: 'shopping', route: 'index', titleKey: 'module.shopping', icon: 'cart-outline' },
  { id: 'mealplan', route: 'plan', titleKey: 'module.mealplan', icon: 'calendar-outline' },
  { id: 'recipes', route: 'recipes', titleKey: 'module.recipes', icon: 'restaurant-outline' },
];
