import { File } from 'expo-file-system';
import { createUploadFilePartFromFile } from './uploadFormDataCore';

export { createUploadFilePartFromFile };

export const createUploadFilePart = ({ uri, fileName, mimeType }) => {
  const file = new File(uri);
  return createUploadFilePartFromFile(file, { uri, fileName, mimeType });
};
