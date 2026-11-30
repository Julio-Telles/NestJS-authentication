import type { DataSourceOptions } from 'typeorm';
import { PasswordResetToken } from '../auth/entities/password-reset-token.entity';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { User } from '../users/user.entity';
import { CreateAuthTables1795996800000 } from './migrations/1795996800000-CreateAuthTables';

/** One place for the connection settings, shared by the app and the TypeORM CLI. */
export function databaseOptions(
  url: string,
  runMigrations = false,
): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [User, RefreshToken, PasswordResetToken],
    migrations: [CreateAuthTables1795996800000],
    migrationsRun: runMigrations,
    // The schema changes only through migrations, never by syncing entities
    synchronize: false,
    // gen_random_uuid() is built into Postgres 13+, so no uuid-ossp extension is needed
    uuidExtension: 'pgcrypto',
  };
}
