import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useAuth } from '../../context/AuthContext';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const RegisterScreen = () => {
  const router = useRouter();
  const { register, pendingIntent, clearPendingIntent } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const navigateAfterAuth = () => {
    if (pendingIntent) {
      const target = pendingIntent;
      if (target.action === 'save' && target.pinId) {
        router.replace({
          pathname: '/pin/[id]',
          params: { id: target.pinId, resumeAction: 'save' },
        });
        return;
      }
      if (target.action === 'like' && target.pinId) {
        router.replace({
          pathname: '/pin/[id]',
          params: { id: target.pinId, resumeAction: 'like' },
        });
        return;
      }
      if (target.action === 'download' && target.pinId) {
        router.replace({
          pathname: '/pin/[id]',
          params: { id: target.pinId, resumeAction: 'download' },
        });
        return;
      }
      if (target.action === 'create_board') {
        clearPendingIntent();
        router.replace('/board/create');
        return;
      }
      clearPendingIntent();
      router.replace(target.returnPath || '/(tabs)/profile');
      return;
    }
    router.replace('/(tabs)/profile');
  };

  const handleCancel = () => {
    const returnPath = pendingIntent?.returnPath;
    clearPendingIntent();
    if (router.canGoBack()) {
      router.back();
    } else if (returnPath) {
      router.replace(returnPath);
    } else {
      router.replace('/');
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setErrorMessage('');
    setFieldErrors({});

    const localErrors = {};
    if (!username.trim()) localErrors.username = 'Username is required.';
    if (!email.trim()) localErrors.email = 'Email is required.';
    if (password.length < 8) {
      localErrors.password = 'Password must be at least 8 characters.';
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setSubmitting(true);
    try {
      await register({
        email: email.trim(),
        username: username.trim().toLowerCase(),
        password,
        displayName: displayName.trim() || undefined,
      });
      navigateAfterAuth();
    } catch (error) {
      setErrorMessage(error?.message || 'Registration failed. Please check your details.');
      if (error?.fields) {
        setFieldErrors(error.fields);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Intro Container */}
          <View style={styles.header}>
            <Text style={styles.heading}>Join Folio</Text>
            <Text style={styles.subtitle}>
              {pendingIntent?.reason ||
                'Create your account to collect visual inspiration and publish original work.'}
            </Text>
          </View>
          {/* End Intro Container */}

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          ) : null}
          {/* End Error Banner */}

          {/* Form Container */}
          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Display name (optional)</Text>
              <TextInput
                accessibilityLabel="Display name"
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                placeholderTextColor={COLORS.muted}
                style={[styles.input, fieldErrors.displayName && styles.inputError]}
              />
              {fieldErrors.displayName ? (
                <Text style={styles.fieldError}>{fieldErrors.displayName}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Username</Text>
              <TextInput
                accessibilityLabel="Username"
                value={username}
                onChangeText={setUsername}
                placeholder="e.g. nadia_studio"
                placeholderTextColor={COLORS.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, fieldErrors.username && styles.inputError]}
              />
              {fieldErrors.username ? (
                <Text style={styles.fieldError}>{fieldErrors.username}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                accessibilityLabel="Email"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.test"
                placeholderTextColor={COLORS.muted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                style={[styles.input, fieldErrors.email && styles.inputError]}
              />
              {fieldErrors.email ? (
                <Text style={styles.fieldError}>{fieldErrors.email}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <View style={[styles.passwordRow, fieldErrors.password && styles.inputError]}>
                <TextInput
                  accessibilityLabel="Password"
                  value={password}
                  onChangeText={setPassword}
                  placeholder="At least 8 characters"
                  placeholderTextColor={COLORS.muted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  style={styles.passwordInput}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  style={styles.eyeButton}
                  onPress={() => setShowPassword((prev) => !prev)}
                >
                  <Lucide
                    name={showPassword ? 'eye-off' : 'eye'}
                    size={20}
                    color={COLORS.muted}
                  />
                </Pressable>
              </View>
              {fieldErrors.password ? (
                <Text style={styles.fieldError}>{fieldErrors.password}</Text>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create account"
              disabled={submitting}
              style={[styles.primaryButton, submitting && styles.buttonDisabled]}
              onPress={handleSubmit}
            >
              {submitting ? (
                <ActivityIndicator color={COLORS.surface} />
              ) : (
                <Text style={styles.primaryButtonText}>Create account</Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Already have an account? Sign in"
              style={styles.secondaryButton}
              onPress={() => router.replace('/auth/login')}
            >
              <Text style={styles.secondaryButtonText}>
                Already have an account? Sign in
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel registration"
              style={styles.cancelButton}
              onPress={handleCancel}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
          </View>
          {/* End Form Container */}
        </ScrollView>
      </KeyboardAvoidingView>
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
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  header: {
    gap: SPACING.xs,
  },
  heading: {
    fontFamily: FONTS.serif,
    fontSize: 35,
    lineHeight: 40,
    color: COLORS.ink,
  },
  subtitle: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    lineHeight: 20,
    color: COLORS.muted,
  },
  errorBanner: {
    padding: SPACING.md,
    borderRadius: RADII.image,
    backgroundColor: COLORS.dangerSoft,
  },
  errorBannerText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.danger,
  },
  form: {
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
    backgroundColor: COLORS.surface,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.xs,
    borderWidth: 1,
    borderColor: COLORS.divider,
    borderRadius: RADII.image,
    backgroundColor: COLORS.surface,
  },
  passwordInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.ink,
  },
  eyeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputError: {
    borderColor: COLORS.danger,
  },
  fieldError: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.danger,
  },
  primaryButton: {
    minHeight: 50,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  secondaryButton: {
    minHeight: 45,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  cancelButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.muted,
  },
});

export default RegisterScreen;
