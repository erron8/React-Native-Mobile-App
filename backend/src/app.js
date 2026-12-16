import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { requestContext } from './middleware/requestContext.js';
import { createRequestOriginMiddleware } from './config/requestOrigin.js';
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
import { createUsersRouter } from './routes/users.routes.js';
import { createNotificationsRouter } from './routes/notifications.routes.js';
import { createCreatorRouter } from './routes/creator.routes.js';
import { createPreviewRouter } from './routes/preview.routes.js';
import { createMediaRouter } from './routes/media.routes.js';
import { createPinsService } from './services/pins.service.js';
import { createInteractionsService } from './services/interactions.service.js';
import { createBoardsService } from './services/boards.service.js';
import { createUsersService } from './services/users.service.js';
import { createNotificationsService } from './services/notifications.service.js';
import { createCreatorService } from './services/creator.service.js';

export const createApp = ({ pool, config, clock = () => new Date() }) => {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  app.use(requestContext);
  app.use(createRequestOriginMiddleware(config));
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
  const usersService = createUsersService({
    pool,
    config,
    clock,
    pinsService,
    boardsService,
  });
  const notificationsService = createNotificationsService({
    pool,
    config,
    clock,
  });
  const creatorService = createCreatorService({
    pool,
    config,
    clock,
  });
  const context = {
    pool,
    config,
    clock,
    auth,
    limiters,
    pinsService,
    interactionsService,
    boardsService,
    usersService,
    notificationsService,
    creatorService,
  };

  app.locals.services = context;

  const apiV1 = express.Router();
  apiV1.use(createHealthRouter(context));
  apiV1.use(createAuthRouter(context));
  apiV1.use(createUsersRouter(context));
  apiV1.use(createCategoriesRouter(context));
  apiV1.use(createFeedRouter(context));
  apiV1.use(createPinsRouter(context));
  apiV1.use(createInteractionsRouter(context));
  apiV1.use(createBoardsRouter(context));
  apiV1.use(createNotificationsRouter(context));
  apiV1.use(createCreatorRouter(context));
  apiV1.use(createSearchRouter(context));

  app.use('/api/v1', apiV1);
  app.use(createMediaRouter(context));
  app.use(createPreviewRouter(context));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
