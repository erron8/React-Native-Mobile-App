import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..', '..');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(''),
  DB_MIGRATE_USER: z.string().optional(),
  DB_MIGRATE_PASSWORD: z.string().optional(),
  PUBLIC_BASE_URL: z.string().url(),
  UPLOAD_DIR: z.string().min(1).default('./uploads/dev'),
  VIEW_SIGNING_SECRET: z.string().min(16),
  CREATOR_REWARD_IDR: z.coerce.number().int().positive().default(10000),
  CREATOR_VIEW_THRESHOLD: z.coerce.number().int().positive().default(1000),
  CREATOR_VIEW_SECONDS: z.coerce.number().int().min(1).max(60).default(3),
  CREATOR_TIMEZONE: z.string().min(1).default('Asia/Makassar'),
  ALLOW_CREATOR_DEMO_SEED: z.string().optional(),
});

export const loadConfig = (overrides = {}) => {
  const defaultFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
  const envFile = process.env.ENV_FILE
    ? path.resolve(backendRoot, process.env.ENV_FILE)
    : path.resolve(backendRoot, defaultFile);

  dotenv.config({ path: envFile, override: false });

  const merged = {
    ...process.env,
    ...overrides,
  };

  const parsed = envSchema.safeParse(merged);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid backend configuration: ${issues}`);
  }

  const data = parsed.data;
  const uploadDir = path.isAbsolute(data.UPLOAD_DIR)
    ? data.UPLOAD_DIR
    : path.resolve(backendRoot, data.UPLOAD_DIR);

  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    db: {
      host: data.DB_HOST,
      port: data.DB_PORT,
      database: data.DB_NAME,
      user: data.DB_USER,
      password: data.DB_PASSWORD,
      migrateUser: data.DB_MIGRATE_USER || data.DB_USER,
      migratePassword: data.DB_MIGRATE_PASSWORD ?? data.DB_PASSWORD,
    },
    publicBaseUrl: data.PUBLIC_BASE_URL.replace(/\/+$/, ''),
    uploadDir,
    viewSigningSecret: data.VIEW_SIGNING_SECRET,
    creator: {
      rewardIdr: data.CREATOR_REWARD_IDR,
      viewThreshold: data.CREATOR_VIEW_THRESHOLD,
      viewSeconds: data.CREATOR_VIEW_SECONDS,
      timezone: data.CREATOR_TIMEZONE,
    },
    allowCreatorDemoSeed: data.ALLOW_CREATOR_DEMO_SEED === 'true',
    backendRoot,
  };
};
