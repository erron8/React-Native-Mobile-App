export class AppError extends Error {
  constructor(status, code, message, fields = undefined) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (message = 'Invalid request.', code = 'BAD_REQUEST', fields) =>
  new AppError(400, code, message, fields);

export const unauthorized = (message = 'Authentication is required.', code = 'UNAUTHORIZED') =>
  new AppError(401, code, message);

export const forbidden = (message = 'You do not have permission for this action.', code = 'FORBIDDEN') =>
  new AppError(403, code, message);

export const notFound = (message = 'The requested resource was not found.', code = 'NOT_FOUND') =>
  new AppError(404, code, message);

export const conflict = (message = 'Resource conflict.', code = 'CONFLICT', fields) =>
  new AppError(409, code, message, fields);

export const payloadTooLarge = (message = 'Uploaded file exceeds the 10 MiB limit.') =>
  new AppError(413, 'FILE_TOO_LARGE', message);

export const unsupportedMediaType = (message = 'Only static JPEG, PNG, and WebP images are supported.') =>
  new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', message);

export const unprocessable = (message = 'Check the highlighted fields.', fields) =>
  new AppError(422, 'INVALID_INPUT', message, fields);

export const serviceUnavailable = (message = 'Service temporarily unavailable.', code = 'DATABASE_UNAVAILABLE') =>
  new AppError(503, code, message);

export const formatZodError = (zodError) => {
  const fields = {};
  for (const issue of zodError.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_form';
    if (!fields[key]) {
      fields[key] = issue.message;
    }
  }
  return unprocessable('Check the highlighted fields.', fields);
};
