import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { requestContext } from './middleware/requestContext.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createCategoriesRouter } from './routes/categories.routes.js';
import { createFeedRouter } from './routes/feed.routes.js';
import { createPinsRouter } from './routes/pins.routes.js';
import { createSearchRouter } from './routes/search.routes.js';
import { createInteractionsRouter } from './routes/interactions.routes.js';
import { createBoardsRouter } from './routes/boards.routes.js';
import { createMediaRouter } from './routes/media.routes.js';
import { createPinsService } from './services/pins.service.js';
import { createInteractionsService } from './services/interactions.service.js';
import { createBoardsService } from './services/boards.service.js';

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

  const auth = createAuthMiddleware({ pool, clock });
  const limiters = createRateLimiters(config);
  const pinsService = createPinsService({ pool, config, clock });
  const interactionsService = createInteractionsService({ pool, clock });
  const boardsService = createBoardsService({ pool, config, clock, pinsService });
  const context = {
    pool,
    config,
    clock,
    auth,
    limiters,
    pinsService,
    interactionsService,
    boardsService,
  };

  const apiV1 = express.Router();
  apiV1.use(createHealthRouter(context));
  apiV1.use(createAuthRouter(context));
  apiV1.use(createCategoriesRouter(context));
  apiV1.use(createFeedRouter(context));
  apiV1.use(createPinsRouter(context));
  apiV1.use(createInteractionsRouter(context));
  apiV1.use(createBoardsRouter(context));
  apiV1.use(createSearchRouter(context));

  app.use('/api/v1', apiV1);
  app.use(createMediaRouter(context));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
