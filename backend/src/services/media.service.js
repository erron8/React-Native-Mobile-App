import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  payloadTooLarge,
  unsupportedMediaType,
  unprocessable,
} from '../utils/errors.js';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_DECODED_PIXELS = 40_000_000;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export const ensureUploadDirs = async (uploadDir) => {
  await fs.mkdir(path.join(uploadDir, 'tmp'), { recursive: true });
  await fs.mkdir(path.join(uploadDir, 'pins'), { recursive: true });
  await fs.mkdir(path.join(uploadDir, 'avatars'), { recursive: true });
  await fs.mkdir(path.join(uploadDir, 'covers'), { recursive: true });
};

export const cleanStaleTempFiles = async (uploadDir) => {
  const tmpDir = path.join(uploadDir, 'tmp');
  try {
    const entries = await fs.readdir(tmpDir);
    await Promise.all(
      entries.map((entry) =>
        fs.rm(path.join(tmpDir, entry), { force: true, recursive: true })
      )
    );
  } catch {
    // Ignore when tmp directory does not exist yet.
  }
};

export const resolveSafeMediaPath = (uploadDir, storageKey) => {
  if (!storageKey || typeof storageKey !== 'string' || storageKey.includes('..')) {
    return null;
  }
  const base = path.resolve(uploadDir);
  const full = path.resolve(base, storageKey);
  if (!full.startsWith(`${base}${path.sep}`)) {
    return null;
  }
  return full;
};

export const deleteMediaKeys = async (uploadDir, keys = []) => {
  for (const key of keys) {
    if (!key) continue;
    const fullPath = resolveSafeMediaPath(uploadDir, key);
    if (!fullPath) continue;
    try {
      await fs.unlink(fullPath);
    } catch {
      // File may already be deleted.
    }
  }
};

export const validateAndDecodeImage = async (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw unprocessable('An image file is required.', { image: 'Required' });
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw payloadTooLarge();
  }

  let metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: MAX_DECODED_PIXELS }).metadata();
  } catch (error) {
    if (error?.message?.toLowerCase().includes('pixel limit')) {
      throw unprocessable('Image resolution exceeds the 40 megapixel limit.', {
        image: 'Image resolution exceeds 40 megapixels.',
      });
    }
    throw unsupportedMediaType('Uploaded file is not a valid image.');
  }

  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw unsupportedMediaType('Only static JPEG, PNG, and WebP images are supported.');
  }

  if ((metadata.pages || 1) > 1) {
    throw unsupportedMediaType('Animated images are not supported.');
  }

  if (!metadata.width || !metadata.height) {
    throw unsupportedMediaType('Image dimensions could not be determined.');
  }

  if (metadata.width * metadata.height > MAX_DECODED_PIXELS) {
    throw unprocessable('Image resolution exceeds the 40 megapixel limit.', {
      image: 'Image resolution exceeds 40 megapixels.',
    });
  }

  return metadata;
};

export const processAndStorePinImage = async ({
  buffer,
  uploadDir,
  mediaId = crypto.randomUUID(),
}) => {
  await validateAndDecodeImage(buffer);
  await ensureUploadDirs(uploadDir);

  const tmpDisplay = path.join(uploadDir, 'tmp', `${mediaId}-display.jpg`);
  const tmpThumb = path.join(uploadDir, 'tmp', `${mediaId}-thumb.jpg`);
  const displayKey = `pins/${mediaId}-display.jpg`;
  const thumbKey = `pins/${mediaId}-thumb.jpg`;
  const finalDisplay = path.join(uploadDir, displayKey);
  const finalThumb = path.join(uploadDir, thumbKey);

  try {
    const displayInfo = await sharp(buffer, { limitInputPixels: MAX_DECODED_PIXELS })
      .rotate()
      .resize({
        width: 2048,
        height: 2048,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 86, mozjpeg: true })
      .toFile(tmpDisplay);

    await sharp(buffer, { limitInputPixels: MAX_DECODED_PIXELS })
      .rotate()
      .resize({
        width: 640,
        height: 640,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(tmpThumb);

    await fs.rename(tmpDisplay, finalDisplay);
    await fs.rename(tmpThumb, finalThumb);

    return {
      id: mediaId,
      displayKey,
      thumbKey,
      width: displayInfo.width,
      height: displayInfo.height,
    };
  } catch (error) {
    await fs.rm(tmpDisplay, { force: true }).catch(() => {});
    await fs.rm(tmpThumb, { force: true }).catch(() => {});
    await fs.rm(finalDisplay, { force: true }).catch(() => {});
    await fs.rm(finalThumb, { force: true }).catch(() => {});
    throw error;
  }
};

export const processAndStoreProfileImage = async ({
  buffer,
  uploadDir,
  kind,
  mediaId = `u_${crypto.randomUUID().replace(/-/g, '')}`,
}) => {
  await validateAndDecodeImage(buffer);
  await ensureUploadDirs(uploadDir);

  const folder = kind === 'cover' ? 'covers' : 'avatars';
  const maxEdge = kind === 'cover' ? 1600 : 640;
  const tmpPath = path.join(uploadDir, 'tmp', `${mediaId}.jpg`);
  const key = `${folder}/${mediaId}.jpg`;
  const finalPath = path.join(uploadDir, key);

  try {
    await sharp(buffer, { limitInputPixels: MAX_DECODED_PIXELS })
      .rotate()
      .resize({
        width: maxEdge,
        height: maxEdge,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 85, mozjpeg: true })
      .toFile(tmpPath);

    await fs.rename(tmpPath, finalPath);
    return { mediaId, key };
  } catch (error) {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    await fs.rm(finalPath, { force: true }).catch(() => {});
    throw error;
  }
};

export const buildPinMediaUrls = (publicBaseUrl, mediaId) => ({
  url: `${publicBaseUrl}/media/${mediaId}/display`,
  thumbnailUrl: `${publicBaseUrl}/media/${mediaId}/thumb`,
});

export const buildUserMediaUrl = (publicBaseUrl, storageKey) => {
  if (!storageKey) return null;
  const baseName = path.basename(storageKey, path.extname(storageKey));
  return `${publicBaseUrl}/media/${baseName}/display`;
};
