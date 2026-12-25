import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

/**
 * Resolve which `.env.<stage>` file to load. The stage is driven by APP_ENV so
 * the same build can run against local / development / test / staging /
 * production simply by changing one variable.
 *
 * Loading uses Node's native env-file parser (`process.loadEnvFile`), so there
 * is no `dotenv` dependency.
 */
const APP_ENV = process.env.APP_ENV ?? 'local';
const envFile = resolve(process.cwd(), `.env.${APP_ENV}`);

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
// else: no file (staging/production) — rely on orchestrator-injected process.env.
// Zod validation below still guards correctness.

const booleanString = z.enum(['true', 'false']).transform((value) => value === 'true');

const splitList = (value: string): string[] => value.split(',').map((entry) => entry.trim());

/** Vite's dev server, so a local frontend works out of the box. Never applied in production. */
const DEV_CORS_ORIGINS = ['http://localhost:5173'];

/** Matches what a browser sends in `Origin`: scheme://host[:port], nothing after it. */
const isExactOrigin = (entry: string): boolean =>
  /^https?:/.test(entry) && !entry.includes('*') && URL.parse(entry)?.origin === entry;

const corsOrigins = z.string().transform((value, ctx) => {
  if (value.trim() === '') return [];

  const origins = splitList(value);
  for (const origin of origins.filter((entry) => !isExactOrigin(entry))) {
    ctx.addIssue({
      code: 'custom',
      message: `"${origin}" is not an exact origin (expected http(s)://host[:port], no trailing slash, path or wildcard)`,
    });
  }
  return origins;
});

const proxyAddress = z
  .union([
    z.enum(['loopback', 'linklocal', 'uniquelocal']),
    z.ipv4(),
    z.ipv6(),
    z.cidrv4(),
    z.cidrv6(),
  ])
  // A /0 range trusts everyone, which is `true` by another name.
  .refine((entry) => !entry.endsWith('/0'));

/** Parsed into the value Express expects for its `trust proxy` setting. */
const trustProxy = z.string().transform((value, ctx): false | number | string[] => {
  const setting = value.trim();
  if (setting === '' || setting === 'false') return false;
  if (/^[1-9]\d*$/.test(setting)) return Number(setting);

  const addresses = splitList(setting);
  if (setting === 'true') {
    ctx.addIssue({
      code: 'custom',
      message:
        '"true" trusts any client-supplied X-Forwarded-For; use a hop count instead (e.g. 1 for a single load balancer)',
    });
  } else if (!addresses.every((address) => proxyAddress.safeParse(address).success)) {
    ctx.addIssue({
      code: 'custom',
      message: `"${setting}" is not false, a hop count (1, 2, ...) or a comma-separated list of IPs, CIDR ranges, loopback, linklocal or uniquelocal`,
    });
  }
  return addresses;
});

/** Single source of truth for every environment variable the app consumes. */
const envSchema = z.object({
  // Two independent axes, intentionally not derived from each other:
  //   APP_ENV  = which values/secrets to source (e.g. test → test.template.website).
  //   NODE_ENV = build/compilation mode; test, staging and production all build as `production`.
  APP_ENV: z.enum(['local', 'development', 'test', 'staging', 'production']).default('local'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  CLUSTER_ENABLED: booleanString.default(false),
  RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  CORS_ORIGINS: corsOrigins.optional(),
  TRUST_PROXY: trustProxy.default(false),

  // PostgreSQL
  POSTGRES_URL: z.url(),

  // MongoDB
  MONGO_URL: z.url(),
  MONGO_DB: z.string().min(1),

  // Redis
  REDIS_URL: z.url(),

  // Kafka
  KAFKA_BROKERS: z
    .string()
    .min(1)
    .transform((value) => value.split(',').map((broker) => broker.trim())),
  KAFKA_CLIENT_ID: z.string().min(1),

  // Elasticsearch
  ELASTICSEARCH_NODE: z.url(),
});

const parsed = envSchema
  .transform((env) => ({
    ...env,
    // Unset is only permissive in development/test; production has to opt in.
    CORS_ORIGINS: env.CORS_ORIGINS ?? (env.NODE_ENV === 'production' ? [] : DEV_CORS_ORIGINS),
  }))
  .safeParse(process.env);

if (!parsed.success) {
  // Fail fast with a readable report instead of crashing deep inside the app.
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration (APP_ENV=${APP_ENV}):\n${issues}`);
}

/** Validated, typed, immutable configuration. The only place env is read. */
export const config = Object.freeze(parsed.data);

export type Config = typeof config;
