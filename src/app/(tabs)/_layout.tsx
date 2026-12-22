import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useReadySession } from '../../core/session';
import { LegacyImportProvider } from '../../legacy/LegacyImport';
import { modules } from '../../modules';
import { useColors } from '../../ui/theme';

export default function TabsLayout() {
  const colors = useColors();
  const { household } = useReadySession();

  return (
    <LegacyImportProvider>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary }}>
        {modules.map((m) => (
          <Tabs.Screen
            key={m.id}
            name={m.route}
            options={{
              title: m.title,
              href: household.activeModules.includes(m.id) ? undefined : null,
              tabBarIcon: ({ color, size }) => <Ionicons name={m.icon} color={color as string} size={size} />,
            }}
          />
        ))}
        {/* Der Katalog gehört zum Kern und ist immer da. */}
        <Tabs.Screen
          name="articles"
          options={{
            title: 'Artikel',
            tabBarIcon: ({ color, size }) => <Ionicons name="pricetags-outline" color={color as string} size={size} />,
          }}
        />
        <Tabs.Screen
          name="household"
          options={{
            title: 'Haushalt',
            tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color as string} size={size} />,
          }}
        />
      </Tabs>
    </LegacyImportProvider>
  );
}
