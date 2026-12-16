import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  inspectImageAsset,
  normalizeImageAssetWithConverter,
  replaceExtension,
} from './imageNormalizeCore';

export { inspectImageAsset, replaceExtension };

const convertUriToJpeg = async (uri) => {
  const context = ImageManipulator.manipulate(uri);
  let rendered = null;
  try {
    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.9,
    });
    return saved;
  } finally {
    try {
      rendered?.release?.();
    } catch {
      // Ignore native release errors
    }
    try {
      context?.release?.();
    } catch {
      // Ignore native release errors
    }
  }
};

export const normalizeImageForUpload = async (
  asset,
  { defaultBaseName = 'photo' } = {}
) =>
  normalizeImageAssetWithConverter(asset, {
    convertToJpeg: convertUriToJpeg,
    defaultBaseName,
  });
