import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { createPrefetchScheduler } from '../../utils/prefetchScheduler';
import PinCard from '../../components/PinCard';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const folioLogo = require('../../../assets/folio-logo.webp');

const isConstrainedConnection = () => {
  const conn =
    typeof navigator !== 'undefined' ? navigator?.connection : null;
  if (!conn) return false;
  return Boolean(
    conn.saveData ||
      conn.effectiveType === '2g' ||
      conn.effectiveType === 'slow-2g'
  );
};

const Home = () => {
  const router = useRouter();
  const { user, accountScope, restoreError, restoreSession } = useAuth();
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const isFocusedRef = useRef(true);
  const schedulerRef = useRef(null);
  if (!schedulerRef.current) {
    schedulerRef.current = createPrefetchScheduler({
      prefetchFn: (url) => Image.prefetch([url], 'memory-disk'),
      maxConcurrent: 2,
      maxCached: 150,
      maxQueue: 4,
      isConstrained: () => !isFocusedRef.current || isConstrainedConnection(),
    });
  }
  const pinsRef = useRef([]);
  const viewabilityConfigRef = useRef({ itemVisiblePercentThreshold: 20 });

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      return () => {
        isFocusedRef.current = false;
        schedulerRef.current?.reset();
      };
    }, [])
  );

  useEffect(() => {
    schedulerRef.current?.reset({ clearCompleted: true });
  }, [accountScope]);

  useEffect(() => {
    schedulerRef.current?.reset();
  }, [selectedCategoryId]);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
    staleTime: 5 * 60_000,
  });

  const feedQuery = useInfiniteQuery({
    queryKey: [accountScope, 'feed', selectedCategoryId || 'all'],
    queryFn: ({ pageParam, signal }) =>
      api.getFeed(
        {
          categoryId: selectedCategoryId || undefined,
          limit: 20,
          cursor: pageParam || undefined,
        },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
  });

  const categories = useMemo(
    () => [
      { id: null, name: 'For you' },
      ...(categoriesQuery.data?.data || []),
    ],
    [categoriesQuery.data]
  );

  const pins = useMemo(() => {
    const pages = feedQuery.data?.pages || [];
    const seen = new Set();
    const list = [];
    for (const page of pages) {
      for (const pin of page?.data || []) {
        if (!seen.has(pin.id)) {
          seen.add(pin.id);
          list.push(pin);
        }
      }
    }
    pinsRef.current = list;
    return list;
  }, [feedQuery.data]);

  // Bounded lookahead prefetching: at most 2 concurrent upcoming feed thumbnails
  const handleViewableItemsChanged = useCallback(({ viewableItems }) => {
    if (!isFocusedRef.current || !viewableItems || viewableItems.length === 0) {
      return;
    }
    let maxIdx = -1;
    for (const entry of viewableItems) {
      if (typeof entry.index === 'number' && entry.index > maxIdx) {
        maxIdx = entry.index;
      }
    }
    if (maxIdx < 0) return;
    const upcoming = pinsRef.current.slice(maxIdx + 1, maxIdx + 5);
    const urlsToPrefetch = upcoming
      .map((item) => item?.images?.[0]?.thumbnailUrl)
      .filter(Boolean);
    if (urlsToPrefetch.length > 0) {
      schedulerRef.current?.enqueue(urlsToPrefetch);
    }
  }, []);

  const handleOpenPin = (pin) => {
    router.push({
      pathname: '/pin/[id]',
      params: { id: pin.id },
    });
  };

  const handleEndReached = () => {
    if (
      feedQuery.hasNextPage &&
      !feedQuery.isFetchingNextPage &&
      !feedQuery.isFetchNextPageError
    ) {
      feedQuery.fetchNextPage();
    }
  };

  const headerElement = useMemo(
    () => (
      <View style={styles.listHeader}>
        {/* Brand Header Container */}
        <View style={styles.header}>
          <View style={styles.logoFrame}>
            <Image
              source={folioLogo}
              style={styles.logoImage}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          </View>

          <View style={styles.profileText}>
            <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
              {user ? user.displayName : 'Folio'}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {user ? `@${user.username}` : 'Visual discovery & collections'}
            </Text>
          </View>
        </View>
        {/* End Brand Header Container */}

        {/* Session Recovery Notice */}
        {restoreError ? (
          <View style={styles.noticeBanner}>
            <Text style={styles.noticeText}>{restoreError}</Text>
            <Pressable
              accessibilityRole="button"
              style={styles.noticeButton}
              onPress={restoreSession}
            >
              <Text style={styles.noticeButtonText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}
        {/* End Session Recovery Notice */}

        {/* Category Container */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryRow}
        >
          {categories.map((category) => {
            const isSelected = selectedCategoryId === category.id;
            return (
              <Pressable
                key={category.id || 'for-you'}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={[styles.chip, isSelected && styles.selectedChip]}
                onPress={() => setSelectedCategoryId(category.id)}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.chipLabel, isSelected && styles.selectedChipLabel]}
                >
                  {category.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {/* End Category Container */}
      </View>
    ),
    [user, restoreError, restoreSession, categories, selectedCategoryId]
  );

  const renderFooter = () => {
    if (feedQuery.isFetchingNextPage) {
      return (
        <View style={styles.footer}>
          <ActivityIndicator size="small" color={COLORS.ink} />
        </View>
      );
    }
    if (feedQuery.isFetchNextPageError) {
      return (
        <View style={styles.footer}>
          <Text style={styles.footerText}>Could not load more pins.</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.retryPill}
            onPress={() => feedQuery.fetchNextPage()}
          >
            <Text style={styles.retryPillText}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    if (pins.length > 0 && !feedQuery.hasNextPage) {
      return (
        <View style={styles.footer}>
          <Text style={styles.footerText}>You are all caught up.</Text>
        </View>
      );
    }
    return <View style={styles.footerSpacer} />;
  };

  const renderEmpty = () => {
    if (feedQuery.isLoading) {
      return (
        <StatePanel
          loading
          title="Loading inspiration"
          message="Fetching the latest photographs from Folio."
        />
      );
    }

    if (feedQuery.isError) {
      return (
        <StatePanel
          icon="wifi-off"
          title="Unable to load feed"
          message={
            feedQuery.error?.message ||
            'Check your local server and Wi-Fi connection, then try again.'
          }
          actionLabel="Try again"
          onAction={() => feedQuery.refetch()}
        />
      );
    }

    return (
      <StatePanel
        icon="image"
        title="No pins in this topic yet"
        message="Explore all topics or publish the first photograph here."
        actionLabel={selectedCategoryId ? 'Show For you' : 'Refresh'}
        onAction={() => {
          if (selectedCategoryId) {
            setSelectedCategoryId(null);
          } else {
            feedQuery.refetch();
          }
        }}
      />
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Masonry Feed Container */}
      <FlashList
        data={pins}
        masonry
        numColumns={2}
        drawDistance={500}
        keyExtractor={(item) => item.id}
        viewabilityConfig={viewabilityConfigRef.current}
        onViewableItemsChanged={handleViewableItemsChanged}
        ListHeaderComponent={headerElement}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={renderFooter()}
        contentContainerStyle={styles.listContent}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={feedQuery.isRefetching && !feedQuery.isFetchingNextPage}
            onRefresh={() => {
              categoriesQuery.refetch();
              feedQuery.refetch();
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
            <PinCard pin={item} onPress={handleOpenPin} />
          </View>
        )}
      />
      {/* End Masonry Feed Container */}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  listContent: {
    paddingBottom: SPACING.lg,
  },
  listHeader: {
    marginBottom: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: SPACING.md,
    paddingHorizontal: SPACING.lg,
    gap: SPACING.md,
  },
  logoFrame: {
    width: 55,
    height: 55,
    borderRadius: 15,
    backgroundColor: COLORS.warm,
    borderWidth: 1,
    borderColor: COLORS.divider,
    overflow: 'hidden',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  profileText: {
    flex: 1,
  },
  title: {
    fontFamily: FONTS.serif,
    color: COLORS.ink,
    fontSize: 35,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontFamily: FONTS.medium,
    color: COLORS.muted,
    fontSize: 15,
    lineHeight: 20,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.image,
    backgroundColor: COLORS.warm,
    gap: SPACING.sm,
  },
  noticeText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.ink,
  },
  noticeButton: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
  },
  noticeButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.surface,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    gap: SPACING.sm,
  },
  chip: {
    flexShrink: 0,
    minHeight: 40,
    paddingHorizontal: 18,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedChip: {
    backgroundColor: COLORS.ink,
  },
  chipLabel: {
    fontFamily: FONTS.medium,
    color: COLORS.ink,
    fontSize: 15,
    lineHeight: 20,
    includeFontPadding: false,
  },
  selectedChipLabel: {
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
  footer: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  footerSpacer: {
    height: SPACING.md,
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

export default Home;
