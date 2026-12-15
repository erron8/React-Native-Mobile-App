import { useCallback, useState } from 'react';
import {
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
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import StatePanel from '../../components/StatePanel';
import {
  COLORS,
  FONTS,
  RADII,
  SPACING,
  formatIdr,
} from '../../constants/theme';

const PERIODS = [
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'all', label: 'All time' },
];

const CreatorStudioScreen = () => {
  const router = useRouter();
  const { user, isAuthenticated, accountScope, refreshMe } = useAuth();
  const [period, setPeriod] = useState('30d');

  const isEnrolled = user?.creatorStatus === 'active';

  const dashboardQuery = useQuery({
    queryKey: [accountScope, 'creatorDashboard', period],
    queryFn: ({ signal }) => api.getCreatorDashboard(period, signal),
    enabled: isAuthenticated && isEnrolled,
  });

  const creatorPinsQuery = useQuery({
    queryKey: [accountScope, 'creatorPins'],
    queryFn: ({ signal }) => api.getCreatorPins({ limit: 50 }, signal),
    enabled: isAuthenticated && isEnrolled,
  });

  useFocusEffect(
    useCallback(() => {
      if (isAuthenticated) {
        refreshMe();
        if (isEnrolled) {
          dashboardQuery.refetch();
          creatorPinsQuery.refetch();
        }
      }
    }, [isAuthenticated, isEnrolled])
  );

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <View style={styles.centered}>
          <StatePanel
            icon="sparkles"
            title="Sign in to open Creator Studio"
            message="Track qualified views and simulated milestone rewards on your original posts."
            actionLabel="Sign in"
            onAction={() => router.replace('/auth/login')}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!isEnrolled) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <ScrollView contentContainerStyle={styles.introContent}>
          {/* Creator Program Introduction */}
          <View style={styles.simPill}>
            <Lucide name="info" size={14} color={COLORS.ink} />
            <Text style={styles.simPillText}>Classroom Simulation Feature</Text>
          </View>

          <Text style={styles.heroHeading}>Folio Creator Program</Text>
          <Text style={styles.heroBody}>
            Measure how members engage with your original photographs and watch
            simulated milestone rewards unlock transparently.
          </Text>

          <View style={styles.rulesCard}>
            <Text style={styles.rulesTitle}>How simulated rewards work</Text>
            <Text style={styles.ruleItem}>
              • Reward per 1,000 qualified views: Rp10.000 (simulated IDR).
            </Text>
            <Text style={styles.ruleItem}>
              • Each original post earns independently — views are never pooled across posts.
            </Text>
            <Text style={styles.ruleItem}>
              • Only authenticated non-owner views lasting at least 3 uninterrupted seconds qualify (once per viewer, post, and day in Asia/Makassar time).
            </Text>
            <Text style={styles.ruleItem}>
              • Stock Unsplash fixtures are excluded. No real money, payouts, or withdrawals exist in this release.
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            style={styles.primaryBtn}
            onPress={() => router.push('/creator/enroll')}
          >
            <Text style={styles.primaryBtnText}>Continue to enrollment</Text>
          </Pressable>
          {/* End Creator Program Introduction */}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const stats = dashboardQuery.data?.data || null;
  const creatorPins = creatorPinsQuery.data?.data || [];

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={dashboardQuery.isRefetching || creatorPinsQuery.isRefetching}
            onRefresh={() => {
              dashboardQuery.refetch();
              creatorPinsQuery.refetch();
            }}
            tintColor={COLORS.ink}
          />
        }
      >
        {/* Simulation Disclosure */}
        <View style={styles.simBanner}>
          <Text style={styles.simBannerTitle}>Estimated earnings · Simulation</Text>
          <Text style={styles.simBannerText}>
            Reward per 1,000 qualified views ({formatIdr(stats?.rewardPerMilestoneIdr || 10000)}).
            Academic simulation only — no real funds or payouts.
          </Text>
        </View>
        {/* End Simulation Disclosure */}

        {/* Period Filter */}
        <View style={styles.periodRow}>
          {PERIODS.map((p) => {
            const selected = period === p.key;
            return (
              <Pressable
                key={p.key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.periodChip, selected && styles.periodChipActive]}
                onPress={() => setPeriod(p.key)}
              >
                <Text
                  style={[
                    styles.periodLabel,
                    selected && styles.periodLabelActive,
                  ]}
                >
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {/* End Period Filter */}

        {/* Summary Metrics Grid */}
        {dashboardQuery.isLoading ? (
          <StatePanel compact loading title="Loading Creator analytics" />
        ) : dashboardQuery.isError ? (
          <StatePanel
            compact
            icon="wifi-off"
            title="Could not load dashboard"
            actionLabel="Retry"
            onAction={() => dashboardQuery.refetch()}
          />
        ) : stats ? (
          <>
            <View style={styles.earningsCard}>
              <Text style={styles.earningsLabel}>
                Estimated earnings · Simulation
              </Text>
              <Text style={styles.earningsValue}>
                {formatIdr(stats.simulatedIdr)}
              </Text>
              <Text style={styles.earningsMeta}>
                {stats.grantCount}{' '}
                {stats.grantCount === 1 ? 'milestone grant' : 'milestone grants'} ·{' '}
                {stats.qualifiedViews.toLocaleString()} qualified views
              </Text>

              <Pressable
                accessibilityRole="button"
                style={styles.historyBtn}
                onPress={() => router.push('/creator/rewards')}
              >
                <Text style={styles.historyBtnText}>View reward history</Text>
                <Lucide name="chevron-right" size={16} color={COLORS.ink} />
              </Pressable>
            </View>

            <View style={styles.metricsRow}>
              <View style={styles.statTile}>
                <Text style={styles.statValue}>{stats.likes}</Text>
                <Text style={styles.statLabel}>Likes</Text>
              </View>
              <View style={styles.statTile}>
                <Text style={styles.statValue}>{stats.saves}</Text>
                <Text style={styles.statLabel}>Saves</Text>
              </View>
              <View style={styles.statTile}>
                <Text style={styles.statValue}>{stats.postCount}</Text>
                <Text style={styles.statLabel}>Active posts</Text>
              </View>
            </View>
          </>
        ) : null}
        {/* End Summary Metrics Grid */}

        {/* Per-Post Analytics Section */}
        <View style={styles.postsSection}>
          <Text style={styles.sectionTitle}>Post performance</Text>

          {creatorPinsQuery.isLoading ? (
            <StatePanel compact loading title="Loading post metrics" />
          ) : creatorPins.length === 0 ? (
            <StatePanel
              compact
              icon="camera"
              title="No creator posts yet"
              message="Publish an original photograph to start tracking qualified views."
              actionLabel="Publish a photo"
              onAction={() => router.push('/(tabs)/add')}
            />
          ) : (
            creatorPins.map((item) => {
              const pct = Math.min(
                100,
                Math.round((item.progress / (item.viewThreshold || 1000)) * 100)
              );
              return (
                <Pressable
                  key={item.pinId}
                  accessibilityRole="button"
                  style={styles.postRow}
                  onPress={() =>
                    router.push({
                      pathname: '/creator/post/[id]',
                      params: { id: item.pinId },
                    })
                  }
                >
                  <View style={styles.postThumb}>
                    {item.thumbnailUrl ? (
                      <Image
                        source={{ uri: item.thumbnailUrl }}
                        style={styles.thumbImg}
                        contentFit="cover"
                      />
                    ) : (
                      <Lucide name="archive" size={18} color={COLORS.muted} />
                    )}
                  </View>

                  <View style={styles.postInfo}>
                    <View style={styles.postTitleRow}>
                      <Text style={styles.postTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {item.archived ? (
                        <View style={styles.archivedBadge}>
                          <Text style={styles.archivedText}>Archived</Text>
                        </View>
                      ) : !item.rewardEligible ? (
                        <View style={styles.archivedBadge}>
                          <Text style={styles.archivedText}>Stock</Text>
                        </View>
                      ) : null}
                    </View>

                    <Text style={styles.postMeta}>
                      {item.qualifiedViews.toLocaleString()} qualified views ·{' '}
                      {formatIdr(item.simulatedIdr)} simulated
                    </Text>

                    {item.rewardEligible && !item.archived ? (
                      <View style={styles.progressWrap}>
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressFill, { width: `${pct}%` }]} />
                        </View>
                        <Text style={styles.progressLabel}>
                          {item.progress}/{item.viewThreshold} to next milestone
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <Lucide name="chevron-right" size={18} color={COLORS.muted} />
                </Pressable>
              );
            })
          )}
        </View>
        {/* End Per-Post Analytics Section */}
      </ScrollView>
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
  introContent: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  simPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.warm,
  },
  simPillText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.ink,
  },
  heroHeading: {
    fontFamily: FONTS.serif,
    fontSize: 35,
    lineHeight: 40,
    color: COLORS.ink,
  },
  heroBody: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.muted,
  },
  rulesCard: {
    padding: SPACING.lg,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    gap: SPACING.sm,
  },
  rulesTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.ink,
  },
  ruleItem: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
  },
  primaryBtn: {
    minHeight: 50,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  simBanner: {
    padding: SPACING.md,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    gap: 4,
  },
  simBannerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.ink,
  },
  simBannerText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.muted,
  },
  periodRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  periodChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodChipActive: {
    backgroundColor: COLORS.ink,
  },
  periodLabel: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.ink,
  },
  periodLabelActive: {
    color: COLORS.surface,
  },
  earningsCard: {
    padding: SPACING.lg,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    borderWidth: 1,
    borderColor: COLORS.divider,
    gap: SPACING.xs,
  },
  earningsLabel: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  earningsValue: {
    fontFamily: FONTS.serif,
    fontSize: 38,
    lineHeight: 44,
    color: COLORS.ink,
  },
  earningsMeta: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.muted,
  },
  historyBtn: {
    marginTop: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.divider,
  },
  historyBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.ink,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  statTile: {
    flex: 1,
    padding: SPACING.md,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.subtle,
    gap: 4,
  },
  statValue: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: COLORS.ink,
  },
  statLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  postsSection: {
    gap: SPACING.md,
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: COLORS.ink,
  },
  postRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  postThumb: {
    width: 56,
    height: 56,
    borderRadius: RADII.image,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  postInfo: {
    flex: 1,
    gap: 4,
  },
  postTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  postTitle: {
    flexShrink: 1,
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  archivedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
  },
  archivedText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: COLORS.muted,
  },
  postMeta: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  progressWrap: {
    gap: 3,
    marginTop: 2,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.subtle,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.ink,
  },
  progressLabel: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.muted,
  },
});

export default CreatorStudioScreen;
