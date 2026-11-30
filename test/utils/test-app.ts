import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { configureApp } from '../../src/app.setup';
import {
  MailService,
  type PasswordResetEmail,
} from '../../src/mail/mail.service';

/** Captures emails instead of sending them. */
export class FakeMailService extends MailService {
  readonly sent: PasswordResetEmail[] = [];

  sendPasswordReset(email: PasswordResetEmail): Promise<void> {
    this.sent.push(email);
    return Promise.resolve();
  }

  /** The token from the newest reset link sent to an address. */
  lastResetTokenFor(to: string): string {
    const email = this.sent.filter((message) => message.to === to).at(-1);
    if (!email) throw new Error(`No reset email sent to ${to}`);
    const token = new URL(email.resetUrl).searchParams.get('token');
    if (!token) throw new Error('Reset link without a token');
    return token;
  }
}

export interface TestContext {
  app: INestApplication;
  dataSource: DataSource;
  mail: FakeMailService;
  close(): Promise<void>;
}

/**
 * Boots the real AppModule against a throwaway in-memory Postgres (PGlite) with the
 * migrations applied: no Docker or database server needed to run the e2e tests.
 */
export async function createTestApp(
  env: Record<string, string> = {},
): Promise<TestContext> {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, port: 0, maxConnections: 10 });
  await server.start();

  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: `postgres://postgres:postgres@${server.getServerConn()}/postgres`,
    JWT_SECRET: 'e2e-test-secret-at-least-32-characters-long',
    APP_URL: 'http://app.test',
    AUTH_THROTTLE_LIMIT: '1000',
    RUN_MIGRATIONS: 'true',
    ...env,
  });

  // Imported only now: ConfigModule validates process.env when AppModule loads
  const { AppModule } = await import('../../src/app.module');
  const mail = new FakeMailService();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailService)
    .useValue(mail)
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  try {
    await app.init();
  } catch (error) {
    // Don't leave the database running: Jest would never exit
    await server.stop();
    await db.close();
    throw error;
  }

  return {
    app,
    dataSource: app.get(DataSource),
    mail,
    close: async () => {
      await app.close();
      await server.stop();
      await db.close();
    },
  };
}
