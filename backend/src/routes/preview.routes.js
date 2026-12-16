import { Router } from 'express';
import { resolvePublicBaseUrl } from '../config/requestOrigin.js';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const createPreviewRouter = ({ pinsService, config }) => {
  const router = Router();

  router.get('/p/:id', async (req, res) => {
    try {
      const pin = await pinsService.getPinById(req.params.id, null);
      const safeTitle = escapeHtml(pin.title);
      const safeDescription = escapeHtml(
        pin.description || 'Shared from Folio visual collection.'
      );
      const safeCreator = escapeHtml(
        pin.creator.displayName || pin.creator.username
      );
      const safeCategory = escapeHtml(pin.category.name);
      const imageUrl = pin.images[0]?.url ? escapeHtml(pin.images[0].url) : '';
      const canonicalUrl = escapeHtml(
        `${resolvePublicBaseUrl(config.publicBaseUrl)}/p/${encodeURIComponent(pin.id)}`
      );
      const deepLink = escapeHtml(`folio://pin/${encodeURIComponent(pin.id)}`);

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} — Folio</title>
  <meta property="og:title" content="${safeTitle} — Folio" />
  <meta property="og:description" content="${safeDescription}" />
  <meta property="og:url" content="${canonicalUrl}" />
  ${imageUrl ? `<meta property="og:image" content="${imageUrl}" />` : ''}
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #FAF6F2; color: #241F20; }
    main { max-width: 480px; margin: 0 auto; padding: 24px 20px 40px; }
    .brand { font-size: 28px; font-weight: 400; font-family: Georgia, serif; margin-bottom: 16px; }
    .card { background: #FFFFFF; border-radius: 16px; overflow: hidden; border: 1px solid #E8E4E1; }
    .card img { width: 100%; display: block; background: #F4F2F0; }
    .body { padding: 18px 20px 22px; }
    .category { display: inline-block; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 99px; background: #F4F2F0; color: #241F20; margin-bottom: 10px; }
    h1 { font-family: Georgia, serif; font-size: 26px; font-weight: 400; margin: 0 0 8px; }
    p { font-size: 15px; line-height: 1.5; color: #696466; margin: 0 0 14px; }
    .creator { font-size: 14px; font-weight: 600; color: #241F20; margin-bottom: 18px; }
    .cta { display: inline-block; background: #241F20; color: #FFFFFF; text-decoration: none; font-weight: 700; font-size: 15px; padding: 12px 20px; border-radius: 99px; }
  </style>
</head>
<body>
  <main>
    <div class="brand">Folio</div>
    <article class="card">
      ${imageUrl ? `<img src="${imageUrl}" alt="${safeTitle}" />` : ''}
      <div class="body">
        <span class="category">${safeCategory}</span>
        <h1>${safeTitle}</h1>
        <p>${safeDescription}</p>
        <div class="creator">By ${safeCreator}</div>
        <a class="cta" href="${deepLink}">Open in Folio</a>
      </div>
    </article>
  </main>
</body>
</html>`);
    } catch {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(404).send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>Not found — Folio</title></head>
<body style="font-family: -apple-system, sans-serif; padding: 32px; color: #241F20; background: #FAF6F2;">
  <h1>Pin unavailable</h1>
  <p style="color: #696466;">This Folio post is no longer available.</p>
</body>
</html>`);
    }
  });

  return router;
};
