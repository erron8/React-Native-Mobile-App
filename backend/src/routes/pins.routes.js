import sharp from 'sharp';
import { Router } from 'express';
import { singleImageUpload } from '../middleware/upload.js';

export const createPinsRouter = ({ pinsService, auth, limiters }) => {
  const router = Router();

  router.get('/pins/:id', auth.optionalAuth, async (req, res, next) => {
    try {
      const pin = await pinsService.getPinById(req.params.id, req.user?.id || null);
      return res.status(200).json({ data: pin });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/pins/:id/related', auth.optionalAuth, async (req, res, next) => {
    try {
      const result = await pinsService.getRelatedPins(
        req.params.id,
        req.user?.id || null
      );
      return res.status(200).json({ data: result });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/pins/:id/download', auth.requireAuth, async (req, res, next) => {
    try {
      const { fullPath, fileName } = await pinsService.getDownloadFile({
        pinId: req.params.id,
      });
      const jpegBuffer = await sharp(fullPath)
        .jpeg({ quality: 90, mozjpeg: true })
        .toBuffer();
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Content-Length', String(jpegBuffer.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).send(jpegBuffer);
    } catch (error) {
      return next(error);
    }
  });

  router.post(
    '/pins',
    auth.requireAuth,
    limiters.upload,
    singleImageUpload,
    async (req, res, next) => {
      try {
        const result = await pinsService.createPin({
          creatorId: req.user.id,
          body: req.body,
          file: req.file,
          idempotencyKey: req.headers['idempotency-key'],
        });
        return res.status(result.replayed ? 200 : 201).json({ data: result.pin });
      } catch (error) {
        return next(error);
      }
    }
  );

  router.patch('/pins/:id', auth.requireAuth, async (req, res, next) => {
    try {
      const pin = await pinsService.updatePin({
        pinId: req.params.id,
        userId: req.user.id,
        body: req.body,
      });
      return res.status(200).json({ data: pin });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/pins/:id', auth.requireAuth, async (req, res, next) => {
    try {
      await pinsService.deletePin({
        pinId: req.params.id,
        userId: req.user.id,
      });
      return res.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  return router;
};
