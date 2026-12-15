import { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Lucide } from '@react-native-vector-icons/lucide';
import { COLORS, FONTS, RADII, SPACING } from '../constants/theme';

const FullscreenPhotoModal = ({ visible, imageUrl, previewUrl, title, onClose }) => {
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        {/* Top Close Controls */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 15) + 5 }]}>
          <Text style={styles.title} numberOfLines={1}>
            {title || 'Photo'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close full-screen photo"
            style={styles.closeButton}
            onPress={onClose}
          >
            <Lucide name="x" size={22} color={COLORS.surface} />
          </Pressable>
        </View>
        {/* End Top Close Controls */}

        {/* Fullscreen Image Area */}
        <View style={[styles.imageStage, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {failed ? (
            <View style={styles.errorState}>
              <Text style={styles.errorText}>Could not load full photo.</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.retryButton}
                onPress={() => {
                  setFailed(false);
                  setRetryKey((k) => k + 1);
                }}
              >
                <Text style={styles.retryLabel}>Retry</Text>
              </Pressable>
            </View>
          ) : visible && imageUrl ? (
            <Image
              key={`${imageUrl}-${retryKey}`}
              source={{ uri: imageUrl }}
              placeholder={previewUrl ? { uri: previewUrl } : undefined}
              placeholderContentFit="contain"
              style={styles.fullImage}
              contentFit="contain"
              transition={150}
              cachePolicy="memory-disk"
              priority="high"
              onError={() => setFailed(true)}
            />
          ) : null}
        </View>
        {/* End Fullscreen Image Area */}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.backdrop,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.sm,
    gap: SPACING.md,
  },
  title: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.surface,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageStage: {
    flex: 1,
    paddingHorizontal: SPACING.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  errorState: {
    alignItems: 'center',
    gap: SPACING.md,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.surface,
  },
  retryButton: {
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryLabel: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
});

export default FullscreenPhotoModal;
