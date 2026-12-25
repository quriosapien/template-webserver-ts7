import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildContainer } from '@/container';
import { createServer } from '@/server';

afterEach(() => {
  vi.restoreAllMocks();
});

// vitest.config.ts sets TRUST_PROXY=1 and RATE_LIMIT_MAX=3 for tests.
describe('trust proxy (integration)', () => {
  it('rate-limits per forwarded client address, ignoring spoofed extra hops', async () => {
    // express-rate-limit reports proxy misconfiguration through console.error.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createServer(buildContainer());
    const statusFor = async (forwardedFor: string) =>
      (await request(app).get('/api/health').set('X-Forwarded-For', forwardedFor)).status;

    // The left-most entry is client-supplied; only the proxy-appended last one counts.
    expect(await statusFor('198.51.100.1, 203.0.113.1')).toBe(200);
    expect(await statusFor('198.51.100.2, 203.0.113.1')).toBe(200);
    expect(await statusFor('198.51.100.3, 203.0.113.1')).toBe(200);
    expect(await statusFor('198.51.100.4, 203.0.113.1')).toBe(429);

    expect(await statusFor('203.0.113.2')).toBe(200);
    expect(consoleError).not.toHaveBeenCalled();
  });
});
