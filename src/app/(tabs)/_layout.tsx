import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useReadySession } from '../../core/session';
import { useI18n } from '../../i18n';
import { LegacyImportProvider } from '../../legacy/LegacyImport';
import { modules } from '../../modules';
import { useColors } from '../../ui/theme';

export default function TabsLayout() {
  const colors = useColors();
  const { household } = useReadySession();
  const { t } = useI18n();

  return (
    <LegacyImportProvider>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary }}>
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
    </LegacyImportProvider>
  );
}
