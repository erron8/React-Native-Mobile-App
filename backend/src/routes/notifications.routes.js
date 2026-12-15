import { Router } from 'express';

export const createNotificationsRouter = ({ notificationsService, auth }) => {
  const router = Router();

  router.get('/notifications', auth.requireAuth, async (req, res, next) => {
    try {
      const result = await notificationsService.listNotifications({
        userId: req.user.id,
        limit: req.query.limit,
        cursor: req.query.cursor,
      });
      return res.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  });

  router.post(
    '/notifications/read-all',
    auth.requireAuth,
    async (req, res, next) => {
      try {
        const result = await notificationsService.markAllAsRead({
          userId: req.user.id,
        });
        return res.status(200).json({ data: result });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.patch(
    '/notifications/:id/read',
    auth.requireAuth,
    async (req, res, next) => {
      try {
        const event = await notificationsService.markAsRead({
          notificationId: req.params.id,
          userId: req.user.id,
        });
        return res.status(200).json({ data: event });
      } catch (error) {
        return next(error);
      }
    }
  );

  return router;
};
