import { Router } from 'express';

export const createSearchRouter = ({ pinsService, auth }) => {
  const router = Router();

  router.get('/search', auth.optionalAuth, async (req, res, next) => {
    try {
      const result = await pinsService.searchPins({
        q: req.query.q,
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
