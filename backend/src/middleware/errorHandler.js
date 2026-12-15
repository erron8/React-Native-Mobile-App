import multer from 'multer';
import { AppError, formatZodError } from '../utils/errors.js';

export const notFoundHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found.',
    },
  });
};

export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err?.name === 'ZodError') {
    const formatted = formatZodError(err);
    return res.status(formatted.status).json({
      error: {
        code: formatted.code,
        message: formatted.message,
        ...(formatted.fields ? { fields: formatted.fields } : {}),
      },
    });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'Uploaded file exceeds the 10 MiB limit.',
        },
      });
    }
    return res.status(400).json({
      error: {
        code: 'UPLOAD_ERROR',
        message: 'Invalid multipart upload.',
      },
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'MALFORMED_JSON',
        message: 'Request body must be valid JSON.',
      },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.fields ? { fields: err.fields } : {}),
      },
    });
  }

  if (err?.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'This record already exists.',
      },
    });
  }

  if (
    err?.code === 'ECONNREFUSED' ||
    err?.code === 'PROTOCOL_CONNECTION_LOST' ||
    err?.code === 'ETIMEDOUT' ||
    err?.code === 'ER_ACCESS_DENIED_ERROR'
  ) {
    return res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is unavailable.',
      },
    });
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error(`[${req.requestId || 'unknown'}] Unhandled error:`, err?.message || 'Unknown error');
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
    },
  });
};
