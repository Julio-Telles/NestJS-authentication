import request from 'supertest';
import { createTestApp, type TestContext } from './utils/test-app';

describe('Rate limiting (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp({ AUTH_THROTTLE_LIMIT: '3' });
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const api = () => request(ctx.app.getHttpServer());

  it('slows down password guessing: after the limit, login answers 429', async () => {
    const attempt = () =>
      api()
        .post('/auth/login')
        .send({ email: 'ana@example.com', password: 'Guess-Number-1' });

    for (let i = 0; i < 3; i++) await attempt().expect(401);
    await attempt().expect(429);
  });

  it('does not limit routes outside sign-in', async () => {
    for (let i = 0; i < 5; i++) await api().get('/health').expect(200);
  });
});
