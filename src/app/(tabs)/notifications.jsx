import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import StatePanel from '../../components/StatePanel';
import {
  COLORS,
  FONTS,
  RADII,
  SPACING,
  formatIdr,
  formatRelativeTime,
} from '../../constants/theme';

const getDateGroupTitle = (isoString) => {
  const date = new Date(isoString);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday.getTime() - 86400 * 1000);
  if (date >= startOfToday) return 'Today';
  if (date >= startOfYesterday) return 'Yesterday';
  return 'Earlier';
};

const formatEventCopy = (item) => {
  const actorName = item.actor?.displayName || item.actor?.username || 'Someone';
  const pinName = item.pinTitle || 'your post';

  if (item.type === 'like') {
    return `${actorName} liked ${pinName}`;
  }
  if (item.type === 'save') {
    return `${actorName} saved ${pinName}`;
  }
  if (item.type === 'creator_milestone') {
    const amount = formatIdr(item.reward?.amountIdr || 0);
    const num = item.reward?.milestoneNo || 1;
    return `Milestone #${num} reached · Simulated ${amount} on ${pinName}`;
  }
  return 'New activity on Folio';
};

const Notifications = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isAuthenticated, accountScope, savePendingIntent } = useAuth();
  const [markingAll, setMarkingAll] = useState(false);

  const notificationsQuery = useQuery({
    queryKey: [accountScope, 'notifications', 'list'],
    queryFn: ({ signal }) => api.getNotifications({ limit: 50 }, signal),
    enabled: isAuthenticated,
  });

  useFocusEffect(
    useCallback(() => {
      if (isAuthenticated) {
        notificationsQuery.refetch();
      }
    }, [isAuthenticated])
  );

  const events = notificationsQuery.data?.data || [];
  const unreadCount = notificationsQuery.data?.unreadCount || 0;

  const grouped = useMemo(() => {
    const order = ['Today', 'Yesterday', 'Earlier'];
    const map = new Map();
    for (const item of events) {
      const groupTitle = getDateGroupTitle(item.createdAt);
      if (!map.has(groupTitle)) map.set(groupTitle, []);
      map.get(groupTitle).push(item);
    }
    return order
      .filter((title) => map.has(title))
      .map((title) => ({ title, items: map.get(title) }));
  }, [events]);

  const invalidateNotifications = () => {
    queryClient.invalidateQueries({ queryKey: [accountScope, 'notifications'] });
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await api.markAllNotificationsRead();
      invalidateNotifications();
    } catch (error) {
      Alert.alert('Error', error?.message || 'Could not update notifications.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleOpenEvent = async (item) => {
    if (!item.readAt) {
      try {
        await api.markNotificationRead(item.id);
        invalidateNotifications();
      } catch {
        // Proceed with navigation even if read update is retried later.
      }
    }

    if (item.type === 'creator_milestone') {
      if (item.pinId) {
        router.push({
          pathname: '/creator/post/[id]',
          params: { id: item.pinId },
        });
      } else {
        router.push('/creator/rewards');
      }
      return;
    }

    if (!item.pinId || !item.pinAvailable) {
      Alert.alert(
        'Post unavailable',
        'The photograph referenced by this notification was deleted.'
      );
      return;
    }

    router.push({
      pathname: '/pin/[id]',
      params: { id: item.pinId },
    });
  };

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <View style={styles.guestWrap}>
          {/* Header Container */}
          <View style={styles.header}>
            <Text style={styles.title}>Notifications</Text>
            <Text style={styles.detail}>
              Likes, saves, and Creator Studio milestones appear here.
            </Text>
          </View>
          {/* End Header Container */}

          {/* Guest Invitation */}
          <StatePanel
            compact
            icon="bell"
            title="Stay up to date with your activity"
            message="Sign in to see when members like or save your photographs, or when your posts reach simulated milestones."
            actionLabel="Sign in"
            onAction={() => {
              savePendingIntent({
                action: 'notifications',
                returnPath: '/(tabs)/notifications',
                reason: 'Sign in to view your activity notifications.',
              });
              router.push('/auth/login');
            }}
          />
          {/* End Guest Invitation */}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={notificationsQuery.isRefetching}
            onRefresh={() => notificationsQuery.refetch()}
            tintColor={COLORS.ink}
          />
        }
      >
        {/* Header Container */}
        <View style={styles.headerRow}>
          <View style={styles.header}>
            <Text style={styles.title}>Notifications</Text>
            <Text style={styles.detail}>
              {unreadCount > 0
                ? `${unreadCount} unread ${unreadCount === 1 ? 'update' : 'updates'}`
                : 'All caught up.'}
            </Text>
          </View>

          {unreadCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
              disabled={markingAll}
              style={styles.readAllBtn}
              onPress={handleMarkAllRead}
            >
              <Text style={styles.readAllText}>Mark all read</Text>
            </Pressable>
          ) : null}
        </View>
        {/* End Header Container */}

        {/* Activity Feed Body */}
        {notificationsQuery.isLoading ? (
          <StatePanel compact loading title="Loading activity" />
        ) : notificationsQuery.isError ? (
          <StatePanel
            compact
            icon="wifi-off"
            title="Could not load notifications"
            message={notificationsQuery.error?.message || 'Check your connection.'}
            actionLabel="Retry"
            onAction={() => notificationsQuery.refetch()}
          />
        ) : grouped.length === 0 ? (
          <StatePanel
            compact
            icon="bell"
            title="No notifications yet"
            message="When someone likes or saves your posts, or when you reach a Creator milestone, it will appear here."
          />
        ) : (
          grouped.map((group) => (
            <View key={group.title} style={styles.group}>
              {/* Group Header */}
              <View style={styles.groupHeader}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <View style={styles.divider} />
              </View>
              {/* End Group Header */}

              {/* Activity Rows */}
              {group.items.map((item) => {
                const isUnread = !item.readAt;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatEventCopy(item)}, ${isUnread ? 'unread' : 'read'}`}
                    style={[styles.row, isUnread && styles.unreadRow]}
                    onPress={() => handleOpenEvent(item)}
                  >
                    <View style={styles.avatarWrap}>
                      <View
                        style={[
                          styles.avatar,
                          item.type === 'creator_milestone' && styles.milestoneAvatar,
                        ]}
                      >
                        {item.type === 'creator_milestone' ? (
                          <Lucide name="sparkles" size={20} color={COLORS.surface} />
                        ) : item.actor?.avatarUrl ? (
                          <Image
                            source={{ uri: item.actor.avatarUrl }}
                            recyclingKey={`actor-${item.id}`}
                            style={styles.avatarImg}
                            contentFit="cover"
                            cachePolicy="memory-disk"
                          />
                        ) : (
                          <Lucide name="user-round" size={20} color={COLORS.muted} />
                        )}
                      </View>
                      {isUnread ? <View style={styles.unreadDot} /> : null}
                    </View>

                    <View style={styles.rowContent}>
                      <View style={styles.message}>
                        <Text
                          style={[
                            styles.messageTitle,
                            !isUnread && styles.messageTitleRead,
                          ]}
                        >
                          {formatEventCopy(item)}
                        </Text>
                        <Text style={styles.metaText}>
                          {formatRelativeTime(item.createdAt)}
                          {!item.pinAvailable && item.type !== 'creator_milestone'
                            ? ' · Post removed'
                            : ''}
                        </Text>
                      </View>

                      {item.pinThumbnailUrl ? (
                        <Image
                          source={{ uri: item.pinThumbnailUrl }}
                          recyclingKey={`thumb-${item.id}`}
                          style={styles.thumbnail}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                        />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
              {/* End Activity Rows */}
            </View>
          ))
        )}
        {/* End Activity Feed Body */}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  guestWrap: {
    flex: 1,
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  header: {
    flex: 1,
    gap: SPACING.xs,
  },
  title: {
    fontFamily: FONTS.serif,
    fontSize: 40,
    lineHeight: 45,
    color: COLORS.ink,
  },
  detail: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.muted,
  },
  readAllBtn: {
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readAllText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.ink,
  },
  group: {
    gap: SPACING.xs,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  groupTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    textTransform: 'uppercase',
    color: COLORS.muted,
    letterSpacing: 0.5,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.divider,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADII.image,
  },
  unreadRow: {
    backgroundColor: COLORS.warm,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatar: {
    width: 45,
    height: 45,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.subtle,
    overflow: 'hidden',
  },
  milestoneAvatar: {
    backgroundColor: COLORS.ink,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  unreadDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: COLORS.reaction,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  rowContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 74,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  message: {
    flex: 1,
    gap: 3,
  },
  messageTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.ink,
  },
  messageTitleRead: {
    fontFamily: FONTS.medium,
  },
  metaText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  thumbnail: {
    width: 50,
    height: 50,
    borderRadius: RADII.image,
    backgroundColor: COLORS.subtle,
  },
});

export default Notifications;
