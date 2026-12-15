import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const CreateBoardScreen = () => {
  const { initialPinId } = useLocalSearchParams();
  const pinId = Array.isArray(initialPinId) ? initialPinId[0] : initialPinId;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isAuthenticated, accountScope } = useAuth();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <View style={styles.centered}>
          <StatePanel
            icon="lock"
            title="Sign in to create a board"
            message="Boards are saved to your Folio account."
            actionLabel="Sign in"
            onAction={() => router.replace('/auth/login')}
          />
        </View>
      </SafeAreaView>
    );
  }

  const handleSubmit = async () => {
    if (submitting) return;
    if (!title.trim()) {
      setErrorMessage('Board name is required.');
      return;
    }
    setErrorMessage('');
    setSubmitting(true);
    try {
      const res = await api.createBoard({
        title: title.trim(),
        description: description.trim(),
        isPrivate,
        ...(pinId ? { initialPinId: pinId } : {}),
      });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'ownedBoards'] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'userBoards'] });
      if (pinId) {
        queryClient.invalidateQueries({ queryKey: [accountScope, 'pin', pinId] });
        queryClient.invalidateQueries({ queryKey: [accountScope, 'savedPins'] });
      }
      router.replace({
        pathname: '/board/[id]',
        params: { id: res.data.id },
      });
    } catch (error) {
      setErrorMessage(error?.message || 'Could not create board.');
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
        >
          {/* Form Fields */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>Board name</Text>
            <TextInput
              accessibilityLabel="Board name"
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Ceramic Studies"
              placeholderTextColor={COLORS.muted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Description (optional)</Text>
            <TextInput
              accessibilityLabel="Board description"
              value={description}
              onChangeText={setDescription}
              placeholder="What belongs in this collection?"
              placeholderTextColor={COLORS.muted}
              style={[styles.input, styles.textArea]}
              multiline
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={styles.toggleCopy}>
              <Text style={styles.label}>Private board</Text>
              <Text style={styles.helper}>
                Only you can see this board and the pins collected inside it.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Private board"
              value={isPrivate}
              onValueChange={setIsPrivate}
              trackColor={{ false: COLORS.divider, true: COLORS.ink }}
              thumbColor={COLORS.surface}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            style={[styles.submitBtn, submitting && styles.disabledBtn]}
            onPress={handleSubmit}
          >
            {submitting ? (
              <ActivityIndicator color={COLORS.surface} />
            ) : (
              <Text style={styles.submitText}>Create board</Text>
            )}
          </Pressable>
          {/* End Form Fields */}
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
  centered: {
    flex: 1,
    justifyContent: 'center',
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.lg,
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
    paddingVertical: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.divider,
    borderRadius: RADII.image,
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.ink,
  },
  textArea: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  helper: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  submitBtn: {
    minHeight: 50,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  submitText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
});

export default CreateBoardScreen;
