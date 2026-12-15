import { Router } from 'express';
import { createAuthService } from '../services/auth.service.js';

export const createAuthRouter = ({ pool, config, clock, auth, limiters }) => {
  const router = Router();
  const authService = createAuthService({ pool, config, clock });

  router.post('/auth/register', limiters.auth, async (req, res, next) => {
    try {
      const session = await authService.register(req.body);
      return res.status(201).json({ data: session });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/auth/login', limiters.auth, async (req, res, next) => {
    try {
      const session = await authService.login(req.body);
      return res.status(200).json({ data: session });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/auth/logout', auth.requireAuth, async (req, res, next) => {
    try {
      await authService.logout(req.sessionId);
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  router.get('/auth/me', auth.requireAuth, (req, res) => {
    const user = authService.getCurrentUser(req.user);
    return res.status(200).json({ data: user });
  });

  return router;
};
