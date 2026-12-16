import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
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
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { normalizeImageForUpload } from '../../utils/imageNormalize';
import { createUploadFilePart } from '../../utils/uploadFormData';
import StatePanel from '../../components/StatePanel';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const generateSubmissionKey = () =>
  `sub_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const parseTagsList = (raw) => {
  const parts = raw
    .split(/[,\n]+/)
    .map((s) => s.trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-'))
    .filter(Boolean);
  return Array.from(new Set(parts)).slice(0, 10);
};

const Add = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isAuthenticated, accountScope, savePendingIntent } = useAuth();

  const [selectedImage, setSelectedImage] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [allowDownload, setAllowDownload] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [preparingImage, setPreparingImage] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const submissionKeyRef = useRef(generateSubmissionKey());

  // Clear draft whenever account switches or logs out so drafts never leak across accounts
  useEffect(() => {
    setSelectedImage(null);
    setTitle('');
    setDescription('');
    setCategoryId('');
    setTagsText('');
    setAllowDownload(false);
    setErrorMessage('');
    setFieldErrors({});
    submissionKeyRef.current = generateSubmissionKey();
  }, [accountScope]);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
    staleTime: 5 * 60_000,
  });

  const categories = categoriesQuery.data?.data || [];

  const markDraftMutated = () => {
    submissionKeyRef.current = generateSubmissionKey();
  };

  const handleChoosePhoto = async () => {
    if (preparingImage || submitting) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      if (permission.canAskAgain === false) {
        Alert.alert(
          'Photo library permission needed',
          'Enable photo library access in your device Settings to choose a photograph.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
      } else {
        Alert.alert(
          'Photo library permission needed',
          'Please allow photo library access to choose a photograph.'
        );
      }
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.9,
    });

    if (!result.canceled && result.assets?.[0]) {
      setPreparingImage(true);
      setErrorMessage('');
      try {
        const normalized = await normalizeImageForUpload(result.assets[0], {
          defaultBaseName: 'photo',
        });
        setSelectedImage({
          ...normalized,
          normalized: true,
        });
        setFieldErrors((prev) => ({ ...prev, image: undefined }));
        markDraftMutated();
      } catch (error) {
        setFieldErrors((prev) => ({
          ...prev,
          image:
            error?.message ||
            'Could not prepare this photo for upload. Please choose a JPEG, PNG, or WebP photograph.',
        }));
      } finally {
        setPreparingImage(false);
      }
    }
  };

  const handlePublish = async () => {
    if (submitting || preparingImage) return;
    setErrorMessage('');
    setFieldErrors({});

    const localErrors = {};
    if (!selectedImage) localErrors.image = 'Please choose a photo.';
    if (!title.trim()) localErrors.title = 'Post name is required.';
    if (!categoryId) localErrors.categoryId = 'Select a category.';

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    setSubmitting(true);
    try {
      const readyImage = selectedImage.normalized
        ? selectedImage
        : await normalizeImageForUpload(selectedImage, {
            defaultBaseName: 'photo',
          });

      const formData = new FormData();
      formData.append(
        'image',
        createUploadFilePart({
          uri: readyImage.uri,
          fileName: readyImage.fileName,
          mimeType: readyImage.mimeType,
        })
      );
      formData.append('title', title.trim());
      formData.append('description', description.trim());
      formData.append('categoryId', categoryId);
      formData.append('tags', JSON.stringify(parseTagsList(tagsText)));
      formData.append('allowDownload', allowDownload ? 'true' : 'false');

      const res = await api.createPin({
        formData,
        idempotencyKey: submissionKeyRef.current,
      });

      queryClient.invalidateQueries({ queryKey: [accountScope, 'feed'] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'userPins'] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'search'] });

      // Reset successful draft & generate fresh submission key
      setSelectedImage(null);
      setTitle('');
      setDescription('');
      setCategoryId('');
      setTagsText('');
      setAllowDownload(false);
      submissionKeyRef.current = generateSubmissionKey();

      router.push({
        pathname: '/pin/[id]',
        params: { id: res.data.id },
      });
    } catch (error) {
      // Preserve draft & submissionKeyRef so retry reuses the exact same Idempotency-Key
      setErrorMessage(
        error?.message || 'Publishing failed. Your draft is preserved — tap Publish to retry.'
      );
      if (error?.fields) {
        setFieldErrors(error.fields);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <View style={styles.guestWrap}>
          {/* Title Container */}
          <Text style={styles.title}>New post</Text>
          {/* End Title Container */}

          {/* Guest Invitation */}
          <StatePanel
            compact
            icon="camera"
            title="Share your photography on Folio"
            message="Sign in or create an account to upload original photographs, organize collections, and track Creator Studio milestones."
            actionLabel="Sign in"
            onAction={() => {
              savePendingIntent({
                action: 'add',
                returnPath: '/(tabs)/add',
                reason: 'Sign in to publish a new photograph.',
              });
              router.push('/auth/login');
            }}
            secondaryLabel="Create account"
            onSecondaryAction={() => {
              savePendingIntent({
                action: 'add',
                returnPath: '/(tabs)/add',
                reason: 'Create an account to publish a new photograph.',
              });
              router.push('/auth/register');
            }}
          />
          {/* End Guest Invitation */}
        </View>
      </SafeAreaView>
    );
  }

  const canPublish = Boolean(
    selectedImage && title.trim() && categoryId && !submitting && !preparingImage
  );
  const parsedTags = parseTagsList(tagsText);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.form}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Title Container */}
          <Text style={styles.title}>New post</Text>
          {/* End Title Container */}

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          ) : null}
          {/* End Error Banner */}

          {/* Photo Container */}
          <View style={styles.photoPanel}>
            {selectedImage ? (
              <View style={styles.previewWrap}>
                <Image
                  source={{ uri: selectedImage.uri }}
                  style={styles.previewImage}
                  contentFit="cover"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Change selected photo"
                  disabled={preparingImage}
                  style={styles.changePhotoBtn}
                  onPress={handleChoosePhoto}
                >
                  {preparingImage ? (
                    <ActivityIndicator size="small" color={COLORS.surface} />
                  ) : (
                    <>
                      <Lucide name="image" size={16} color={COLORS.surface} />
                      <Text style={styles.chooseButtonText}>Change photo</Text>
                    </>
                  )}
                </Pressable>
              </View>
            ) : (
              <>
                <Lucide name="image-plus" size={28} color={COLORS.ink} />
                <Text style={styles.photoTitle}>Add a photo</Text>
                <Text style={styles.photoHint}>
                  JPEG, PNG, WebP, or iPhone HEIC (converted automatically) up to 10 MiB. Original photos are eligible for Creator Studio.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose photo"
                  disabled={preparingImage}
                  style={styles.chooseButton}
                  onPress={handleChoosePhoto}
                >
                  {preparingImage ? (
                    <ActivityIndicator size="small" color={COLORS.surface} />
                  ) : (
                    <Text style={styles.chooseButtonText}>Choose photo</Text>
                  )}
                </Pressable>
              </>
            )}
          </View>
          {fieldErrors.image ? (
            <Text style={styles.fieldError}>{fieldErrors.image}</Text>
          ) : null}
          {/* End Photo Container */}

          {/* Post Name Container */}
          <View style={styles.field}>
            <Text style={styles.label}>Post name</Text>
            <TextInput
              accessibilityLabel="Post name"
              value={title}
              onChangeText={(v) => {
                setTitle(v);
                markDraftMutated();
              }}
              placeholder="Give your photograph a clear title..."
              placeholderTextColor={COLORS.muted}
              underlineColorAndroid="transparent"
              maxLength={120}
              style={[styles.input, fieldErrors.title && styles.inputError]}
            />
            {fieldErrors.title ? (
              <Text style={styles.fieldError}>{fieldErrors.title}</Text>
            ) : null}
          </View>
          {/* End Post Name Container */}

          {/* Category Container */}
          <View style={styles.field}>
            <Text style={styles.label}>Category</Text>
            <View style={styles.categoryWrap}>
              {categories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.catChip, selected && styles.catChipSelected]}
                    onPress={() => {
                      setCategoryId(cat.id);
                      setFieldErrors((prev) => ({ ...prev, categoryId: undefined }));
                      markDraftMutated();
                    }}
                  >
                    <Text
                      style={[
                        styles.catChipText,
                        selected && styles.catChipTextSelected,
                      ]}
                    >
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {fieldErrors.categoryId ? (
              <Text style={styles.fieldError}>{fieldErrors.categoryId}</Text>
            ) : null}
          </View>
          {/* End Category Container */}

          {/* Description Container */}
          <View style={styles.field}>
            <Text style={styles.label}>Description (optional)</Text>
            <TextInput
              accessibilityLabel="Description"
              value={description}
              onChangeText={(v) => {
                setDescription(v);
                markDraftMutated();
              }}
              placeholder="Share the story, lighting, or inspiration..."
              placeholderTextColor={COLORS.muted}
              underlineColorAndroid="transparent"
              style={[styles.input, styles.descriptionInput]}
              multiline
              maxLength={2000}
            />
          </View>
          {/* End Description Container */}

          {/* Tags Container */}
          <View style={styles.field}>
            <Text style={styles.label}>Tags (optional, comma separated)</Text>
            <TextInput
              accessibilityLabel="Tags"
              value={tagsText}
              onChangeText={(v) => {
                setTagsText(v);
                markDraftMutated();
              }}
              placeholder="minimal, interior, morning-light"
              placeholderTextColor={COLORS.muted}
              autoCapitalize="none"
              style={styles.input}
            />
            {parsedTags.length > 0 ? (
              <View style={styles.tagsPreview}>
                {parsedTags.map((tag) => (
                  <View key={tag} style={styles.tagPill}>
                    <Text style={styles.tagPillText}>#{tag}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
          {/* End Tags Container */}

          {/* Download Permission Container */}
          <View style={styles.toggleBox}>
            <View style={styles.toggleCopy}>
              <Text style={styles.label}>Allow image download</Text>
              <Text style={styles.helperText}>
                Let signed-in members save a display copy to their device photo library.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Allow image download"
              value={allowDownload}
              onValueChange={(v) => {
                setAllowDownload(v);
                markDraftMutated();
              }}
              trackColor={{ false: COLORS.divider, true: COLORS.ink }}
              thumbColor={COLORS.surface}
            />
          </View>
          {/* End Download Permission Container */}

          {/* Publish Container */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Publish post"
            disabled={!canPublish}
            style={[
              styles.publishButton,
              canPublish && styles.publishButtonActive,
            ]}
            onPress={handlePublish}
          >
            {submitting ? (
              <ActivityIndicator color={COLORS.surface} />
            ) : (
              <Text
                style={[
                  styles.publishButtonText,
                  canPublish && styles.publishButtonTextActive,
                ]}
              >
                {errorMessage ? 'Retry publish' : 'Publish post'}
              </Text>
            )}
          </Pressable>
          {/* End Publish Container */}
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
  guestWrap: {
    flex: 1,
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  form: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.lg,
  },
  title: {
    fontFamily: FONTS.serif,
    fontSize: 40,
    lineHeight: 45,
    color: COLORS.ink,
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
  photoPanel: {
    minHeight: 180,
    padding: SPACING.lg,
    gap: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    overflow: 'hidden',
  },
  previewWrap: {
    width: '100%',
    gap: SPACING.sm,
    alignItems: 'center',
  },
  previewImage: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: RADII.image,
    backgroundColor: COLORS.subtle,
  },
  photoTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: COLORS.ink,
  },
  photoHint: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.muted,
    textAlign: 'center',
  },
  chooseButton: {
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.ink,
    marginTop: SPACING.xs,
  },
  changePhotoBtn: {
    flexDirection: 'row',
    minHeight: 40,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.ink,
    gap: SPACING.xs,
  },
  chooseButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.surface,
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
  inputError: {
    borderColor: COLORS.danger,
  },
  fieldError: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.danger,
  },
  descriptionInput: {
    minHeight: 85,
    textAlignVertical: 'top',
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  catChip: {
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catChipSelected: {
    backgroundColor: COLORS.ink,
  },
  catChipText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.ink,
  },
  catChipTextSelected: {
    color: COLORS.surface,
  },
  tagsPreview: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  tagPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.warm,
  },
  tagPillText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.ink,
  },
  toggleBox: {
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
  helperText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  publishButton: {
    minHeight: 50,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.subtle,
  },
  publishButtonActive: {
    backgroundColor: COLORS.ink,
  },
  publishButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.muted,
  },
  publishButtonTextActive: {
    color: COLORS.surface,
  },
});

export default Add;
