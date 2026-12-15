import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING, formatIdr } from '../../constants/theme';

const CreatorRewardsScreen = () => {
  const { accountScope } = useAuth();

  const rewardsQuery = useQuery({
    queryKey: [accountScope, 'creatorRewards'],
    queryFn: ({ signal }) => api.getCreatorRewards({ limit: 50 }, signal),
  });

  const rewards = rewardsQuery.data?.data || [];

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={rewardsQuery.isRefetching}
            onRefresh={() => rewardsQuery.refetch()}
            tintColor={COLORS.ink}
          />
        }
      >
        {/* Simulation Note */}
        <View style={styles.noteBox}>
          <Text style={styles.noteTitle}>Estimated earnings · Simulation</Text>
          <Text style={styles.noteText}>
            Each milestone record preserves the historical simulated rate in IDR at the time it was granted. No real payouts or withdrawals are processed.
          </Text>
        </View>
        {/* End Simulation Note */}

        {/* Reward Ledger */}
        {rewardsQuery.isLoading ? (
          <StatePanel compact loading title="Loading reward history" />
        ) : rewardsQuery.isError ? (
          <StatePanel
            compact
            icon="wifi-off"
            title="Could not load reward history"
            actionLabel="Retry"
            onAction={() => rewardsQuery.refetch()}
          />
        ) : rewards.length === 0 ? (
          <StatePanel
            compact
            icon="award"
            title="No simulated milestones yet"
            message="Reach 1,000 qualified views on an original photograph to unlock your first simulated milestone reward."
          />
        ) : (
          rewards.map((grant) => (
            <View key={grant.id} style={styles.grantRow}>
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
          ))
        )}
        {/* End Reward Ledger */}
      </ScrollView>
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
    gap: SPACING.md,
  },
  noteBox: {
    padding: SPACING.md,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    gap: 4,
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
});

export default CreatorRewardsScreen;
