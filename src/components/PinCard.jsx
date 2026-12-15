import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { COLORS, FONTS, RADII, SPACING } from '../constants/theme';

const getBoundedAspectRatio = (image) => {
  if (!image || !image.width || !image.height) {
    return 0.78;
  }
  const raw = image.width / image.height;
  return Math.min(1.45, Math.max(0.58, raw));
};

const PinCard = ({ pin, onPress }) => {
  const primaryImage = pin?.images?.[0] || null;
  const aspectRatio = getBoundedAspectRatio(primaryImage);
  const feedUri = primaryImage?.thumbnailUrl || primaryImage?.mediumUrl || primaryImage?.url || null;
  const placeholderSource = primaryImage?.tinyPreview
    ? { uri: primaryImage.tinyPreview }
    : undefined;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={pin.title}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={() => onPress(pin)}
    >
      {/* Photo Container */}
      <View style={[styles.photoFrame, { aspectRatio }]}>
        {feedUri ? (
          <Image
            source={{ uri: feedUri }}
            placeholder={placeholderSource}
            placeholderContentFit="cover"
            recyclingKey={pin.id}
            style={styles.photo}
            contentFit="cover"
            transition={140}
            cachePolicy="memory-disk"
            priority="normal"
          />
        ) : null}
      </View>
      {/* End Photo Container */}

      {/* Title Container */}
      <Text style={styles.title} numberOfLines={2}>
        {pin.title}
      </Text>
      {/* End Title Container */}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  pressed: {
    opacity: 0.88,
  },
  photoFrame: {
    width: '100%',
    borderRadius: RADII.image,
    backgroundColor: COLORS.warm,
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.ink,
  },
});

export default PinCard;
