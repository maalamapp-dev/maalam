import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';

import type { IconName } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useResource } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface IconProps {
  color: unknown;
  size: number;
  focused: boolean;
}

/** Icône pleine quand l'onglet est actif, en contour sinon. */
function TabIcon({ name, color, size, focused }: IconProps & { name: string }) {
  return <Ionicons name={(focused ? name : `${name}-outline`) as IconName} size={size} color={color as string} />;
}

export default function TabsLayout() {
  const { t, mode } = useSession();
  const alerts = useResource<{ unread: number }>('/notifications', { pollMs: 20000 });
  const unread = alerts.data?.unread ?? 0;
  const pro = mode === 'provider';

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textSecondary,
        tabBarStyle: { backgroundColor: Colors.card, borderTopColor: Colors.border },
        tabBarLabelStyle: { fontWeight: '600' },
        headerStyle: { backgroundColor: Colors.background },
        headerShadowVisible: false,
        headerTitleStyle: { color: Colors.text, fontWeight: '800' },
      }}>
      <Tabs.Screen name="index" options={{ headerShown: false, tabBarLabel: t('tabHome'), tabBarIcon: (p: IconProps) => <TabIcon name="home" {...p} /> }} />
      <Tabs.Screen
        name="explore"
        options={{
          title: pro ? t('dashboard') : t('findArtisan'),
          tabBarLabel: pro ? t('tabDashboard') : t('tabArtisans'),
          tabBarIcon: (p: IconProps) => <TabIcon name={pro ? 'stats-chart' : 'search'} {...p} />,
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{ title: pro ? t('tabMissions') : t('tabRequests'), tabBarIcon: (p: IconProps) => <TabIcon name="clipboard" {...p} /> }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: t('tabAlerts'),
          tabBarBadge: unread > 0 ? unread : undefined,
          tabBarBadgeStyle: { backgroundColor: Colors.terracotta },
          tabBarIcon: (p: IconProps) => <TabIcon name="notifications" {...p} />,
        }}
      />
      <Tabs.Screen name="account" options={{ title: t('tabAccount'), tabBarIcon: (p: IconProps) => <TabIcon name="person" {...p} /> }} />
    </Tabs>
  );
}
