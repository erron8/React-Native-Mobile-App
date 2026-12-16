import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { resolvePublicBaseUrl } from '../config/requestOrigin.js';
import {
  payloadTooLarge,
  unsupportedMediaType,
  unprocessable,
} from '../utils/errors.js';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_DECODED_PIXELS = 40_000_000;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);

export const IMAGE_VARIANT_SPECS = {
  tiny: { maxEdge: 32, quality: 60 },
  small: { maxEdge: 200, quality: 78 },
  thumb: { maxEdge: 560, quality: 80 },
  medium: { maxEdge: 1080, quality: 82 },
  display: { maxEdge: 2048, quality: 84 },
  download: { maxEdge: 2048, quality: 90 },
};

export const generateRevision = () => crypto.randomBytes(6).toString('hex');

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

const encodeWebpVariant = async (buffer, { maxEdge, quality }, outputPath) => {
  return sharp(buffer, { limitInputPixels: MAX_DECODED_PIXELS })
    .rotate()
    .resize({
      width: maxEdge,
      height: maxEdge,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality, effort: 4 })
    .toFile(outputPath);
};

const encodeJpegDownloadVariant = async (buffer, { maxEdge, quality }, outputPath) => {
  return sharp(buffer, { limitInputPixels: MAX_DECODED_PIXELS })
    .rotate()
    .resize({
      width: maxEdge,
      height: maxEdge,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality, mozjpeg: true })
    .toFile(outputPath);
};

export const processAndStorePinImage = async ({
  buffer,
  uploadDir,
  mediaId = crypto.randomUUID(),
  revision = generateRevision(),
}) => {
  await validateAndDecodeImage(buffer);
  await ensureUploadDirs(uploadDir);

  const webpNames = ['tiny', 'small', 'thumb', 'medium', 'display'];
  const stem = `${mediaId}-${revision}`;
  const tmpPaths = {};
  const keys = {};
  const finalPaths = {};

  for (const name of webpNames) {
    tmpPaths[name] = path.join(uploadDir, 'tmp', `${stem}-${name}.webp`);
    keys[name] = `pins/${stem}-${name}.webp`;
    finalPaths[name] = path.join(uploadDir, keys[name]);
  }
  tmpPaths.download = path.join(uploadDir, 'tmp', `${stem}-download.jpg`);
  keys.download = `pins/${stem}-download.jpg`;
  finalPaths.download = path.join(uploadDir, keys.download);

  const allNames = [...webpNames, 'download'];

  try {
    const [tinyBuf, , , , displayInfo] = await Promise.all([
      sharp(buffer, { limitInputPixels: MAX_DECODED_PIXELS })
        .rotate()
        .resize({
          width: IMAGE_VARIANT_SPECS.tiny.maxEdge,
          height: IMAGE_VARIANT_SPECS.tiny.maxEdge,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: IMAGE_VARIANT_SPECS.tiny.quality, effort: 4 })
        .toBuffer(),
      encodeWebpVariant(buffer, IMAGE_VARIANT_SPECS.small, tmpPaths.small),
      encodeWebpVariant(buffer, IMAGE_VARIANT_SPECS.thumb, tmpPaths.thumb),
      encodeWebpVariant(buffer, IMAGE_VARIANT_SPECS.medium, tmpPaths.medium),
      encodeWebpVariant(buffer, IMAGE_VARIANT_SPECS.display, tmpPaths.display),
      encodeJpegDownloadVariant(buffer, IMAGE_VARIANT_SPECS.download, tmpPaths.download),
    ]);

    await fs.writeFile(tmpPaths.tiny, tinyBuf);
    const tinyDataUri = `data:image/webp;base64,${tinyBuf.toString('base64')}`;

    await Promise.all(
      allNames.map((name) => fs.rename(tmpPaths[name], finalPaths[name]))
    );

    return {
      id: mediaId,
      revision,
      tinyKey: keys.tiny,
      smallKey: keys.small,
      thumbKey: keys.thumb,
      mediumKey: keys.medium,
      displayKey: keys.display,
      downloadKey: keys.download,
      tinyDataUri,
      width: displayInfo.width,
      height: displayInfo.height,
    };
  } catch (error) {
    await Promise.all(
      allNames.flatMap((name) => [
        fs.rm(tmpPaths[name], { force: true }).catch(() => {}),
        fs.rm(finalPaths[name], { force: true }).catch(() => {}),
      ])
    );
    throw error;
  }
};

export const processAndStoreProfileImage = async ({
  buffer,
  uploadDir,
  kind,
  mediaId = `u_${crypto.randomUUID().replace(/-/g, '')}`,
  revision = generateRevision(),
}) => {
  await validateAndDecodeImage(buffer);
  await ensureUploadDirs(uploadDir);

  const folder = kind === 'cover' ? 'covers' : 'avatars';
  const fullEdge = kind === 'cover' ? 1600 : 512;
  const secondaryEdge = kind === 'cover' ? 1080 : 200;
  const secondarySuffix = kind === 'cover' ? '-medium' : '-small';

  const tmpMain = path.join(uploadDir, 'tmp', `${mediaId}-${revision}.webp`);
  const tmpSecondary = path.join(
    uploadDir,
    'tmp',
    `${mediaId}-${revision}${secondarySuffix}.webp`
  );
  const key = `${folder}/${mediaId}.webp`;
  const secondaryKey = `${folder}/${mediaId}${secondarySuffix}.webp`;
  const finalMain = path.join(uploadDir, key);
  const finalSecondary = path.join(uploadDir, secondaryKey);

  try {
    await Promise.all([
      encodeWebpVariant(buffer, { maxEdge: fullEdge, quality: 82 }, tmpMain),
      encodeWebpVariant(
        buffer,
        { maxEdge: secondaryEdge, quality: 80 },
        tmpSecondary
      ),
    ]);

    await Promise.all([
      fs.rename(tmpMain, finalMain),
      fs.rename(tmpSecondary, finalSecondary),
    ]);

    return { mediaId, revision, key, secondaryKey };
  } catch (error) {
    await Promise.all([
      fs.rm(tmpMain, { force: true }).catch(() => {}),
      fs.rm(tmpSecondary, { force: true }).catch(() => {}),
    ]);
    throw error;
  }
};

export const buildPinMediaUrls = (publicBaseUrl, mediaId, revision = null) => {
  const baseUrl = resolvePublicBaseUrl(publicBaseUrl);
  const suffix = revision ? `?v=${encodeURIComponent(revision)}` : '';
  return {
    tinyUrl: `${baseUrl}/media/${mediaId}/tiny${suffix}`,
    smallUrl: `${baseUrl}/media/${mediaId}/small${suffix}`,
    thumbnailUrl: `${baseUrl}/media/${mediaId}/thumb${suffix}`,
    mediumUrl: `${baseUrl}/media/${mediaId}/medium${suffix}`,
    url: `${baseUrl}/media/${mediaId}/display${suffix}`,
  };
};

export const buildUserMediaUrl = (
  publicBaseUrl,
  storageKey,
  variant = 'display',
  revision = null
) => {
  if (!storageKey) return null;
  const baseUrl = resolvePublicBaseUrl(publicBaseUrl);
  const baseName = path.basename(storageKey, path.extname(storageKey));
  const suffix = revision ? `?v=${encodeURIComponent(revision)}` : '';
  return `${baseUrl}/media/${baseName}/${variant}${suffix}`;
};
