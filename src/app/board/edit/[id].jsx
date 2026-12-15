import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../context/AuthContext';
import { api } from '../../../services/api';
import StatePanel from '../../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING } from '../../../constants/theme';

const EditBoardScreen = () => {
  const { id } = useLocalSearchParams();
  const boardId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { accountScope } = useAuth();

  const boardQuery = useQuery({
    queryKey: [accountScope, 'boardDetail', boardId],
    queryFn: ({ signal }) => api.getBoardDetail(boardId, { limit: 1 }, signal),
    enabled: Boolean(boardId),
  });

  const board = boardQuery.data?.data?.board || null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (board) {
      setTitle(board.title || '');
      setDescription(board.description || '');
      setIsPrivate(Boolean(board.isPrivate));
    }
  }, [board]);

  const invalidateBoards = () => {
    queryClient.invalidateQueries({ queryKey: [accountScope, 'boardDetail', boardId] });
    queryClient.invalidateQueries({ queryKey: [accountScope, 'userBoards'] });
    queryClient.invalidateQueries({ queryKey: [accountScope, 'ownedBoards'] });
    queryClient.invalidateQueries({ queryKey: [accountScope, 'savedPins'] });
  };

  const handleSave = async () => {
    if (saving) return;
    if (!title.trim()) {
      setErrorMessage('Board name cannot be empty.');
      return;
    }
    setErrorMessage('');
    setSaving(true);
    try {
      await api.updateBoard(boardId, {
        title: title.trim(),
        description: description.trim(),
        isPrivate,
      });
      invalidateBoards();
      router.back();
    } catch (error) {
      setErrorMessage(error?.message || 'Could not update board.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete board?',
      'Deleting this board removes the collection only. All original photographs remain safely on Folio.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete board',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteBoard(boardId);
              invalidateBoards();
              router.replace('/(tabs)/profile');
            } catch (error) {
              Alert.alert('Delete failed', error?.message || 'Please try again.');
            }
          },
        },
      ]
    );
  };

  if (boardQuery.isLoading) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <View style={styles.centered}>
          <StatePanel loading title="Loading board settings" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content}>
          {/* Edit Form */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>Board name</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              style={styles.input}
              placeholder="Board name"
              placeholderTextColor={COLORS.muted}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Description</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              style={[styles.input, styles.textArea]}
              placeholder="Describe this collection"
              placeholderTextColor={COLORS.muted}
              multiline
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={styles.toggleCopy}>
              <Text style={styles.label}>Private board</Text>
              <Text style={styles.helper}>
                Hide this board from visitors and public profiles.
              </Text>
            </View>
            <Switch
              value={isPrivate}
              onValueChange={setIsPrivate}
              trackColor={{ false: COLORS.divider, true: COLORS.ink }}
              thumbColor={COLORS.surface}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={saving}
            style={[styles.saveBtn, saving && styles.disabledBtn]}
            onPress={handleSave}
          >
            {saving ? (
              <ActivityIndicator color={COLORS.surface} />
            ) : (
              <Text style={styles.saveBtnText}>Save changes</Text>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={styles.deleteBtn}
            onPress={handleDelete}
          >
            <Text style={styles.deleteBtnText}>Delete board</Text>
          </Pressable>
          {/* End Edit Form */}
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
  saveBtn: {
    minHeight: 50,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  saveBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.surface,
  },
  deleteBtn: {
    minHeight: 48,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.danger,
  },
});

export default EditBoardScreen;
