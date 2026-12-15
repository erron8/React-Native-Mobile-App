import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { requestContext } from './middleware/requestContext.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createMediaRouter } from './routes/media.routes.js';

export const createApp = ({ pool, config, clock = () => new Date() }) => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  app.use(requestContext);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    })
  );
  app.use(express.json({ limit: '256kb' }));

  const context = { pool, config, clock };

  const apiV1 = express.Router();
  apiV1.use(createHealthRouter(context));

  app.use('/api/v1', apiV1);
  app.use(createMediaRouter(context));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
