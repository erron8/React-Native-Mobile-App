import { Alert, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import PinCard from '../../components/PinCard';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const BoardDetailScreen = () => {
  const { id } = useLocalSearchParams();
  const boardId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, accountScope } = useAuth();

  const boardQuery = useQuery({
    queryKey: [accountScope, 'boardDetail', boardId],
    queryFn: ({ signal }) => api.getBoardDetail(boardId, { limit: 50 }, signal),
    enabled: Boolean(boardId),
  });

  const board = boardQuery.data?.data?.board || null;
  const pins = boardQuery.data?.data?.pins || [];
  const isOwner = Boolean(user && board && board.ownerId === user.id);

  const handleRemovePin = (pin) => {
    Alert.alert(
      'Remove from board?',
      `Remove "${pin.title}" from ${board.title}? The original photograph will remain on Folio.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.removePinFromBoard(board.id, pin.id);
              queryClient.invalidateQueries({
                queryKey: [accountScope, 'boardDetail', boardId],
              });
              queryClient.invalidateQueries({
                queryKey: [accountScope, 'userBoards'],
              });
              queryClient.invalidateQueries({
                queryKey: [accountScope, 'savedPins'],
              });
              queryClient.invalidateQueries({
                queryKey: [accountScope, 'pin', pin.id],
              });
            } catch (error) {
              Alert.alert('Error', error?.message || 'Could not remove pin.');
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      {/* Stack Header */}
      <Stack.Screen
        options={{
          title: board?.title || 'Board',
          headerRight: isOwner
            ? () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit board"
                  style={styles.headerAction}
                  onPress={() =>
                    router.push({
                      pathname: '/board/edit/[id]',
                      params: { id: board.id },
                    })
                  }
                >
                  <Text style={styles.headerActionText}>Edit</Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      {/* End Stack Header */}

      {boardQuery.isLoading ? (
        <View style={styles.centered}>
          <StatePanel loading title="Loading board" />
        </View>
      ) : boardQuery.isError || !board ? (
        <View style={styles.centered}>
          <StatePanel
            icon="lock"
            title={
              boardQuery.error?.status === 404
                ? 'Board unavailable'
                : 'Could not load board'
            }
            message={
              boardQuery.error?.status === 404
                ? 'This board is private or has been deleted.'
                : boardQuery.error?.message || 'Please try again.'
            }
            actionLabel="Go back"
            onAction={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        </View>
      ) : (
        /* Virtualized Board Pins Masonry */
        <FlashList
          data={pins}
          masonry
          numColumns={2}
          drawDistance={500}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={boardQuery.isRefetching}
              onRefresh={() => boardQuery.refetch()}
              tintColor={COLORS.ink}
            />
          }
          ListHeaderComponent={
            <View style={styles.meta}>
              <View style={styles.badgeRow}>
                <View style={styles.badge}>
                  <Lucide
                    name={board.isPrivate ? 'lock' : 'globe'}
                    size={13}
                    color={COLORS.ink}
                  />
                  <Text style={styles.badgeText}>
                    {board.isPrivate ? 'Private board' : 'Public board'}
                  </Text>
                </View>
                <Text style={styles.countText}>
                  {board.pinCount} {board.pinCount === 1 ? 'pin' : 'pins'}
                </Text>
              </View>

              {board.description ? (
                <Text style={styles.description}>{board.description}</Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <StatePanel
              icon="bookmark"
              title="This board is empty"
              message="Save photographs from Home or Search to build this collection."
              actionLabel="Explore Home"
              onAction={() => router.push('/')}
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
                onPress={(p) =>
                  router.push({ pathname: '/pin/[id]', params: { id: p.id } })
                }
              />
              {isOwner ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.title} from board`}
                  style={styles.removeBtn}
                  onPress={() => handleRemovePin(item)}
                >
                  <Text style={styles.removeBtnText}>Remove</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        />
        /* End Virtualized Board Pins Masonry */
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
  headerAction: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  headerActionText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  listContent: {
    paddingBottom: SPACING.xxl,
  },
  meta: {
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
  },
  badgeText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.ink,
  },
  countText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.muted,
  },
  description: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.muted,
  },
  leftColumnItem: {
    paddingLeft: SPACING.lg,
    paddingRight: SPACING.xs,
  },
  rightColumnItem: {
    paddingLeft: SPACING.xs,
    paddingRight: SPACING.lg,
  },
  removeBtn: {
    marginTop: -SPACING.sm,
    marginBottom: SPACING.md,
    alignSelf: 'flex-start',
  },
  removeBtnText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.muted,
    textDecorationLine: 'underline',
  },
});

export default BoardDetailScreen;
