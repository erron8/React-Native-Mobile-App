import { useState } from 'react';
import {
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
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQuery } from '@tanstack/react-query';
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

  const boardsQuery = useQuery({
    queryKey: [accountScope, 'userBoards', user?.id],
    queryFn: ({ signal }) => api.getUserBoards(user.id, { limit: 50 }, signal),
    enabled: isAuthenticated && Boolean(user?.id),
  });

  const savedQuery = useQuery({
    queryKey: [accountScope, 'savedPins'],
    queryFn: ({ signal }) => api.getSavedPins({ limit: 50 }, signal),
    enabled: isAuthenticated && activeSegment === 'saved',
  });

  const createdQuery = useQuery({
    queryKey: [accountScope, 'userPins', user?.id],
    queryFn: ({ signal }) => api.getUserPins(user.id, { limit: 50 }, signal),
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

  const boards = boardsQuery.data?.data || [];
  const savedPins = savedQuery.data?.data || [];
  const createdPins = createdQuery.data?.data || [];

  const boardRows = [];
  for (let i = 0; i < boards.length; i += 2) {
    boardRows.push(boards.slice(i, i + 2));
  }

  const renderTwoColumnPins = (pins) => {
    const left = [];
    const right = [];
    pins.forEach((p, idx) => {
      if (idx % 2 === 0) left.push(p);
      else right.push(p);
    });
    return (
      <View style={styles.pinColumns}>
        <View style={styles.pinCol}>
          {left.map((pin) => (
            <PinCard
              key={pin.id}
              pin={pin}
              onPress={(item) =>
                router.push({ pathname: '/pin/[id]', params: { id: item.id } })
              }
            />
          ))}
        </View>
        <View style={styles.pinCol}>
          {right.map((pin) => (
            <PinCard
              key={pin.id}
              pin={pin}
              onPress={(item) =>
                router.push({ pathname: '/pin/[id]', params: { id: item.id } })
              }
            />
          ))}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={
              boardsQuery.isRefetching ||
              savedQuery.isRefetching ||
              createdQuery.isRefetching
            }
            onRefresh={handleRefresh}
            tintColor={COLORS.ink}
          />
        }
      >
        {/* Cover & Avatar Container */}
        <View>
          <View style={[styles.cover, { height: 140 + top }]}>
            {user.coverUrl ? (
              <Image
                source={{ uri: user.coverUrl }}
                style={styles.coverImage}
                contentFit="cover"
                transition={150}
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
                transition={150}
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

        {/* Segment Content Container */}
        <View style={styles.sectionBody}>
          {activeSegment === 'boards' ? (
            <>
              <View style={styles.boardsHeader}>
                <Text style={styles.sectionTitle}>
                  {boards.length} {boards.length === 1 ? 'board' : 'boards'}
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

              {boardsQuery.isLoading ? (
                <StatePanel compact loading title="Loading boards" />
              ) : boardsQuery.isError ? (
                <StatePanel
                  compact
                  icon="wifi-off"
                  title="Could not load boards"
                  actionLabel="Retry"
                  onAction={() => boardsQuery.refetch()}
                />
              ) : boards.length === 0 ? (
                <StatePanel
                  compact
                  icon="folder-plus"
                  title="No boards yet"
                  message="Create your first board to organize visual inspiration."
                  actionLabel="Create board"
                  onAction={() => router.push('/board/create')}
                />
              ) : (
                <View style={styles.boardGrid}>
                  {boardRows.map((row, idx) => (
                    <View key={idx} style={styles.boardRow}>
                      {row.map((board) => (
                        <BoardCard
                          key={board.id}
                          board={board}
                          showPrivacyLock
                          onPress={(b) =>
                            router.push({
                              pathname: '/board/[id]',
                              params: { id: b.id },
                            })
                          }
                        />
                      ))}
                      {row.length === 1 ? <View style={styles.emptySlot} /> : null}
                    </View>
                  ))}
                </View>
              )}
            </>
          ) : null}

          {activeSegment === 'saved' ? (
            savedQuery.isLoading ? (
              <StatePanel compact loading title="Loading saved pins" />
            ) : savedQuery.isError ? (
              <StatePanel
                compact
                icon="wifi-off"
                title="Could not load saved pins"
                actionLabel="Retry"
                onAction={() => savedQuery.refetch()}
              />
            ) : savedPins.length === 0 ? (
              <StatePanel
                compact
                icon="bookmark"
                title="No saved pins yet"
                message="Explore the Home feed and save photographs you love."
                actionLabel="Explore Home"
                onAction={() => router.push('/')}
              />
            ) : (
              renderTwoColumnPins(savedPins)
            )
          ) : null}

          {activeSegment === 'created' ? (
            createdQuery.isLoading ? (
              <StatePanel compact loading title="Loading your posts" />
            ) : createdQuery.isError ? (
              <StatePanel
                compact
                icon="wifi-off"
                title="Could not load your posts"
                actionLabel="Retry"
                onAction={() => createdQuery.refetch()}
              />
            ) : createdPins.length === 0 ? (
              <StatePanel
                compact
                icon="camera"
                title="No published photographs yet"
                message="Share your first original photograph on Folio."
                actionLabel="Create post"
                onAction={() => router.push('/(tabs)/add')}
              />
            ) : (
              renderTwoColumnPins(createdPins)
            )
          ) : null}
        </View>
        {/* End Segment Content Container */}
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
  scrollContent: {
    paddingBottom: SPACING.xxl,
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
  sectionBody: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.md,
  },
  boardsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  boardGrid: {
    gap: SPACING.md,
  },
  boardRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  emptySlot: {
    flex: 1,
  },
  pinColumns: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  pinCol: {
    flex: 1,
  },
});

export default Profile;
