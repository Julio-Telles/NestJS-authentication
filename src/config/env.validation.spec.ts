import { validateEnvironment } from './env.validation';

const REQUIRED = {
  DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/auth',
  JWT_SECRET: 'x'.repeat(32),
};

describe('validateEnvironment', () => {
  it('fills in defaults and converts strings from the environment', () => {
    const env = validateEnvironment({
      ...REQUIRED,
      PORT: '8080',
      RUN_MIGRATIONS: 'false',
    });
    expect(env).toMatchObject({
      PORT: 8080,
      RUN_MIGRATIONS: false,
      ACCESS_TOKEN_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 7,
      AUTH_THROTTLE_LIMIT: 10,
    });
    expect(validateEnvironment(REQUIRED).RUN_MIGRATIONS).toBe(true);
  });

  it('stops the app when a required setting is missing or weak', () => {
    expect(() =>
      validateEnvironment({ JWT_SECRET: REQUIRED.JWT_SECRET }),
    ).toThrow(/DATABASE_URL/);
    expect(() =>
      validateEnvironment({ ...REQUIRED, JWT_SECRET: 'short' }),
    ).toThrow(/JWT_SECRET/);
  });
});
