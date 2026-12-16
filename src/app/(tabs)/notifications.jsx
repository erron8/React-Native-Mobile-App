import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { FlashList } from '@shopify/flash-list';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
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

  const notificationsQuery = useInfiniteQuery({
    queryKey: [accountScope, 'notifications', 'list'],
    queryFn: ({ pageParam, signal }) =>
      api.getNotifications(
        { limit: 30, cursor: pageParam || undefined },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
    enabled: isAuthenticated,
  });

  useFocusEffect(
    useCallback(() => {
      if (isAuthenticated) {
        notificationsQuery.refetch();
      }
    }, [isAuthenticated])
  );

  const events = useMemo(() => {
    const pages = notificationsQuery.data?.pages || [];
    const seen = new Set();
    const list = [];
    for (const page of pages) {
      for (const item of page?.data || []) {
        if (item?.id && !seen.has(item.id)) {
          seen.add(item.id);
          list.push(item);
        }
      }
    }
    return list;
  }, [notificationsQuery.data]);

  const unreadCount = notificationsQuery.data?.pages?.[0]?.unreadCount || 0;

  const listItems = useMemo(() => {
    const order = ['Today', 'Yesterday', 'Earlier'];
    const map = new Map();
    for (const item of events) {
      const groupTitle = getDateGroupTitle(item.createdAt);
      if (!map.has(groupTitle)) map.set(groupTitle, []);
      map.get(groupTitle).push(item);
    }

    const flattened = [];
    for (const title of order) {
      const items = map.get(title);
      if (!items || items.length === 0) continue;
      flattened.push({ kind: 'header', id: `group-${title}`, title });
      for (const item of items) {
        flattened.push({ kind: 'event', id: item.id, event: item });
      }
    }
    return flattened;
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

  const handleEndReached = () => {
    if (
      notificationsQuery.hasNextPage &&
      !notificationsQuery.isFetchingNextPage &&
      !notificationsQuery.isFetchNextPageError
    ) {
      notificationsQuery.fetchNextPage();
    }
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

  const renderHeader = () => (
    /* Header Container */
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
    /* End Header Container */
  );

  const renderEmpty = () => {
    if (notificationsQuery.isLoading) {
      return <StatePanel compact loading title="Loading activity" />;
    }
    if (notificationsQuery.isError) {
      return (
        <StatePanel
          compact
          icon="wifi-off"
          title="Could not load notifications"
          message={notificationsQuery.error?.message || 'Check your connection.'}
          actionLabel="Retry"
          onAction={() => notificationsQuery.refetch()}
        />
      );
    }
    return (
      <StatePanel
        compact
        icon="bell"
        title="No notifications yet"
        message="When someone likes or saves your posts, or when you reach a Creator milestone, it will appear here."
      />
    );
  };

  const renderFooter = () => {
    if (notificationsQuery.isFetchingNextPage) {
      return (
        <View style={styles.footer}>
          <ActivityIndicator size="small" color={COLORS.ink} />
        </View>
      );
    }
    if (notificationsQuery.isFetchNextPageError) {
      return (
        <View style={styles.footer}>
          <Text style={styles.footerText}>Could not load older notifications.</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.retryPill}
            onPress={() => notificationsQuery.fetchNextPage()}
          >
            <Text style={styles.retryPillText}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    return null;
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Virtualized Notifications Feed */}
      <FlashList
        data={listItems}
        keyExtractor={(row) => row.id}
        getItemType={(row) => row.kind}
        drawDistance={500}
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={renderFooter()}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={
              notificationsQuery.isRefetching &&
              !notificationsQuery.isFetchingNextPage
            }
            onRefresh={() => notificationsQuery.refetch()}
            tintColor={COLORS.ink}
          />
        }
        renderItem={({ item: row }) => {
          if (row.kind === 'header') {
            return (
              /* Group Header */
              <View style={styles.groupHeader}>
                <Text style={styles.groupTitle}>{row.title}</Text>
                <View style={styles.divider} />
              </View>
              /* End Group Header */
            );
          }

          const item = row.event;
          const isUnread = !item.readAt;
          return (
            <Pressable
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
        }}
      />
      {/* End Virtualized Notifications Feed */}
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
    paddingBottom: SPACING.xxl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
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
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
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
    marginBottom: 4,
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
  footer: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  footerText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.muted,
  },
  retryPill: {
    minHeight: 40,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryPillText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.surface,
  },
});

export default Notifications;
