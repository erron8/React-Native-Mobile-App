import { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING, formatIdr } from '../../constants/theme';

const CreatorRewardsScreen = () => {
  const { accountScope } = useAuth();

  const rewardsQuery = useInfiniteQuery({
    queryKey: [accountScope, 'creatorRewards'],
    queryFn: ({ pageParam, signal }) =>
      api.getCreatorRewards(
        { limit: 30, cursor: pageParam || undefined },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
  });

  const rewards = useMemo(() => {
    const pages = rewardsQuery.data?.pages || [];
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
  }, [rewardsQuery.data]);

  const handleEndReached = () => {
    if (
      rewardsQuery.hasNextPage &&
      !rewardsQuery.isFetchingNextPage &&
      !rewardsQuery.isFetchNextPageError
    ) {
      rewardsQuery.fetchNextPage();
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      {/* Virtualized Reward Ledger */}
      <FlashList
        data={rewards}
        keyExtractor={(grant) => grant.id}
        drawDistance={500}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={
              rewardsQuery.isRefetching && !rewardsQuery.isFetchingNextPage
            }
            onRefresh={() => rewardsQuery.refetch()}
            tintColor={COLORS.ink}
          />
        }
        ListHeaderComponent={
          /* Simulation Note */
          <View style={styles.noteBox}>
            <Text style={styles.noteTitle}>Estimated earnings · Simulation</Text>
            <Text style={styles.noteText}>
              Each milestone record preserves the historical simulated rate in IDR at the time it was granted. No real payouts or withdrawals are processed.
            </Text>
          </View>
          /* End Simulation Note */
        }
        ListEmptyComponent={
          rewardsQuery.isLoading ? (
            <StatePanel compact loading title="Loading reward history" />
          ) : rewardsQuery.isError ? (
            <StatePanel
              compact
              icon="wifi-off"
              title="Could not load reward history"
              actionLabel="Retry"
              onAction={() => rewardsQuery.refetch()}
            />
          ) : (
            <StatePanel
              compact
              icon="award"
              title="No simulated milestones yet"
              message="Reach 1,000 qualified views on an original photograph to unlock your first simulated milestone reward."
            />
          )
        }
        ListFooterComponent={
          rewardsQuery.isFetchingNextPage ? (
            <View style={styles.footer}>
              <ActivityIndicator size="small" color={COLORS.ink} />
            </View>
          ) : rewardsQuery.isFetchNextPageError ? (
            <View style={styles.footer}>
              <Text style={styles.footerText}>Could not load more rewards.</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.retryPill}
                onPress={() => rewardsQuery.fetchNextPage()}
              >
                <Text style={styles.retryPillText}>Retry</Text>
              </Pressable>
            </View>
          ) : null
        }
        renderItem={({ item: grant }) => (
          <View style={styles.grantRow}>
            <View style={styles.grantMain}>
              <Text style={styles.grantTitle}>
                {grant.pinTitle}
                {grant.pinArchived ? ' (Archived)' : ''}
              </Text>
              <Text style={styles.grantSub}>
                Milestone #{grant.milestoneNo} · Historical rate{' '}
                {formatIdr(grant.rateIdr)}
              </Text>
              <Text style={styles.grantDate}>
                {new Date(grant.awardedAt).toLocaleString()}
              </Text>
            </View>
            <Text style={styles.grantAmount}>{formatIdr(grant.amountIdr)}</Text>
          </View>
        )}
      />
      {/* End Virtualized Reward Ledger */}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  content: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  noteBox: {
    padding: SPACING.md,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    gap: 4,
    marginBottom: SPACING.md,
  },
  noteTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.ink,
  },
  noteText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.muted,
  },
  grantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
    gap: SPACING.md,
  },
  grantMain: {
    flex: 1,
    gap: 3,
  },
  grantTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  grantSub: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  grantDate: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.muted,
  },
  grantAmount: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.ink,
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

export default CreatorRewardsScreen;
