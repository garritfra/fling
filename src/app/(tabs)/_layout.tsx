import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useReadySession } from '../../core/session';
import { useI18n } from '../../i18n';
import { modules } from '../../modules';
import { useRecipes } from '../../modules/recipes/api';
import { sidebarStyle, useLayout } from '../../ui/layout';
import { useColors } from '../../ui/theme';

/** Loaded ahead for the item sheet of every tab, so that it can name the recipes right away. */
function PreloadRecipes({ householdId }: { householdId: string }) {
  useRecipes(householdId);
  return null;
}

export default function TabsLayout() {
  const colors = useColors();
  const { household } = useReadySession();
  const { t } = useI18n();
  const { wide, split, columnBesideSidebar } = useLayout();

  return (
    <>
      <PreloadRecipes householdId={household.id} />
      <Tabs screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          // Browsers would cut off the bottom of the text.
          tabBarLabelStyle: { flexShrink: 0 },
          sceneStyle: { backgroundColor: colors.background, ...columnBesideSidebar },
          ...(wide && {
            tabBarPosition: 'left',
            tabBarStyle: sidebarStyle,
            tabBarActiveBackgroundColor: colors.background,
            tabBarInactiveTintColor: colors.muted,
          }),
        }}>
        {modules.map((m) => (
          <Tabs.Screen
            key={m.id}
            name={m.route}
            options={{
              title: t(m.titleKey),
              href: household.activeModules.includes(m.id) ? undefined : null,
              tabBarIcon: ({ color, size }) => <Ionicons name={m.icon} color={color as string} size={size} />,
            }}
          />
        ))}
        {/* The catalog is part of the core and always present. */}
        <Tabs.Screen
          name="articles"
          options={{
            title: t('nav.articles'),
            // Uses the whole width for the list and the opened item.
            ...(split && { sceneStyle: { backgroundColor: colors.background } }),
            tabBarIcon: ({ color, size }) => <Ionicons name="pricetags-outline" color={color as string} size={size} />,
          }}
        />
        <Tabs.Screen
          name="household"
          options={{
            title: t('nav.household'),
            tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color as string} size={size} />,
          }}
        />
      </Tabs>
    </>
  );
}
