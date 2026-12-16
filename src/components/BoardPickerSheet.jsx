import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { COLORS, FONTS, RADII, SPACING } from '../constants/theme';

const BoardPickerSheet = ({
  visible,
  pinId,
  savedBoardIds = [],
  onClose,
  onToggleBoard,
  onCreateBoardWithPin,
}) => {
  const { accountScope, isAuthenticated } = useAuth();
  const [searchText, setSearchText] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [busyBoardId, setBusyBoardId] = useState(null);
  const [creatingMode, setCreatingMode] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPrivate, setNewPrivate] = useState(true);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchText.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    if (!visible) {
      setCreatingMode(false);
      setNewTitle('');
      setNewPrivate(true);
      setCreateError('');
      setSearchText('');
      setDebouncedQ('');
    }
  }, [visible]);

  const boardsQuery = useInfiniteQuery({
    queryKey: [accountScope, 'ownedBoards', debouncedQ],
    queryFn: ({ pageParam, signal }) =>
      api.getOwnedBoards(
        {
          q: debouncedQ || undefined,
          limit: 20,
          cursor: pageParam || undefined,
        },
        signal
      ),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage?.nextCursor || undefined,
    enabled: visible && isAuthenticated,
  });

  const boards = useMemo(() => {
    const pages = boardsQuery.data?.pages || [];
    const seen = new Set();
    const list = [];
    for (const page of pages) {
      for (const board of page?.data || []) {
        if (board?.id && !seen.has(board.id)) {
          seen.add(board.id);
          list.push(board);
        }
      }
    }
    return list;
  }, [boardsQuery.data]);

  const handleEndReached = () => {
    if (
      boardsQuery.hasNextPage &&
      !boardsQuery.isFetchingNextPage &&
      !boardsQuery.isFetchNextPageError
    ) {
      boardsQuery.fetchNextPage();
    }
  };

  const handleBoardPress = async (board) => {
    if (busyBoardId) return;
    const isSaved = savedBoardIds.includes(board.id);
    setBusyBoardId(board.id);
    try {
      await onToggleBoard(board, !isSaved);
    } finally {
      setBusyBoardId(null);
    }
  };

  const handleCreateSubmit = async () => {
    if (creating) return;
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setCreateError('Please enter a board name.');
      return;
    }
    setCreateError('');
    setCreating(true);
    try {
      await onCreateBoardWithPin({
        title: trimmed,
        isPrivate: newPrivate,
        initialPinId: pinId,
      });
      setCreatingMode(false);
      setNewTitle('');
    } catch (error) {
      setCreateError(error?.message || 'Could not create board.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.dismissArea} onPress={onClose} />

        {/* Sheet Surface */}
        <View style={styles.sheet}>
          {/* Sheet Header */}
          <View style={styles.header}>
            <Text style={styles.heading}>
              {creatingMode ? 'Create board' : 'Save to board'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close board picker"
              style={styles.closeBtn}
              onPress={onClose}
            >
              <Lucide name="x" size={20} color={COLORS.ink} />
            </Pressable>
          </View>
          {/* End Sheet Header */}

          {creatingMode ? (
            /* Create Board Form */
            <View style={styles.createForm}>
              <View style={styles.field}>
                <Text style={styles.label}>Board name</Text>
                <TextInput
                  accessibilityLabel="Board name"
                  value={newTitle}
                  onChangeText={setNewTitle}
                  placeholder="e.g. Quiet Interiors"
                  placeholderTextColor={COLORS.muted}
                  style={styles.input}
                  autoFocus
                />
                {createError ? (
                  <Text style={styles.errorText}>{createError}</Text>
                ) : null}
              </View>

              <View style={styles.toggleRow}>
                <View style={styles.toggleCopy}>
                  <Text style={styles.label}>Keep this board private</Text>
                  <Text style={styles.helperText}>
                    Only you can see a private board and its saved pins.
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Keep this board private"
                  value={newPrivate}
                  onValueChange={setNewPrivate}
                  trackColor={{ false: COLORS.divider, true: COLORS.ink }}
                  thumbColor={COLORS.surface}
                />
              </View>

              <View style={styles.createActions}>
                <Pressable
                  accessibilityRole="button"
                  style={styles.cancelBtn}
                  onPress={() => setCreatingMode(false)}
                >
                  <Text style={styles.cancelBtnText}>Back</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={creating}
                  style={[styles.primaryBtn, creating && styles.disabledBtn]}
                  onPress={handleCreateSubmit}
                >
                  {creating ? (
                    <ActivityIndicator color={COLORS.surface} size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Create & save</Text>
                  )}
                </Pressable>
              </View>
            </View>
          ) : (
            /* Board List View */
            <>
              <View style={styles.searchBox}>
                <Lucide name="search" size={18} color={COLORS.muted} />
                <TextInput
                  accessibilityLabel="Search your boards"
                  value={searchText}
                  onChangeText={setSearchText}
                  placeholder="Search your boards..."
                  placeholderTextColor={COLORS.muted}
                  style={styles.searchInput}
                />
                {searchText.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear board search"
                    onPress={() => setSearchText('')}
                  >
                    <Lucide name="x" size={16} color={COLORS.muted} />
                  </Pressable>
                ) : null}
              </View>

              {boardsQuery.isLoading ? (
                <View style={styles.centered}>
                  <ActivityIndicator color={COLORS.ink} />
                </View>
              ) : boardsQuery.isError ? (
                <View style={styles.centered}>
                  <Text style={styles.helperText}>Could not load your boards.</Text>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.retryBtn}
                    onPress={() => boardsQuery.refetch()}
                  >
                    <Text style={styles.retryBtnText}>Retry</Text>
                  </Pressable>
                </View>
              ) : (
                <FlatList
                  data={boards}
                  keyExtractor={(item) => item.id}
                  style={styles.boardList}
                  keyboardShouldPersistTaps="handled"
                  onEndReached={handleEndReached}
                  onEndReachedThreshold={0.4}
                  ListFooterComponent={
                    boardsQuery.isFetchingNextPage ? (
                      <View style={styles.footer}>
                        <ActivityIndicator size="small" color={COLORS.ink} />
                      </View>
                    ) : boardsQuery.isFetchNextPageError ? (
                      <View style={styles.footer}>
                        <Text style={styles.helperText}>
                          Could not load more boards.
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          style={styles.retryBtn}
                          onPress={() => boardsQuery.fetchNextPage()}
                        >
                          <Text style={styles.retryBtnText}>Retry</Text>
                        </Pressable>
                      </View>
                    ) : null
                  }
                  ListEmptyComponent={
                    <View style={styles.centered}>
                      <Text style={styles.helperText}>
                        {debouncedQ
                          ? `No boards match "${debouncedQ}".`
                          : 'You do not have any boards yet.'}
                      </Text>
                    </View>
                  }
                  renderItem={({ item }) => {
                    const isSaved = savedBoardIds.includes(item.id);
                    const isBusy = busyBoardId === item.id;
                    const cover = item.smallCoverUrls?.[0] || item.coverUrls?.[0] || null;
                    return (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${isSaved ? 'Remove from' : 'Save to'} ${item.title}`}
                        disabled={Boolean(busyBoardId)}
                        style={styles.boardRow}
                        onPress={() => handleBoardPress(item)}
                      >
                        <View style={styles.thumb}>
                          {cover ? (
                            <Image
                              source={{ uri: cover }}
                              recyclingKey={item.id}
                              style={styles.thumbImg}
                              contentFit="cover"
                              cachePolicy="memory-disk"
                            />
                          ) : (
                            <Lucide name="folder" size={18} color={COLORS.muted} />
                          )}
                        </View>
                        <View style={styles.boardMeta}>
                          <View style={styles.boardNameRow}>
                            <Text style={styles.boardName} numberOfLines={1}>
                              {item.title}
                            </Text>
                            {item.isPrivate ? (
                              <Lucide name="lock" size={14} color={COLORS.muted} />
                            ) : null}
                          </View>
                          <Text style={styles.boardCount}>
                            {item.pinCount} {item.pinCount === 1 ? 'pin' : 'pins'}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.saveTag,
                            isSaved && styles.savedTag,
                          ]}
                        >
                          {isBusy ? (
                            <ActivityIndicator
                              size="small"
                              color={isSaved ? COLORS.ink : COLORS.surface}
                            />
                          ) : (
                            <Text
                              style={[
                                styles.saveTagText,
                                isSaved && styles.savedTagText,
                              ]}
                            >
                              {isSaved ? 'Saved' : 'Save'}
                            </Text>
                          )}
                        </View>
                      </Pressable>
                    );
                  }}
                />
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Create new board"
                style={styles.createBoardCta}
                onPress={() => {
                  setNewTitle(debouncedQ);
                  setCreatingMode(true);
                }}
              >
                <Lucide name="plus" size={18} color={COLORS.surface} />
                <Text style={styles.createBoardCtaText}>Create new board</Text>
              </Pressable>
            </>
            /* End Board List View */
          )}
        </View>
        {/* End Sheet Surface */}
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    maxHeight: '80%',
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    fontFamily: FONTS.serif,
    fontSize: 25,
    color: COLORS.ink,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 45,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    gap: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.ink,
  },
  boardList: {
    maxHeight: 320,
  },
  boardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    gap: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  thumb: {
    width: 48,
    height: 48,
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
  boardMeta: {
    flex: 1,
    gap: 2,
  },
  boardNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  boardName: {
    flexShrink: 1,
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  boardCount: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  saveTag: {
    minWidth: 72,
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedTag: {
    backgroundColor: COLORS.subtle,
    borderWidth: 1,
    borderColor: COLORS.divider,
  },
  saveTagText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.surface,
  },
  savedTagText: {
    color: COLORS.ink,
  },
  createBoardCta: {
    flexDirection: 'row',
    minHeight: 50,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  createBoardCtaText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  createForm: {
    gap: SPACING.md,
  },
  field: {
    gap: SPACING.xs,
  },
  label: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  input: {
    minHeight: 50,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.divider,
    borderRadius: RADII.image,
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.ink,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.danger,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  helperText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  createActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  primaryBtn: {
    flex: 2,
    minHeight: 48,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  primaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  centered: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  retryBtn: {
    minHeight: 40,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.surface,
  },
  footer: {
    paddingVertical: SPACING.md,
    alignItems: 'center',
    gap: SPACING.xs,
  },
});

export default BoardPickerSheet;
