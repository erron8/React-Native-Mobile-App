export const SUPPORTED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const EXTENSION_MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
};

const MIME_DEFAULT_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const extractExtension = (value) => {
  if (!value || typeof value !== 'string') return '';
  const withoutQuery = value.split('?')[0].split('#')[0];
  const lastDot = withoutQuery.lastIndexOf('.');
  if (lastDot < 0) return '';
  return withoutQuery.slice(lastDot).toLowerCase();
};

export const replaceExtension = (fileName, nextExt = '.jpg') => {
  const safeName =
    typeof fileName === 'string' && fileName.trim().length > 0
      ? fileName.trim()
      : 'photo';
  const base = safeName.replace(/\.[^./\\]+$/, '');
  return `${base || 'photo'}${nextExt}`;
};

export const inspectImageAsset = (asset) => {
  const rawMime =
    typeof asset?.mimeType === 'string'
      ? asset.mimeType.trim().toLowerCase()
      : '';
  const nameExt = extractExtension(asset?.fileName);
  const uriExt = extractExtension(asset?.uri);
  const ext = nameExt || uriExt;
  const extMime = EXTENSION_MIME_MAP[ext] || '';

  // HEIC / HEIF must always be converted even if the OS omitted or mislabeled mimeType
  if (
    rawMime === 'image/heic' ||
    rawMime === 'image/heif' ||
    ext === '.heic' ||
    ext === '.heif'
  ) {
    return {
      detectedMime: rawMime || extMime || 'image/heic',
      needsConversion: true,
    };
  }

  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (normalizedMime && SUPPORTED_UPLOAD_MIMES.has(normalizedMime)) {
    return {
      detectedMime: normalizedMime,
      needsConversion: false,
    };
  }

  if (!normalizedMime && extMime && SUPPORTED_UPLOAD_MIMES.has(extMime)) {
    return {
      detectedMime: extMime,
      needsConversion: false,
    };
  }

  return {
    detectedMime: normalizedMime || extMime || 'application/octet-stream',
    needsConversion: true,
  };
};

export const normalizeImageAssetWithConverter = async (
  asset,
  { convertToJpeg, defaultBaseName = 'photo' }
) => {
  if (!asset || !asset.uri) {
    throw new Error('Please choose a valid photo before uploading.');
  }

  const { detectedMime, needsConversion } = inspectImageAsset(asset);
  const fallbackName = `${defaultBaseName}${MIME_DEFAULT_EXT[detectedMime] || '.jpg'}`;
  const rawName = asset.fileName || fallbackName;

  if (!needsConversion) {
    const ext = MIME_DEFAULT_EXT[detectedMime] || '.jpg';
    const currentExt = extractExtension(rawName);
    const syncedName =
      EXTENSION_MIME_MAP[currentExt] === detectedMime
        ? rawName
        : replaceExtension(rawName, ext);

    return {
      uri: asset.uri,
      fileName: syncedName,
      mimeType: detectedMime,
      converted: false,
      width: asset.width || null,
      height: asset.height || null,
    };
  }

  if (typeof convertToJpeg !== 'function') {
    throw new Error(
      'This photo format cannot be converted on this device. Please choose a JPEG, PNG, or WebP photograph.'
    );
  }

  try {
    const converted = await convertToJpeg(asset.uri);
    if (!converted || !converted.uri) {
      throw new Error('Conversion returned no output file.');
    }

    return {
      uri: converted.uri,
      fileName: replaceExtension(rawName, '.jpg'),
      mimeType: 'image/jpeg',
      converted: true,
      width: converted.width || asset.width || null,
      height: converted.height || asset.height || null,
    };
  } catch {
    throw new Error(
      'Could not convert this photo (such as HEIC/HEIF) to JPEG on your device. Please choose a JPEG, PNG, or WebP photograph.'
    );
  }
};
