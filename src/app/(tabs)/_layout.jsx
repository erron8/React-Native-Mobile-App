import { Tabs } from 'expo-router';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { COLORS } from '../../constants/theme';

const TabLayout = () => {
  const { isAuthenticated, accountScope } = useAuth();

  const notificationsSummary = useQuery({
    queryKey: [accountScope, 'notifications', 'badge'],
    queryFn: ({ signal }) => api.getNotifications({ limit: 1 }, signal),
    enabled: isAuthenticated,
    staleTime: 20_000,
  });

  const unreadCount = isAuthenticated
    ? notificationsSummary.data?.unreadCount || 0
    : 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.ink,
        tabBarInactiveTintColor: COLORS.muted,
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.divider,
        },
      }}
    >
      {/* Bottom Tabs */}
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => (
            <Lucide name="house" size={20} color={color} />
          ),
        }}
      />

      <Tabs.Screen
        name="search"
        options={{
          title: 'Search',
          tabBarIcon: ({ color }) => (
            <Lucide name="search" size={20} color={color} />
          ),
        }}
      />

      <Tabs.Screen
        name="add"
        options={{
          title: 'Add',
          tabBarIcon: ({ color }) => (
            <Lucide name="plus" size={20} color={color} />
          ),
        }}
      />

      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Notifications',
          tabBarBadge: unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: COLORS.reaction,
            color: COLORS.surface,
            fontSize: 11,
          },
          tabBarAccessibilityLabel:
            unreadCount > 0
              ? `Notifications, ${unreadCount} unread`
              : 'Notifications',
          tabBarIcon: ({ color }) => (
            <Lucide name="bell" size={20} color={color} />
          ),
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color }) => (
            <Lucide name="user-round" size={20} color={color} />
          ),
        }}
      />
      {/* End Bottom Tabs */}
    </Tabs>
  );
};

export default TabLayout;
