import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../context/AuthContext';
import { api } from '../../../services/api';
import StatePanel from '../../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING, formatIdr } from '../../../constants/theme';

const CreatorPostAnalyticsScreen = () => {
  const { id } = useLocalSearchParams();
  const pinId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const { accountScope } = useAuth();

  const postQuery = useQuery({
    queryKey: [accountScope, 'creatorPost', pinId],
    queryFn: ({ signal }) => api.getCreatorPins({ pinId }, signal),
    enabled: Boolean(pinId),
  });

  const item = postQuery.data?.data?.[0] || null;
  const threshold = item?.viewThreshold || 1000;
  const pct = item ? Math.min(100, Math.round((item.progress / threshold) * 100)) : 0;

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: item?.title || 'Post analytics' }} />

      {postQuery.isLoading ? (
        <View style={styles.centered}>
          <StatePanel loading title="Loading post analytics" />
        </View>
      ) : postQuery.isError || !item ? (
        <View style={styles.centered}>
          <StatePanel
            icon="bar-chart-2"
            title="Analytics unavailable"
            message={
              postQuery.error?.message ||
              'You can only view Creator analytics for your own posts.'
            }
            actionLabel="Go back"
            onAction={() => (router.canGoBack() ? router.back() : router.replace('/creator'))}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={postQuery.isRefetching}
              onRefresh={() => postQuery.refetch()}
              tintColor={COLORS.ink}
            />
          }
        >
          {/* Post Header */}
          <View style={styles.headerCard}>
            <View style={styles.thumb}>
              {item.thumbnailUrl ? (
                <Image
                  source={{ uri: item.thumbnailUrl }}
                  style={styles.thumbImg}
                  contentFit="cover"
                />
              ) : (
                <Lucide name="archive" size={24} color={COLORS.muted} />
              )}
            </View>
            <View style={styles.headerMeta}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.subtitle}>
                {item.archived
                  ? 'Archived post · Past simulated rewards preserved'
                  : item.rewardEligible
                    ? 'Original post · Eligible for simulated milestones'
                    : 'Stock reference photo · Ineligible for rewards'}
              </Text>
            </View>
          </View>
          {/* End Post Header */}

          {/* Simulated Earnings Card */}
          <View style={styles.earningsCard}>
            <Text style={styles.cardLabel}>Estimated earnings · Simulation</Text>
            <Text style={styles.bigValue}>{formatIdr(item.simulatedIdr)}</Text>
            <Text style={styles.cardSub}>
              {item.milestonesEarned}{' '}
              {item.milestonesEarned === 1 ? 'milestone reached' : 'milestones reached'} ·
              Reward per 1,000 qualified views
            </Text>

            <View style={styles.progressBox}>
              <View style={styles.progressHeader}>
                <Text style={styles.progressTitle}>Next milestone progress</Text>
                <Text style={styles.progressCount}>
                  {item.progress} / {threshold}
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>
            </View>
          </View>
          {/* End Simulated Earnings Card */}

          {/* Engagement Tiles */}
          <View style={styles.statsRow}>
            <View style={styles.tile}>
              <Text style={styles.tileValue}>
                {item.qualifiedViews.toLocaleString()}
              </Text>
              <Text style={styles.tileLabel}>Qualified views</Text>
            </View>
            <View style={styles.tile}>
              <Text style={styles.tileValue}>{item.likes}</Text>
              <Text style={styles.tileLabel}>Likes</Text>
            </View>
            <View style={styles.tile}>
              <Text style={styles.tileValue}>{item.saves}</Text>
              <Text style={styles.tileLabel}>Saves</Text>
            </View>
          </View>
          {/* End Engagement Tiles */}

          {/* Navigation Actions */}
          <View style={styles.actions}>
            {!item.archived ? (
              <Pressable
                accessibilityRole="button"
                style={styles.primaryBtn}
                onPress={() =>
                  router.push({ pathname: '/pin/[id]', params: { id: item.pinId } })
                }
              >
                <Text style={styles.primaryBtnText}>Open public pin</Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              style={styles.secondaryBtn}
              onPress={() => router.push('/creator/rewards')}
            >
              <Text style={styles.secondaryBtnText}>View reward history</Text>
            </Pressable>
          </View>
          {/* End Navigation Actions */}
        </ScrollView>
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
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  thumb: {
    width: 68,
    height: 68,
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
  headerMeta: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontFamily: FONTS.serif,
    fontSize: 24,
    lineHeight: 28,
    color: COLORS.ink,
  },
  subtitle: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.muted,
  },
  earningsCard: {
    padding: SPACING.lg,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    borderWidth: 1,
    borderColor: COLORS.divider,
    gap: SPACING.xs,
  },
  cardLabel: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    textTransform: 'uppercase',
    color: COLORS.muted,
  },
  bigValue: {
    fontFamily: FONTS.serif,
    fontSize: 36,
    color: COLORS.ink,
  },
  cardSub: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  progressBox: {
    marginTop: SPACING.md,
    gap: SPACING.xs,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  progressTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.ink,
  },
  progressCount: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.muted,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.divider,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.ink,
  },
  statsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  tile: {
    flex: 1,
    padding: SPACING.md,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.subtle,
    gap: 4,
  },
  tileValue: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: COLORS.ink,
  },
  tileLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  actions: {
    gap: SPACING.sm,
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
  secondaryBtn: {
    minHeight: 46,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
});

export default CreatorPostAnalyticsScreen;
