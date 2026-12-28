import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useSession } from '../../core/session';
import { useI18n } from '../../i18n';
import { modules } from '../../modules';
import { sidebarStyle, useLayout } from '../../ui/layout';
import { useColors } from '../../ui/theme';

/** The module with the lists, see `modules`. */
const LISTS = 'shopping';
/** Shows goals and accounts next to each other if there is room. */
const SAVINGS = 'savings';

export default function TabsLayout() {
  const colors = useColors();
  const { status, household } = useSession();
  /** Guests without an account only have the lists that are shared with them, so there is nothing to switch between. */
  const guest = status === 'guest';
  const { t } = useI18n();
  const { wide, split, column, columnBesideSidebar } = useLayout();

  return (
    <Tabs
      tabBar={guest ? () => null : undefined}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        // Browsers would cut off the bottom of the text.
        tabBarLabelStyle: { flexShrink: 0 },
        sceneStyle: { backgroundColor: colors.background, ...(guest ? column : columnBesideSidebar) },
        ...(wide && {
          tabBarPosition: 'left',
          tabBarStyle: sidebarStyle,
          tabBarActiveBackgroundColor: colors.background,
          tabBarInactiveTintColor: colors.muted,
        }),
      }}>
      {modules.map((m) => (
        <Tabs.Protected key={m.id} guard={!guest || m.id === LISTS}>
          <Tabs.Screen
            name={m.route}
            options={{
              title: t(m.titleKey),
              href: guest || household?.activeModules.includes(m.id) ? undefined : null,
              ...(split && m.id === SAVINGS && { sceneStyle: { backgroundColor: colors.background } }),
              tabBarIcon: ({ color, size }) => <Ionicons name={m.icon} color={color as string} size={size} />,
            }}
          />
        </Tabs.Protected>
      ))}
      <Tabs.Protected guard={!guest}>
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
      </Tabs.Protected>
    </Tabs>
  );
}
