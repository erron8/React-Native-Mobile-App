import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { FlashList } from '@shopify/flash-list';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import BoardCard from '../../components/BoardCard';
import PinCard from '../../components/PinCard';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const SEGMENTS = [
  { key: 'boards', label: 'Boards' },
  { key: 'saved', label: 'Saved' },
  { key: 'created', label: 'Created' },
];

const Profile = () => {
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  const {
    user,
    isAuthenticated,
    isRestoring,
    accountScope,
    sessionNotice,
    clearSessionNotice,
    logout,
    refreshMe,
  } = useAuth();

  const [activeSegment, setActiveSegment] = useState('boards');

  const boardsQuery = useInfiniteQuery({
    queryKey: [accountScope, 'userBoards', user?.id],
    queryFn: ({ pageParam, signal }) =>
      api.getUserBoards(
        user.id,
        { limit: 20, cursor: pageParam || undefined },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
    enabled: isAuthenticated && Boolean(user?.id),
  });

  const savedQuery = useInfiniteQuery({
    queryKey: [accountScope, 'savedPins'],
    queryFn: ({ pageParam, signal }) =>
      api.getSavedPins({ limit: 20, cursor: pageParam || undefined }, signal),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
    enabled: isAuthenticated && activeSegment === 'saved',
  });

  const createdQuery = useInfiniteQuery({
    queryKey: [accountScope, 'userPins', user?.id],
    queryFn: ({ pageParam, signal }) =>
      api.getUserPins(
        user.id,
        { limit: 20, cursor: pageParam || undefined },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
    enabled: isAuthenticated && Boolean(user?.id) && activeSegment === 'created',
  });

  const handleLogout = () => {
    Alert.alert('Sign out', 'Are you sure you want to sign out of Folio?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await logout();
        },
      },
    ]);
  };

  const handleRefresh = async () => {
    await refreshMe();
    boardsQuery.refetch();
    if (activeSegment === 'saved') savedQuery.refetch();
    if (activeSegment === 'created') createdQuery.refetch();
  };

  if (isRestoring) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <View style={styles.centered}>
          <StatePanel
            loading
            title="Restoring your session"
            message="Checking your Folio account securely..."
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <ScrollView
          contentContainerStyle={styles.guestContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Guest Header Container */}
          <View style={styles.guestHeader}>
            <Text style={styles.guestTitle}>Profile</Text>
            <Text style={styles.guestSubtitle}>
              Save visual inspiration into private or public boards, publish your own
              photographs, and track Creator Studio milestones.
            </Text>
          </View>
          {/* End Guest Header Container */}

          {/* Session Notice Banner */}
          {sessionNotice ? (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>{sessionNotice}</Text>
              <Pressable onPress={clearSessionNotice}>
                <Lucide name="x" size={16} color={COLORS.ink} />
              </Pressable>
            </View>
          ) : null}
          {/* End Session Notice Banner */}

          {/* Guest Invitation Card */}
          <StatePanel
            compact
            icon="bookmark"
            title="Your visual collection awaits"
            message="Sign in to restore your saved boards or create a free account in seconds."
            actionLabel="Sign in"
            onAction={() => router.push('/auth/login')}
            secondaryLabel="Create account"
            onSecondaryAction={() => router.push('/auth/register')}
          />
          {/* End Guest Invitation Card */}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const dedupePages = (pages = []) => {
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
  };

  const boards = useMemo(
    () => dedupePages(boardsQuery.data?.pages),
    [boardsQuery.data]
  );
  const savedPins = useMemo(
    () => dedupePages(savedQuery.data?.pages),
    [savedQuery.data]
  );
  const createdPins = useMemo(
    () => dedupePages(createdQuery.data?.pages),
    [createdQuery.data]
  );

  const activeQuery =
    activeSegment === 'boards'
      ? boardsQuery
      : activeSegment === 'saved'
        ? savedQuery
        : createdQuery;

  const activeData =
    activeSegment === 'boards'
      ? boards
      : activeSegment === 'saved'
        ? savedPins
        : createdPins;

  const isRefreshing =
    (boardsQuery.isRefetching && !boardsQuery.isFetchingNextPage) ||
    (savedQuery.isRefetching && !savedQuery.isFetchingNextPage) ||
    (createdQuery.isRefetching && !createdQuery.isFetchingNextPage);

  const handleEndReached = () => {
    if (
      activeQuery.hasNextPage &&
      !activeQuery.isFetchingNextPage &&
      !activeQuery.isFetchNextPageError
    ) {
      activeQuery.fetchNextPage();
    }
  };

  const renderFooter = () => {
    if (activeQuery.isFetchingNextPage) {
      return (
        <View style={styles.footer}>
          <ActivityIndicator size="small" color={COLORS.ink} />
        </View>
      );
    }
    if (activeQuery.isFetchNextPageError) {
      return (
        <View style={styles.footer}>
          <Text style={styles.footerText}>Could not load more items.</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.retryPill}
            onPress={() => activeQuery.fetchNextPage()}
          >
            <Text style={styles.retryPillText}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    return null;
  };

  const renderHeader = () => (
    <View style={styles.headerWrapper}>
      {/* Cover & Avatar Container */}
      <View>
        <View style={[styles.cover, { height: 140 + top }]}>
          {user.coverUrl ? (
            <Image
              source={{ uri: user.coverUrl }}
              style={styles.coverImage}
              contentFit="cover"
              transition={140}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.coverPlaceholder} />
          )}
        </View>

        <View style={styles.avatar}>
          {user.avatarUrl ? (
            <Image
              source={{ uri: user.avatarUrl }}
              style={styles.avatarImage}
              contentFit="cover"
              transition={140}
              cachePolicy="memory-disk"
            />
          ) : (
            <Lucide name="user-round" size={30} color={COLORS.ink} />
          )}
        </View>
      </View>
      {/* End Cover & Avatar Container */}

      {/* Profile Info Container */}
      <View style={styles.profileInfo}>
        <Text style={styles.name}>{user.displayName}</Text>
        <Text style={styles.handle}>@{user.username}</Text>
        {user.bio ? <Text style={styles.bio}>{user.bio}</Text> : null}

        <View style={styles.actionButtons}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            style={styles.actionPill}
            onPress={() => router.push('/profile/edit')}
          >
            <Lucide name="pencil" size={15} color={COLORS.ink} />
            <Text style={styles.actionPillText}>Edit profile</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Creator Studio"
            style={styles.studioPill}
            onPress={() => router.push('/creator')}
          >
            <Lucide name="sparkles" size={15} color={COLORS.surface} />
            <Text style={styles.studioPillText}>Creator Studio</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            style={styles.iconPill}
            onPress={handleLogout}
          >
            <Lucide name="log-out" size={16} color={COLORS.ink} />
          </Pressable>
        </View>
      </View>
      {/* End Profile Info Container */}

      {/* Segment Bar Container */}
      <View style={styles.segmentRow}>
        {SEGMENTS.map((seg) => {
          const active = activeSegment === seg.key;
          return (
            <Pressable
              key={seg.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              onPress={() => setActiveSegment(seg.key)}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  active && styles.segmentLabelActive,
                ]}
              >
                {seg.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {/* End Segment Bar Container */}

      {/* Boards Sub-header */}
      {activeSegment === 'boards' ? (
        <View style={styles.boardsHeader}>
          <Text style={styles.sectionTitle}>
            {boardsQuery.hasNextPage
              ? `${boards.length}+ boards`
              : `${boards.length} ${boards.length === 1 ? 'board' : 'boards'}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Create new board"
            style={styles.newBoardBtn}
            onPress={() => router.push('/board/create')}
          >
            <Lucide name="plus" size={16} color={COLORS.surface} />
            <Text style={styles.newBoardText}>New board</Text>
          </Pressable>
        </View>
      ) : null}
      {/* End Boards Sub-header */}
    </View>
  );

  const renderEmpty = () => {
    if (activeSegment === 'boards') {
      if (boardsQuery.isLoading) {
        return <StatePanel loading title="Loading boards" />;
      }
      if (boardsQuery.isError) {
        return (
          <StatePanel
            icon="wifi-off"
            title="Could not load boards"
            actionLabel="Retry"
            onAction={() => boardsQuery.refetch()}
          />
        );
      }
      return (
        <StatePanel
          icon="folder-plus"
          title="No boards yet"
          message="Create your first board to organize visual inspiration."
          actionLabel="Create board"
          onAction={() => router.push('/board/create')}
        />
      );
    }

    if (activeSegment === 'saved') {
      if (savedQuery.isLoading) {
        return <StatePanel loading title="Loading saved pins" />;
      }
      if (savedQuery.isError) {
        return (
          <StatePanel
            icon="wifi-off"
            title="Could not load saved pins"
            actionLabel="Retry"
            onAction={() => savedQuery.refetch()}
          />
        );
      }
      return (
        <StatePanel
          icon="bookmark"
          title="No saved pins yet"
          message="Explore the Home feed and save photographs you love."
          actionLabel="Explore Home"
          onAction={() => router.push('/')}
        />
      );
    }

    if (createdQuery.isLoading) {
      return <StatePanel loading title="Loading your posts" />;
    }
    if (createdQuery.isError) {
      return (
        <StatePanel
          icon="wifi-off"
          title="Could not load your posts"
          actionLabel="Retry"
          onAction={() => createdQuery.refetch()}
        />
      );
    }
    return (
      <StatePanel
        icon="camera"
        title="No published photographs yet"
        message="Share your first original photograph on Folio."
        actionLabel="Create post"
        onAction={() => router.push('/(tabs)/add')}
      />
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      {/* Virtualized Profile Collection */}
      <FlashList
        key={activeSegment}
        data={activeData}
        masonry={activeSegment !== 'boards'}
        numColumns={2}
        drawDistance={500}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={renderFooter}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={COLORS.ink}
          />
        }
        renderItem={({ item, index }) => (
          <View
            style={
              index % 2 === 0 ? styles.leftColumnItem : styles.rightColumnItem
            }
          >
            {activeSegment === 'boards' ? (
              <View style={styles.boardItemWrap}>
                <BoardCard
                  board={item}
                  showPrivacyLock
                  onPress={(b) =>
                    router.push({ pathname: '/board/[id]', params: { id: b.id } })
                  }
                />
              </View>
            ) : (
              <PinCard
                pin={item}
                onPress={(pin) =>
                  router.push({ pathname: '/pin/[id]', params: { id: pin.id } })
                }
              />
            )}
          </View>
        )}
      />
      {/* End Virtualized Profile Collection */}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
  },
  guestContent: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  guestHeader: {
    gap: SPACING.xs,
  },
  guestTitle: {
    fontFamily: FONTS.serif,
    fontSize: 40,
    lineHeight: 45,
    color: COLORS.ink,
  },
  guestSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.muted,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.md,
    borderRadius: RADII.image,
    backgroundColor: COLORS.warm,
    gap: SPACING.sm,
  },
  noticeText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.ink,
  },
  listContent: {
    paddingBottom: SPACING.xxl,
  },
  headerWrapper: {
    marginBottom: SPACING.md,
  },
  cover: {
    width: '100%',
    backgroundColor: COLORS.subtle,
    overflow: 'hidden',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverPlaceholder: {
    flex: 1,
    backgroundColor: COLORS.warm,
  },
  avatar: {
    width: 80,
    height: 80,
    marginTop: -40,
    marginLeft: SPACING.lg,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.subtle,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  profileInfo: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.sm,
    gap: SPACING.xs,
  },
  name: {
    fontFamily: FONTS.serif,
    fontSize: 35,
    lineHeight: 40,
    color: COLORS.ink,
  },
  handle: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.muted,
  },
  bio: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.ink,
    marginTop: SPACING.xs,
  },
  actionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    gap: SPACING.xs,
  },
  actionPillText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.ink,
  },
  studioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    gap: SPACING.xs,
  },
  studioPillText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.surface,
  },
  iconPill: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentRow: {
    flexDirection: 'row',
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.lg,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.divider,
    gap: SPACING.sm,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: COLORS.ink,
  },
  segmentLabel: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.ink,
  },
  segmentLabelActive: {
    color: COLORS.surface,
  },
  boardsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.ink,
  },
  newBoardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    gap: SPACING.xs,
  },
  newBoardText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.surface,
  },
  leftColumnItem: {
    paddingLeft: SPACING.lg,
    paddingRight: SPACING.xs,
  },
  rightColumnItem: {
    paddingLeft: SPACING.xs,
    paddingRight: SPACING.lg,
  },
  boardItemWrap: {
    marginBottom: SPACING.md,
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

export default Profile;
