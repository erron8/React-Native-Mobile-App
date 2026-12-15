import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const CreatorEnrollScreen = () => {
  const router = useRouter();
  const { refreshMe } = useAuth();
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleEnroll = async () => {
    if (!acknowledged || submitting) return;
    setErrorMessage('');
    setSubmitting(true);
    try {
      await api.enrollCreator();
      await refreshMe();
      router.replace('/creator');
    } catch (error) {
      setErrorMessage(error?.message || 'Enrollment failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Enrollment Heading */}
        <Text style={styles.heading}>Enroll in Creator Studio</Text>
        <Text style={styles.subtitle}>
          Enrollment applies prospectively to your original published photographs.
        </Text>
        {/* End Enrollment Heading */}

        {/* Terms Summary */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Simulation terms</Text>
          <Text style={styles.cardText}>
            1. Reward per 1,000 qualified views is simulated at Rp10.000 per individual eligible post.
          </Text>
          <Text style={styles.cardText}>
            2. All balances, rewards, and reward history rows are academic classroom simulations with no cash value, payment processing, or withdrawals.
          </Text>
          <Text style={styles.cardText}>
            3. Only authenticated non-owner views lasting 3 uninterrupted seconds qualify (maximum one per viewer, post, and local day in Asia/Makassar).
          </Text>
        </View>
        {/* End Terms Summary */}

        {/* Error Banner */}
        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}
        {/* End Error Banner */}

        {/* Acknowledgement Checkbox */}
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: acknowledged }}
          style={styles.checkboxRow}
          onPress={() => setAcknowledged((prev) => !prev)}
        >
          <View style={[styles.checkbox, acknowledged && styles.checkboxChecked]}>
            {acknowledged ? (
              <Lucide name="check" size={16} color={COLORS.surface} />
            ) : null}
          </View>
          <Text style={styles.checkboxLabel}>
            I understand that Folio Creator Program earnings are simulated for academic demonstration only and cannot be withdrawn as real money.
          </Text>
        </Pressable>
        {/* End Acknowledgement Checkbox */}

        {/* Actions */}
        <Pressable
          accessibilityRole="button"
          disabled={!acknowledged || submitting}
          style={[
            styles.enrollBtn,
            (!acknowledged || submitting) && styles.disabledBtn,
          ]}
          onPress={handleEnroll}
        >
          {submitting ? (
            <ActivityIndicator color={COLORS.surface} />
          ) : (
            <Text style={styles.enrollBtnText}>Activate Creator Studio</Text>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          style={styles.cancelBtn}
          onPress={() => router.back()}
        >
          <Text style={styles.cancelBtnText}>Cancel</Text>
        </Pressable>
        {/* End Actions */}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  heading: {
    fontFamily: FONTS.serif,
    fontSize: 32,
    lineHeight: 38,
    color: COLORS.ink,
  },
  subtitle: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.muted,
  },
  card: {
    padding: SPACING.lg,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    gap: SPACING.sm,
  },
  cardTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.ink,
  },
  cardText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
  },
  errorBanner: {
    padding: SPACING.md,
    borderRadius: RADII.image,
    backgroundColor: COLORS.dangerSoft,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.danger,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: {
    backgroundColor: COLORS.ink,
  },
  checkboxLabel: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.ink,
  },
  enrollBtn: {
    minHeight: 50,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  enrollBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  cancelBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.muted,
  },
});

export default CreatorEnrollScreen;
