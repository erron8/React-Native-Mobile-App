import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQuery } from '@tanstack/react-query';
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

  const pinsQuery = useQuery({
    queryKey: [accountScope, 'userPins', targetUserId],
    queryFn: ({ signal }) => api.getUserPins(targetUserId, { limit: 50 }, signal),
    enabled: Boolean(targetUserId) && segment === 'created',
  });

  const boardsQuery = useQuery({
    queryKey: [accountScope, 'userBoards', targetUserId],
    queryFn: ({ signal }) => api.getUserBoards(targetUserId, { limit: 50 }, signal),
    enabled: Boolean(targetUserId) && segment === 'boards',
  });

  const creator = userQuery.data?.data || null;
  const pins = pinsQuery.data?.data || [];
  const boards = boardsQuery.data?.data || [];

  const left = [];
  const right = [];
  pins.forEach((p, i) => (i % 2 === 0 ? left.push(p) : right.push(p)));

  const boardRows = [];
  for (let i = 0; i < boards.length; i += 2) {
    boardRows.push(boards.slice(i, i + 2));
  }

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
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {/* Public Cover & Avatar */}
          <View>
            <View style={styles.cover}>
              {creator.coverUrl ? (
                <Image
                  source={{ uri: creator.coverUrl }}
                  style={styles.fullImg}
                  contentFit="cover"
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
                style={[styles.segText, segment === 'created' && styles.segTextActive]}
              >
                Created
              </Text>
            </Pressable>
            <Pressable
              style={[styles.segBtn, segment === 'boards' && styles.segBtnActive]}
              onPress={() => setSegment('boards')}
            >
              <Text
                style={[styles.segText, segment === 'boards' && styles.segTextActive]}
              >
                Public boards
              </Text>
            </Pressable>
          </View>
          {/* End Public Segments */}

          {/* Public Content */}
          <View style={styles.body}>
            {segment === 'created' ? (
              pinsQuery.isLoading ? (
                <StatePanel compact loading title="Loading photographs" />
              ) : pins.length === 0 ? (
                <StatePanel compact icon="image" title="No published pins yet" />
              ) : (
                <View style={styles.pinColumns}>
                  <View style={styles.pinCol}>
                    {left.map((pin) => (
                      <PinCard
                        key={pin.id}
                        pin={pin}
                        onPress={(p) =>
                          router.push({ pathname: '/pin/[id]', params: { id: p.id } })
                        }
                      />
                    ))}
                  </View>
                  <View style={styles.pinCol}>
                    {right.map((pin) => (
                      <PinCard
                        key={pin.id}
                        pin={pin}
                        onPress={(p) =>
                          router.push({ pathname: '/pin/[id]', params: { id: p.id } })
                        }
                      />
                    ))}
                  </View>
                </View>
              )
            ) : boardsQuery.isLoading ? (
              <StatePanel compact loading title="Loading public boards" />
            ) : boards.length === 0 ? (
              <StatePanel compact icon="folder" title="No public boards" />
            ) : (
              <View style={styles.boardGrid}>
                {boardRows.map((row, i) => (
                  <View key={i} style={styles.boardRow}>
                    {row.map((board) => (
                      <BoardCard
                        key={board.id}
                        board={board}
                        onPress={(b) =>
                          router.push({ pathname: '/board/[id]', params: { id: b.id } })
                        }
                      />
                    ))}
                    {row.length === 1 ? <View style={styles.pinCol} /> : null}
                  </View>
                ))}
              </View>
            )}
          </View>
          {/* End Public Content */}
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
  scrollContent: {
    paddingBottom: SPACING.xxl,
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
  body: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
  },
  pinColumns: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  pinCol: {
    flex: 1,
  },
  boardGrid: {
    gap: SPACING.md,
  },
  boardRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
});

export default PublicCreatorScreen;
