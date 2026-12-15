import { Router } from 'express';

export const createCreatorRouter = ({ creatorService, auth, limiters }) => {
  const router = Router();

  router.post('/creator/enroll', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await creatorService.enroll({
        userId: req.user.id,
        body: req.body,
      });
      return res.status(result.created ? 201 : 200).json({
        data: {
          status: result.status,
          enrolledAt: result.enrolledAt,
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post(
    '/pins/:id/view-sessions',
    auth.requireAuth,
    limiters.view,
    async (req, res, next) => {
      try {
        const result = await creatorService.createViewSession({
          pinId: req.params.id,
          viewerId: req.user.id,
          sessionId: req.sessionId,
        });
        return res.status(200).json({ data: result });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.post(
    '/pins/:id/views',
    auth.requireAuth,
    limiters.view,
    async (req, res, next) => {
      try {
        const result = await creatorService.submitQualifiedView({
          pinId: req.params.id,
          viewerId: req.user.id,
          sessionId: req.sessionId,
          body: req.body,
        });
        return res.status(200).json({ data: result });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.get('/creator/dashboard', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await creatorService.getDashboard({
        userId: req.user.id,
        period: req.query.period || '30d',
      });
      return res.status(200).json({ data: result });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/creator/pins', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await creatorService.listCreatorPins({
        userId: req.user.id,
        pinId: req.query.pinId || undefined,
        limit: req.query.limit,
        cursor: req.query.cursor,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.get('/creator/rewards', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await creatorService.listRewards({
        userId: req.user.id,
        limit: req.query.limit,
        cursor: req.query.cursor,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  return router;
};
