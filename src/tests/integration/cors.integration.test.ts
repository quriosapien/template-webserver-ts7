import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildContainer } from '@/container';
import { createServer } from '@/server';

// vitest.config.ts sets CORS_ORIGINS to this single origin for tests.
const ALLOWED_ORIGIN = 'https://app.example.com';

describe('CORS allowlist (integration)', () => {
  it('returns the CORS header for an allowed origin', async () => {
    const app = createServer(buildContainer());

    const response = await request(app).get('/api/health').set('Origin', ALLOWED_ORIGIN);

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
    expect(response.headers.vary).toContain('Origin');
  });

  it('returns no CORS header for any other origin', async () => {
    const app = createServer(buildContainer());

    const response = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    // Still varies, so a shared cache can't serve this response to an allowed origin.
    expect(response.headers.vary).toContain('Origin');
  });

  it('serves requests without an Origin header', async () => {
    const app = createServer(buildContainer());

    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers preflight for an allowed origin', async () => {
    const app = createServer(buildContainer());

    const response = await request(app)
      .options('/api/echo')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
    expect(response.headers['access-control-allow-methods']).toContain('POST');
    expect(response.headers['access-control-allow-headers']).toBe('content-type');
    expect(response.headers.vary).toContain('Origin');
  });

  it('does not grant preflight to any other origin', async () => {
    const app = createServer(buildContainer());

    const response = await request(app)
      .options('/api/echo')
      .set('Origin', 'https://evil.example.com')
      .set('Access-Control-Request-Method', 'POST');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
