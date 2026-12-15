import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Lucide } from '@react-native-vector-icons/lucide';
import { COLORS, FONTS, RADII, SPACING } from '../constants/theme';

const BoardCard = ({ board, showPrivacyLock = false, onPress }) => {
  const coverUrls = board?.coverUrls || [];
  const pinLabel = board.pinCount === 1 ? '1 pin' : `${board.pinCount} pins`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${board.title}, ${pinLabel}${board.isPrivate ? ', private' : ''}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={() => onPress(board)}
    >
      {/* Board Cover Container */}
      <View style={styles.coverContainer}>
        {coverUrls.length >= 2 ? (
          <>
            <Image
              source={{ uri: coverUrls[0] }}
              recyclingKey={`${board.id}-0`}
              style={styles.coverHalf}
              contentFit="cover"
              transition={140}
              cachePolicy="memory-disk"
            />
            <Image
              source={{ uri: coverUrls[1] }}
              recyclingKey={`${board.id}-1`}
              style={styles.coverHalf}
              contentFit="cover"
              transition={140}
              cachePolicy="memory-disk"
            />
          </>
        ) : coverUrls.length === 1 ? (
          <Image
            source={{ uri: coverUrls[0] }}
            recyclingKey={`${board.id}-0`}
            style={styles.coverFull}
            contentFit="cover"
            transition={140}
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.emptyCover}>
            <Lucide name="folder" size={24} color={COLORS.muted} />
          </View>
        )}
      </View>
      {/* End Board Cover Container */}

      {/* Board Info Container */}
      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={1}>
          {board.title}
        </Text>
        {showPrivacyLock && board.isPrivate ? (
          <Lucide name="lock" size={14} color={COLORS.muted} />
        ) : null}
      </View>
      <Text style={styles.meta}>{pinLabel}</Text>
      {/* End Board Info Container */}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    gap: SPACING.xs,
  },
  pressed: {
    opacity: 0.88,
  },
  coverContainer: {
    width: '100%',
    aspectRatio: 1.35,
    flexDirection: 'row',
    gap: SPACING.xs,
    borderRadius: RADII.image,
    overflow: 'hidden',
    backgroundColor: COLORS.subtle,
  },
  coverHalf: {
    flex: 1,
    height: '100%',
    backgroundColor: COLORS.subtle,
  },
  coverFull: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.subtle,
  },
  emptyCover: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.warm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  title: {
    flexShrink: 1,
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.ink,
  },
  meta: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.muted,
  },
});

export default BoardCard;
