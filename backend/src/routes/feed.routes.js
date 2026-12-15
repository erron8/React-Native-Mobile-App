import { Router } from 'express';

export const createFeedRouter = ({ pinsService, auth }) => {
  const router = Router();

  router.get('/feed', auth.optionalAuth, async (req, res, next) => {
    try {
      const result = await pinsService.getFeed({
        categoryId: req.query.categoryId || undefined,
        limit: req.query.limit,
        cursor: req.query.cursor,
        viewerId: req.user?.id || null,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  return router;
};
