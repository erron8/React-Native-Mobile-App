import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { FlashList } from '@shopify/flash-list';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api, buildSharePinUrl, getApiToken } from '../../services/api';
import { isPhotoQualifiedVisible } from '../../utils/viewVisibility';
import PinCard from '../../components/PinCard';
import StatePanel from '../../components/StatePanel';
import FullscreenPhotoModal from '../../components/FullscreenPhotoModal';
import BoardPickerSheet from '../../components/BoardPickerSheet';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const REPORT_REASONS = [
  'Spam or misleading content',
  'Copyright or uncredited work',
  'Inappropriate or offensive imagery',
  'Other',
];

const PinDetail = () => {
  const { id, resumeAction } = useLocalSearchParams();
  const pinId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );
  const queryClient = useQueryClient();
  const {
    user,
    isAuthenticated,
    accountScope,
    savePendingIntent,
    clearPendingIntent,
  } = useAuth();

  const [fullscreenVisible, setFullscreenVisible] = useState(false);
  const [boardPickerVisible, setBoardPickerVisible] = useState(false);
  const [optionsVisible, setOptionsVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const [toast, setToast] = useState(null);
  const [imageReady, setImageReady] = useState(false);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [imageRetryCount, setImageRetryCount] = useState(0);
  const [photoVisibleEnough, setPhotoVisibleEnough] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  const viewSentRef = useRef(false);
  const resumedRef = useRef(false);
  const downloadAbortRef = useRef(null);
  const listViewportRef = useRef(null);
  const photoFrameRef = useRef(null);
  const viewportRectRef = useRef(null);
  const activePinIdentityRef = useRef('');

  useEffect(() => {
    return () => {
      if (downloadAbortRef.current) {
        downloadAbortRef.current.abort();
        downloadAbortRef.current = null;
      }
    };
  }, [pinId, accountScope]);

  const pinQuery = useQuery({
    queryKey: [accountScope, 'pin', pinId],
    queryFn: ({ signal }) => api.getPin(pinId, signal),
    enabled: Boolean(pinId),
  });

  const relatedQuery = useQuery({
    queryKey: [accountScope, 'pinRelated', pinId],
    queryFn: ({ signal }) => api.getRelatedPins(pinId, signal),
    enabled: Boolean(pinId) && Boolean(pinQuery.data?.data),
  });

  const pin = pinQuery.data?.data || null;
  const isOwner = Boolean(user && pin && pin.creator.id === user.id);
  const savedBoardIds = pin?.savedBoardIds || [];
  const isSaved = savedBoardIds.length > 0;
  const primaryImage = pin?.images?.[0] || null;
  const detailImageUri =
    primaryImage?.mediumUrl || primaryImage?.url || null;
  const detailPlaceholderUri =
    primaryImage?.thumbnailUrl || primaryImage?.tinyPreview || null;
  const currentImageIdentity = `${accountScope}:${pinId || ''}:${detailImageUri || ''}:${imageRetryCount}`;
  activePinIdentityRef.current = currentImageIdentity;

  const hasOverlayOpen =
    fullscreenVisible || boardPickerVisible || optionsVisible || reportVisible;

  const measurePhotoVisibility = useCallback(() => {
    const photoNode = photoFrameRef.current;
    const viewportNode = listViewportRef.current;
    if (!photoNode || typeof photoNode.measureInWindow !== 'function') {
      return;
    }

    const evaluateWithViewport = (viewportRect) => {
      if (!photoFrameRef.current) return;
      photoFrameRef.current.measureInWindow((_px, py, _pw, ph) => {
        if (!Number.isFinite(py) || !Number.isFinite(ph) || ph <= 0) {
          setPhotoVisibleEnough(false);
          return;
        }
        const qualified = isPhotoQualifiedVisible(
          { y: py, height: ph },
          viewportRect,
          0.5
        );
        setPhotoVisibleEnough((prev) => (prev === qualified ? prev : qualified));
      });
    };

    if (viewportNode && typeof viewportNode.measureInWindow === 'function') {
      viewportNode.measureInWindow((_vx, vy, _vw, vh) => {
        if (Number.isFinite(vy) && Number.isFinite(vh) && vh > 0) {
          const rect = { top: vy, bottom: vy + vh };
          viewportRectRef.current = rect;
          evaluateWithViewport(rect);
        } else if (viewportRectRef.current) {
          evaluateWithViewport(viewportRectRef.current);
        }
      });
    } else if (viewportRectRef.current) {
      evaluateWithViewport(viewportRectRef.current);
    }
  }, []);

  const showToast = useCallback((nextToast) => {
    setToast(nextToast);
  }, []);

  useEffect(() => {
    if (!toast || toast.persistent) return undefined;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  // AppState tracking for Creator Program view timer
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  // Reset per-pin local view state when navigating between pins or switching accounts
  useEffect(() => {
    viewSentRef.current = false;
    setImageReady(false);
    setImageLoadFailed(false);
    setImageRetryCount(0);
    setPhotoVisibleEnough(false);
  }, [pinId, accountScope]);

  // Re-measure photo visibility on layout, focus, viewport size, or image load changes
  useEffect(() => {
    if (!pin || !isFocused || !appActive || hasOverlayOpen) return undefined;
    const frameId = requestAnimationFrame(() => {
      measurePhotoVisibility();
    });
    return () => cancelAnimationFrame(frameId);
  }, [
    pin,
    isFocused,
    appActive,
    hasOverlayOpen,
    imageReady,
    windowHeight,
    windowWidth,
    measurePhotoVisibility,
  ]);

  // Creator Program 3-second continuous qualified view tracking
  useEffect(() => {
    if (
      !isAuthenticated ||
      !pin ||
      !pin.rewardEligible ||
      isOwner ||
      !isFocused ||
      !appActive ||
      !imageReady ||
      imageLoadFailed ||
      !photoVisibleEnough ||
      hasOverlayOpen ||
      viewSentRef.current
    ) {
      return undefined;
    }

    let cancelled = false;
    let timer = null;

    const startViewQualification = async () => {
      try {
        const res = await api.createViewSession(pin.id);
        if (cancelled || !res?.data?.eligible || !res?.data?.token) {
          return;
        }
        const token = res.data.token;
        timer = setTimeout(async () => {
          if (cancelled || viewSentRef.current) return;
          viewSentRef.current = true;
          try {
            await api.submitQualifiedView(pin.id, token);
          } catch {
            // Silently ignore rejected/stale view tokens without disturbing reading UX.
          }
        }, 3150);
      } catch {
        // Ignore non-blocking view session errors.
      }
    };

    startViewQualification();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    isAuthenticated,
    pin,
    isOwner,
    isFocused,
    appActive,
    imageReady,
    imageLoadFailed,
    photoVisibleEnough,
    hasOverlayOpen,
  ]);

  // Resume pending action after guest authenticates and returns to this pin
  useEffect(() => {
    if (!isAuthenticated || !pin || !resumeAction || resumedRef.current) return;
    resumedRef.current = true;
    clearPendingIntent();

    if (resumeAction === 'save') {
      setBoardPickerVisible(true);
    } else if (resumeAction === 'like' && !pin.liked) {
      handleToggleLike();
    } else if (resumeAction === 'download' && pin.allowDownload) {
      handleDownload();
    }
  }, [isAuthenticated, pin, resumeAction]);

  const invalidatePinData = () => {
    queryClient.invalidateQueries({ queryKey: [accountScope, 'pin', pinId] });
    queryClient.invalidateQueries({ queryKey: [accountScope, 'feed'] });
    queryClient.invalidateQueries({ queryKey: [accountScope, 'ownedBoards'] });
    queryClient.invalidateQueries({ queryKey: [accountScope, 'userBoards'] });
    queryClient.invalidateQueries({ queryKey: [accountScope, 'savedPins'] });
  };

  const requireAuthOrRedirect = (action, reason) => {
    if (isAuthenticated) return true;
    savePendingIntent({
      action,
      pinId,
      returnPath: `/pin/${pinId}`,
      reason,
    });
    router.push('/auth/login');
    return false;
  };

  const handleToggleLike = async () => {
    if (!pin || likeBusy) return;
    if (!requireAuthOrRedirect('like', 'Sign in to like this photograph.')) {
      return;
    }

    const previousPin = pin;
    const nextLiked = !pin.liked;
    const nextCount = Math.max(0, pin.likeCount + (nextLiked ? 1 : -1));

    setLikeBusy(true);
    queryClient.setQueryData([accountScope, 'pin', pinId], (old) =>
      old?.data
        ? { ...old, data: { ...old.data, liked: nextLiked, likeCount: nextCount } }
        : old
    );

    try {
      if (nextLiked) {
        const res = await api.likePin(pin.id);
        queryClient.setQueryData([accountScope, 'pin', pinId], (old) =>
          old?.data
            ? {
                ...old,
                data: {
                  ...old.data,
                  liked: true,
                  likeCount: res.data.likeCount,
                },
              }
            : old
        );
      } else {
        await api.unlikePin(pin.id);
      }
      queryClient.invalidateQueries({ queryKey: [accountScope, 'feed'] });
    } catch (error) {
      // Rollback optimistic update on failure
      queryClient.setQueryData([accountScope, 'pin', pinId], (old) =>
        old?.data ? { ...old, data: previousPin } : old
      );
      showToast({
        message: error?.message || 'Could not update like. Please try again.',
      });
    } finally {
      setLikeBusy(false);
    }
  };

  const handleOpenSave = () => {
    if (!pin) return;
    if (
      !requireAuthOrRedirect('save', 'Sign in to save this photograph to a board.')
    ) {
      return;
    }
    setBoardPickerVisible(true);
  };

  const handleUndoSave = async (board) => {
    try {
      await api.removePinFromBoard(board.id, pin.id);
      invalidatePinData();
      showToast({ message: `Removed from ${board.title}.` });
    } catch {
      showToast({
        message: `Could not undo save on ${board.title}.`,
        actionLabel: 'Retry Undo',
        onAction: () => handleUndoSave(board),
      });
    }
  };

  const handleToggleBoardMembership = async (board, shouldSave) => {
    if (shouldSave) {
      await api.savePinToBoard(board.id, pin.id);
      invalidatePinData();
      setBoardPickerVisible(false);
      showToast({
        message: `Saved to ${board.title}`,
        boardId: board.id,
        undoBoard: board,
      });
    } else {
      await api.removePinFromBoard(board.id, pin.id);
      invalidatePinData();
      showToast({ message: `Removed from ${board.title}` });
    }
  };

  const handleCreateBoardWithPin = async (payload) => {
    const res = await api.createBoard(payload);
    const createdBoard = res.data;
    invalidatePinData();
    setBoardPickerVisible(false);
    showToast({
      message: `Saved to ${createdBoard.title}`,
      boardId: createdBoard.id,
      undoBoard: createdBoard,
    });
  };

  const handleShare = async () => {
    if (!pin) return;
    setOptionsVisible(false);
    const shareUrl = buildSharePinUrl(pin.id);
    try {
      await Share.share({
        title: pin.title,
        message: `${pin.title} on Folio — ${shareUrl}`,
        url: shareUrl,
      });
    } catch {
      // Neutral on cancel or OS error
    }
  };

  const handleCopyLink = async () => {
    if (!pin) return;
    setOptionsVisible(false);
    const shareUrl = buildSharePinUrl(pin.id);
    await Clipboard.setStringAsync(shareUrl);
    showToast({ message: 'LAN preview link copied.' });
  };

  const handleDownload = async () => {
    if (!pin || downloadBusy) return;
    setOptionsVisible(false);
    if (
      !requireAuthOrRedirect(
        'download',
        'Sign in to download permitted photographs.'
      )
    ) {
      return;
    }
    if (!pin.allowDownload) {
      showToast({ message: 'Downloads are disabled for this post.' });
      return;
    }

    setDownloadBusy(true);
    let tempFile = null;
    const controller = new AbortController();
    downloadAbortRef.current = controller;

    try {
      // Request minimal write-only photo library permission on SDK 58
      const permission = await requestPermissionsAsync(true, ['photo']);
      if (!permission.granted) {
        if (permission.canAskAgain === false) {
          Alert.alert(
            'Photo library permission needed',
            'Enable photo library access in your device Settings to save images.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings() },
            ]
          );
        } else {
          showToast({ message: 'Photo library permission was denied.' });
        }
        return;
      }

      const token = getApiToken();
      const safePinId = String(pin.id).replace(/[^a-zA-Z0-9_-]/g, '');
      tempFile = new File(
        Paths.cache,
        `folio-dl-${safePinId || 'photo'}-${Date.now()}.jpg`
      );

      const downloaded = await File.downloadFileAsync(
        api.getPinDownloadUrl(pin.id),
        tempFile,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          idempotent: true,
          signal: controller.signal,
        }
      );

      if (!downloaded?.uri || !tempFile.exists || tempFile.size === 0) {
        throw new Error('Downloaded image file was empty. Please try again.');
      }

      await Asset.create(downloaded.uri);
      showToast({ message: 'Saved photograph to your photo library.' });
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      const rawMsg = String(error?.message || '');
      if (rawMsg.includes('403')) {
        showToast({ message: 'Downloads are disabled by the creator.' });
      } else if (rawMsg.includes('404')) {
        showToast({ message: 'This photograph is no longer available to download.' });
      } else if (rawMsg.includes('401')) {
        showToast({ message: 'Please sign in again to download this photograph.' });
      } else {
        showToast({
          message: rawMsg || 'Download failed. Please try again.',
        });
      }
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
      if (tempFile) {
        try {
          if (tempFile.exists) {
            tempFile.delete();
          }
        } catch {
          // Ignore temporary file cleanup errors
        }
      }
      setDownloadBusy(false);
    }
  };

  const handleHidePin = async () => {
    setOptionsVisible(false);
    if (!requireAuthOrRedirect('hide', 'Sign in to hide pins from your feed.')) {
      return;
    }
    try {
      await api.hidePin(pin.id);
      queryClient.invalidateQueries({ queryKey: [accountScope, 'feed'] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'search'] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'pinRelated'] });
      showToast({ message: 'Hidden from your discovery feed.' });
    } catch (error) {
      showToast({ message: error?.message || 'Could not hide pin.' });
    }
  };

  const handleSubmitReport = async () => {
    if (reportBusy) return;
    const finalReason =
      reportReason === 'Other' ? customReason.trim() : reportReason;
    if (!finalReason) {
      Alert.alert('Reason required', 'Please enter a brief reason for your report.');
      return;
    }

    setReportBusy(true);
    try {
      await api.reportPin(pin.id, finalReason);
      setReportVisible(false);
      setCustomReason('');
      showToast({ message: 'Report received. Thank you for helping keep Folio safe.' });
    } catch (error) {
      Alert.alert('Report failed', error?.message || 'Please try again.');
    } finally {
      setReportBusy(false);
    }
  };

  const handleDeletePin = () => {
    setOptionsVisible(false);
    Alert.alert(
      'Delete this post?',
      'This removes the photograph from Folio and boards. Any past simulated creator reward history stays in your private analytics.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deletePin(pin.id);
              queryClient.invalidateQueries({ queryKey: [accountScope, 'feed'] });
              queryClient.invalidateQueries({ queryKey: [accountScope, 'userPins'] });
              queryClient.invalidateQueries({ queryKey: [accountScope, 'savedPins'] });
              queryClient.invalidateQueries({ queryKey: [accountScope, 'ownedBoards'] });
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/');
              }
            } catch (error) {
              Alert.alert('Delete failed', error?.message || 'Please try again.');
            }
          },
        },
      ]
    );
  };

  const handleSafeBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const relatedPins = relatedQuery.data?.data?.related || [];
  const discoverPins = relatedQuery.data?.data?.discover || [];

  const suggestionItems = useMemo(() => {
    const rows = [];
    const seen = new Set();

    const uniqueRelated = [];
    for (const item of relatedPins) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id);
        uniqueRelated.push(item);
      }
    }

    const uniqueDiscover = [];
    for (const item of discoverPins) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id);
        uniqueDiscover.push(item);
      }
    }

    if (uniqueRelated.length > 0) {
      rows.push({
        kind: 'heading',
        id: 'heading-related',
        title: 'More to explore',
      });
      uniqueRelated.forEach((item, colIndex) => {
        rows.push({ kind: 'pin', id: item.id, pin: item, colIndex });
      });
    }

    if (uniqueDiscover.length > 0) {
      rows.push({
        kind: 'heading',
        id: 'heading-discover',
        title: 'More to discover',
      });
      uniqueDiscover.forEach((item, colIndex) => {
        rows.push({ kind: 'pin', id: item.id, pin: item, colIndex });
      });
    }

    return rows;
  }, [relatedPins, discoverPins]);

  const renderDetailHeader = () => (
    <View style={styles.detailHeader}>
      {/* Main 5:8 Cover Photo Container */}
      <View
        ref={photoFrameRef}
        collapsable={false}
        onLayout={measurePhotoVisibility}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open full uncropped photo of ${pin.title}`}
          style={styles.photoContainer}
          onPress={() => {
            if (!imageLoadFailed) {
              setFullscreenVisible(true);
            }
          }}
        >
          {imageLoadFailed ? (
            <View style={styles.photoErrorWrap}>
              <Lucide name="image-off" size={28} color={COLORS.muted} />
              <Text style={styles.photoErrorText}>Could not load photograph.</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.photoRetryBtn}
                onPress={() => {
                  setImageLoadFailed(false);
                  setImageReady(false);
                  setImageRetryCount((c) => c + 1);
                }}
              >
                <Text style={styles.photoRetryText}>Retry photo</Text>
              </Pressable>
            </View>
          ) : detailImageUri ? (
            <Image
              key={currentImageIdentity}
              source={{ uri: detailImageUri }}
              placeholder={
                detailPlaceholderUri ? { uri: detailPlaceholderUri } : undefined
              }
              placeholderContentFit="cover"
              recyclingKey={pin.id}
              style={styles.photo}
              contentFit="cover"
              transition={150}
              cachePolicy="memory-disk"
              priority="high"
              onLoad={() => {
                if (activePinIdentityRef.current !== currentImageIdentity) return;
                setImageLoadFailed(false);
                setImageReady(true);
                measurePhotoVisibility();
              }}
              onError={() => {
                if (activePinIdentityRef.current !== currentImageIdentity) return;
                setImageReady(false);
                setImageLoadFailed(true);
              }}
            />
          ) : null}
          {!imageLoadFailed ? (
            <View style={styles.expandBadge}>
              <Lucide name="maximize-2" size={16} color={COLORS.surface} />
            </View>
          ) : null}
        </Pressable>
      </View>
      {/* End Main 5:8 Cover Photo Container */}

      {/* Action Row Container */}
      <View style={styles.actionRow}>
        <View style={styles.actionGroupLeft}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              pin.liked
                ? `Unlike, ${pin.likeCount} likes`
                : `Like, ${pin.likeCount} likes`
            }
            disabled={likeBusy}
            style={styles.iconAction}
            onPress={handleToggleLike}
          >
            <Lucide
              name="heart"
              size={22}
              color={pin.liked ? COLORS.reaction : COLORS.ink}
            />
            <Text
              style={[
                styles.likeCount,
                pin.liked && styles.likeCountActive,
              ]}
            >
              {pin.likeCount}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share pin"
            style={styles.iconButton}
            onPress={handleShare}
          >
            <Lucide name="share-2" size={20} color={COLORS.ink} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="More options"
            style={styles.iconButton}
            onPress={() => setOptionsVisible(true)}
          >
            <Lucide name="ellipsis" size={20} color={COLORS.ink} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isSaved ? 'Manage saved boards' : 'Save pin to a board'
          }
          style={[styles.saveButton, isSaved && styles.savedButton]}
          onPress={handleOpenSave}
        >
          <Text
            style={[
              styles.saveButtonText,
              isSaved && styles.savedButtonText,
            ]}
          >
            {isSaved ? 'Saved' : 'Save'}
          </Text>
        </Pressable>
      </View>
      {/* End Action Row Container */}

      {/* Creator Row Container */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View creator ${pin.creator.displayName}`}
        style={styles.creatorRow}
        onPress={() => {
          if (isOwner) {
            router.push('/(tabs)/profile');
          } else {
            router.push({
              pathname: '/user/[id]',
              params: { id: pin.creator.id },
            });
          }
        }}
      >
        <View style={styles.creatorAvatar}>
          {pin.creator.avatarUrl ? (
            <Image
              source={{ uri: pin.creator.avatarUrl }}
              style={styles.creatorAvatarImg}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <Lucide name="user-round" size={18} color={COLORS.ink} />
          )}
        </View>
        <View style={styles.creatorInfo}>
          <Text style={styles.creatorName}>{pin.creator.displayName}</Text>
          <Text style={styles.creatorHandle}>@{pin.creator.username}</Text>
        </View>
        <Lucide name="chevron-right" size={18} color={COLORS.muted} />
      </Pressable>
      {/* End Creator Row Container */}

      {/* Pin Info Container */}
      <View style={styles.pinInfo}>
        <View style={styles.metaHeader}>
          <View style={styles.categoryPill}>
            <Text style={styles.categoryPillText}>{pin.category.name}</Text>
          </View>
          {pin.allowDownload ? (
            <View style={styles.downloadBadge}>
              <Lucide name="download" size={13} color={COLORS.muted} />
              <Text style={styles.downloadBadgeText}>Downloadable</Text>
            </View>
          ) : null}
        </View>

        {pin.description ? (
          <Text style={styles.description}>{pin.description}</Text>
        ) : null}

        {pin.tags?.length > 0 ? (
          <View style={styles.tagsRow}>
            {pin.tags.map((tag) => (
              <Pressable
                key={tag}
                accessibilityRole="button"
                style={styles.tagChip}
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/search',
                    params: { q: tag },
                  })
                }
              >
                <Text style={styles.tagText}>#{tag}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      {/* End Pin Info Container */}

      {/* Related Status Feedback */}
      {relatedQuery.isLoading || relatedQuery.isError ? (
        <View style={styles.relatedSection}>
          {relatedQuery.isLoading ? (
            <ActivityIndicator color={COLORS.ink} style={styles.relatedLoader} />
          ) : (
            <StatePanel
              compact
              icon="refresh-cw"
              title="Could not load related ideas"
              actionLabel="Retry"
              onAction={() => relatedQuery.refetch()}
            />
          )}
        </View>
      ) : null}
      {/* End Related Status Feedback */}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      {/* Stack Header */}
      <Stack.Screen
        options={{
          title: pin?.title || 'Pin Detail',
          headerBackButtonDisplayMode: 'minimal',
          headerTransparent: false,
          headerTitleStyle: {
            color: COLORS.ink,
            fontSize: 22,
            fontFamily: FONTS.serif,
          },
        }}
      />
      {/* End Stack Header */}

      {pinQuery.isLoading ? (
        <View style={styles.centered}>
          <StatePanel loading title="Loading pin" message="Fetching photograph details..." />
        </View>
      ) : pinQuery.isError || !pin ? (
        <View style={styles.centered}>
          <StatePanel
            icon="image-off"
            title={
              pinQuery.error?.status === 404
                ? 'Pin unavailable'
                : 'Could not load pin'
            }
            message={
              pinQuery.error?.status === 404
                ? 'This photograph was deleted or is no longer available.'
                : pinQuery.error?.message || 'Check your connection and try again.'
            }
            actionLabel={pinQuery.error?.status === 404 ? 'Go back' : 'Retry'}
            onAction={
              pinQuery.error?.status === 404
                ? handleSafeBack
                : () => pinQuery.refetch()
            }
            secondaryLabel={pinQuery.error?.status !== 404 ? 'Go back' : undefined}
            onSecondaryAction={
              pinQuery.error?.status !== 404 ? handleSafeBack : undefined
            }
          />
        </View>
      ) : (
        <View
          ref={listViewportRef}
          collapsable={false}
          style={styles.flex}
          onLayout={measurePhotoVisibility}
        >
          <FlashList
            data={suggestionItems}
            masonry
            numColumns={2}
            drawDistance={450}
            keyExtractor={(item) => item.id}
            getItemType={(item) => item.kind}
            overrideItemLayout={(layout, item) => {
              if (item.kind === 'heading') {
                layout.span = 2;
              }
            }}
            ListHeaderComponent={renderDetailHeader()}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={100}
            onScroll={measurePhotoVisibility}
            onScrollEndDrag={measurePhotoVisibility}
            onMomentumScrollEnd={measurePhotoVisibility}
            renderItem={({ item }) => {
              if (item.kind === 'heading') {
                return (
                  <View style={styles.suggestionHeadingWrap}>
                    <Text style={styles.sectionTitle}>{item.title}</Text>
                  </View>
                );
              }
              return (
                <View
                  style={
                    item.colIndex % 2 === 0
                      ? styles.leftColumnItem
                      : styles.rightColumnItem
                  }
                >
                  <PinCard
                    pin={item.pin}
                    onPress={(p) =>
                      router.push({ pathname: '/pin/[id]', params: { id: p.id } })
                    }
                  />
                </View>
              );
            }}
          />
        </View>
      )}

      {/* Feedback Toast */}
      {toast ? (
        <View style={styles.toast} accessibilityRole="alert">
          <Text style={styles.toastText} numberOfLines={2}>
            {toast.message}
          </Text>
          <View style={styles.toastActions}>
            {toast.boardId ? (
              <Pressable
                accessibilityRole="button"
                style={styles.toastBtn}
                onPress={() => {
                  const targetBoardId = toast.boardId;
                  setToast(null);
                  router.push({
                    pathname: '/board/[id]',
                    params: { id: targetBoardId },
                  });
                }}
              >
                <Text style={styles.toastBtnText}>View board</Text>
              </Pressable>
            ) : null}
            {toast.undoBoard ? (
              <Pressable
                accessibilityRole="button"
                style={styles.toastBtn}
                onPress={() => {
                  const b = toast.undoBoard;
                  setToast(null);
                  handleUndoSave(b);
                }}
              >
                <Text style={styles.toastBtnText}>Undo</Text>
              </Pressable>
            ) : null}
            {toast.actionLabel && toast.onAction ? (
              <Pressable
                accessibilityRole="button"
                style={styles.toastBtn}
                onPress={toast.onAction}
              >
                <Text style={styles.toastBtnText}>{toast.actionLabel}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
      {/* End Feedback Toast */}

      {/* Fullscreen Uncropped Viewer */}
      <FullscreenPhotoModal
        visible={fullscreenVisible}
        imageUrl={primaryImage?.url}
        previewUrl={primaryImage?.mediumUrl || primaryImage?.thumbnailUrl}
        title={pin?.title}
        onClose={() => setFullscreenVisible(false)}
      />
      {/* End Fullscreen Uncropped Viewer */}

      {/* Board Picker Sheet */}
      <BoardPickerSheet
        visible={boardPickerVisible}
        pinId={pinId}
        savedBoardIds={savedBoardIds}
        onClose={() => setBoardPickerVisible(false)}
        onToggleBoard={handleToggleBoardMembership}
        onCreateBoardWithPin={handleCreateBoardWithPin}
      />
      {/* End Board Picker Sheet */}

      {/* Pin Options Sheet */}
      <Modal
        visible={optionsVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setOptionsVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalDismiss}
            onPress={() => setOptionsVisible(false)}
          />
          <View style={styles.optionsSheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Options</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.sheetClose}
                onPress={() => setOptionsVisible(false)}
              >
                <Lucide name="x" size={20} color={COLORS.ink} />
              </Pressable>
            </View>

            <Pressable style={styles.optionRow} onPress={handleShare}>
              <Lucide name="share-2" size={20} color={COLORS.ink} />
              <Text style={styles.optionText}>Share post</Text>
            </Pressable>

            <Pressable style={styles.optionRow} onPress={handleCopyLink}>
              <Lucide name="link" size={20} color={COLORS.ink} />
              <Text style={styles.optionText}>Copy LAN preview link</Text>
            </Pressable>

            {pin?.allowDownload ? (
              <Pressable
                style={styles.optionRow}
                disabled={downloadBusy}
                onPress={handleDownload}
              >
                <Lucide name="download" size={20} color={COLORS.ink} />
                <Text style={styles.optionText}>
                  {downloadBusy ? 'Downloading...' : 'Download image'}
                </Text>
              </Pressable>
            ) : null}

            {isOwner ? (
              <>
                <Pressable
                  style={styles.optionRow}
                  onPress={() => {
                    setOptionsVisible(false);
                    router.push({
                      pathname: '/pin/edit/[id]',
                      params: { id: pin.id },
                    });
                  }}
                >
                  <Lucide name="pencil" size={20} color={COLORS.ink} />
                  <Text style={styles.optionText}>Edit post</Text>
                </Pressable>

                <Pressable style={styles.optionRow} onPress={handleDeletePin}>
                  <Lucide name="trash-2" size={20} color={COLORS.danger} />
                  <Text style={[styles.optionText, styles.dangerText]}>
                    Delete post
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable style={styles.optionRow} onPress={handleHidePin}>
                  <Lucide name="eye-off" size={20} color={COLORS.ink} />
                  <Text style={styles.optionText}>Hide from feed</Text>
                </Pressable>

                <Pressable
                  style={styles.optionRow}
                  onPress={() => {
                    setOptionsVisible(false);
                    if (
                      requireAuthOrRedirect('report', 'Sign in to report a post.')
                    ) {
                      setReportVisible(true);
                    }
                  }}
                >
                  <Lucide name="flag" size={20} color={COLORS.danger} />
                  <Text style={[styles.optionText, styles.dangerText]}>
                    Report post
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
      {/* End Pin Options Sheet */}

      {/* Report Modal */}
      <Modal
        visible={reportVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setReportVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalDismiss}
            onPress={() => setReportVisible(false)}
          />
          <View style={styles.optionsSheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Report post</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.sheetClose}
                onPress={() => setReportVisible(false)}
              >
                <Lucide name="x" size={20} color={COLORS.ink} />
              </Pressable>
            </View>

            {REPORT_REASONS.map((reason) => {
              const selected = reportReason === reason;
              return (
                <Pressable
                  key={reason}
                  style={[styles.reasonRow, selected && styles.reasonRowSelected]}
                  onPress={() => setReportReason(reason)}
                >
                  <Text style={styles.reasonText}>{reason}</Text>
                  {selected ? (
                    <Lucide name="check" size={18} color={COLORS.ink} />
                  ) : null}
                </Pressable>
              );
            })}

            {reportReason === 'Other' ? (
              <TextInput
                value={customReason}
                onChangeText={setCustomReason}
                placeholder="Describe the issue..."
                placeholderTextColor={COLORS.muted}
                style={styles.reportInput}
                multiline
              />
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={reportBusy}
              style={[styles.submitReportBtn, reportBusy && styles.disabledBtn]}
              onPress={handleSubmitReport}
            >
              {reportBusy ? (
                <ActivityIndicator color={COLORS.surface} size="small" />
              ) : (
                <Text style={styles.submitReportText}>Submit report</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
      {/* End Report Modal */}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  flex: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: 90,
  },
  detailHeader: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xs,
    gap: SPACING.md,
  },
  suggestionHeadingWrap: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  photoErrorWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    gap: SPACING.sm,
    backgroundColor: COLORS.warm,
  },
  photoErrorText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.muted,
  },
  photoRetryBtn: {
    minHeight: 40,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRetryText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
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
  photoContainer: {
    width: '100%',
    aspectRatio: 5 / 8,
    borderRadius: RADII.image,
    overflow: 'hidden',
    backgroundColor: COLORS.subtle,
    position: 'relative',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  expandBadge: {
    position: 'absolute',
    right: SPACING.sm,
    bottom: SPACING.sm,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(36, 31, 32, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.xs,
  },
  actionGroupLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconAction: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: SPACING.sm,
    gap: SPACING.xs,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likeCount: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  likeCountActive: {
    color: COLORS.reaction,
  },
  saveButton: {
    minHeight: 44,
    minWidth: 96,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedButton: {
    backgroundColor: COLORS.subtle,
    borderWidth: 1,
    borderColor: COLORS.divider,
  },
  saveButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  savedButtonText: {
    color: COLORS.ink,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.divider,
    gap: SPACING.md,
  },
  creatorAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  creatorAvatarImg: {
    width: '100%',
    height: '100%',
  },
  creatorInfo: {
    flex: 1,
  },
  creatorName: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  creatorHandle: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  pinInfo: {
    gap: SPACING.sm,
  },
  metaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  categoryPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
  },
  categoryPillText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.ink,
  },
  downloadBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  downloadBadgeText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  description: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.muted,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  tagChip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.warm,
  },
  tagText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.ink,
  },
  relatedSection: {
    marginTop: SPACING.md,
    gap: SPACING.lg,
  },
  relatedLoader: {
    marginVertical: SPACING.lg,
  },
  relatedBlock: {
    gap: SPACING.md,
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: COLORS.ink,
  },
  relatedGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  relatedCol: {
    flex: 1,
  },
  toast: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    bottom: SPACING.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  toastText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.surface,
  },
  toastActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  toastBtn: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  toastBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.surface,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalDismiss: {
    flex: 1,
  },
  optionsSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.sm,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  sheetTitle: {
    fontFamily: FONTS.serif,
    fontSize: 25,
    color: COLORS.ink,
  },
  sheetClose: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    gap: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
  },
  optionText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  dangerText: {
    color: COLORS.danger,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.image,
    backgroundColor: COLORS.subtle,
  },
  reasonRowSelected: {
    backgroundColor: COLORS.warm,
    borderWidth: 1,
    borderColor: COLORS.ink,
  },
  reasonText: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.ink,
  },
  reportInput: {
    minHeight: 80,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.divider,
    borderRadius: RADII.image,
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.ink,
    textAlignVertical: 'top',
  },
  submitReportBtn: {
    minHeight: 50,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  submitReportText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
});

export default PinDetail;
