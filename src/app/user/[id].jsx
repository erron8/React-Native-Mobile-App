import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { FlashList } from '@shopify/flash-list';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import PinCard from '../../components/PinCard';
import BoardCard from '../../components/BoardCard';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const PublicCreatorScreen = () => {
  const { id } = useLocalSearchParams();
  const targetUserId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const { user, accountScope } = useAuth();
  const [segment, setSegment] = useState('created');

  useEffect(() => {
    if (user && targetUserId === user.id) {
      router.replace('/(tabs)/profile');
    }
  }, [user, targetUserId, router]);

  const userQuery = useQuery({
    queryKey: ['publicUser', targetUserId],
    queryFn: ({ signal }) => api.getUser(targetUserId, signal),
    enabled: Boolean(targetUserId),
  });

  const pinsQuery = useInfiniteQuery({
    queryKey: [accountScope, 'userPins', targetUserId],
    queryFn: ({ pageParam, signal }) =>
      api.getUserPins(
        targetUserId,
        { limit: 20, cursor: pageParam || undefined },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
    enabled: Boolean(targetUserId) && segment === 'created',
  });

  const boardsQuery = useInfiniteQuery({
    queryKey: [accountScope, 'userBoards', targetUserId],
    queryFn: ({ pageParam, signal }) =>
      api.getUserBoards(
        targetUserId,
        { limit: 20, cursor: pageParam || undefined },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
    enabled: Boolean(targetUserId) && segment === 'boards',
  });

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

  const creator = userQuery.data?.data || null;
  const pins = useMemo(() => dedupePages(pinsQuery.data?.pages), [pinsQuery.data]);
  const boards = useMemo(() => dedupePages(boardsQuery.data?.pages), [boardsQuery.data]);
  const activeQuery = segment === 'created' ? pinsQuery : boardsQuery;
  const activeData = segment === 'created' ? pins : boards;

  const handleEndReached = () => {
    if (
      activeQuery.hasNextPage &&
      !activeQuery.isFetchingNextPage &&
      !activeQuery.isFetchNextPageError
    ) {
      activeQuery.fetchNextPage();
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: creator?.displayName || 'Creator' }} />

      {userQuery.isLoading ? (
        <View style={styles.centered}>
          <StatePanel loading title="Loading creator profile" />
        </View>
      ) : userQuery.isError || !creator ? (
        <View style={styles.centered}>
          <StatePanel
            icon="user-x"
            title="Creator not found"
            message="This profile is unavailable."
            actionLabel="Go back"
            onAction={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        </View>
      ) : (
        /* Virtualized Public Creator Feed */
        <FlashList
          key={segment}
          data={activeData}
          masonry={segment === 'created'}
          numColumns={2}
          drawDistance={500}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.headerBlock}>
              {/* Public Cover & Avatar */}
              <View>
                <View style={styles.cover}>
                  {creator.coverUrl ? (
                    <Image
                      source={{ uri: creator.coverUrl }}
                      style={styles.fullImg}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.coverPlaceholder} />
                  )}
                </View>
                <View style={styles.avatar}>
                  {creator.avatarUrl ? (
                    <Image
                      source={{ uri: creator.avatarUrl }}
                      style={styles.fullImg}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <Lucide name="user-round" size={30} color={COLORS.ink} />
                  )}
                </View>
              </View>
              {/* End Public Cover & Avatar */}

              {/* Creator Identity */}
              <View style={styles.info}>
                <Text style={styles.name}>{creator.displayName}</Text>
                <Text style={styles.handle}>@{creator.username}</Text>
                {creator.bio ? <Text style={styles.bio}>{creator.bio}</Text> : null}
              </View>
              {/* End Creator Identity */}

              {/* Public Segments */}
              <View style={styles.segmentRow}>
                <Pressable
                  style={[styles.segBtn, segment === 'created' && styles.segBtnActive]}
                  onPress={() => setSegment('created')}
                >
                  <Text
                    style={[
                      styles.segText,
                      segment === 'created' && styles.segTextActive,
                    ]}
                  >
                    Created
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.segBtn, segment === 'boards' && styles.segBtnActive]}
                  onPress={() => setSegment('boards')}
                >
                  <Text
                    style={[
                      styles.segText,
                      segment === 'boards' && styles.segTextActive,
                    ]}
                  >
                    Public boards
                  </Text>
                </Pressable>
              </View>
              {/* End Public Segments */}
            </View>
          }
          ListEmptyComponent={
            segment === 'created' ? (
              pinsQuery.isLoading ? (
                <StatePanel loading title="Loading photographs" />
              ) : pinsQuery.isError ? (
                <StatePanel
                  icon="wifi-off"
                  title="Could not load photographs"
                  actionLabel="Retry"
                  onAction={() => pinsQuery.refetch()}
                />
              ) : (
                <StatePanel icon="image" title="No published pins yet" />
              )
            ) : boardsQuery.isLoading ? (
              <StatePanel loading title="Loading public boards" />
            ) : boardsQuery.isError ? (
              <StatePanel
                icon="wifi-off"
                title="Could not load public boards"
                actionLabel="Retry"
                onAction={() => boardsQuery.refetch()}
              />
            ) : (
              <StatePanel icon="folder" title="No public boards" />
            )
          }
          ListFooterComponent={
            activeQuery.isFetchingNextPage ? (
              <View style={styles.footer}>
                <ActivityIndicator size="small" color={COLORS.ink} />
              </View>
            ) : activeQuery.isFetchNextPageError ? (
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
            ) : null
          }
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={
                activeQuery.isRefetching && !activeQuery.isFetchingNextPage
              }
              onRefresh={() => {
                userQuery.refetch();
                activeQuery.refetch();
              }}
              tintColor={COLORS.ink}
            />
          }
          renderItem={({ item, index }) => (
            <View
              style={
                index % 2 === 0 ? styles.leftColumnItem : styles.rightColumnItem
              }
            >
              {segment === 'created' ? (
                <PinCard
                  pin={item}
                  onPress={(p) =>
                    router.push({ pathname: '/pin/[id]', params: { id: p.id } })
                  }
                />
              ) : (
                <View style={styles.boardItemWrap}>
                  <BoardCard
                    board={item}
                    onPress={(b) =>
                      router.push({ pathname: '/board/[id]', params: { id: b.id } })
                    }
                  />
                </View>
              )}
            </View>
          )}
        />
        /* End Virtualized Public Creator Feed */
      )}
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
  listContent: {
    paddingBottom: SPACING.xxl,
  },
  headerBlock: {
    marginBottom: SPACING.md,
  },
  cover: {
    width: '100%',
    height: 140,
    backgroundColor: COLORS.subtle,
    overflow: 'hidden',
  },
  coverPlaceholder: {
    flex: 1,
    backgroundColor: COLORS.warm,
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  avatar: {
    width: 80,
    height: 80,
    marginTop: -40,
    marginLeft: SPACING.lg,
    borderRadius: 40,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  info: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.sm,
    gap: SPACING.xs,
  },
  name: {
    fontFamily: FONTS.serif,
    fontSize: 32,
    lineHeight: 38,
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
  segBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: COLORS.ink,
  },
  segText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.ink,
  },
  segTextActive: {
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

export default PublicCreatorScreen;
