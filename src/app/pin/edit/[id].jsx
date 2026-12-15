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

const EditPinScreen = () => {
  const { id } = useLocalSearchParams();
  const pinId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { accountScope } = useAuth();

  const pinQuery = useQuery({
    queryKey: [accountScope, 'pin', pinId],
    queryFn: ({ signal }) => api.getPin(pinId, signal),
    enabled: Boolean(pinId),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
  });

  const pin = pinQuery.data?.data || null;
  const categories = categoriesQuery.data?.data || [];

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [allowDownload, setAllowDownload] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (pin) {
      setTitle(pin.title || '');
      setDescription(pin.description || '');
      setCategoryId(pin.category?.id || '');
      setTagsText((pin.tags || []).join(', '));
      setAllowDownload(Boolean(pin.allowDownload));
    }
  }, [pin]);

  const handleSave = async () => {
    if (saving) return;
    if (!title.trim()) {
      setErrorMessage('Post title cannot be empty.');
      return;
    }

    setErrorMessage('');
    setSaving(true);
    try {
      const tags = Array.from(
        new Set(
          tagsText
            .split(/[,\n]+/)
            .map((t) => t.trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-'))
            .filter(Boolean)
        )
      ).slice(0, 10);

      await api.updatePin(pinId, {
        title: title.trim(),
        description: description.trim(),
        categoryId,
        tags,
        allowDownload,
      });

      queryClient.invalidateQueries({ queryKey: [accountScope, 'pin', pinId] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'feed'] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'userPins'] });
      router.back();
    } catch (error) {
      setErrorMessage(error?.message || 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete post?',
      'This removes the photograph from Folio and boards while preserving past simulated reward history.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete post',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deletePin(pinId);
              queryClient.invalidateQueries({ queryKey: [accountScope, 'feed'] });
              queryClient.invalidateQueries({ queryKey: [accountScope, 'userPins'] });
              queryClient.invalidateQueries({ queryKey: [accountScope, 'savedPins'] });
              router.replace('/(tabs)/profile');
            } catch (error) {
              Alert.alert('Delete failed', error?.message || 'Please try again.');
            }
          },
        },
      ]
    );
  };

  if (pinQuery.isLoading) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <View style={styles.centered}>
          <StatePanel loading title="Loading post details" />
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
            <Text style={styles.label}>Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              maxLength={120}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Category</Text>
            <View style={styles.chipWrap}>
              {categories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    style={[styles.chip, selected && styles.chipSelected]}
                    onPress={() => setCategoryId(cat.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Description</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              style={[styles.input, styles.textArea]}
              multiline
              maxLength={2000}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Tags (comma separated)</Text>
            <TextInput
              value={tagsText}
              onChangeText={setTagsText}
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          <View style={styles.toggleRow}>
            <View style={styles.toggleCopy}>
              <Text style={styles.label}>Allow image download</Text>
              <Text style={styles.helper}>
                Permit signed-in members to download the display image.
              </Text>
            </View>
            <Switch
              value={allowDownload}
              onValueChange={setAllowDownload}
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
            <Text style={styles.deleteBtnText}>Delete post</Text>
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
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  chip: {
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: {
    backgroundColor: COLORS.ink,
  },
  chipText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.ink,
  },
  chipTextSelected: {
    color: COLORS.surface,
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

export default EditPinScreen;
