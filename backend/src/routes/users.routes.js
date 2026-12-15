import { Router } from 'express';
import { singleImageUpload } from '../middleware/upload.js';

export const createUsersRouter = ({ usersService, auth, limiters }) => {
  const router = Router();

  // Literal /me routes MUST precede /:id routes
  router.patch('/users/me', auth.requireAuth, async (req, res, next) => {
    try {
      const user = await usersService.updateProfile({
        userId: req.user.id,
        body: req.body,
      });
      return res.status(200).json({ data: user });
    } catch (error) {
      return next(error);
    }
  });

  router.post(
    '/users/me/avatar',
    auth.requireAuth,
    limiters.upload,
    singleImageUpload,
    async (req, res, next) => {
      try {
        const user = await usersService.updateProfileImage({
          userId: req.user.id,
          file: req.file,
          kind: 'avatar',
        });
        return res.status(200).json({ data: user });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.post(
    '/users/me/cover',
    auth.requireAuth,
    limiters.upload,
    singleImageUpload,
    async (req, res, next) => {
      try {
        const user = await usersService.updateProfileImage({
          userId: req.user.id,
          file: req.file,
          kind: 'cover',
        });
        return res.status(200).json({ data: user });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.get('/users/me/saved', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await usersService.listSavedPins({
        userId: req.user.id,
        limit: req.query.limit,
        cursor: req.query.cursor,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.get('/users/:id', async (req, res, next) => {
    try {
      const user = await usersService.getPublicUser(req.params.id);
      return res.status(200).json({ data: user });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/users/:id/pins', auth.optionalAuth, async (req, res, next) => {
    try {
      const result = await usersService.listUserPins({
        targetUserId: req.params.id,
        viewerId: req.user?.id || null,
        limit: req.query.limit,
        cursor: req.query.cursor,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.get('/users/:id/boards', auth.optionalAuth, async (req, res, next) => {
    try {
      const result = await usersService.listUserBoards({
        targetUserId: req.params.id,
        viewerId: req.user?.id || null,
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
