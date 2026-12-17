import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const localEnv = path.resolve(process.cwd(), '.env');
dotenv.config({ path: existsSync(localEnv) ? localEnv : path.resolve(process.cwd(), '../../.env') });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  ADMIN_USERNAME: z.string().min(1),
  ADMIN_PASSWORD: z.string().min(6),
  WA_DRIVER: z.enum(['mock', 'real']).default('mock'),
  WA_SESSION_DIR: z.string().min(1).default('./data/sessions'),
  PUPPETEER_EXECUTABLE_PATH: z.string().optional().default(''),
  CORS_ORIGIN: z.string().url(),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
  DAILY_MESSAGE_LIMIT: z.coerce.number().int().positive().default(500),
});
export const env = schema.parse(process.env);
