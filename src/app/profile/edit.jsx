import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Lucide } from '@react-native-vector-icons/lucide';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { normalizeImageForUpload } from '../../utils/imageNormalize';
import { createUploadFilePart } from '../../utils/uploadFormData';
import { COLORS, FONTS, RADII, SPACING } from '../../constants/theme';

const EditProfileScreen = () => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, accountScope, updateCurrentUser } = useAuth();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarAsset, setAvatarAsset] = useState(null);
  const [coverAsset, setCoverAsset] = useState(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const pickPhoto = async (kind) => {
    if (preparingPhoto || saving) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      if (permission.canAskAgain === false) {
        Alert.alert(
          'Permission needed',
          'Enable photo library access in Settings to update your profile image.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
      } else {
        Alert.alert(
          'Permission needed',
          'Allow photo library access to update your profile image.'
        );
      }
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: kind === 'avatar' ? [1, 1] : [16, 9],
      quality: 0.85,
    });

    if (!result.canceled && result.assets?.[0]) {
      setPreparingPhoto(true);
      setErrorMessage('');
      try {
        const normalized = await normalizeImageForUpload(result.assets[0], {
          defaultBaseName: kind,
        });
        if (kind === 'avatar') setAvatarAsset({ ...normalized, normalized: true });
        else setCoverAsset({ ...normalized, normalized: true });
      } catch (error) {
        setErrorMessage(
          error?.message ||
            'Could not prepare the selected photo. Please choose a JPEG, PNG, or WebP image.'
        );
      } finally {
        setPreparingPhoto(false);
      }
    }
  };

  const buildFileFormData = async (asset, defaultBaseName) => {
    const ready = asset.normalized
      ? asset
      : await normalizeImageForUpload(asset, { defaultBaseName });
    const formData = new FormData();
    formData.append(
      'image',
      createUploadFilePart({
        uri: ready.uri,
        fileName: ready.fileName,
        mimeType: ready.mimeType,
      })
    );
    return formData;
  };

  const handleSave = async () => {
    if (saving || preparingPhoto) return;
    if (!displayName.trim()) {
      setErrorMessage('Display name is required.');
      return;
    }

    setErrorMessage('');
    setSaving(true);
    let latestUser = user;
    const partialErrors = [];

    try {
      const profileRes = await api.updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
      });
      latestUser = profileRes.data;
      updateCurrentUser(latestUser);
    } catch (error) {
      partialErrors.push(error?.message || 'Could not update display name or bio.');
    }

    if (avatarAsset) {
      try {
        const formData = await buildFileFormData(avatarAsset, 'avatar');
        const res = await api.uploadAvatar(formData);
        latestUser = res.data;
        updateCurrentUser(latestUser);
        setAvatarAsset(null);
      } catch (error) {
        partialErrors.push(error?.message || 'Avatar upload failed.');
      }
    }

    if (coverAsset) {
      try {
        const formData = await buildFileFormData(coverAsset, 'cover');
        const res = await api.uploadCover(formData);
        latestUser = res.data;
        updateCurrentUser(latestUser);
        setCoverAsset(null);
      } catch (error) {
        partialErrors.push(error?.message || 'Cover upload failed.');
      }
    }

    if (user?.id) {
      queryClient.invalidateQueries({ queryKey: ['publicUser', user.id] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'feed'] });
      queryClient.invalidateQueries({ queryKey: [accountScope, 'pin'] });
    }

    setSaving(false);

    if (partialErrors.length > 0) {
      setErrorMessage(partialErrors.join(' '));
      return;
    }

    router.back();
  };

  const coverUri = coverAsset?.uri || user?.coverUrl || null;
  const avatarUri = avatarAsset?.uri || user?.avatarUrl || null;

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
          {/* Cover Picker */}
          <View style={styles.field}>
            <Text style={styles.label}>Cover photo</Text>
            <Pressable
              accessibilityRole="button"
              style={styles.coverBox}
              onPress={() => pickPhoto('cover')}
            >
              {coverUri ? (
                <Image source={{ uri: coverUri }} style={styles.fullImg} contentFit="cover" />
              ) : (
                <View style={styles.coverFallback}>
                  <Lucide name="image" size={24} color={COLORS.muted} />
                  <Text style={styles.helperText}>Tap to select cover photo</Text>
                </View>
              )}
            </Pressable>
          </View>
          {/* End Cover Picker */}

          {/* Avatar Picker */}
          <View style={styles.avatarRow}>
            <Pressable
              accessibilityRole="button"
              style={styles.avatarCircle}
              onPress={() => pickPhoto('avatar')}
            >
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.fullImg} contentFit="cover" />
              ) : (
                <Lucide name="user-round" size={28} color={COLORS.ink} />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={styles.changePhotoBtn}
              onPress={() => pickPhoto('avatar')}
            >
              <Text style={styles.changePhotoText}>Change avatar</Text>
            </Pressable>
          </View>
          {/* End Avatar Picker */}

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}
          {/* End Error Banner */}

          {/* Profile Fields */}
          <View style={styles.field}>
            <Text style={styles.label}>Display name</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your name"
              placeholderTextColor={COLORS.muted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Bio</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              placeholder="Tell people about your visual style..."
              placeholderTextColor={COLORS.muted}
              style={[styles.input, styles.textArea]}
              multiline
              maxLength={300}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={saving || preparingPhoto}
            style={[styles.saveBtn, (saving || preparingPhoto) && styles.disabledBtn]}
            onPress={handleSave}
          >
            {saving || preparingPhoto ? (
              <ActivityIndicator color={COLORS.surface} />
            ) : (
              <Text style={styles.saveBtnText}>Save profile</Text>
            )}
          </Pressable>
          {/* End Profile Fields */}
      </ScrollView>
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
    flexGrow: 1,
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.lg,
  },
  field: {
    gap: SPACING.xs,
  },
  label: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.ink,
  },
  coverBox: {
    height: 130,
    borderRadius: RADII.panel,
    backgroundColor: COLORS.warm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.divider,
  },
  coverFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  helperText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.muted,
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  changePhotoBtn: {
    minHeight: 42,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changePhotoText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.ink,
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
});

export default EditProfileScreen;
