import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { FlashList } from '@shopify/flash-list';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { createPrefetchScheduler } from '../../utils/prefetchScheduler';
import PinCard from '../../components/PinCard';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const FEATURED_TOPICS = [
  {
    title: 'Night Photography',
    slug: 'night-photography',
    image: require('../../../assets/search/optimized/night-photography.webp'),
  },
  {
    title: 'Studio Objects',
    slug: 'studio-objects',
    image: require('../../../assets/search/optimized/studio-objects.webp'),
  },
  {
    title: 'Everyday Style',
    slug: 'everyday-style',
    image: require('../../../assets/search/optimized/everyday-style.webp'),
  },
];

const TopicCard = ({ title, image, onPress }) => {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Browse ${title}`}
      style={styles.topicCard}
      onPress={onPress}
    >
      {/* Topic Image */}
      <Image
        source={image}
        style={styles.topicImage}
        contentFit="cover"
        cachePolicy="memory-disk"
      />
      <View style={[styles.topicImage, styles.topicShade]} />
      {/* End Topic Image */}

      {/* Topic Title */}
      <Text style={styles.topicTitle}>{title}</Text>
      {/* End Topic Title */}
    </Pressable>
  );
};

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

const Search = () => {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { accountScope } = useAuth();

  const [queryText, setQueryText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(null);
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
  const resultsRef = useRef([]);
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
  }, [debouncedQuery, selectedCategory?.id]);

  useEffect(() => {
    if (params.q && typeof params.q === 'string') {
      setQueryText(params.q);
      setDebouncedQuery(params.q.trim());
    }
  }, [params.q]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(queryText.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [queryText]);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
    staleTime: 5 * 60_000,
  });

  const categories = categoriesQuery.data?.data || [];
  const isSearching = Boolean(debouncedQuery || selectedCategory);

  const searchQuery = useInfiniteQuery({
    queryKey: [
      accountScope,
      'search',
      debouncedQuery,
      selectedCategory?.id || 'all',
    ],
    queryFn: ({ pageParam, signal }) =>
      api.searchPins(
        {
          q: debouncedQuery || undefined,
          categoryId: selectedCategory?.id || undefined,
          limit: 20,
          cursor: pageParam || undefined,
        },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
  });

  const results = useMemo(() => {
    const pages = searchQuery.data?.pages || [];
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
    resultsRef.current = list;
    return list;
  }, [searchQuery.data]);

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
    const upcoming = resultsRef.current.slice(maxIdx + 1, maxIdx + 5);
    const urls = upcoming
      .map((item) => item?.images?.[0]?.thumbnailUrl)
      .filter(Boolean);
    if (urls.length > 0) {
      schedulerRef.current?.enqueue(urls);
    }
  }, []);

  const handleSelectTopic = (topic) => {
    const matchedCategory = categories.find((c) => c.slug === topic.slug);
    if (matchedCategory) {
      setSelectedCategory(matchedCategory);
    } else {
      setQueryText(topic.title);
      setDebouncedQuery(topic.title);
    }
  };

  const handleClear = () => {
    setQueryText('');
    setDebouncedQuery('');
    setSelectedCategory(null);
  };

  const renderHeader = () => (
    <View style={styles.headerBlock}>
      {/* Title Container */}
      <Text style={styles.title}>Search</Text>
      {/* End Title Container */}

      {/* Search Field Container */}
      <View style={styles.searchField}>
        <Lucide name="search" size={20} color={COLORS.muted} />
        <TextInput
          accessibilityLabel="Search Folio"
          value={queryText}
          onChangeText={setQueryText}
          placeholder="Search titles, tags, or topics..."
          placeholderTextColor={COLORS.muted}
          returnKeyType="search"
          autoCorrect={false}
          style={styles.searchInput}
          underlineColorAndroid="transparent"
        />
        {queryText.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search text"
            style={styles.clearBtn}
            onPress={() => {
              setQueryText('');
              setDebouncedQuery('');
            }}
          >
            <Lucide name="x" size={18} color={COLORS.muted} />
          </Pressable>
        ) : null}
      </View>
      {/* End Search Field Container */}

      {/* Active Topic Filter Pill */}
      {selectedCategory ? (
        <View style={styles.activeFilterRow}>
          <View style={styles.activeFilterPill}>
            <Text style={styles.activeFilterText}>{selectedCategory.name}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Clear ${selectedCategory.name} filter`}
              onPress={() => setSelectedCategory(null)}
            >
              <Lucide name="x" size={14} color={COLORS.surface} />
            </Pressable>
          </View>
        </View>
      ) : null}
      {/* End Active Topic Filter Pill */}

      {/* Browse Topics Discovery Mosaic */}
      {!isSearching ? (
        <View style={styles.topicsSection}>
          <Text style={styles.sectionTitle}>Browse topics</Text>

          <View style={styles.wideTopic}>
            <TopicCard
              title={FEATURED_TOPICS[0].title}
              image={FEATURED_TOPICS[0].image}
              onPress={() => handleSelectTopic(FEATURED_TOPICS[0])}
            />
          </View>

          <View style={styles.smallTopics}>
            <TopicCard
              title={FEATURED_TOPICS[1].title}
              image={FEATURED_TOPICS[1].image}
              onPress={() => handleSelectTopic(FEATURED_TOPICS[1])}
            />
            <TopicCard
              title={FEATURED_TOPICS[2].title}
              image={FEATURED_TOPICS[2].image}
              onPress={() => handleSelectTopic(FEATURED_TOPICS[2])}
            />
          </View>

          <Text style={[styles.sectionTitle, styles.exploreHeading]}>
            Pins to explore
          </Text>
        </View>
      ) : (
        <View style={styles.resultsHeader}>
          <Text style={styles.sectionTitle}>
            {debouncedQuery
              ? `Results for "${debouncedQuery}"`
              : selectedCategory?.name || 'Results'}
          </Text>
          {searchQuery.isFetching && !searchQuery.isFetchingNextPage ? (
            <ActivityIndicator size="small" color={COLORS.ink} />
          ) : null}
        </View>
      )}
      {/* End Browse Topics Discovery Mosaic */}
    </View>
  );

  const renderEmpty = () => {
    if (searchQuery.isLoading) {
      return <StatePanel loading title="Searching Folio" />;
    }
    if (searchQuery.isError) {
      return (
        <StatePanel
          icon="wifi-off"
          title="Search failed"
          message={searchQuery.error?.message || 'Check your connection and retry.'}
          actionLabel="Try again"
          onAction={() => searchQuery.refetch()}
        />
      );
    }
    return (
      <StatePanel
        icon="search-x"
        title="No matching photographs"
        message="Try a broader keyword or browse our curated topics."
        actionLabel="Clear search"
        onAction={handleClear}
      />
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Search Results Masonry */}
      <FlashList
        data={results}
        masonry
        numColumns={2}
        drawDistance={500}
        keyExtractor={(item) => item.id}
        viewabilityConfig={viewabilityConfigRef.current}
        onViewableItemsChanged={handleViewableItemsChanged}
        ListHeaderComponent={renderHeader()}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={
          searchQuery.isFetchingNextPage ? (
            <View style={styles.footer}>
              <ActivityIndicator size="small" color={COLORS.ink} />
            </View>
          ) : searchQuery.isFetchNextPageError ? (
            <View style={styles.footer}>
              <Text style={styles.footerText}>Could not load more results.</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.retryPill}
                onPress={() => searchQuery.fetchNextPage()}
              >
                <Text style={styles.retryPillText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.footerSpacer} />
          )
        }
        onEndReached={() => {
          if (
            searchQuery.hasNextPage &&
            !searchQuery.isFetchingNextPage &&
            !searchQuery.isFetchNextPageError
          ) {
            searchQuery.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={searchQuery.isRefetching && !searchQuery.isFetchingNextPage}
            onRefresh={() => searchQuery.refetch()}
            tintColor={COLORS.ink}
          />
        }
        renderItem={({ item, index }) => (
          <View
            style={
              index % 2 === 0 ? styles.leftColumnItem : styles.rightColumnItem
            }
          >
            <PinCard
              pin={item}
              onPress={(pin) =>
                router.push({ pathname: '/pin/[id]', params: { id: pin.id } })
              }
            />
          </View>
        )}
      />
      {/* End Search Results Masonry */}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  headerBlock: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
    gap: SPACING.md,
  },
  title: {
    fontFamily: FONTS.serif,
    fontSize: 40,
    lineHeight: 45,
    color: COLORS.ink,
  },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    paddingHorizontal: SPACING.md,
    gap: SPACING.sm,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 0,
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  clearBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
  },
  activeFilterText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.surface,
  },
  topicsSection: {
    gap: SPACING.sm,
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: COLORS.ink,
  },
  exploreHeading: {
    marginTop: SPACING.sm,
  },
  wideTopic: {
    height: 140,
  },
  smallTopics: {
    height: 95,
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  topicCard: {
    flex: 1,
    justifyContent: 'flex-end',
    borderRadius: RADII.image,
    overflow: 'hidden',
    backgroundColor: COLORS.subtle,
  },
  topicImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  topicShade: {
    backgroundColor: COLORS.scrim,
  },
  topicTitle: {
    marginHorizontal: SPACING.sm,
    marginBottom: SPACING.sm,
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    height: SPACING.lg,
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

export default Search;
