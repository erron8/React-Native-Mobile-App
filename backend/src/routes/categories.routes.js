import { Router } from 'express';

export const createCategoriesRouter = ({ pinsService }) => {
  const router = Router();

  router.get('/categories', async (req, res, next) => {
    try {
      const categories = await pinsService.listCategories();
      return res.status(200).json({ data: categories });
    } catch (error) {
      return next(error);
    }
  });

  return router;
};
