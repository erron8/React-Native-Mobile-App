import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Lucide } from '@react-native-vector-icons/lucide';
import { COLORS, FONTS, RADII, SPACING } from '../constants/theme';

const StatePanel = ({
  icon = 'sparkles',
  title,
  message,
  loading = false,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
  compact = false,
}) => {
  return (
    <View style={[styles.panel, compact && styles.compactPanel]}>
      {/* State Visual */}
      {loading ? (
        <ActivityIndicator size="small" color={COLORS.ink} />
      ) : (
        <View style={styles.iconCircle}>
          <Lucide name={icon} size={22} color={COLORS.ink} />
        </View>
      )}
      {/* End State Visual */}

      {/* State Copy */}
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {/* End State Copy */}

      {/* State Actions */}
      {actionLabel || secondaryLabel ? (
        <View style={styles.actions}>
          {actionLabel && onAction ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              style={styles.primaryButton}
              onPress={onAction}
            >
              <Text style={styles.primaryLabel}>{actionLabel}</Text>
            </Pressable>
          ) : null}

          {secondaryLabel && onSecondaryAction ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={secondaryLabel}
              style={styles.secondaryButton}
              onPress={onSecondaryAction}
            >
              <Text style={styles.secondaryLabel}>{secondaryLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {/* End State Actions */}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: {
    marginHorizontal: SPACING.lg,
    marginVertical: SPACING.md,
    padding: SPACING.xl,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  compactPanel: {
    marginHorizontal: 0,
    padding: SPACING.lg,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.divider,
  },
  title: {
    alignSelf: 'stretch',
    fontFamily: FONTS.bold,
    fontSize: 17,
    lineHeight: 22,
    color: COLORS.ink,
    textAlign: 'center',
  },
  message: {
    alignSelf: 'stretch',
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  primaryButton: {
    minHeight: 45,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryLabel: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  secondaryButton: {
    minHeight: 45,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
});

export default StatePanel;
