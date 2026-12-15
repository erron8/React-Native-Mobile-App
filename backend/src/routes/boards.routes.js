import { Router } from 'express';

export const createBoardsRouter = ({ boardsService, auth }) => {
  const router = Router();

  router.get('/boards', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await boardsService.listOwnedBoards({
        ownerId: req.user.id,
        q: req.query.q,
        limit: req.query.limit,
        cursor: req.query.cursor,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.post('/boards', auth.requireAuth, async (req, res, next) => {
    try {
      const board = await boardsService.createBoard({
        ownerId: req.user.id,
        body: req.body,
      });
      return res.status(201).json({ data: board });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/boards/:id', auth.optionalAuth, async (req, res, next) => {
    try {
      const result = await boardsService.getBoardDetail({
        boardId: req.params.id,
        viewerId: req.user?.id || null,
        limit: req.query.limit,
        cursor: req.query.cursor,
      });
      return res.status(200).json({ data: result });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/boards/:id', auth.requireAuth, async (req, res, next) => {
    try {
      const board = await boardsService.updateBoard({
        boardId: req.params.id,
        userId: req.user.id,
        body: req.body,
      });
      return res.status(200).json({ data: board });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/boards/:id', auth.requireAuth, async (req, res, next) => {
    try {
      await boardsService.deleteBoard({
        boardId: req.params.id,
        userId: req.user.id,
      });
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  router.put(
    '/boards/:id/pins/:pinId',
    auth.requireAuth,
    async (req, res, next) => {
      try {
        const result = await boardsService.savePinToBoard({
          boardId: req.params.id,
          pinId: req.params.pinId,
          userId: req.user.id,
        });
        return res.status(200).json({ data: result });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.delete(
    '/boards/:id/pins/:pinId',
    auth.requireAuth,
    async (req, res, next) => {
      try {
        await boardsService.removePinFromBoard({
          boardId: req.params.id,
          pinId: req.params.pinId,
          userId: req.user.id,
        });
        return res.status(204).send();
      } catch (error) {
        return next(error);
      }
    }
  );

  return router;
};
