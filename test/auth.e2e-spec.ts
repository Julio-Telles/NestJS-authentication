import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { createTestApp, type TestContext } from './utils/test-app';

interface Tokens {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
}

const PASSWORD = 'Correct-Horse-9';
const NEW_PASSWORD = 'Battery-Staple-42';

describe('Authentication API (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const api = () => request(ctx.app.getHttpServer());

  async function signUp(email: string, password = PASSWORD): Promise<Tokens> {
    const response = await api()
      .post('/auth/sign-up')
      .send({ name: 'Ana Souza', email, password })
      .expect(201);
    return response.body as Tokens;
  }

  async function login(email: string, password = PASSWORD): Promise<Tokens> {
    const response = await api()
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return response.body as Tokens;
  }

  describe('sign up and login', () => {
    it('creates an account and returns a token pair', async () => {
      const tokens = await signUp('ana@example.com');
      expect(tokens).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        tokenType: 'Bearer',
        expiresIn: 900,
      });
    });

    it('refuses a second account for the same email, whatever its case', async () => {
      await api()
        .post('/auth/sign-up')
        .send({ name: 'Ana', email: ' ANA@Example.com ', password: PASSWORD })
        .expect(409);
    });

    it('rejects weak passwords, invalid emails and unknown fields', async () => {
      const weak = await api()
        .post('/auth/sign-up')
        .send({ name: 'Bia', email: 'bia@example.com', password: 'short' })
        .expect(400);
      expect(JSON.stringify(weak.body)).toContain('at least 10 characters');

      await api()
        .post('/auth/sign-up')
        .send({ name: 'Bia', email: 'not-an-email', password: PASSWORD })
        .expect(400);

      await api()
        .post('/auth/sign-up')
        .send({
          name: 'Bia',
          email: 'bia@example.com',
          password: PASSWORD,
          role: 'admin',
        })
        .expect(400);
    });

    it('logs in, and gives the same answer for a wrong password and an unknown email', async () => {
      await login('Ana@Example.com');

      const wrongPassword = await api()
        .post('/auth/login')
        .send({ email: 'ana@example.com', password: 'Wrong-Password-1' })
        .expect(401);
      const unknownEmail = await api()
        .post('/auth/login')
        .send({ email: 'nobody@example.com', password: PASSWORD })
        .expect(401);
      expect(wrongPassword.body).toEqual(unknownEmail.body);
    });

    it('stores a scrypt hash, never the password', async () => {
      const [row] = await ctx.dataSource.query<{ password_hash: string }[]>(
        'SELECT password_hash FROM users WHERE email = $1',
        ['ana@example.com'],
      );
      expect(row.password_hash).toMatch(/^scrypt\$32768\$8\$1\$/);
      expect(row.password_hash).not.toContain(PASSWORD);
    });
  });

  describe('guards', () => {
    it('requires a valid access token on every route not marked public', async () => {
      await api().get('/users/me').expect(401);
      await api()
        .get('/users/me')
        .set('Authorization', 'Bearer not-a-jwt')
        .expect(401);

      // Correct shape, wrong secret
      const forged = new JwtService({
        secret: 'some-other-secret-that-is-long-enough!!',
      }).sign({ sub: '00000000-0000-0000-0000-000000000000', role: 'admin' });
      await api()
        .get('/users/me')
        .set('Authorization', `Bearer ${forged}`)
        .expect(401);
    });

    it("returns the caller's profile, without the password hash", async () => {
      const { accessToken } = await login('ana@example.com');
      const response = await api()
        .get('/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(response.body).toEqual({
        id: expect.any(String),
        name: 'Ana Souza',
        email: 'ana@example.com',
        role: 'user',
        createdAt: expect.any(String),
      });
    });

    it('keeps admin routes for admins', async () => {
      const user = await signUp('carla@example.com');
      await api()
        .get('/users')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .expect(403);

      await ctx.dataSource.query(
        `UPDATE users SET role = 'admin' WHERE email = $1`,
        ['carla@example.com'],
      );
      // The role is read into each new access token, here through a refresh
      const refreshed = await api()
        .post('/auth/refresh')
        .send({ refreshToken: user.refreshToken })
        .expect(200);
      const response = await api()
        .get('/users')
        .set(
          'Authorization',
          `Bearer ${(refreshed.body as Tokens).accessToken}`,
        )
        .expect(200);
      expect(response.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            email: 'carla@example.com',
            role: 'admin',
          }),
        ]),
      );
    });
  });

  describe('refresh tokens', () => {
    it('rotates: a refresh returns a new pair', async () => {
      const first = await login('ana@example.com');
      const response = await api()
        .post('/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(200);
      const second = response.body as Tokens;
      expect(second.refreshToken).not.toBe(first.refreshToken);
      await api()
        .get('/users/me')
        .set('Authorization', `Bearer ${second.accessToken}`)
        .expect(200);
    });

    it('ends the whole session when a spent refresh token is reused', async () => {
      const first = await login('ana@example.com');
      const second = (
        await api()
          .post('/auth/refresh')
          .send({ refreshToken: first.refreshToken })
          .expect(200)
      ).body as Tokens;

      // The spent token comes back (a copy someone else kept)…
      await api()
        .post('/auth/refresh')
        .send({ refreshToken: first.refreshToken })
        .expect(401);
      // …so the newest token of that session stops working too
      await api()
        .post('/auth/refresh')
        .send({ refreshToken: second.refreshToken })
        .expect(401);
    });

    it('leaves the other sessions alone when one is revoked', async () => {
      const laptop = await login('ana@example.com');
      const phone = await login('ana@example.com');
      await api()
        .post('/auth/logout')
        .send({ refreshToken: laptop.refreshToken })
        .expect(204);
      await api()
        .post('/auth/refresh')
        .send({ refreshToken: laptop.refreshToken })
        .expect(401);
      await api()
        .post('/auth/refresh')
        .send({ refreshToken: phone.refreshToken })
        .expect(200);
    });

    it('treats logout with an unknown token as done', async () => {
      await api()
        .post('/auth/logout')
        .send({ refreshToken: 'unknown-token' })
        .expect(204);
    });
  });

  describe('change password', () => {
    it('requires an access token and the current password', async () => {
      await api()
        .post('/auth/change-password')
        .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
        .expect(401);

      const { accessToken } = await signUp('dani@example.com');
      await api()
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'Wrong-Password-1',
          newPassword: NEW_PASSWORD,
        })
        .expect(400);
    });

    it('changes the password and ends every session', async () => {
      const laptop = await login('dani@example.com');
      const phone = await login('dani@example.com');

      await api()
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${laptop.accessToken}`)
        .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })
        .expect(204);

      for (const session of [laptop, phone]) {
        await api()
          .post('/auth/refresh')
          .send({ refreshToken: session.refreshToken })
          .expect(401);
      }
      await api()
        .post('/auth/login')
        .send({ email: 'dani@example.com', password: PASSWORD })
        .expect(401);
      await login('dani@example.com', NEW_PASSWORD);
    });
  });

  describe('forgot and reset password', () => {
    it('answers the same for an unknown email, and sends nothing', async () => {
      const before = ctx.mail.sent.length;
      await api()
        .post('/auth/forgot-password')
        .send({ email: 'nobody@example.com' })
        .expect(202);
      expect(ctx.mail.sent).toHaveLength(before);
    });

    it('emails a single-use link that sets a new password and ends every session', async () => {
      await signUp('eva@example.com');
      const session = await login('eva@example.com');

      await api()
        .post('/auth/forgot-password')
        .send({ email: 'Eva@Example.com' })
        .expect(202);
      const email = ctx.mail.sent.at(-1);
      expect(email).toMatchObject({
        to: 'eva@example.com',
        name: 'Ana Souza',
        expiresInMinutes: 30,
      });
      expect(email?.resetUrl).toMatch(
        /^http:\/\/app\.test\/reset-password\?token=/,
      );
      const token = ctx.mail.lastResetTokenFor('eva@example.com');

      await api()
        .post('/auth/reset-password')
        .send({ token, newPassword: NEW_PASSWORD })
        .expect(204);
      await api()
        .post('/auth/reset-password')
        .send({ token, newPassword: 'Another-Pass-77' })
        .expect(400);

      await login('eva@example.com', NEW_PASSWORD);
      await api()
        .post('/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);
    });

    it('stores only a hash of the reset token', async () => {
      await api()
        .post('/auth/forgot-password')
        .send({ email: 'eva@example.com' })
        .expect(202);
      const token = ctx.mail.lastResetTokenFor('eva@example.com');
      const rows = await ctx.dataSource.query<{ token_hash: string }[]>(
        'SELECT token_hash FROM password_reset_tokens',
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.some((row) => row.token_hash === token)).toBe(false);
    });

    it('rejects an expired link', async () => {
      await api()
        .post('/auth/forgot-password')
        .send({ email: 'eva@example.com' })
        .expect(202);
      const token = ctx.mail.lastResetTokenFor('eva@example.com');
      await ctx.dataSource.query(
        `UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute'`,
      );
      await api()
        .post('/auth/reset-password')
        .send({ token, newPassword: 'Another-Pass-77' })
        .expect(400);
    });

    it('replaces an earlier link when a new one is requested', async () => {
      await api()
        .post('/auth/forgot-password')
        .send({ email: 'eva@example.com' })
        .expect(202);
      const older = ctx.mail.lastResetTokenFor('eva@example.com');
      await api()
        .post('/auth/forgot-password')
        .send({ email: 'eva@example.com' })
        .expect(202);
      const newer = ctx.mail.lastResetTokenFor('eva@example.com');

      await api()
        .post('/auth/reset-password')
        .send({ token: older, newPassword: 'Another-Pass-77' })
        .expect(400);
      await api()
        .post('/auth/reset-password')
        .send({ token: newer, newPassword: 'Another-Pass-77' })
        .expect(204);
    });
  });

  it('reports health, without a token', async () => {
    await api().get('/health').expect(200, { status: 'ok' });
  });
});
