import { Router } from 'express';

export const createInteractionsRouter = ({ interactionsService, auth, limiters }) => {
  const router = Router();

  router.put('/pins/:id/like', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await interactionsService.likePin({
        pinId: req.params.id,
        userId: req.user.id,
      });
      return res.status(200).json({ data: result });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/pins/:id/like', auth.requireAuth, async (req, res, next) => {
    try {
      await interactionsService.unlikePin({
        pinId: req.params.id,
        userId: req.user.id,
      });
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  router.post('/pins/:id/hide', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await interactionsService.hidePin({
        pinId: req.params.id,
        userId: req.user.id,
      });
      return res.status(200).json({ data: result });
    } catch (error) {
      return next(error);
    }
  });

  router.post(
    '/pins/:id/report',
    auth.requireAuth,
    limiters.report,
    async (req, res, next) => {
      try {
        const result = await interactionsService.reportPin({
          pinId: req.params.id,
          userId: req.user.id,
          body: req.body,
        });
        return res
          .status(result.created ? 201 : 200)
          .json({ data: { status: result.status } });
      } catch (error) {
        return next(error);
      }
    }
  );

  return router;
};
