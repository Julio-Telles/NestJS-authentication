import 'reflect-metadata';
import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

/**
 * Every setting the API reads. It is validated once at startup, so a missing or
 * malformed value stops the app with a clear message instead of failing later.
 */
// Types are written out on purpose: decorators only see a property's type when it is
// annotated, and the string-to-number conversion of environment variables relies on it.
export class Environment {
  @IsIn(['development', 'production', 'test'])
  NODE_ENV: 'development' | 'production' | 'test' = 'development';

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  /** postgres://user:password@host:5432/database */
  @Matches(/^postgres(ql)?:\/\/\S+$/, {
    message: 'DATABASE_URL must be a postgres:// connection string',
  })
  DATABASE_URL: string;

  /** Apply pending migrations when the app starts. */
  @Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) =>
    obj[key] === undefined ? true : obj[key] === true || obj[key] === 'true',
  )
  @IsBoolean()
  RUN_MIGRATIONS: boolean = true;

  /** HMAC secret that signs access tokens: at least 32 random characters. */
  @IsString()
  @MinLength(32)
  JWT_SECRET: string;

  @IsInt()
  @Min(60)
  ACCESS_TOKEN_TTL_SECONDS: number = 900;

  @IsInt()
  @Min(1)
  REFRESH_TOKEN_TTL_DAYS: number = 7;

  @IsInt()
  @Min(5)
  PASSWORD_RESET_TTL_MINUTES: number = 30;

  /** Requests per minute per client on sign-up, login, forgot and reset password. */
  @IsInt()
  @Min(1)
  AUTH_THROTTLE_LIMIT: number = 10;

  /** The front-end page that receives the reset token: `${APP_URL}/reset-password?token=…` */
  @IsUrl({ require_tld: false })
  APP_URL: string = 'http://localhost:3000';

  /** Without SMTP_HOST, emails are written to the log instead of sent (development only). */
  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT: number = 587;

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASSWORD?: string;

  @IsString()
  MAIL_FROM: string = 'NestJS Auth <no-reply@example.com>';
}

export function validateEnvironment(
  config: Record<string, unknown>,
): Environment {
  const environment = plainToInstance(Environment, config, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(environment);
  if (errors.length > 0) {
    const messages = errors.flatMap((error) =>
      Object.values(error.constraints ?? {}),
    );
    throw new Error(`Invalid environment:\n- ${messages.join('\n- ')}`);
  }
  return environment;
}
