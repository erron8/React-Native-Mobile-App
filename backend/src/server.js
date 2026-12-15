import { loadConfig } from './config/env.js';
import { createDbPool } from './config/db.js';
import { createApp } from './app.js';
import { cleanStaleTempFiles, ensureUploadDirs } from './services/media.service.js';

const startServer = async () => {
  const config = loadConfig();
  await ensureUploadDirs(config.uploadDir);
  await cleanStaleTempFiles(config.uploadDir);
  const pool = createDbPool(config.db);
  const app = createApp({ pool, config });

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `Folio API listening on http://0.0.0.0:${config.port} (public base: ${config.publicBaseUrl})`
    );
  });

  const shutdown = async (signal) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      try {
        await pool.end();
      } finally {
        process.exit(0);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer().catch((error) => {
  console.error('Failed to start Folio API:', error.message);
  process.exit(1);
});
