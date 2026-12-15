import { Router } from 'express';

export const createHealthRouter = ({ pool }) => {
  const router = Router();

  router.get('/health', async (req, res) => {
    try {
      await pool.query('SELECT 1 AS ok');
      return res.status(200).json({
        status: 'ok',
        database: 'connected',
      });
    } catch {
      return res.status(503).json({
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Database connection is unavailable.',
        },
      });
    }
  });

  return router;
};
