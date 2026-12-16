export const createUploadFilePartFromFile = (
  file,
  { uri, fileName, mimeType } = {}
) => ({
  uri: uri || file?.uri || '',
  name: fileName || file?.name || 'photo.jpg',
  type: mimeType || file?.type || 'image/jpeg',
  bytes: () => file.bytes(),
});
